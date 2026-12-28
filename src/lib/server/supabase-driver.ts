import {
  CertTrackDatabase,
  MasterCatalog,
  PortalSyncEntity,
  PortalSyncMode,
} from "../types";
import { ensureMasterCatalog } from "../master-catalog-defaults";
import { ensureDevPortalConfig } from "./portal-bridge";
import { createSeedDatabase } from "./seed";

function getSupabaseCreds(): { url: string; key: string } | null {
  if (process.env.USE_LOCAL_JSON_DB === "true") return null;
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseCreds());
}

async function sbFetch<T>(
  pathWithQuery: string,
  init: RequestInit = {}
): Promise<T> {
  const creds = getSupabaseCreds();
  if (!creds) {
    throw new Error("Supabase environment variables tidak lengkap.");
  }
  const headers: Record<string, string> = {
    apikey: creds.key,
    Authorization: `Bearer ${creds.key}`,
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${creds.url}/rest/v1/${pathWithQuery}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Supabase REST error (${res.status}) pada ${pathWithQuery}: ${text.slice(0, 260)}`
    );
  }

  if (res.status === 204) return [] as unknown as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : []) as T;
}

async function selectTable<T>(table: string, query = "select=*"): Promise<T[]> {
  return sbFetch<T[]>(`${table}?${query}`, {
    headers: { Range: "0-9999" },
  });
}

async function upsertRows(
  table: string,
  rows: Record<string, unknown>[],
  onConflict = "id"
): Promise<void> {
  if (rows.length === 0) return;
  // Chunk per 200 baris agar tetap aman di bawah batas ukuran payload PostgREST
  for (let i = 0; i < rows.length; i += 200) {
    const slice = rows.slice(i, i + 200);
    try {
      await sbFetch<unknown>(`${table}?on_conflict=${onConflict}`, {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(slice),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      // Kompatibilitas mundur jika kolom inspector_name belum ditambahkan di Supabase live
      if (
        table === "certificates" &&
        msg.includes("PGRST204") &&
        msg.includes("inspector_name")
      ) {
        const stripped = slice.map((r) => {
          const { inspector_name: _ignored, ...rest } = r;
          void _ignored;
          return rest;
        });
        await sbFetch<unknown>(`${table}?on_conflict=${onConflict}`, {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify(stripped),
        });
        continue;
      }
      throw err;
    }
  }
}

async function deleteByIds(
  table: string,
  ids: Array<string | number>,
  idCol = "id"
): Promise<void> {
  if (ids.length === 0) return;
  const encoded = ids.map((id) => encodeURIComponent(String(id))).join(",");
  await sbFetch<unknown>(`${table}?${idCol}=in.(${encoded})`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
}

async function syncTableDiff<T>(
  table: string,
  beforeRows: T[],
  afterRows: T[],
  mapRow: (row: T) => Record<string, unknown>,
  getId: (row: T) => string | number
): Promise<void> {
  const beforeMap = new Map<string, string>();
  for (const r of beforeRows) {
    beforeMap.set(String(getId(r)), JSON.stringify(mapRow(r)));
  }

  const changed: Record<string, unknown>[] = [];
  const afterIds = new Set<string>();
  for (const r of afterRows) {
    const id = String(getId(r));
    afterIds.add(id);
    const mapped = mapRow(r);
    if (beforeMap.get(id) !== JSON.stringify(mapped)) {
      changed.push(mapped);
    }
  }

  if (changed.length > 0) {
    await upsertRows(table, changed);
  }

  const deletedIds = beforeRows
    .map((r) => getId(r))
    .filter((id) => !afterIds.has(String(id)));
  if (deletedIds.length > 0) {
    await deleteByIds(table, deletedIds);
  }
}

// ============================================================================
// Normalizer baris per tabel: memastikan SETIAP objek memiliki kunci kolom
// yang identik persis agar PostgREST tidak pernah melempar error PGRST102.
// ============================================================================

const rowMappers = {
  staff_profiles: (
    r: CertTrackDatabase["staff_profiles"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    full_name: r.full_name,
    email: r.email,
    phone: r.phone ?? null,
    role: r.role,
    status: r.status,
    mfa_enabled: Boolean(r.mfa_enabled),
    mfa_secret: r.mfa_secret ?? null,
    mfa_enrolled_at: r.mfa_enrolled_at ?? null,
    mfa_backup_hashes: r.mfa_backup_hashes ?? null,
    password_hash: r.password_hash ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    version: r.version,
  }),
  companies: (
    r: CertTrackDatabase["companies"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    code: r.code ?? null,
    name: r.name,
    parent_company_id: r.parent_company_id ?? null,
    npwp: r.npwp ?? null,
    address: r.address ?? null,
    city: r.city ?? null,
    province: r.province ?? null,
    industry: r.industry ?? null,
    pic_name: r.pic_name ?? null,
    pic_title: r.pic_title ?? null,
    pic_email: r.pic_email ?? null,
    pic_whatsapp: r.pic_whatsapp ?? null,
    backup_pic_name: r.backup_pic_name ?? null,
    backup_pic_email: r.backup_pic_email ?? null,
    backup_pic_whatsapp: r.backup_pic_whatsapp ?? null,
    extra_reminder_emails: r.extra_reminder_emails ?? [],
    reminder_channels: r.reminder_channels ?? ["EMAIL", "INAPP"],
    account_officer_id: r.account_officer_id ?? null,
    status: r.status,
    created_at: r.created_at,
    updated_at: r.updated_at,
    created_by: r.created_by ?? null,
    updated_by: r.updated_by ?? null,
    version: r.version,
    deleted_at: r.deleted_at ?? null,
  }),
  portal_users: (
    r: CertTrackDatabase["portal_users"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    company_id: r.company_id,
    parent_company_id: r.parent_company_id ?? null,
    access_scope: r.access_scope ?? null,
    controlled_by_parent: Boolean(r.controlled_by_parent),
    full_name: r.full_name,
    email: r.email,
    phone: r.phone ?? null,
    role: r.role,
    status: r.status,
    mfa_enabled: Boolean(r.mfa_enabled),
    mfa_secret: r.mfa_secret ?? null,
    mfa_enrolled_at: r.mfa_enrolled_at ?? null,
    mfa_backup_hashes: r.mfa_backup_hashes ?? null,
    password_hash: r.password_hash ?? null,
    last_login_at: r.last_login_at ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    version: r.version,
  }),
  portal_invitations: (
    r: CertTrackDatabase["portal_invitations"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    company_id: r.company_id,
    email: r.email,
    role: r.role,
    token_preview: r.token_preview,
    expires_at: r.expires_at,
    accepted_at: r.accepted_at ?? null,
    invited_by: r.invited_by ?? null,
    created_at: r.created_at,
  }),
  reminder_profiles: (
    r: CertTrackDatabase["reminder_profiles"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    name: r.name,
    offsets_days: r.offsets_days ?? [],
    channels: r.channels ?? [],
    is_active: Boolean(r.is_active),
    created_at: r.created_at,
    updated_at: r.updated_at,
    version: r.version,
  }),
  reminder_templates: (
    r: CertTrackDatabase["reminder_templates"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    profile_id: r.profile_id ?? null,
    channel: r.channel,
    phase: r.phase,
    language: r.language || "id",
    subject: r.subject ?? null,
    body: r.body,
    is_active: Boolean(r.is_active),
    created_at: r.created_at,
    updated_at: r.updated_at,
    version: r.version,
  }),
  certificate_types: (
    r: CertTrackDatabase["certificate_types"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    code: r.code,
    name: r.name,
    category: r.category ?? null,
    description: r.description ?? null,
    default_validity_months: r.default_validity_months ?? null,
    has_periodic_inspection: Boolean(r.has_periodic_inspection),
    inspection_interval_months: r.inspection_interval_months ?? null,
    expiring_threshold_days: r.expiring_threshold_days,
    required_documents: r.required_documents ?? [],
    reminder_profile_id: r.reminder_profile_id ?? null,
    is_active: Boolean(r.is_active),
    created_at: r.created_at,
    updated_at: r.updated_at,
    version: r.version,
  }),
  certificates: (
    r: CertTrackDatabase["certificates"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    company_id: r.company_id,
    certificate_type_id: r.certificate_type_id,
    register_no: r.register_no ?? null,
    inspector_name: r.inspector_name ?? null,
    certificate_number: r.certificate_number,
    object_description: r.object_description ?? null,
    keterangan: r.keterangan ?? null,
    location: r.location ?? null,
    issue_date: r.issue_date,
    valid_until: r.valid_until,
    next_inspection_date: r.next_inspection_date ?? null,
    status: r.status,
    renewed_from_id: r.renewed_from_id ?? null,
    superseded_by_id: r.superseded_by_id ?? null,
    renewal_in_progress: Boolean(r.renewal_in_progress),
    revoked_at: r.revoked_at ?? null,
    revoked_reason: r.revoked_reason ?? null,
    account_officer_id: r.account_officer_id ?? null,
    reminder_paused_until: r.reminder_paused_until ?? null,
    pause_reason: r.pause_reason ?? null,
    source: r.source,
    created_at: r.created_at,
    updated_at: r.updated_at,
    created_by: r.created_by ?? null,
    updated_by: r.updated_by ?? null,
    version: r.version,
    deleted_at: r.deleted_at ?? null,
  }),
  certificate_internal_notes: (
    r: CertTrackDatabase["certificate_internal_notes"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    certificate_id: r.certificate_id,
    note: r.note,
    created_by: r.created_by ?? null,
    created_at: r.created_at,
  }),
  certificate_documents: (
    r: CertTrackDatabase["certificate_documents"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    company_id: r.company_id,
    certificate_id: r.certificate_id ?? null,
    submission_id: r.submission_id ?? null,
    order_id: r.order_id ?? null,
    category: r.category,
    file_path: r.file_path,
    file_name: r.file_name,
    mime: r.mime,
    size_bytes: r.size_bytes,
    version_no: r.version_no,
    replaces_id: r.replaces_id ?? null,
    visible_in_portal: Boolean(r.visible_in_portal),
    uploaded_by: r.uploaded_by ?? null,
    uploaded_side: r.uploaded_side,
    created_at: r.created_at,
    deleted_at: r.deleted_at ?? null,
  }),
  reminders: (
    r: CertTrackDatabase["reminders"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    certificate_id: r.certificate_id,
    company_id: r.company_id,
    profile_id: r.profile_id ?? null,
    offset_days: r.offset_days ?? null,
    channel: r.channel,
    scheduled_at: r.scheduled_at,
    sent_at: r.sent_at ?? null,
    read_at: r.read_at ?? null,
    status: r.status,
    attempts: r.attempts,
    last_error: r.last_error ?? null,
    recipient: r.recipient ?? null,
    subject: r.subject ?? null,
    rendered_body: r.rendered_body ?? null,
    provider_msg_id: r.provider_msg_id ?? null,
    is_manual: Boolean(r.is_manual),
    created_by: r.created_by ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }),
  followups: (
    r: CertTrackDatabase["followups"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    certificate_id: r.certificate_id,
    company_id: r.company_id,
    stage: r.stage,
    owner_id: r.owner_id ?? null,
    next_action_at: r.next_action_at ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    version: r.version,
  }),
  followup_logs: (
    r: CertTrackDatabase["followup_logs"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    followup_id: r.followup_id,
    note: r.note,
    created_by: r.created_by ?? null,
    created_at: r.created_at,
  }),
  submissions: (
    r: CertTrackDatabase["submissions"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    number: r.number,
    company_id: r.company_id,
    certificate_type_id: r.certificate_type_id,
    type: r.type,
    renewal_of_certificate_id: r.renewal_of_certificate_id ?? null,
    status: r.status,
    object_description: r.object_description ?? null,
    location: r.location ?? null,
    preferred_date: r.preferred_date ?? null,
    field_contact_name: r.field_contact_name ?? null,
    field_contact_phone: r.field_contact_phone ?? null,
    form_data: r.form_data ?? {},
    po_number: r.po_number ?? null,
    po_date: r.po_date ?? null,
    po_notes: r.po_notes ?? null,
    review_note: r.review_note ?? null,
    submitted_at: r.submitted_at ?? null,
    submitted_by_name: r.submitted_by_name ?? null,
    reviewed_at: r.reviewed_at ?? null,
    reviewed_by: r.reviewed_by ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    version: r.version,
  }),
  orders: (
    r: CertTrackDatabase["orders"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    number: r.number,
    submission_id: r.submission_id,
    company_id: r.company_id,
    certificate_type_id: r.certificate_type_id,
    status: r.status,
    po_status: r.po_status ?? null,
    po_number: r.po_number ?? null,
    po_date: r.po_date ?? null,
    po_amount: r.po_amount ?? null,
    po_verified_at: r.po_verified_at ?? null,
    po_verified_by: r.po_verified_by ?? null,
    po_notes: r.po_notes ?? null,
    assigned_surveyor_id: r.assigned_surveyor_id ?? null,
    account_officer_id: r.account_officer_id ?? null,
    scheduled_at: r.scheduled_at ?? null,
    resulting_certificate_id: r.resulting_certificate_id ?? null,
    completed_at: r.completed_at ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    version: r.version,
  }),
  order_status_history: (
    r: CertTrackDatabase["order_status_history"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    order_id: r.order_id,
    from_status: r.from_status ?? null,
    to_status: r.to_status,
    note: r.note ?? null,
    visible_in_portal: Boolean(r.visible_in_portal),
    changed_by: r.changed_by ?? null,
    changed_at: r.changed_at,
  }),
  notifications: (
    r: CertTrackDatabase["notifications"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    audience: r.audience,
    company_id: r.company_id ?? null,
    user_id: r.user_id,
    type: r.type,
    title: r.title,
    body: r.body,
    link: r.link,
    entity: r.entity ?? null,
    entity_id: r.entity_id ?? null,
    created_at: r.created_at,
    read_at: r.read_at ?? null,
  }),
  audit_logs: (
    r: CertTrackDatabase["audit_logs"][number]
  ): Record<string, unknown> => ({
    id: r.id,
    actor_id: r.actor_id ?? null,
    actor_name: r.actor_name,
    action: r.action,
    entity: r.entity,
    entity_id: r.entity_id ?? null,
    before_json: r.before ?? null,
    after_json: r.after ?? null,
    ip: r.ip ?? "127.0.0.1",
    at: r.at,
  }),
};

interface RawAuditRow {
  id: number;
  actor_id: string | null;
  actor_name: string;
  action: "INSERT" | "UPDATE" | "DELETE";
  entity: string;
  entity_id: string | null;
  before_json: unknown;
  after_json: unknown;
  ip: string | null;
  at: string;
}

interface RawAppSettingsRow {
  id: number;
  send_start: string;
  send_end: string;
  send_tz: string;
  portal_base_url: string;
  default_ao_contact: string;
}

interface RawDevPortalConfigRow {
  id: number;
  enabled: boolean;
  mode: PortalSyncMode;
  portal_base_url: string;
  portal_webhook_url: string;
  shared_sync_secret: string;
  cors_allowed_origins: string[];
  supabase_url: string | null;
  supabase_anon_key: string | null;
  supabase_service_role_key: string | null;
  realtime_channel: string;
  sync_entities: string[];
  heartbeat_interval_ms: number;
  retry_max_attempts: number;
  updated_at: string;
  updated_by: string | null;
}

interface RawSeqRow {
  id: number;
  submission: number;
  ord: number;
  audit: number;
  order_history: number;
}

interface RawMasterCatalogRow {
  id: number;
  catalog_json: MasterCatalog;
  updated_at: string;
}

async function seedEntireSupabase(db: CertTrackDatabase): Promise<void> {
  ensureDevPortalConfig(db);
  ensureMasterCatalog(db);
  await upsertRows("staff_profiles", db.staff_profiles.map(rowMappers.staff_profiles));
  await upsertRows("companies", db.companies.map(rowMappers.companies));
  await upsertRows("portal_users", db.portal_users.map(rowMappers.portal_users));
  await upsertRows("portal_invitations", db.portal_invitations.map(rowMappers.portal_invitations));
  await upsertRows("reminder_profiles", db.reminder_profiles.map(rowMappers.reminder_profiles));
  await upsertRows("reminder_templates", db.reminder_templates.map(rowMappers.reminder_templates));
  await upsertRows("certificate_types", db.certificate_types.map(rowMappers.certificate_types));
  await upsertRows("certificates", db.certificates.map(rowMappers.certificates));
  await upsertRows("certificate_internal_notes", db.certificate_internal_notes.map(rowMappers.certificate_internal_notes));
  await upsertRows("certificate_documents", db.certificate_documents.map(rowMappers.certificate_documents));
  await upsertRows("reminders", db.reminders.map(rowMappers.reminders));
  await upsertRows("followups", db.followups.map(rowMappers.followups));
  await upsertRows("followup_logs", db.followup_logs.map(rowMappers.followup_logs));
  await upsertRows("submissions", db.submissions.map(rowMappers.submissions));
  await upsertRows("orders", db.orders.map(rowMappers.orders));
  await upsertRows("order_status_history", db.order_status_history.map(rowMappers.order_status_history));
  await upsertRows("notifications", db.notifications.map(rowMappers.notifications));
  await upsertRows("audit_logs", db.audit_logs.map(rowMappers.audit_logs));
  await syncSupabaseSingletons(db);
}

async function syncSupabaseSingletons(
  db: CertTrackDatabase,
  syncMasterCatalog = true
): Promise<void> {
  const cfg = ensureDevPortalConfig(db);
  const mc = ensureMasterCatalog(db);
  const tasks: Promise<unknown>[] = [
    upsertRows("app_settings", [
      {
        id: 1,
        send_start: db.app_settings.reminder_send_window.start,
        send_end: db.app_settings.reminder_send_window.end,
        send_tz: db.app_settings.reminder_send_window.tz,
        portal_base_url: db.app_settings.portal_base_url,
        default_ao_contact: db.app_settings.default_ao_contact,
      },
    ]),
    upsertRows("dev_portal_config", [
      {
        id: 1,
        enabled: Boolean(cfg.enabled),
        mode: cfg.mode,
        portal_base_url: cfg.portal_base_url,
        portal_webhook_url: cfg.portal_webhook_url,
        shared_sync_secret: cfg.shared_sync_secret,
        cors_allowed_origins: cfg.cors_allowed_origins ?? [],
        supabase_url: cfg.supabase_url ?? "",
        supabase_anon_key: cfg.supabase_anon_key ?? "",
        supabase_service_role_key: cfg.supabase_service_role_key ?? "",
        realtime_channel: cfg.realtime_channel || "bki_portal_realtime",
        sync_entities: cfg.sync_entities ?? [],
        heartbeat_interval_ms: cfg.heartbeat_interval_ms,
        retry_max_attempts: cfg.retry_max_attempts,
        updated_at: cfg.updated_at,
        updated_by: cfg.updated_by ?? null,
      },
    ]),
    upsertRows("app_sequences", [
      {
        id: 1,
        submission: db.sequences.submission,
        ord: db.sequences.order,
        audit: db.sequences.audit,
        order_history: db.sequences.order_history,
      },
    ]),
  ];

  if (syncMasterCatalog) {
    tasks.push(
      upsertRows("master_catalog", [
        {
          id: 1,
          catalog_json: mc,
          updated_at: mc.updated_at,
        },
      ]).catch((err) => {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("PGRST205") || msg.includes("master_catalog")) {
          throw new Error(
            "Tabel public.master_catalog belum dibuat di Supabase. Jalankan ulang database/supabase-schema.sql di SQL Editor Supabase."
          );
        }
        throw err;
      })
    );
  }

  await Promise.all(tasks);
}

async function loadAllFromSupabase(): Promise<CertTrackDatabase | null> {
  const [staff_profiles, companies] = await Promise.all([
    selectTable<CertTrackDatabase["staff_profiles"][number]>("staff_profiles"),
    selectTable<CertTrackDatabase["companies"][number]>("companies"),
  ]);

  if (staff_profiles.length === 0 && companies.length === 0) {
    return null;
  }

  const [
    portal_users,
    portal_invitations,
    reminder_profiles,
    reminder_templates,
    certificate_types,
    certificates,
    certificate_internal_notes,
    certificate_documents,
    reminders,
    followups,
    followup_logs,
    submissions,
    orders,
    order_status_history,
    notifications,
    rawAuditLogs,
    settingsRows,
    devCfgRows,
    seqRows,
    masterCatalogRows,
  ] = await Promise.all([
    selectTable<CertTrackDatabase["portal_users"][number]>("portal_users"),
    selectTable<CertTrackDatabase["portal_invitations"][number]>("portal_invitations"),
    selectTable<CertTrackDatabase["reminder_profiles"][number]>("reminder_profiles"),
    selectTable<CertTrackDatabase["reminder_templates"][number]>("reminder_templates"),
    selectTable<CertTrackDatabase["certificate_types"][number]>("certificate_types"),
    selectTable<CertTrackDatabase["certificates"][number]>(
      "certificates",
      "select=*&order=created_at.desc"
    ),
    selectTable<CertTrackDatabase["certificate_internal_notes"][number]>(
      "certificate_internal_notes",
      "select=*&order=created_at.desc"
    ),
    selectTable<CertTrackDatabase["certificate_documents"][number]>(
      "certificate_documents",
      "select=*&order=created_at.desc"
    ),
    selectTable<CertTrackDatabase["reminders"][number]>("reminders"),
    selectTable<CertTrackDatabase["followups"][number]>("followups"),
    selectTable<CertTrackDatabase["followup_logs"][number]>(
      "followup_logs",
      "select=*&order=created_at.desc"
    ),
    selectTable<CertTrackDatabase["submissions"][number]>(
      "submissions",
      "select=*&order=created_at.desc"
    ),
    selectTable<CertTrackDatabase["orders"][number]>(
      "orders",
      "select=*&order=created_at.desc"
    ),
    selectTable<CertTrackDatabase["order_status_history"][number]>(
      "order_status_history",
      "select=*&order=id.asc"
    ),
    selectTable<CertTrackDatabase["notifications"][number]>(
      "notifications",
      "select=*&order=created_at.desc"
    ),
    selectTable<RawAuditRow>("audit_logs", "select=*&order=id.desc"),
    selectTable<RawAppSettingsRow>("app_settings", "select=*&id=eq.1"),
    selectTable<RawDevPortalConfigRow>("dev_portal_config", "select=*&id=eq.1"),
    selectTable<RawSeqRow>("app_sequences", "select=*&id=eq.1"),
    selectTable<RawMasterCatalogRow>("master_catalog", "select=*&id=eq.1").catch(
      () => [] as RawMasterCatalogRow[]
    ),
  ]);

  const sRow = settingsRows[0];
  const dRow = devCfgRows[0];
  const qRow = seqRows[0];
  const mcRow = masterCatalogRows[0];

  const db: CertTrackDatabase = {
    staff_profiles,
    companies,
    portal_users,
    portal_invitations,
    reminder_profiles,
    reminder_templates,
    certificate_types,
    certificates,
    certificate_internal_notes,
    certificate_documents,
    reminders,
    followups,
    followup_logs,
    submissions,
    orders,
    order_status_history,
    notifications,
    audit_logs: rawAuditLogs.map((r) => ({
      id: Number(r.id),
      actor_id: r.actor_id,
      actor_name: r.actor_name,
      action: r.action,
      entity: r.entity,
      entity_id: r.entity_id,
      before: r.before_json,
      after: r.after_json,
      ip: r.ip ?? "127.0.0.1",
      at: r.at,
    })),
    app_settings: sRow
      ? {
          reminder_send_window: {
            start: sRow.send_start,
            end: sRow.send_end,
            tz: sRow.send_tz,
          },
          portal_base_url: sRow.portal_base_url,
          default_ao_contact: sRow.default_ao_contact,
        }
      : {
          reminder_send_window: {
            start: "07:00",
            end: "17:00",
            tz: "Asia/Pontianak",
          },
          portal_base_url: "https://portal.bkikomersil-ptk.id",
          default_ao_contact: "BKI Komersil Pontianak (0561-734123)",
        },
    master_catalog: mcRow?.catalog_json ?? undefined,
    dev_portal_config: dRow
      ? {
          enabled: Boolean(dRow.enabled),
          mode: dRow.mode,
          portal_base_url: dRow.portal_base_url,
          portal_webhook_url: dRow.portal_webhook_url,
          shared_sync_secret: dRow.shared_sync_secret,
          cors_allowed_origins: dRow.cors_allowed_origins ?? [],
          supabase_url: dRow.supabase_url ?? "",
          supabase_anon_key: dRow.supabase_anon_key ?? "",
          supabase_service_role_key: dRow.supabase_service_role_key ?? "",
          realtime_channel: dRow.realtime_channel || "bki_portal_realtime",
          sync_entities: (dRow.sync_entities ?? []) as PortalSyncEntity[],
          heartbeat_interval_ms: Number(dRow.heartbeat_interval_ms || 15000),
          retry_max_attempts: Number(dRow.retry_max_attempts || 3),
          updated_at: dRow.updated_at,
          updated_by: dRow.updated_by,
        }
      : undefined,
    sequences: qRow
      ? {
          submission: Number(qRow.submission || 1),
          order: Number(qRow.ord || 1),
          audit: Number(qRow.audit || 1),
          order_history: Number(qRow.order_history || 1),
        }
      : {
          submission: 1,
          order: 1,
          audit: 1,
          order_history: 1,
        },
  };

  ensureDevPortalConfig(db);
  ensureMasterCatalog(db);
  return db;
}

export async function readSupabaseDb(): Promise<CertTrackDatabase> {
  const existing = await loadAllFromSupabase();
  if (existing) return existing;

  const seeded = createSeedDatabase();
  await seedEntireSupabase(seeded);
  return seeded;
}

export async function mutateSupabaseDb<T>(
  mutator: (db: CertTrackDatabase) => Promise<T> | T
): Promise<{ result: T; db: CertTrackDatabase }> {
  const beforeDb = await readSupabaseDb();
  const db: CertTrackDatabase = JSON.parse(JSON.stringify(beforeDb));
  const result = await mutator(db);

  const beforeMasterStr = JSON.stringify(ensureMasterCatalog(beforeDb));
  const afterMasterStr = JSON.stringify(ensureMasterCatalog(db));
  const masterChanged = beforeMasterStr !== afterMasterStr;

  // Phase 1: Tabel induk/master lebih dulu agar FK tabel anak selalu terpenuhi
  await Promise.all([
    syncTableDiff("staff_profiles", beforeDb.staff_profiles, db.staff_profiles, rowMappers.staff_profiles, (r) => r.id),
    syncTableDiff("companies", beforeDb.companies, db.companies, rowMappers.companies, (r) => r.id),
    syncTableDiff("portal_users", beforeDb.portal_users, db.portal_users, rowMappers.portal_users, (r) => r.id),
    syncTableDiff("portal_invitations", beforeDb.portal_invitations, db.portal_invitations, rowMappers.portal_invitations, (r) => r.id),
    syncTableDiff("reminder_profiles", beforeDb.reminder_profiles, db.reminder_profiles, rowMappers.reminder_profiles, (r) => r.id),
    syncTableDiff("reminder_templates", beforeDb.reminder_templates, db.reminder_templates, rowMappers.reminder_templates, (r) => r.id),
    syncTableDiff("certificate_types", beforeDb.certificate_types, db.certificate_types, rowMappers.certificate_types, (r) => r.id),
    syncSupabaseSingletons(db, masterChanged),
  ]);

  // Phase 2: Entitas transaksional utama (certificates, submissions, orders)
  await Promise.all([
    syncTableDiff("certificates", beforeDb.certificates, db.certificates, rowMappers.certificates, (r) => r.id),
    syncTableDiff("submissions", beforeDb.submissions, db.submissions, rowMappers.submissions, (r) => r.id),
    syncTableDiff("orders", beforeDb.orders, db.orders, rowMappers.orders, (r) => r.id),
  ]);

  // Phase 3: Tabel relasi anak & log
  await Promise.all([
    syncTableDiff("certificate_internal_notes", beforeDb.certificate_internal_notes, db.certificate_internal_notes, rowMappers.certificate_internal_notes, (r) => r.id),
    syncTableDiff("certificate_documents", beforeDb.certificate_documents, db.certificate_documents, rowMappers.certificate_documents, (r) => r.id),
    syncTableDiff("reminders", beforeDb.reminders, db.reminders, rowMappers.reminders, (r) => r.id),
    syncTableDiff("followups", beforeDb.followups, db.followups, rowMappers.followups, (r) => r.id),
    syncTableDiff("followup_logs", beforeDb.followup_logs, db.followup_logs, rowMappers.followup_logs, (r) => r.id),
    syncTableDiff("order_status_history", beforeDb.order_status_history, db.order_status_history, rowMappers.order_status_history, (r) => r.id),
    syncTableDiff("notifications", beforeDb.notifications, db.notifications, rowMappers.notifications, (r) => r.id),
    syncTableDiff("audit_logs", beforeDb.audit_logs, db.audit_logs, rowMappers.audit_logs, (r) => r.id),
  ]);

  return { result, db };
}

export { rowMappers as supabaseRowMappers };
