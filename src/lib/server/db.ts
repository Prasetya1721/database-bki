import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {
  addDays,
  adjustToWorkday,
  computeExpectedStatus,
  currentHourWib,
  diffDays,
  formatDateId,
  todayWibStr,
  wibDateMorningToIso,
} from "../date-wib";
import {
  CertTrackDatabase,
  Certificate,
  NotifType,
  ReminderChannel,
  ReminderRecord,
} from "../types";
import {
  ensureMasterCatalog,
  syncCertificateTypesWithProducts,
} from "../master-catalog-defaults";
import { createSeedDatabase } from "./seed";
import { broadcastRealtime } from "./events";
import {
  dispatchPortalWebhookIfEnabled,
  ensureDevPortalConfig,
} from "./portal-bridge";
import {
  isMysqlConfigured,
  mutateMysqlDb,
  readMysqlDb,
} from "./mysql-driver";
import {
  isSupabaseConfigured,
  mutateSupabaseDb,
  readSupabaseDb,
} from "./supabase-driver";

export function getActiveDatabaseEngine(): "mysql" | "supabase" | "local_json" {
  if (isMysqlConfigured()) return "mysql";
  if (isSupabaseConfigured()) return "supabase";
  return "local_json";
}

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);
const DATA_DIR = IS_SERVERLESS
  ? path.join(os.tmpdir(), "certtrack-data")
  : path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "certtrack-db.json");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

const globalForDb = globalThis as unknown as {
  __certtrackDb?: CertTrackDatabase;
};

let writeQueue: Promise<unknown> = Promise.resolve();

async function ensureDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
}

export async function readDb(): Promise<CertTrackDatabase> {
  if (isMysqlConfigured()) {
    const db = await readMysqlDb();
    syncCertificateTypesWithProducts(db);
    return db;
  }
  if (isSupabaseConfigured()) {
    const db = await readSupabaseDb();
    syncCertificateTypesWithProducts(db);
    return db;
  }
  if (IS_SERVERLESS && globalForDb.__certtrackDb) {
    ensureDevPortalConfig(globalForDb.__certtrackDb);
    ensureMasterCatalog(globalForDb.__certtrackDb);
    syncCertificateTypesWithProducts(globalForDb.__certtrackDb);
    return globalForDb.__certtrackDb;
  }
  await ensureDirs();
  try {
    const raw = await fs.readFile(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as CertTrackDatabase;
    ensureDevPortalConfig(parsed);
    ensureMasterCatalog(parsed);
    syncCertificateTypesWithProducts(parsed);
    if (IS_SERVERLESS) globalForDb.__certtrackDb = parsed;
    return parsed;
  } catch {
    const seeded = createSeedDatabase();
    ensureDevPortalConfig(seeded);
    ensureMasterCatalog(seeded);
    syncCertificateTypesWithProducts(seeded);
    if (IS_SERVERLESS) globalForDb.__certtrackDb = seeded;
    await fs.writeFile(DB_FILE, JSON.stringify(seeded, null, 2), "utf8");
    return seeded;
  }
}

export async function mutateDb<T>(
  mutator: (db: CertTrackDatabase) => Promise<T> | T,
  broadcast?: {
    entity: string;
    action: "INSERT" | "UPDATE" | "DELETE" | "SYNC";
    entityId?: string;
    summary?: string;
  }
): Promise<T> {
  const wrappedMutator = async (targetDb: CertTrackDatabase): Promise<T> => {
    syncCertificateTypesWithProducts(targetDb);
    return await mutator(targetDb);
  };

  const task = writeQueue.then(async () => {
    let result: T;
    let db: CertTrackDatabase;

    if (isMysqlConfigured()) {
      const mysqlRes = await mutateMysqlDb(wrappedMutator);
      result = mysqlRes.result;
      db = mysqlRes.db;
    } else if (isSupabaseConfigured()) {
      const sbRes = await mutateSupabaseDb(wrappedMutator);
      result = sbRes.result;
      db = sbRes.db;
    } else {
      db = await readDb();
      result = await wrappedMutator(db);
      if (IS_SERVERLESS) {
        globalForDb.__certtrackDb = db;
      }
      const tmpPath = `${DB_FILE}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(db, null, 2), "utf8");
      await fs.rename(tmpPath, DB_FILE);
    }

    if (broadcast) {
      const emitted = broadcastRealtime(broadcast);
      const portalCfg = ensureDevPortalConfig(db);
      if (IS_SERVERLESS) {
        await Promise.race([
          dispatchPortalWebhookIfEnabled(portalCfg, emitted),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      } else {
        void dispatchPortalWebhookIfEnabled(portalCfg, emitted);
      }
    }
    return result;
  });
  writeQueue = task.catch(() => {});
  return task;
}

export function appendAudit(
  db: CertTrackDatabase,
  actor: { id: string | null; full_name: string },
  action: "INSERT" | "UPDATE" | "DELETE",
  entity: string,
  entityId: string | null,
  before: unknown,
  after: unknown
) {
  const id = db.sequences.audit++;
  db.audit_logs.unshift({
    id,
    actor_id: actor.id,
    actor_name: actor.full_name,
    action,
    entity,
    entity_id: entityId,
    before: before ? JSON.parse(JSON.stringify(before)) : null,
    after: after ? JSON.parse(JSON.stringify(after)) : null,
    ip: "127.0.0.1",
    at: new Date().toISOString(),
  });
}

export function notifyStaffAdmins(
  db: CertTrackDatabase,
  type: NotifType,
  title: string,
  body: string,
  link: string,
  entity: string | null,
  entityId: string | null
) {
  const now = new Date().toISOString();
  for (const s of db.staff_profiles) {
    if (
      s.status === "aktif" &&
      (s.role === "super_admin" ||
        s.role === "admin_data" ||
        s.role === "marketing")
    ) {
      db.notifications.unshift({
        id: crypto.randomUUID(),
        audience: "STAFF",
        company_id: null,
        user_id: s.id,
        type,
        title,
        body,
        link,
        entity,
        entity_id: entityId,
        created_at: now,
        read_at: null,
      });
    }
  }
}

export function notifyPortalCompany(
  db: CertTrackDatabase,
  companyId: string,
  type: NotifType,
  title: string,
  body: string,
  link: string,
  entity: string | null,
  entityId: string | null
) {
  const now = new Date().toISOString();
  const portalUsers = db.portal_users.filter(
    (u) => u.company_id === companyId && u.status !== "nonaktif"
  );
  const targetUserIds =
    portalUsers.length > 0 ? portalUsers.map((u) => u.id) : [companyId];

  for (const uid of targetUserIds) {
    db.notifications.unshift({
      id: crypto.randomUUID(),
      audience: "PORTAL",
      company_id: companyId,
      user_id: uid,
      type,
      title,
      body,
      link,
      entity,
      entity_id: entityId,
      created_at: now,
      read_at: null,
    });
  }
}

export function syncCertificateStatus(
  db: CertTrackDatabase,
  cert: Certificate
): Certificate {
  const type = db.certificate_types.find(
    (t) => t.id === cert.certificate_type_id
  );
  const threshold = type?.expiring_threshold_days ?? 90;
  cert.status = computeExpectedStatus({
    validUntil: cert.valid_until,
    thresholdDays: threshold,
    revokedAt: cert.revoked_at,
    supersededById: cert.superseded_by_id,
    renewalInProgress: cert.renewal_in_progress,
  });
  return cert;
}

export function refreshAllCertStatuses(db: CertTrackDatabase): number {
  let changed = 0;
  const today = todayWibStr();
  for (const cert of db.certificates) {
    if (cert.deleted_at) continue;
    const type = db.certificate_types.find(
      (t) => t.id === cert.certificate_type_id
    );
    const threshold = type?.expiring_threshold_days ?? 90;
    const expected = computeExpectedStatus({
      validUntil: cert.valid_until,
      thresholdDays: threshold,
      revokedAt: cert.revoked_at,
      supersededById: cert.superseded_by_id,
      renewalInProgress: cert.renewal_in_progress,
      todayStr: today,
    });
    if (cert.status !== expected) {
      cert.status = expected;
      cert.updated_at = new Date().toISOString();
      changed++;
    }
  }
  return changed;
}

export function planRemindersForCertificate(
  db: CertTrackDatabase,
  certId: string
): void {
  const cert = db.certificates.find(
    (c) => c.id === certId && !c.deleted_at
  );
  if (!cert) return;

  if (cert.status === "DICABUT" || cert.status === "DIPERPANJANG") {
    for (const r of db.reminders) {
      if (r.certificate_id === cert.id && r.status === "ANTRI") {
        r.status = "DIBATALKAN";
        r.updated_at = new Date().toISOString();
      }
    }
    return;
  }

  const certType = db.certificate_types.find(
    (t) => t.id === cert.certificate_type_id
  );
  const profile = db.reminder_profiles.find(
    (p) => p.id === certType?.reminder_profile_id && p.is_active
  );
  if (!profile) return;

  // Bersihkan antrean otomatis yang belum terkirim untuk direncanakan ulang
  db.reminders = db.reminders.filter(
    (r) =>
      !(
        r.certificate_id === cert.id &&
        r.status === "ANTRI" &&
        !r.is_manual
      )
  );

  const nowMs = Date.now();
  const oneDayAgoMs = nowMs - 86400000;
  let lastPastOffset: number | null = null;
  const nowIso = new Date().toISOString();

  for (const off of profile.offsets_days) {
    const targetDate = adjustToWorkday(addDays(cert.valid_until, off));
    const scheduledIso = wibDateMorningToIso(targetDate);
    const scheduledMs = new Date(scheduledIso).getTime();

    if (scheduledMs < oneDayAgoMs) {
      lastPastOffset =
        lastPastOffset === null ? off : Math.max(lastPastOffset, off);
      continue;
    }

    for (const ch of profile.channels) {
      const exists = db.reminders.some(
        (r) =>
          r.certificate_id === cert.id &&
          r.offset_days === off &&
          r.channel === ch
      );
      if (!exists) {
        db.reminders.push({
          id: crypto.randomUUID(),
          certificate_id: cert.id,
          company_id: cert.company_id,
          profile_id: profile.id,
          offset_days: off,
          channel: ch,
          scheduled_at:
            scheduledMs < nowMs ? nowIso : scheduledIso,
          sent_at: null,
          read_at: null,
          status: "ANTRI",
          attempts: 0,
          last_error: null,
          recipient: null,
          subject: null,
          rendered_body: null,
          provider_msg_id: null,
          is_manual: false,
          created_by: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
      }
    }
  }

  // Catch-up bila ada tahap terlewat dan belum ada reminder terkirim/antri
  const hasAnyActiveOrSent = db.reminders.some(
    (r) =>
      r.certificate_id === cert.id &&
      (r.status === "TERKIRIM" || r.status === "ANTRI")
  );
  if (lastPastOffset !== null && !hasAnyActiveOrSent) {
    for (const ch of profile.channels) {
      const exists = db.reminders.some(
        (r) =>
          r.certificate_id === cert.id &&
          r.offset_days === lastPastOffset &&
          r.channel === ch
      );
      if (!exists) {
        db.reminders.push({
          id: crypto.randomUUID(),
          certificate_id: cert.id,
          company_id: cert.company_id,
          profile_id: profile.id,
          offset_days: lastPastOffset,
          channel: ch,
          scheduled_at: nowIso,
          sent_at: null,
          read_at: null,
          status: "ANTRI",
          attempts: 0,
          last_error: null,
          recipient: null,
          subject: null,
          rendered_body: null,
          provider_msg_id: null,
          is_manual: false,
          created_by: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
      }
    }
  }
}

export function renderTemplateText(
  templateText: string,
  vars: Record<string, string>
): string {
  return templateText.replace(/\{([a-z0-9_]+)\}/gi, (match, key) => {
    return key in vars ? vars[key] : match;
  });
}

export function buildTemplateVars(
  db: CertTrackDatabase,
  cert: Certificate
): Record<string, string> {
  const company = db.companies.find((c) => c.id === cert.company_id);
  const certType = db.certificate_types.find(
    (t) => t.id === cert.certificate_type_id
  );
  const ao = db.staff_profiles.find(
    (s) => s.id === (cert.account_officer_id || company?.account_officer_id)
  );
  const sisa = diffDays(cert.valid_until);
  return {
    nama_perusahaan: company?.name ?? "-",
    jenis_sertifikat: certType?.name ?? "-",
    nomor_sertifikat: cert.certificate_number,
    tanggal_jatuh_tempo: formatDateId(cert.valid_until),
    sisa_hari: String(sisa),
    nama_pic: company?.pic_name || company?.backup_pic_name || "Bapak/Ibu PIC",
    link_portal: `${db.app_settings.portal_base_url}/sertifikat/${cert.id}`,
    kontak_ao: ao
      ? `${ao.full_name} (${ao.phone || ao.email})`
      : db.app_settings.default_ao_contact,
  };
}

export function resolveReminderTemplate(
  db: CertTrackDatabase,
  channel: ReminderChannel,
  isAfterExpiry: boolean
) {
  const phase = isAfterExpiry ? "SESUDAH" : "SEBELUM";
  return (
    db.reminder_templates.find(
      (t) => t.channel === channel && t.phase === phase && t.is_active
    ) ??
    db.reminder_templates.find(
      (t) => t.channel === "EMAIL" && t.phase === phase && t.is_active
    )
  );
}

export function dispatchDueReminders(
  db: CertTrackDatabase,
  options?: { ignoreSendWindow?: boolean; onlyIds?: string[] }
): { sent: number; failed: number; skippedWindow: boolean } {
  const hourWib = currentHourWib();
  const inWindow = hourWib >= 7 && hourWib < 17;
  const today = todayWibStr();
  const nowIso = new Date().toISOString();
  let sent = 0;
  let failed = 0;

  for (const rem of db.reminders) {
    if (options?.onlyIds && !options.onlyIds.includes(rem.id)) continue;
    if (rem.status !== "ANTRI") continue;
    if (new Date(rem.scheduled_at).getTime() > Date.now()) continue;

    const cert = db.certificates.find((c) => c.id === rem.certificate_id);
    if (!cert || cert.deleted_at) {
      rem.status = "DIBATALKAN";
      continue;
    }
    if (cert.reminder_paused_until && cert.reminder_paused_until >= today) {
      continue;
    }
    if (
      rem.channel !== "INAPP" &&
      !inWindow &&
      !options?.ignoreSendWindow
    ) {
      continue;
    }

    const company = db.companies.find((c) => c.id === cert.company_id);
    const vars = buildTemplateVars(db, cert);
    const isAfter = diffDays(cert.valid_until) < 0;
    const tpl = resolveReminderTemplate(db, rem.channel, isAfter);

    const renderedBody = tpl
      ? renderTemplateText(tpl.body, vars)
      : `Reminder sertifikat ${cert.certificate_number} jatuh tempo ${formatDateId(cert.valid_until)}.`;
    const renderedSubject = tpl?.subject
      ? renderTemplateText(tpl.subject, vars)
      : `Pengingat Sertifikat ${cert.certificate_number}`;

    let recipient: string | null = null;
    if (rem.channel === "EMAIL") {
      recipient =
        company?.pic_email || company?.backup_pic_email || null;
    } else if (rem.channel === "WHATSAPP") {
      recipient =
        company?.pic_whatsapp || company?.backup_pic_whatsapp || null;
    } else {
      recipient = company?.name ?? "Portal Perusahaan";
    }

    rem.attempts += 1;
    rem.subject = renderedSubject;
    rem.rendered_body = renderedBody;
    rem.updated_at = nowIso;

    if (!recipient) {
      rem.last_error = `Kontak ${rem.channel} PIC utama dan PIC cadangan kosong`;
      if (rem.attempts >= 3) {
        rem.status = "GAGAL";
        failed++;
      } else {
        const backoffMin = Math.pow(2, rem.attempts) * 10;
        rem.scheduled_at = new Date(
          Date.now() + backoffMin * 60000
        ).toISOString();
      }
      continue;
    }

    rem.recipient = recipient;
    rem.status = "TERKIRIM";
    rem.sent_at = nowIso;
    rem.last_error = null;
    rem.provider_msg_id = `local_${crypto.randomUUID().slice(0, 8)}`;
    sent++;

    if (rem.channel === "INAPP" && company) {
      for (const pu of db.portal_users) {
        if (pu.company_id === company.id && pu.status === "aktif") {
          db.notifications.unshift({
            id: crypto.randomUUID(),
            audience: "PORTAL",
            company_id: company.id,
            user_id: pu.id,
            type: "REMINDER",
            title: `Pengingat sertifikat ${cert.certificate_number}`,
            body: renderedBody,
            link: `/sertifikat/${cert.id}`,
            entity: "certificates",
            entity_id: cert.id,
            created_at: nowIso,
            read_at: null,
          });
        }
      }
    }
  }

  return {
    sent,
    failed,
    skippedWindow: !inWindow && !options?.ignoreSendWindow,
  };
}

export function createManualReminder(
  db: CertTrackDatabase,
  cert: Certificate,
  channel: ReminderChannel,
  actorId: string | null
): ReminderRecord {
  const nowIso = new Date().toISOString();
  const rem: ReminderRecord = {
    id: crypto.randomUUID(),
    certificate_id: cert.id,
    company_id: cert.company_id,
    profile_id: null,
    offset_days: null,
    channel,
    scheduled_at: nowIso,
    sent_at: null,
    read_at: null,
    status: "ANTRI",
    attempts: 0,
    last_error: null,
    recipient: null,
    subject: null,
    rendered_body: null,
    provider_msg_id: null,
    is_manual: true,
    created_by: actorId,
    created_at: nowIso,
    updated_at: nowIso,
  };
  db.reminders.unshift(rem);
  dispatchDueReminders(db, { ignoreSendWindow: true, onlyIds: [rem.id] });
  return rem;
}
