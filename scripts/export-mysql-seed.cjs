/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

// Hook CJS sederhana agar file src/lib/server/*.ts dapat di-require langsung oleh Node
const origLoad = Module._extensions[".ts"];
Module._extensions[".ts"] = function (mod, filename) {
  const src = fs.readFileSync(filename, "utf8");
  const out = ts.transpileModule(src, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      skipLibCheck: true,
    },
  });
  return mod._compile(out.outputText, filename);
};

// Izinkan import alias '@/...' -> './src/...'
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    request = path.join(process.cwd(), "src", request.slice(2));
  }
  return origResolve.call(this, request, parent, isMain, options);
};

const { ensureMasterCatalog } = require("../src/lib/master-catalog-defaults.ts");
const { ensureDevPortalConfig } = require("../src/lib/server/portal-bridge.ts");
const { createSeedDatabase } = require("../src/lib/server/seed.ts");
const { TABLE_SPECS } = require("../src/lib/server/mysql-driver.ts");

function sqlEscape(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  const str = String(v)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
  return `'${str}'`;
}

function buildInsertStatements(spec, rows) {
  if (!rows || rows.length === 0) return [];
  const cols = spec.columns.join(", ");
  const updates = spec.columns
    .filter((c) => c !== spec.idCol)
    .map((c) => `${c} = VALUES(${c})`)
    .join(", ");

  return rows.map((row) => {
    const vals = spec.toValues(row).map(sqlEscape).join(", ");
    return `INSERT INTO ${spec.table} (${cols}) VALUES (${vals}) ON DUPLICATE KEY UPDATE ${updates};`;
  });
}

const db = createSeedDatabase();

// Pertahankan dev_portal_config lokal yang sudah dikonfigurasi (mis. shared_sync_secret)
const dataDir = path.join(process.cwd(), ".data");
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(path.join(dataDir, "uploads"), { recursive: true });
const jsonPath = path.join(dataDir, "certtrack-db.json");
if (fs.existsSync(jsonPath)) {
  try {
    const existing = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    if (existing && typeof existing === "object" && existing.dev_portal_config) {
      db.dev_portal_config = existing.dev_portal_config;
    }
  } catch {
    // Abaikan jika JSON lama rusak
  }
}

const cfg = ensureDevPortalConfig(db);
const masterCatalog = ensureMasterCatalog(db);

// 1. Tulis .data/certtrack-db.json bersih untuk mode produksi/test minimal
fs.writeFileSync(jsonPath, JSON.stringify(db, null, 2), "utf8");

// 2. Bangun database/mysql-hostinger-seed.sql siap import ke phpMyAdmin / CLI MySQL
const lines = [
  "-- ============================================================================",
  "-- CertTrack BKI Komersil Pontianak — Data Bersih (Super Admin, Dev, & Wilmar Test)",
  `-- Dihasilkan otomatis pada: ${new Date().toISOString()}`,
  "-- Password default seluruh akun Internal BKI & Portal Customer: bki12345",
  "-- ============================================================================",
  "",
  "SET NAMES utf8mb4;",
  "SET FOREIGN_KEY_CHECKS = 0;",
  "",
  "-- Bersihkan sisa data demo sebelum mengisi data bersih (dev_portal_config dipertahankan)",
  "DELETE FROM audit_logs;",
  "DELETE FROM notifications;",
  "DELETE FROM order_status_history;",
  "DELETE FROM orders;",
  "DELETE FROM submissions;",
  "DELETE FROM followup_logs;",
  "DELETE FROM followups;",
  "DELETE FROM reminders;",
  "DELETE FROM certificate_documents;",
  "DELETE FROM certificate_internal_notes;",
  "DELETE FROM certificates;",
  "DELETE FROM portal_invitations;",
  "DELETE FROM portal_users;",
  "DELETE FROM companies;",
  "DELETE FROM staff_profiles;",
  "DELETE FROM certificate_types;",
  "DELETE FROM reminder_templates;",
  "DELETE FROM reminder_profiles;",
  "DELETE FROM app_settings;",
  "DELETE FROM app_sequences;",
  "DELETE FROM master_catalog;",
  "",
  ...buildInsertStatements(TABLE_SPECS.staff_profiles, db.staff_profiles),
  ...buildInsertStatements(TABLE_SPECS.companies, db.companies),
  ...buildInsertStatements(TABLE_SPECS.portal_users, db.portal_users),
  ...buildInsertStatements(TABLE_SPECS.portal_invitations, db.portal_invitations),
  ...buildInsertStatements(TABLE_SPECS.reminder_profiles, db.reminder_profiles),
  ...buildInsertStatements(TABLE_SPECS.reminder_templates, db.reminder_templates),
  ...buildInsertStatements(TABLE_SPECS.certificate_types, db.certificate_types),
  ...buildInsertStatements(TABLE_SPECS.certificates, db.certificates),
  ...buildInsertStatements(
    TABLE_SPECS.certificate_internal_notes,
    db.certificate_internal_notes
  ),
  ...buildInsertStatements(
    TABLE_SPECS.certificate_documents,
    db.certificate_documents
  ),
  ...buildInsertStatements(TABLE_SPECS.reminders, db.reminders),
  ...buildInsertStatements(TABLE_SPECS.followups, db.followups),
  ...buildInsertStatements(TABLE_SPECS.followup_logs, db.followup_logs),
  ...buildInsertStatements(TABLE_SPECS.submissions, db.submissions),
  ...buildInsertStatements(TABLE_SPECS.orders, db.orders),
  ...buildInsertStatements(TABLE_SPECS.order_status_history, db.order_status_history),
  ...buildInsertStatements(TABLE_SPECS.notifications, db.notifications),
  ...buildInsertStatements(TABLE_SPECS.audit_logs, db.audit_logs),
  `INSERT INTO app_settings (id, send_start, send_end, send_tz, portal_base_url, default_ao_contact) VALUES (1, ${sqlEscape(db.app_settings.reminder_send_window.start)}, ${sqlEscape(db.app_settings.reminder_send_window.end)}, ${sqlEscape(db.app_settings.reminder_send_window.tz)}, ${sqlEscape(db.app_settings.portal_base_url)}, ${sqlEscape(db.app_settings.default_ao_contact)}) ON DUPLICATE KEY UPDATE send_start = VALUES(send_start), send_end = VALUES(send_end), send_tz = VALUES(send_tz), portal_base_url = VALUES(portal_base_url), default_ao_contact = VALUES(default_ao_contact);`,
  `INSERT IGNORE INTO dev_portal_config (id, enabled, mode, portal_base_url, portal_webhook_url, shared_sync_secret, cors_allowed_origins, supabase_url, supabase_anon_key, supabase_service_role_key, realtime_channel, sync_entities, heartbeat_interval_ms, retry_max_attempts, updated_at, updated_by) VALUES (1, ${cfg.enabled ? 1 : 0}, ${sqlEscape(cfg.mode)}, ${sqlEscape(cfg.portal_base_url)}, ${sqlEscape(cfg.portal_webhook_url)}, ${sqlEscape(cfg.shared_sync_secret)}, ${sqlEscape(JSON.stringify(cfg.cors_allowed_origins))}, ${sqlEscape(cfg.supabase_url)}, ${sqlEscape(cfg.supabase_anon_key)}, ${sqlEscape(cfg.supabase_service_role_key)}, ${sqlEscape(cfg.realtime_channel)}, ${sqlEscape(JSON.stringify(cfg.sync_entities))}, ${cfg.heartbeat_interval_ms}, ${cfg.retry_max_attempts}, ${sqlEscape(cfg.updated_at)}, ${sqlEscape(cfg.updated_by)});`,
  `INSERT INTO app_sequences (id, submission, ord, audit, order_history) VALUES (1, ${db.sequences.submission}, ${db.sequences.order}, ${db.sequences.audit}, ${db.sequences.order_history}) ON DUPLICATE KEY UPDATE submission = VALUES(submission), ord = VALUES(ord), audit = VALUES(audit), order_history = VALUES(order_history);`,
  `INSERT INTO master_catalog (id, catalog_json, updated_at) VALUES (1, ${sqlEscape(JSON.stringify(masterCatalog))}, ${sqlEscape(masterCatalog.updated_at)}) ON DUPLICATE KEY UPDATE catalog_json = VALUES(catalog_json), updated_at = VALUES(updated_at);`,
  "",
  "SET FOREIGN_KEY_CHECKS = 1;",
  "",
];

const sqlOutPath = path.join(
  process.cwd(),
  "database",
  "mysql-hostinger-seed.sql"
);
fs.writeFileSync(sqlOutPath, lines.join("\n"), "utf8");

// 3. Bangun database/supabase-seed.sql (PostgreSQL syntax) siap jalankan di SQL Editor Supabase
function pgLiteral(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return `'${String(v).replace(/'/g, "''")}'`;
}

function pgJsonLiteral(v) {
  if (v === null || v === undefined) return "NULL";
  const jsonStr = typeof v === "string" ? v : JSON.stringify(v);
  return `${pgLiteral(jsonStr)}::jsonb`;
}

function buildPgInserts(table, idCol, cols, rows, mapObj) {
  if (!rows || rows.length === 0) return [];
  const colList = cols.join(", ");
  const updates = cols
    .filter((c) => c !== idCol)
    .map((c) => `${c} = EXCLUDED.${c}`)
    .join(", ");
  return rows.map((r) => {
    const vals = mapObj(r).join(", ");
    return `INSERT INTO public.${table} (${colList}) VALUES (${vals}) ON CONFLICT (${idCol}) DO UPDATE SET ${updates};`;
  });
}

const pgLines = [
  "-- ============================================================================",
  "-- CertTrack BKI Komersil Pontianak — Data Bersih (Supabase Postgres)",
  `-- Dihasilkan otomatis pada: ${new Date().toISOString()}`,
  "-- Password default seluruh akun Internal BKI & Portal Customer: bki12345",
  "-- ============================================================================",
  "",
  "-- Bersihkan sisa data demo sebelum mengisi data bersih (dev_portal_config dipertahankan)",
  "DELETE FROM public.audit_logs;",
  "DELETE FROM public.notifications;",
  "DELETE FROM public.order_status_history;",
  "DELETE FROM public.orders;",
  "DELETE FROM public.submissions;",
  "DELETE FROM public.followup_logs;",
  "DELETE FROM public.followups;",
  "DELETE FROM public.reminders;",
  "DELETE FROM public.certificate_documents;",
  "DELETE FROM public.certificate_internal_notes;",
  "DELETE FROM public.certificates;",
  "DELETE FROM public.portal_invitations;",
  "DELETE FROM public.portal_users;",
  "DELETE FROM public.companies;",
  "DELETE FROM public.staff_profiles;",
  "DELETE FROM public.certificate_types;",
  "DELETE FROM public.reminder_templates;",
  "DELETE FROM public.reminder_profiles;",
  "DELETE FROM public.app_settings;",
  "DELETE FROM public.app_sequences;",
  "DELETE FROM public.master_catalog;",
  "",
  ...buildPgInserts(
    "staff_profiles",
    "id",
    TABLE_SPECS.staff_profiles.columns,
    db.staff_profiles,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.full_name),
      pgLiteral(r.email),
      pgLiteral(r.phone),
      pgLiteral(r.role),
      pgLiteral(r.status),
      pgLiteral(Boolean(r.mfa_enabled)),
      pgLiteral(r.mfa_secret),
      pgLiteral(r.mfa_enrolled_at),
      pgJsonLiteral(r.mfa_backup_hashes ?? null),
      pgLiteral(r.password_hash),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.version),
    ]
  ),
  ...buildPgInserts(
    "companies",
    "id",
    TABLE_SPECS.companies.columns,
    db.companies,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.code),
      pgLiteral(r.name),
      pgLiteral(r.parent_company_id ?? null),
      pgLiteral(r.npwp),
      pgLiteral(r.address),
      pgLiteral(r.city),
      pgLiteral(r.province),
      pgLiteral(r.industry),
      pgLiteral(r.pic_name),
      pgLiteral(r.pic_title),
      pgLiteral(r.pic_email),
      pgLiteral(r.pic_whatsapp),
      pgLiteral(r.backup_pic_name),
      pgLiteral(r.backup_pic_email),
      pgLiteral(r.backup_pic_whatsapp),
      pgJsonLiteral(r.extra_reminder_emails ?? []),
      pgJsonLiteral(r.reminder_channels ?? ["EMAIL", "INAPP"]),
      pgLiteral(r.account_officer_id),
      pgLiteral(r.status),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.created_by),
      pgLiteral(r.updated_by),
      pgLiteral(r.version),
      pgLiteral(r.deleted_at),
    ]
  ),
  ...buildPgInserts(
    "portal_users",
    "id",
    TABLE_SPECS.portal_users.columns,
    db.portal_users,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.company_id),
      pgLiteral(r.parent_company_id ?? null),
      pgLiteral(r.access_scope ?? null),
      pgLiteral(Boolean(r.controlled_by_parent)),
      pgLiteral(r.full_name),
      pgLiteral(r.email),
      pgLiteral(r.phone),
      pgLiteral(r.role),
      pgLiteral(r.status),
      pgLiteral(Boolean(r.mfa_enabled)),
      pgLiteral(r.mfa_secret ?? null),
      pgLiteral(r.mfa_enrolled_at ?? null),
      pgJsonLiteral(r.mfa_backup_hashes ?? null),
      pgLiteral(r.password_hash ?? null),
      pgLiteral(r.last_login_at),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.version),
    ]
  ),
  ...buildPgInserts(
    "portal_invitations",
    "id",
    TABLE_SPECS.portal_invitations.columns,
    db.portal_invitations,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.company_id),
      pgLiteral(r.email),
      pgLiteral(r.role),
      pgLiteral(r.token_preview),
      pgLiteral(r.expires_at),
      pgLiteral(r.accepted_at),
      pgLiteral(r.invited_by),
      pgLiteral(r.created_at),
    ]
  ),
  ...buildPgInserts(
    "reminder_profiles",
    "id",
    TABLE_SPECS.reminder_profiles.columns,
    db.reminder_profiles,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.name),
      pgJsonLiteral(r.offsets_days ?? []),
      pgJsonLiteral(r.channels ?? []),
      pgLiteral(Boolean(r.is_active)),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.version),
    ]
  ),
  ...buildPgInserts(
    "reminder_templates",
    "id",
    TABLE_SPECS.reminder_templates.columns,
    db.reminder_templates,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.profile_id),
      pgLiteral(r.channel),
      pgLiteral(r.phase),
      pgLiteral(r.language),
      pgLiteral(r.subject),
      pgLiteral(r.body),
      pgLiteral(Boolean(r.is_active)),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.version),
    ]
  ),
  ...buildPgInserts(
    "certificate_types",
    "id",
    TABLE_SPECS.certificate_types.columns,
    db.certificate_types,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.code),
      pgLiteral(r.name),
      pgLiteral(r.category),
      pgLiteral(r.description),
      pgLiteral(r.default_validity_months),
      pgLiteral(Boolean(r.has_periodic_inspection)),
      pgLiteral(r.inspection_interval_months),
      pgLiteral(r.expiring_threshold_days),
      pgJsonLiteral(r.required_documents ?? []),
      pgLiteral(r.reminder_profile_id),
      pgLiteral(Boolean(r.is_active)),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.version),
    ]
  ),
  ...buildPgInserts(
    "certificates",
    "id",
    TABLE_SPECS.certificates.columns,
    db.certificates,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.company_id),
      pgLiteral(r.certificate_type_id),
      pgLiteral(r.register_no ?? null),
      pgLiteral(r.certificate_number),
      pgLiteral(r.object_description),
      pgLiteral(r.keterangan ?? null),
      pgLiteral(r.location),
      pgLiteral(r.issue_date),
      pgLiteral(r.valid_until),
      pgLiteral(r.next_inspection_date),
      pgLiteral(r.status),
      pgLiteral(r.renewed_from_id),
      pgLiteral(r.superseded_by_id),
      pgLiteral(Boolean(r.renewal_in_progress)),
      pgLiteral(r.revoked_at),
      pgLiteral(r.revoked_reason),
      pgLiteral(r.account_officer_id),
      pgLiteral(r.reminder_paused_until),
      pgLiteral(r.pause_reason),
      pgLiteral(r.source),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.created_by),
      pgLiteral(r.updated_by),
      pgLiteral(r.version),
      pgLiteral(r.deleted_at),
    ]
  ),
  ...buildPgInserts(
    "certificate_internal_notes",
    "id",
    TABLE_SPECS.certificate_internal_notes.columns,
    db.certificate_internal_notes,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.certificate_id),
      pgLiteral(r.note),
      pgLiteral(r.created_by),
      pgLiteral(r.created_at),
    ]
  ),
  ...buildPgInserts(
    "certificate_documents",
    "id",
    TABLE_SPECS.certificate_documents.columns,
    db.certificate_documents,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.company_id),
      pgLiteral(r.certificate_id),
      pgLiteral(r.submission_id),
      pgLiteral(r.order_id),
      pgLiteral(r.category),
      pgLiteral(r.file_path),
      pgLiteral(r.file_name),
      pgLiteral(r.mime),
      pgLiteral(r.size_bytes),
      pgLiteral(r.version_no),
      pgLiteral(r.replaces_id),
      pgLiteral(Boolean(r.visible_in_portal)),
      pgLiteral(r.uploaded_by),
      pgLiteral(r.uploaded_side),
      pgLiteral(r.created_at),
      pgLiteral(r.deleted_at),
    ]
  ),
  ...buildPgInserts(
    "reminders",
    "id",
    TABLE_SPECS.reminders.columns,
    db.reminders,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.certificate_id),
      pgLiteral(r.company_id),
      pgLiteral(r.profile_id),
      pgLiteral(r.offset_days),
      pgLiteral(r.channel),
      pgLiteral(r.scheduled_at),
      pgLiteral(r.sent_at),
      pgLiteral(r.read_at),
      pgLiteral(r.status),
      pgLiteral(r.attempts),
      pgLiteral(r.last_error),
      pgLiteral(r.recipient),
      pgLiteral(r.subject),
      pgLiteral(r.rendered_body),
      pgLiteral(r.provider_msg_id),
      pgLiteral(Boolean(r.is_manual)),
      pgLiteral(r.created_by),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
    ]
  ),
  ...buildPgInserts(
    "followups",
    "id",
    TABLE_SPECS.followups.columns,
    db.followups,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.certificate_id),
      pgLiteral(r.company_id),
      pgLiteral(r.stage),
      pgLiteral(r.owner_id),
      pgLiteral(r.next_action_at),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.version),
    ]
  ),
  ...buildPgInserts(
    "followup_logs",
    "id",
    TABLE_SPECS.followup_logs.columns,
    db.followup_logs,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.followup_id),
      pgLiteral(r.note),
      pgLiteral(r.created_by),
      pgLiteral(r.created_at),
    ]
  ),
  ...buildPgInserts(
    "submissions",
    "id",
    TABLE_SPECS.submissions.columns,
    db.submissions,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.number),
      pgLiteral(r.company_id),
      pgLiteral(r.certificate_type_id),
      pgLiteral(r.type),
      pgLiteral(r.renewal_of_certificate_id),
      pgLiteral(r.status),
      pgLiteral(r.object_description),
      pgLiteral(r.location),
      pgLiteral(r.preferred_date),
      pgLiteral(r.field_contact_name),
      pgLiteral(r.field_contact_phone),
      pgJsonLiteral(r.form_data ?? {}),
      pgLiteral(r.po_number ?? null),
      pgLiteral(r.po_date ?? null),
      pgLiteral(r.po_notes ?? null),
      pgLiteral(r.review_note),
      pgLiteral(r.submitted_at),
      pgLiteral(r.submitted_by_name),
      pgLiteral(r.reviewed_at),
      pgLiteral(r.reviewed_by),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.version),
    ]
  ),
  ...buildPgInserts(
    "orders",
    "id",
    TABLE_SPECS.orders.columns,
    db.orders,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.number),
      pgLiteral(r.submission_id),
      pgLiteral(r.company_id),
      pgLiteral(r.certificate_type_id),
      pgLiteral(r.status),
      pgLiteral(r.po_status ?? null),
      pgLiteral(r.po_number ?? null),
      pgLiteral(r.po_date ?? null),
      pgLiteral(r.po_amount ?? null),
      pgLiteral(r.po_verified_at ?? null),
      pgLiteral(r.po_verified_by ?? null),
      pgLiteral(r.po_notes ?? null),
      pgLiteral(r.assigned_surveyor_id),
      pgLiteral(r.account_officer_id),
      pgLiteral(r.scheduled_at),
      pgLiteral(r.resulting_certificate_id),
      pgLiteral(r.completed_at),
      pgLiteral(r.created_at),
      pgLiteral(r.updated_at),
      pgLiteral(r.version),
    ]
  ),
  ...buildPgInserts(
    "order_status_history",
    "id",
    TABLE_SPECS.order_status_history.columns,
    db.order_status_history,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.order_id),
      pgLiteral(r.from_status),
      pgLiteral(r.to_status),
      pgLiteral(r.note),
      pgLiteral(Boolean(r.visible_in_portal)),
      pgLiteral(r.changed_by),
      pgLiteral(r.changed_at),
    ]
  ),
  ...buildPgInserts(
    "notifications",
    "id",
    TABLE_SPECS.notifications.columns,
    db.notifications,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.audience),
      pgLiteral(r.company_id),
      pgLiteral(r.user_id),
      pgLiteral(r.type),
      pgLiteral(r.title),
      pgLiteral(r.body),
      pgLiteral(r.link),
      pgLiteral(r.entity),
      pgLiteral(r.entity_id),
      pgLiteral(r.created_at),
      pgLiteral(r.read_at),
    ]
  ),
  ...buildPgInserts(
    "audit_logs",
    "id",
    TABLE_SPECS.audit_logs.columns,
    db.audit_logs,
    (r) => [
      pgLiteral(r.id),
      pgLiteral(r.actor_id),
      pgLiteral(r.actor_name),
      pgLiteral(r.action),
      pgLiteral(r.entity),
      pgLiteral(r.entity_id),
      pgJsonLiteral(r.before ?? null),
      pgJsonLiteral(r.after ?? null),
      pgLiteral(r.ip),
      pgLiteral(r.at),
    ]
  ),
  `INSERT INTO public.app_settings (id, send_start, send_end, send_tz, portal_base_url, default_ao_contact) VALUES (1, ${pgLiteral(db.app_settings.reminder_send_window.start)}, ${pgLiteral(db.app_settings.reminder_send_window.end)}, ${pgLiteral(db.app_settings.reminder_send_window.tz)}, ${pgLiteral(db.app_settings.portal_base_url)}, ${pgLiteral(db.app_settings.default_ao_contact)}) ON CONFLICT (id) DO UPDATE SET send_start = EXCLUDED.send_start, send_end = EXCLUDED.send_end, send_tz = EXCLUDED.send_tz, portal_base_url = EXCLUDED.portal_base_url, default_ao_contact = EXCLUDED.default_ao_contact;`,
  `INSERT INTO public.dev_portal_config (id, enabled, mode, portal_base_url, portal_webhook_url, shared_sync_secret, cors_allowed_origins, supabase_url, supabase_anon_key, supabase_service_role_key, realtime_channel, sync_entities, heartbeat_interval_ms, retry_max_attempts, updated_at, updated_by) VALUES (1, ${pgLiteral(Boolean(cfg.enabled))}, ${pgLiteral(cfg.mode)}, ${pgLiteral(cfg.portal_base_url)}, ${pgLiteral(cfg.portal_webhook_url)}, ${pgLiteral(cfg.shared_sync_secret)}, ${pgJsonLiteral(cfg.cors_allowed_origins)}, ${pgLiteral(cfg.supabase_url)}, ${pgLiteral(cfg.supabase_anon_key)}, ${pgLiteral(cfg.supabase_service_role_key)}, ${pgLiteral(cfg.realtime_channel)}, ${pgJsonLiteral(cfg.sync_entities)}, ${cfg.heartbeat_interval_ms}, ${cfg.retry_max_attempts}, ${pgLiteral(cfg.updated_at)}, ${pgLiteral(cfg.updated_by)}) ON CONFLICT (id) DO NOTHING;`,
  `INSERT INTO public.app_sequences (id, submission, ord, audit, order_history) VALUES (1, ${db.sequences.submission}, ${db.sequences.order}, ${db.sequences.audit}, ${db.sequences.order_history}) ON CONFLICT (id) DO UPDATE SET submission = EXCLUDED.submission, ord = EXCLUDED.ord, audit = EXCLUDED.audit, order_history = EXCLUDED.order_history;`,
  `INSERT INTO public.master_catalog (id, catalog_json, updated_at) VALUES (1, ${pgJsonLiteral(masterCatalog)}, ${pgLiteral(masterCatalog.updated_at)}) ON CONFLICT (id) DO UPDATE SET catalog_json = EXCLUDED.catalog_json, updated_at = EXCLUDED.updated_at;`,
  "",
];

const pgSqlOutPath = path.join(
  process.cwd(),
  "database",
  "supabase-seed.sql"
);
fs.writeFileSync(pgSqlOutPath, pgLines.join("\n"), "utf8");

// 4. Gabungkan supabase-schema.sql + supabase-seed.sql menjadi 1 file sekali-jalan
const schemaSql = fs.readFileSync(
  path.join(process.cwd(), "database", "supabase-schema.sql"),
  "utf8"
);
const pgFullPath = path.join(
  process.cwd(),
  "database",
  "supabase-setup-lengkap.sql"
);
fs.writeFileSync(pgFullPath, `${schemaSql}\n${pgLines.join("\n")}`, "utf8");

if (origLoad) Module._extensions[".ts"] = origLoad;

console.log("EXPORT_OK", {
  jsonPath,
  sqlOutPath,
  pgSqlOutPath,
  pgFullPath,
  staff: db.staff_profiles.length,
  companies: db.companies.length,
  subsidiaries: db.companies.filter((c) => Boolean(c.parent_company_id)).length,
  portalUsers: db.portal_users.length,
  certificates: db.certificates.length,
  submissions: db.submissions.length,
  orders: db.orders.length,
  reminders: db.reminders.length,
});
