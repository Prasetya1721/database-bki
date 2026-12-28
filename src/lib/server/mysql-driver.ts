import fs from "node:fs/promises";
import path from "node:path";
import mysql, { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import {
  CertTrackDatabase,
  MasterCatalog,
  PortalAccessScope,
  PortalRole,
  StaffRole,
  UserStatus,
} from "../types";
import { ensureMasterCatalog } from "../master-catalog-defaults";
import { ensureDevPortalConfig } from "./portal-bridge";
import { createSeedDatabase } from "./seed";

const globalForMysql = globalThis as unknown as {
  __certtrackMysqlPool?: Pool;
  __certtrackMysqlSchemaReady?: Promise<void>;
};

export function isMysqlConfigured(): boolean {
  if (process.env.USE_LOCAL_JSON_DB === "true") return false;
  if (process.env.MYSQL_HOST && process.env.MYSQL_DATABASE && process.env.MYSQL_USER) {
    return true;
  }
  const url = process.env.DATABASE_URL || process.env.MYSQL_URL || "";
  return url.startsWith("mysql://") || url.startsWith("mysql2://");
}

function getPool(): Pool {
  if (globalForMysql.__certtrackMysqlPool) {
    return globalForMysql.__certtrackMysqlPool;
  }

  const dbUrl = process.env.DATABASE_URL || process.env.MYSQL_URL;
  const enableSsl =
    process.env.MYSQL_SSL === "true" ||
    (process.env.MYSQL_HOST &&
      process.env.MYSQL_HOST !== "localhost" &&
      process.env.MYSQL_HOST !== "127.0.0.1" &&
      process.env.MYSQL_SSL !== "false");

  const pool = dbUrl
    ? mysql.createPool(dbUrl)
    : mysql.createPool({
        host: process.env.MYSQL_HOST,
        port: Number(process.env.MYSQL_PORT || "3306"),
        database: process.env.MYSQL_DATABASE,
        user: process.env.MYSQL_USER,
        password: process.env.MYSQL_PASSWORD ?? "",
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        charset: "utf8mb4",
        ...(enableSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      });

  globalForMysql.__certtrackMysqlPool = pool;
  return pool;
}

function parseJson<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function toBool(v: unknown): boolean {
  return v === true || v === 1 || v === "1";
}

function toInt(v: boolean | undefined): number {
  return v ? 1 : 0;
}

async function ensureSchemaReady(pool: Pool): Promise<void> {
  if (!globalForMysql.__certtrackMysqlSchemaReady) {
    globalForMysql.__certtrackMysqlSchemaReady = (async () => {
      const schemaPath = path.join(
        process.cwd(),
        "database",
        "mysql-hostinger-schema.sql"
      );
      const raw = await fs.readFile(schemaPath, "utf8");
      const statements = raw
        .split(/;\s*\r?\n/)
        .map((s) =>
          s
            .split(/\r?\n/)
            .filter((line) => !line.trim().startsWith("--"))
            .join("\n")
            .trim()
        )
        .filter(Boolean);

      for (const stmt of statements) {
        await pool.query(stmt);
      }
      await pool
        .query("ALTER TABLE certificates ADD COLUMN inspector_name VARCHAR(200) NULL AFTER register_no")
        .catch(() => {});
    })();
  }
  return globalForMysql.__certtrackMysqlSchemaReady;
}

interface TableSpec<Row extends Record<string, unknown>> {
  table: string;
  idCol: string;
  columns: readonly string[];
  toValues: (row: Row) => unknown[];
}

const TABLE_SPECS = {
  staff_profiles: {
    table: "staff_profiles",
    idCol: "id",
    columns: [
      "id",
      "full_name",
      "email",
      "phone",
      "role",
      "status",
      "mfa_enabled",
      "mfa_secret",
      "mfa_enrolled_at",
      "mfa_backup_hashes",
      "password_hash",
      "created_at",
      "updated_at",
      "version",
    ],
    toValues: (r: CertTrackDatabase["staff_profiles"][number]) => [
      r.id,
      r.full_name,
      r.email,
      r.phone ?? null,
      r.role,
      r.status,
      toInt(r.mfa_enabled),
      r.mfa_secret ?? null,
      r.mfa_enrolled_at ?? null,
      r.mfa_backup_hashes ? JSON.stringify(r.mfa_backup_hashes) : null,
      r.password_hash ?? null,
      r.created_at,
      r.updated_at,
      r.version,
    ],
  },
  companies: {
    table: "companies",
    idCol: "id",
    columns: [
      "id",
      "code",
      "name",
      "parent_company_id",
      "npwp",
      "address",
      "city",
      "province",
      "industry",
      "pic_name",
      "pic_title",
      "pic_email",
      "pic_whatsapp",
      "backup_pic_name",
      "backup_pic_email",
      "backup_pic_whatsapp",
      "extra_reminder_emails",
      "reminder_channels",
      "account_officer_id",
      "status",
      "created_at",
      "updated_at",
      "created_by",
      "updated_by",
      "version",
      "deleted_at",
    ],
    toValues: (r: CertTrackDatabase["companies"][number]) => [
      r.id,
      r.code ?? null,
      r.name,
      r.parent_company_id ?? null,
      r.npwp ?? null,
      r.address ?? null,
      r.city ?? null,
      r.province ?? null,
      r.industry ?? null,
      r.pic_name ?? null,
      r.pic_title ?? null,
      r.pic_email ?? null,
      r.pic_whatsapp ?? null,
      r.backup_pic_name ?? null,
      r.backup_pic_email ?? null,
      r.backup_pic_whatsapp ?? null,
      JSON.stringify(r.extra_reminder_emails ?? []),
      JSON.stringify(r.reminder_channels ?? ["EMAIL", "INAPP"]),
      r.account_officer_id ?? null,
      r.status,
      r.created_at,
      r.updated_at,
      r.created_by ?? null,
      r.updated_by ?? null,
      r.version,
      r.deleted_at ?? null,
    ],
  },
  portal_users: {
    table: "portal_users",
    idCol: "id",
    columns: [
      "id",
      "company_id",
      "parent_company_id",
      "access_scope",
      "controlled_by_parent",
      "full_name",
      "email",
      "phone",
      "role",
      "status",
      "mfa_enabled",
      "mfa_secret",
      "mfa_enrolled_at",
      "mfa_backup_hashes",
      "password_hash",
      "last_login_at",
      "created_at",
      "updated_at",
      "version",
    ],
    toValues: (r: CertTrackDatabase["portal_users"][number]) => [
      r.id,
      r.company_id,
      r.parent_company_id ?? null,
      r.access_scope ?? null,
      toInt(r.controlled_by_parent),
      r.full_name,
      r.email,
      r.phone ?? null,
      r.role,
      r.status,
      toInt(r.mfa_enabled),
      r.mfa_secret ?? null,
      r.mfa_enrolled_at ?? null,
      r.mfa_backup_hashes ? JSON.stringify(r.mfa_backup_hashes) : null,
      r.password_hash ?? null,
      r.last_login_at ?? null,
      r.created_at,
      r.updated_at,
      r.version,
    ],
  },
  portal_invitations: {
    table: "portal_invitations",
    idCol: "id",
    columns: [
      "id",
      "company_id",
      "email",
      "role",
      "token_preview",
      "expires_at",
      "accepted_at",
      "invited_by",
      "created_at",
    ],
    toValues: (r: CertTrackDatabase["portal_invitations"][number]) => [
      r.id,
      r.company_id,
      r.email,
      r.role,
      r.token_preview,
      r.expires_at,
      r.accepted_at ?? null,
      r.invited_by ?? null,
      r.created_at,
    ],
  },
  reminder_profiles: {
    table: "reminder_profiles",
    idCol: "id",
    columns: [
      "id",
      "name",
      "offsets_days",
      "channels",
      "is_active",
      "created_at",
      "updated_at",
      "version",
    ],
    toValues: (r: CertTrackDatabase["reminder_profiles"][number]) => [
      r.id,
      r.name,
      JSON.stringify(r.offsets_days ?? []),
      JSON.stringify(r.channels ?? []),
      toInt(r.is_active),
      r.created_at,
      r.updated_at,
      r.version,
    ],
  },
  reminder_templates: {
    table: "reminder_templates",
    idCol: "id",
    columns: [
      "id",
      "profile_id",
      "channel",
      "phase",
      "language",
      "subject",
      "body",
      "is_active",
      "created_at",
      "updated_at",
      "version",
    ],
    toValues: (r: CertTrackDatabase["reminder_templates"][number]) => [
      r.id,
      r.profile_id ?? null,
      r.channel,
      r.phase,
      r.language,
      r.subject ?? null,
      r.body,
      toInt(r.is_active),
      r.created_at,
      r.updated_at,
      r.version,
    ],
  },
  certificate_types: {
    table: "certificate_types",
    idCol: "id",
    columns: [
      "id",
      "code",
      "name",
      "category",
      "description",
      "default_validity_months",
      "has_periodic_inspection",
      "inspection_interval_months",
      "expiring_threshold_days",
      "required_documents",
      "reminder_profile_id",
      "is_active",
      "created_at",
      "updated_at",
      "version",
    ],
    toValues: (r: CertTrackDatabase["certificate_types"][number]) => [
      r.id,
      r.code,
      r.name,
      r.category ?? null,
      r.description ?? null,
      r.default_validity_months ?? null,
      toInt(r.has_periodic_inspection),
      r.inspection_interval_months ?? null,
      r.expiring_threshold_days,
      JSON.stringify(r.required_documents ?? []),
      r.reminder_profile_id ?? null,
      toInt(r.is_active),
      r.created_at,
      r.updated_at,
      r.version,
    ],
  },
  certificates: {
    table: "certificates",
    idCol: "id",
    columns: [
      "id",
      "company_id",
      "certificate_type_id",
      "register_no",
      "inspector_name",
      "certificate_number",
      "object_description",
      "keterangan",
      "location",
      "issue_date",
      "valid_until",
      "next_inspection_date",
      "status",
      "renewed_from_id",
      "superseded_by_id",
      "renewal_in_progress",
      "revoked_at",
      "revoked_reason",
      "account_officer_id",
      "reminder_paused_until",
      "pause_reason",
      "source",
      "created_at",
      "updated_at",
      "created_by",
      "updated_by",
      "version",
      "deleted_at",
    ],
    toValues: (r: CertTrackDatabase["certificates"][number]) => [
      r.id,
      r.company_id,
      r.certificate_type_id,
      r.register_no ?? null,
      r.inspector_name ?? null,
      r.certificate_number,
      r.object_description ?? null,
      r.keterangan ?? null,
      r.location ?? null,
      r.issue_date,
      r.valid_until,
      r.next_inspection_date ?? null,
      r.status,
      r.renewed_from_id ?? null,
      r.superseded_by_id ?? null,
      toInt(r.renewal_in_progress),
      r.revoked_at ?? null,
      r.revoked_reason ?? null,
      r.account_officer_id ?? null,
      r.reminder_paused_until ?? null,
      r.pause_reason ?? null,
      r.source,
      r.created_at,
      r.updated_at,
      r.created_by ?? null,
      r.updated_by ?? null,
      r.version,
      r.deleted_at ?? null,
    ],
  },
  certificate_internal_notes: {
    table: "certificate_internal_notes",
    idCol: "id",
    columns: ["id", "certificate_id", "note", "created_by", "created_at"],
    toValues: (r: CertTrackDatabase["certificate_internal_notes"][number]) => [
      r.id,
      r.certificate_id,
      r.note,
      r.created_by ?? null,
      r.created_at,
    ],
  },
  certificate_documents: {
    table: "certificate_documents",
    idCol: "id",
    columns: [
      "id",
      "company_id",
      "certificate_id",
      "submission_id",
      "order_id",
      "category",
      "file_path",
      "file_name",
      "mime",
      "size_bytes",
      "version_no",
      "replaces_id",
      "visible_in_portal",
      "uploaded_by",
      "uploaded_side",
      "created_at",
      "deleted_at",
    ],
    toValues: (r: CertTrackDatabase["certificate_documents"][number]) => [
      r.id,
      r.company_id,
      r.certificate_id ?? null,
      r.submission_id ?? null,
      r.order_id ?? null,
      r.category,
      r.file_path,
      r.file_name,
      r.mime,
      r.size_bytes,
      r.version_no,
      r.replaces_id ?? null,
      toInt(r.visible_in_portal),
      r.uploaded_by ?? null,
      r.uploaded_side,
      r.created_at,
      r.deleted_at ?? null,
    ],
  },
  reminders: {
    table: "reminders",
    idCol: "id",
    columns: [
      "id",
      "certificate_id",
      "company_id",
      "profile_id",
      "offset_days",
      "channel",
      "scheduled_at",
      "sent_at",
      "read_at",
      "status",
      "attempts",
      "last_error",
      "recipient",
      "subject",
      "rendered_body",
      "provider_msg_id",
      "is_manual",
      "created_by",
      "created_at",
      "updated_at",
    ],
    toValues: (r: CertTrackDatabase["reminders"][number]) => [
      r.id,
      r.certificate_id,
      r.company_id,
      r.profile_id ?? null,
      r.offset_days ?? null,
      r.channel,
      r.scheduled_at,
      r.sent_at ?? null,
      r.read_at ?? null,
      r.status,
      r.attempts,
      r.last_error ?? null,
      r.recipient ?? null,
      r.subject ?? null,
      r.rendered_body ?? null,
      r.provider_msg_id ?? null,
      toInt(r.is_manual),
      r.created_by ?? null,
      r.created_at,
      r.updated_at,
    ],
  },
  followups: {
    table: "followups",
    idCol: "id",
    columns: [
      "id",
      "certificate_id",
      "company_id",
      "stage",
      "owner_id",
      "next_action_at",
      "created_at",
      "updated_at",
      "version",
    ],
    toValues: (r: CertTrackDatabase["followups"][number]) => [
      r.id,
      r.certificate_id,
      r.company_id,
      r.stage,
      r.owner_id ?? null,
      r.next_action_at ?? null,
      r.created_at,
      r.updated_at,
      r.version,
    ],
  },
  followup_logs: {
    table: "followup_logs",
    idCol: "id",
    columns: ["id", "followup_id", "note", "created_by", "created_at"],
    toValues: (r: CertTrackDatabase["followup_logs"][number]) => [
      r.id,
      r.followup_id,
      r.note,
      r.created_by ?? null,
      r.created_at,
    ],
  },
  submissions: {
    table: "submissions",
    idCol: "id",
    columns: [
      "id",
      "number",
      "company_id",
      "certificate_type_id",
      "type",
      "renewal_of_certificate_id",
      "status",
      "object_description",
      "location",
      "preferred_date",
      "field_contact_name",
      "field_contact_phone",
      "form_data",
      "po_number",
      "po_date",
      "po_notes",
      "review_note",
      "submitted_at",
      "submitted_by_name",
      "reviewed_at",
      "reviewed_by",
      "created_at",
      "updated_at",
      "version",
    ],
    toValues: (r: CertTrackDatabase["submissions"][number]) => [
      r.id,
      r.number,
      r.company_id,
      r.certificate_type_id,
      r.type,
      r.renewal_of_certificate_id ?? null,
      r.status,
      r.object_description ?? null,
      r.location ?? null,
      r.preferred_date ?? null,
      r.field_contact_name ?? null,
      r.field_contact_phone ?? null,
      JSON.stringify(r.form_data ?? {}),
      r.po_number ?? null,
      r.po_date ?? null,
      r.po_notes ?? null,
      r.review_note ?? null,
      r.submitted_at ?? null,
      r.submitted_by_name ?? null,
      r.reviewed_at ?? null,
      r.reviewed_by ?? null,
      r.created_at,
      r.updated_at,
      r.version,
    ],
  },
  orders: {
    table: "orders",
    idCol: "id",
    columns: [
      "id",
      "number",
      "submission_id",
      "company_id",
      "certificate_type_id",
      "status",
      "po_status",
      "po_number",
      "po_date",
      "po_amount",
      "po_verified_at",
      "po_verified_by",
      "po_notes",
      "assigned_surveyor_id",
      "account_officer_id",
      "scheduled_at",
      "resulting_certificate_id",
      "completed_at",
      "created_at",
      "updated_at",
      "version",
    ],
    toValues: (r: CertTrackDatabase["orders"][number]) => [
      r.id,
      r.number,
      r.submission_id,
      r.company_id,
      r.certificate_type_id,
      r.status,
      r.po_status ?? null,
      r.po_number ?? null,
      r.po_date ?? null,
      r.po_amount ?? null,
      r.po_verified_at ?? null,
      r.po_verified_by ?? null,
      r.po_notes ?? null,
      r.assigned_surveyor_id ?? null,
      r.account_officer_id ?? null,
      r.scheduled_at ?? null,
      r.resulting_certificate_id ?? null,
      r.completed_at ?? null,
      r.created_at,
      r.updated_at,
      r.version,
    ],
  },
  order_status_history: {
    table: "order_status_history",
    idCol: "id",
    columns: [
      "id",
      "order_id",
      "from_status",
      "to_status",
      "note",
      "visible_in_portal",
      "changed_by",
      "changed_at",
    ],
    toValues: (r: CertTrackDatabase["order_status_history"][number]) => [
      r.id,
      r.order_id,
      r.from_status ?? null,
      r.to_status,
      r.note ?? null,
      toInt(r.visible_in_portal),
      r.changed_by ?? null,
      r.changed_at,
    ],
  },
  notifications: {
    table: "notifications",
    idCol: "id",
    columns: [
      "id",
      "audience",
      "company_id",
      "user_id",
      "type",
      "title",
      "body",
      "link",
      "entity",
      "entity_id",
      "created_at",
      "read_at",
    ],
    toValues: (r: CertTrackDatabase["notifications"][number]) => [
      r.id,
      r.audience,
      r.company_id ?? null,
      r.user_id,
      r.type,
      r.title,
      r.body,
      r.link,
      r.entity ?? null,
      r.entity_id ?? null,
      r.created_at,
      r.read_at ?? null,
    ],
  },
  audit_logs: {
    table: "audit_logs",
    idCol: "id",
    columns: [
      "id",
      "actor_id",
      "actor_name",
      "action",
      "entity",
      "entity_id",
      "before_json",
      "after_json",
      "ip",
      "at",
    ],
    toValues: (r: CertTrackDatabase["audit_logs"][number]) => [
      r.id,
      r.actor_id ?? null,
      r.actor_name,
      r.action,
      r.entity,
      r.entity_id ?? null,
      r.before ? JSON.stringify(r.before) : null,
      r.after ? JSON.stringify(r.after) : null,
      r.ip ?? null,
      r.at,
    ],
  },
} as const;

async function upsertRow(
  conn: PoolConnection | Pool,
  table: string,
  idCol: string,
  columns: readonly string[],
  values: unknown[]
) {
  const colList = columns.join(", ");
  const placeholders = columns.map(() => "?").join(", ");
  const updates = columns
    .filter((c) => c !== idCol)
    .map((c) => `${c} = VALUES(${c})`)
    .join(", ");
  await conn.query(
    `INSERT INTO ${table} (${colList}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${updates}`,
    values
  );
}

async function syncTableRows<Row>(
  conn: PoolConnection,
  spec: {
    table: string;
    idCol: string;
    columns: readonly string[];
    toValues: (r: Row) => unknown[];
  },
  beforeRows: Row[],
  afterRows: Row[],
  getId: (r: Row) => string | number
) {
  const beforeMap = new Map<string, string>();
  for (const r of beforeRows) {
    beforeMap.set(String(getId(r)), JSON.stringify(spec.toValues(r)));
  }

  const afterIds = new Set<string>();
  for (const r of afterRows) {
    const id = String(getId(r));
    afterIds.add(id);
    const vals = spec.toValues(r);
    const serialized = JSON.stringify(vals);
    if (beforeMap.get(id) !== serialized) {
      await upsertRow(conn, spec.table, spec.idCol, spec.columns, vals);
    }
  }

  const toDelete = beforeRows
    .map((r) => getId(r))
    .filter((id) => !afterIds.has(String(id)));
  if (toDelete.length > 0) {
    await conn.query(`DELETE FROM ${spec.table} WHERE ${spec.idCol} IN (?)`, [
      toDelete,
    ]);
  }
}

async function insertEntireSeed(conn: PoolConnection, db: CertTrackDatabase) {
  ensureDevPortalConfig(db);
  await syncTableRows(conn, TABLE_SPECS.staff_profiles, [], db.staff_profiles, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.companies, [], db.companies, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.portal_users, [], db.portal_users, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.portal_invitations, [], db.portal_invitations, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.reminder_profiles, [], db.reminder_profiles, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.reminder_templates, [], db.reminder_templates, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.certificate_types, [], db.certificate_types, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.certificates, [], db.certificates, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.certificate_internal_notes, [], db.certificate_internal_notes, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.certificate_documents, [], db.certificate_documents, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.reminders, [], db.reminders, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.followups, [], db.followups, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.followup_logs, [], db.followup_logs, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.submissions, [], db.submissions, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.orders, [], db.orders, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.order_status_history, [], db.order_status_history, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.notifications, [], db.notifications, (r) => r.id);
  await syncTableRows(conn, TABLE_SPECS.audit_logs, [], db.audit_logs, (r) => r.id);
  await syncSingletons(conn, db);
}

async function syncSingletons(conn: PoolConnection, db: CertTrackDatabase) {
  await upsertRow(
    conn,
    "app_settings",
    "id",
    ["id", "send_start", "send_end", "send_tz", "portal_base_url", "default_ao_contact"],
    [
      1,
      db.app_settings.reminder_send_window.start,
      db.app_settings.reminder_send_window.end,
      db.app_settings.reminder_send_window.tz,
      db.app_settings.portal_base_url,
      db.app_settings.default_ao_contact,
    ]
  );

  const cfg = ensureDevPortalConfig(db);
  await upsertRow(
    conn,
    "dev_portal_config",
    "id",
    [
      "id",
      "enabled",
      "mode",
      "portal_base_url",
      "portal_webhook_url",
      "shared_sync_secret",
      "cors_allowed_origins",
      "supabase_url",
      "supabase_anon_key",
      "supabase_service_role_key",
      "realtime_channel",
      "sync_entities",
      "heartbeat_interval_ms",
      "retry_max_attempts",
      "updated_at",
      "updated_by",
    ],
    [
      1,
      toInt(cfg.enabled),
      cfg.mode,
      cfg.portal_base_url,
      cfg.portal_webhook_url,
      cfg.shared_sync_secret,
      JSON.stringify(cfg.cors_allowed_origins ?? []),
      cfg.supabase_url,
      cfg.supabase_anon_key,
      cfg.supabase_service_role_key,
      cfg.realtime_channel,
      JSON.stringify(cfg.sync_entities ?? []),
      cfg.heartbeat_interval_ms,
      cfg.retry_max_attempts,
      cfg.updated_at,
      cfg.updated_by ?? null,
    ]
  );

  await upsertRow(
    conn,
    "app_sequences",
    "id",
    ["id", "submission", "ord", "audit", "order_history"],
    [
      1,
      db.sequences.submission,
      db.sequences.order,
      db.sequences.audit,
      db.sequences.order_history,
    ]
  );

  const mc = ensureMasterCatalog(db);
  await upsertRow(
    conn,
    "master_catalog",
    "id",
    ["id", "catalog_json", "updated_at"],
    [1, JSON.stringify(mc), mc.updated_at]
  );
}

async function loadAllFromMysql(
  queryable: Pool | PoolConnection
): Promise<CertTrackDatabase | null> {
  const [staffRows] = await queryable.query<RowDataPacket[]>(
    "SELECT * FROM staff_profiles"
  );
  const [companyRows] = await queryable.query<RowDataPacket[]>(
    "SELECT * FROM companies"
  );
  if (staffRows.length === 0 && companyRows.length === 0) {
    return null;
  }

  const [
    [portalUserRows],
    [portalInvRows],
    [profileRows],
    [templateRows],
    [typeRows],
    [certRows],
    [noteRows],
    [docRows],
    [remRows],
    [fuRows],
    [fuLogRows],
    [subRows],
    [ordRows],
    [ordHistRows],
    [notifRows],
    [auditRows],
    [settingsRows],
    [devCfgRows],
    [seqRows],
    [masterRows],
  ] = await Promise.all([
    queryable.query<RowDataPacket[]>("SELECT * FROM portal_users"),
    queryable.query<RowDataPacket[]>("SELECT * FROM portal_invitations"),
    queryable.query<RowDataPacket[]>("SELECT * FROM reminder_profiles"),
    queryable.query<RowDataPacket[]>("SELECT * FROM reminder_templates"),
    queryable.query<RowDataPacket[]>("SELECT * FROM certificate_types"),
    queryable.query<RowDataPacket[]>("SELECT * FROM certificates ORDER BY created_at DESC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM certificate_internal_notes ORDER BY created_at DESC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM certificate_documents ORDER BY created_at DESC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM reminders"),
    queryable.query<RowDataPacket[]>("SELECT * FROM followups"),
    queryable.query<RowDataPacket[]>("SELECT * FROM followup_logs ORDER BY created_at DESC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM submissions ORDER BY created_at DESC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM orders ORDER BY created_at DESC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM order_status_history ORDER BY id ASC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM notifications ORDER BY created_at DESC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM audit_logs ORDER BY id DESC"),
    queryable.query<RowDataPacket[]>("SELECT * FROM app_settings WHERE id = 1"),
    queryable.query<RowDataPacket[]>("SELECT * FROM dev_portal_config WHERE id = 1"),
    queryable.query<RowDataPacket[]>("SELECT * FROM app_sequences WHERE id = 1"),
    queryable.query<RowDataPacket[]>("SELECT * FROM master_catalog WHERE id = 1").catch(() => [[]] as unknown as [RowDataPacket[]]),
  ]);

  const sRow = settingsRows[0];
  const dRow = devCfgRows[0];
  const qRow = seqRows[0];
  const mRow = masterRows[0];

  const db: CertTrackDatabase = {
    staff_profiles: staffRows.map((r) => ({
      id: r.id,
      full_name: r.full_name,
      email: r.email,
      phone: r.phone ?? null,
      role: r.role as StaffRole,
      status: r.status as UserStatus,
      mfa_enabled: toBool(r.mfa_enabled),
      mfa_secret: r.mfa_secret ?? null,
      mfa_enrolled_at: r.mfa_enrolled_at ?? null,
      mfa_backup_hashes: parseJson<string[] | undefined>(r.mfa_backup_hashes, undefined),
      password_hash: r.password_hash ?? undefined,
      created_at: r.created_at,
      updated_at: r.updated_at,
      version: Number(r.version || 1),
    })),
    companies: companyRows.map((r) => ({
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
      extra_reminder_emails: parseJson<string[]>(r.extra_reminder_emails, []),
      reminder_channels: parseJson(r.reminder_channels, ["EMAIL", "INAPP"]),
      account_officer_id: r.account_officer_id ?? null,
      status: r.status === "nonaktif" ? "nonaktif" : "aktif",
      created_at: r.created_at,
      updated_at: r.updated_at,
      created_by: r.created_by ?? null,
      updated_by: r.updated_by ?? null,
      version: Number(r.version || 1),
      deleted_at: r.deleted_at ?? null,
    })),
    portal_users: portalUserRows.map((r) => ({
      id: r.id,
      company_id: r.company_id,
      parent_company_id: r.parent_company_id ?? null,
      access_scope: (r.access_scope as PortalAccessScope) ?? undefined,
      controlled_by_parent: toBool(r.controlled_by_parent),
      full_name: r.full_name,
      email: r.email,
      phone: r.phone ?? null,
      role: r.role as PortalRole,
      status: r.status as UserStatus,
      mfa_enabled: toBool(r.mfa_enabled),
      mfa_secret: r.mfa_secret ?? null,
      mfa_enrolled_at: r.mfa_enrolled_at ?? null,
      mfa_backup_hashes: parseJson<string[] | undefined>(r.mfa_backup_hashes, undefined),
      password_hash: r.password_hash ?? undefined,
      last_login_at: r.last_login_at ?? null,
      created_at: r.created_at,
      updated_at: r.updated_at,
      version: Number(r.version || 1),
    })),
    portal_invitations: portalInvRows.map((r) => ({
      id: r.id,
      company_id: r.company_id,
      email: r.email,
      role: r.role as PortalRole,
      token_preview: r.token_preview,
      expires_at: r.expires_at,
      accepted_at: r.accepted_at ?? null,
      invited_by: r.invited_by ?? null,
      created_at: r.created_at,
    })),
    reminder_profiles: profileRows.map((r) => ({
      id: r.id,
      name: r.name,
      offsets_days: parseJson<number[]>(r.offsets_days, []),
      channels: parseJson(r.channels, ["EMAIL", "INAPP"]),
      is_active: toBool(r.is_active),
      created_at: r.created_at,
      updated_at: r.updated_at,
      version: Number(r.version || 1),
    })),
    reminder_templates: templateRows.map((r) => ({
      id: r.id,
      profile_id: r.profile_id ?? null,
      channel: r.channel,
      phase: r.phase,
      language: r.language || "id",
      subject: r.subject ?? null,
      body: r.body,
      is_active: toBool(r.is_active),
      created_at: r.created_at,
      updated_at: r.updated_at,
      version: Number(r.version || 1),
    })),
    certificate_types: typeRows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      category: r.category ?? null,
      description: r.description ?? null,
      default_validity_months:
        r.default_validity_months !== null
          ? Number(r.default_validity_months)
          : null,
      has_periodic_inspection: toBool(r.has_periodic_inspection),
      inspection_interval_months:
        r.inspection_interval_months !== null
          ? Number(r.inspection_interval_months)
          : null,
      expiring_threshold_days: Number(r.expiring_threshold_days || 90),
      required_documents: parseJson(r.required_documents, []),
      reminder_profile_id: r.reminder_profile_id ?? null,
      is_active: toBool(r.is_active),
      created_at: r.created_at,
      updated_at: r.updated_at,
      version: Number(r.version || 1),
    })),
    certificates: certRows.map((r) => ({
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
      renewal_in_progress: toBool(r.renewal_in_progress),
      revoked_at: r.revoked_at ?? null,
      revoked_reason: r.revoked_reason ?? null,
      account_officer_id: r.account_officer_id ?? null,
      reminder_paused_until: r.reminder_paused_until ?? null,
      pause_reason: r.pause_reason ?? null,
      source: r.source || "manual",
      created_at: r.created_at,
      updated_at: r.updated_at,
      created_by: r.created_by ?? null,
      updated_by: r.updated_by ?? null,
      version: Number(r.version || 1),
      deleted_at: r.deleted_at ?? null,
    })),
    certificate_internal_notes: noteRows.map((r) => ({
      id: r.id,
      certificate_id: r.certificate_id,
      note: r.note,
      created_by: r.created_by ?? null,
      created_at: r.created_at,
    })),
    certificate_documents: docRows.map((r) => ({
      id: r.id,
      company_id: r.company_id,
      certificate_id: r.certificate_id ?? null,
      submission_id: r.submission_id ?? null,
      order_id: r.order_id ?? null,
      category: r.category,
      file_path: r.file_path,
      file_name: r.file_name,
      mime: r.mime,
      size_bytes: Number(r.size_bytes || 0),
      version_no: Number(r.version_no || 1),
      replaces_id: r.replaces_id ?? null,
      visible_in_portal: toBool(r.visible_in_portal),
      uploaded_by: r.uploaded_by ?? null,
      uploaded_side: r.uploaded_side || "STAFF",
      created_at: r.created_at,
      deleted_at: r.deleted_at ?? null,
    })),
    reminders: remRows.map((r) => ({
      id: r.id,
      certificate_id: r.certificate_id,
      company_id: r.company_id,
      profile_id: r.profile_id ?? null,
      offset_days: r.offset_days !== null ? Number(r.offset_days) : null,
      channel: r.channel,
      scheduled_at: r.scheduled_at,
      sent_at: r.sent_at ?? null,
      read_at: r.read_at ?? null,
      status: r.status,
      attempts: Number(r.attempts || 0),
      last_error: r.last_error ?? null,
      recipient: r.recipient ?? null,
      subject: r.subject ?? null,
      rendered_body: r.rendered_body ?? null,
      provider_msg_id: r.provider_msg_id ?? null,
      is_manual: toBool(r.is_manual),
      created_by: r.created_by ?? null,
      created_at: r.created_at,
      updated_at: r.updated_at,
    })),
    followups: fuRows.map((r) => ({
      id: r.id,
      certificate_id: r.certificate_id,
      company_id: r.company_id,
      stage: r.stage,
      owner_id: r.owner_id ?? null,
      next_action_at: r.next_action_at ?? null,
      created_at: r.created_at,
      updated_at: r.updated_at,
      version: Number(r.version || 1),
    })),
    followup_logs: fuLogRows.map((r) => ({
      id: r.id,
      followup_id: r.followup_id,
      note: r.note,
      created_by: r.created_by ?? null,
      created_at: r.created_at,
    })),
    submissions: subRows.map((r) => ({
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
      form_data: parseJson<Record<string, string>>(r.form_data, {}),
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
      version: Number(r.version || 1),
    })),
    orders: ordRows.map((r) => ({
      id: r.id,
      number: r.number,
      submission_id: r.submission_id,
      company_id: r.company_id,
      certificate_type_id: r.certificate_type_id,
      status: r.status,
      po_status: r.po_status ?? undefined,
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
      version: Number(r.version || 1),
    })),
    order_status_history: ordHistRows.map((r) => ({
      id: Number(r.id),
      order_id: r.order_id,
      from_status: r.from_status ?? null,
      to_status: r.to_status,
      note: r.note ?? null,
      visible_in_portal: toBool(r.visible_in_portal),
      changed_by: r.changed_by ?? null,
      changed_at: r.changed_at,
    })),
    notifications: notifRows.map((r) => ({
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
    })),
    audit_logs: auditRows.map((r) => ({
      id: Number(r.id),
      actor_id: r.actor_id ?? null,
      actor_name: r.actor_name,
      action: r.action,
      entity: r.entity,
      entity_id: r.entity_id ?? null,
      before: parseJson(r.before_json, null),
      after: parseJson(r.after_json, null),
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
    master_catalog: mRow
      ? parseJson<MasterCatalog | undefined>(mRow.catalog_json, undefined)
      : undefined,
    dev_portal_config: dRow
      ? {
          enabled: toBool(dRow.enabled),
          mode: dRow.mode,
          portal_base_url: dRow.portal_base_url,
          portal_webhook_url: dRow.portal_webhook_url,
          shared_sync_secret: dRow.shared_sync_secret,
          cors_allowed_origins: parseJson<string[]>(
            dRow.cors_allowed_origins,
            []
          ),
          supabase_url: dRow.supabase_url ?? "",
          supabase_anon_key: dRow.supabase_anon_key ?? "",
          supabase_service_role_key: dRow.supabase_service_role_key ?? "",
          realtime_channel: dRow.realtime_channel || "bki_portal_realtime",
          sync_entities: parseJson(dRow.sync_entities, []),
          heartbeat_interval_ms: Number(dRow.heartbeat_interval_ms || 15000),
          retry_max_attempts: Number(dRow.retry_max_attempts || 3),
          updated_at: dRow.updated_at,
          updated_by: dRow.updated_by ?? null,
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

export async function readMysqlDb(): Promise<CertTrackDatabase> {
  const pool = getPool();
  await ensureSchemaReady(pool);

  const existing = await loadAllFromMysql(pool);
  if (existing) return existing;

  const conn = await pool.getConnection();
  try {
    await conn.query("SELECT GET_LOCK('certtrack_db_seed', 15)");
    const recheck = await loadAllFromMysql(conn);
    if (recheck) return recheck;
    const seeded = createSeedDatabase();
    await conn.beginTransaction();
    await insertEntireSeed(conn, seeded);
    await conn.commit();
    return seeded;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    await conn.query("DO RELEASE_LOCK('certtrack_db_seed')").catch(() => {});
    conn.release();
  }
}

export async function mutateMysqlDb<T>(
  mutator: (db: CertTrackDatabase) => Promise<T> | T
): Promise<{ result: T; db: CertTrackDatabase }> {
  const pool = getPool();
  await ensureSchemaReady(pool);

  const conn = await pool.getConnection();
  try {
    await conn.query("SELECT GET_LOCK('certtrack_db_mutate', 15)");
    let beforeDb = await loadAllFromMysql(conn);
    if (!beforeDb) {
      beforeDb = createSeedDatabase();
      await conn.beginTransaction();
      await insertEntireSeed(conn, beforeDb);
      await conn.commit();
    }

    const db: CertTrackDatabase = JSON.parse(JSON.stringify(beforeDb));
    const result = await mutator(db);

    await conn.beginTransaction();
    await syncTableRows(conn, TABLE_SPECS.staff_profiles, beforeDb.staff_profiles, db.staff_profiles, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.companies, beforeDb.companies, db.companies, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.portal_users, beforeDb.portal_users, db.portal_users, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.portal_invitations, beforeDb.portal_invitations, db.portal_invitations, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.reminder_profiles, beforeDb.reminder_profiles, db.reminder_profiles, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.reminder_templates, beforeDb.reminder_templates, db.reminder_templates, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.certificate_types, beforeDb.certificate_types, db.certificate_types, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.certificates, beforeDb.certificates, db.certificates, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.certificate_internal_notes, beforeDb.certificate_internal_notes, db.certificate_internal_notes, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.certificate_documents, beforeDb.certificate_documents, db.certificate_documents, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.reminders, beforeDb.reminders, db.reminders, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.followups, beforeDb.followups, db.followups, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.followup_logs, beforeDb.followup_logs, db.followup_logs, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.submissions, beforeDb.submissions, db.submissions, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.orders, beforeDb.orders, db.orders, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.order_status_history, beforeDb.order_status_history, db.order_status_history, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.notifications, beforeDb.notifications, db.notifications, (r) => r.id);
    await syncTableRows(conn, TABLE_SPECS.audit_logs, beforeDb.audit_logs, db.audit_logs, (r) => r.id);
    await syncSingletons(conn, db);
    await conn.commit();

    return { result, db };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    await conn.query("DO RELEASE_LOCK('certtrack_db_mutate')").catch(() => {});
    conn.release();
  }
}

export { TABLE_SPECS };
