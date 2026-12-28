-- ============================================================================
-- CertTrack BKI Komersil Pontianak — Skema Database MySQL / MariaDB (Hostinger)
-- Digunakan bersama (1 database) oleh Web Internal CRM & Web Portal Customer
-- Kompatibel dengan MySQL 8.0+ & MariaDB 10.6+ (Hostinger hPanel)
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS staff_profiles (
  id VARCHAR(64) PRIMARY KEY,
  full_name VARCHAR(191) NOT NULL,
  email VARCHAR(191) NOT NULL UNIQUE,
  phone VARCHAR(64) NULL,
  role VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'aktif',
  mfa_enabled TINYINT(1) NOT NULL DEFAULT 0,
  mfa_secret VARCHAR(128) NULL,
  mfa_enrolled_at VARCHAR(40) NULL,
  mfa_backup_hashes LONGTEXT NULL,
  password_hash VARCHAR(128) NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  version INT NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS companies (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(64) NULL,
  name VARCHAR(255) NOT NULL,
  parent_company_id VARCHAR(64) NULL,
  npwp VARCHAR(64) NULL,
  address TEXT NULL,
  city VARCHAR(128) NULL,
  province VARCHAR(128) NULL,
  industry VARCHAR(191) NULL,
  pic_name VARCHAR(191) NULL,
  pic_title VARCHAR(191) NULL,
  pic_email VARCHAR(191) NULL,
  pic_whatsapp VARCHAR(64) NULL,
  backup_pic_name VARCHAR(191) NULL,
  backup_pic_email VARCHAR(191) NULL,
  backup_pic_whatsapp VARCHAR(64) NULL,
  extra_reminder_emails LONGTEXT NULL,
  reminder_channels LONGTEXT NULL,
  account_officer_id VARCHAR(64) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'aktif',
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  version INT NOT NULL DEFAULT 1,
  deleted_at VARCHAR(40) NULL,
  INDEX idx_companies_parent (parent_company_id),
  INDEX idx_companies_code (code),
  INDEX idx_companies_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portal_users (
  id VARCHAR(64) PRIMARY KEY,
  company_id VARCHAR(64) NOT NULL,
  parent_company_id VARCHAR(64) NULL,
  access_scope VARCHAR(32) NULL,
  controlled_by_parent TINYINT(1) NOT NULL DEFAULT 0,
  full_name VARCHAR(191) NOT NULL,
  email VARCHAR(191) NOT NULL UNIQUE,
  phone VARCHAR(64) NULL,
  role VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'aktif',
  mfa_enabled TINYINT(1) NOT NULL DEFAULT 0,
  mfa_secret VARCHAR(128) NULL,
  mfa_enrolled_at VARCHAR(40) NULL,
  mfa_backup_hashes LONGTEXT NULL,
  password_hash VARCHAR(128) NULL,
  last_login_at VARCHAR(40) NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  INDEX idx_portal_users_company (company_id),
  INDEX idx_portal_users_parent (parent_company_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portal_invitations (
  id VARCHAR(64) PRIMARY KEY,
  company_id VARCHAR(64) NOT NULL,
  email VARCHAR(191) NOT NULL,
  role VARCHAR(32) NOT NULL,
  token_preview VARCHAR(64) NOT NULL,
  expires_at VARCHAR(40) NOT NULL,
  accepted_at VARCHAR(40) NULL,
  invited_by VARCHAR(64) NULL,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_portal_inv_company (company_id),
  INDEX idx_portal_inv_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reminder_profiles (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(191) NOT NULL,
  offsets_days LONGTEXT NOT NULL,
  channels LONGTEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  version INT NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reminder_templates (
  id VARCHAR(64) PRIMARY KEY,
  profile_id VARCHAR(64) NULL,
  channel VARCHAR(32) NOT NULL,
  phase VARCHAR(32) NOT NULL,
  language VARCHAR(16) NOT NULL DEFAULT 'id',
  subject VARCHAR(255) NULL,
  body TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  version INT NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS certificate_types (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(255) NOT NULL,
  category VARCHAR(128) NULL,
  description TEXT NULL,
  default_validity_months INT NULL,
  has_periodic_inspection TINYINT(1) NOT NULL DEFAULT 0,
  inspection_interval_months INT NULL,
  expiring_threshold_days INT NOT NULL DEFAULT 90,
  required_documents LONGTEXT NULL,
  reminder_profile_id VARCHAR(64) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  version INT NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS certificates (
  id VARCHAR(64) PRIMARY KEY,
  company_id VARCHAR(64) NOT NULL,
  certificate_type_id VARCHAR(64) NOT NULL,
  register_no VARCHAR(64) NULL,
  inspector_name VARCHAR(200) NULL,
  certificate_number VARCHAR(191) NOT NULL,
  object_description TEXT NULL,
  keterangan TEXT NULL,
  location VARCHAR(255) NULL,
  issue_date VARCHAR(16) NOT NULL,
  valid_until VARCHAR(16) NOT NULL,
  next_inspection_date VARCHAR(16) NULL,
  status VARCHAR(32) NOT NULL,
  renewed_from_id VARCHAR(64) NULL,
  superseded_by_id VARCHAR(64) NULL,
  renewal_in_progress TINYINT(1) NOT NULL DEFAULT 0,
  revoked_at VARCHAR(40) NULL,
  revoked_reason TEXT NULL,
  account_officer_id VARCHAR(64) NULL,
  reminder_paused_until VARCHAR(16) NULL,
  pause_reason TEXT NULL,
  source VARCHAR(32) NOT NULL DEFAULT 'manual',
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  version INT NOT NULL DEFAULT 1,
  deleted_at VARCHAR(40) NULL,
  INDEX idx_certs_company (company_id),
  INDEX idx_certs_status_valid (status, valid_until),
  INDEX idx_certs_number (certificate_number),
  INDEX idx_certs_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS certificate_internal_notes (
  id VARCHAR(64) PRIMARY KEY,
  certificate_id VARCHAR(64) NOT NULL,
  note TEXT NOT NULL,
  created_by VARCHAR(64) NULL,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_cert_notes_cert (certificate_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS certificate_documents (
  id VARCHAR(64) PRIMARY KEY,
  company_id VARCHAR(64) NOT NULL,
  certificate_id VARCHAR(64) NULL,
  submission_id VARCHAR(64) NULL,
  order_id VARCHAR(64) NULL,
  category VARCHAR(40) NOT NULL,
  file_path VARCHAR(512) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime VARCHAR(128) NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  version_no INT NOT NULL DEFAULT 1,
  replaces_id VARCHAR(64) NULL,
  visible_in_portal TINYINT(1) NOT NULL DEFAULT 1,
  uploaded_by VARCHAR(64) NULL,
  uploaded_side VARCHAR(16) NOT NULL DEFAULT 'STAFF',
  created_at VARCHAR(40) NOT NULL,
  deleted_at VARCHAR(40) NULL,
  INDEX idx_cert_docs_company (company_id),
  INDEX idx_cert_docs_cert (certificate_id),
  INDEX idx_cert_docs_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reminders (
  id VARCHAR(64) PRIMARY KEY,
  certificate_id VARCHAR(64) NOT NULL,
  company_id VARCHAR(64) NOT NULL,
  profile_id VARCHAR(64) NULL,
  offset_days INT NULL,
  channel VARCHAR(32) NOT NULL,
  scheduled_at VARCHAR(40) NOT NULL,
  sent_at VARCHAR(40) NULL,
  read_at VARCHAR(40) NULL,
  status VARCHAR(32) NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT NULL,
  recipient VARCHAR(255) NULL,
  subject VARCHAR(255) NULL,
  rendered_body TEXT NULL,
  provider_msg_id VARCHAR(128) NULL,
  is_manual TINYINT(1) NOT NULL DEFAULT 0,
  created_by VARCHAR(64) NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_rem_cert (certificate_id),
  INDEX idx_rem_status_sched (status, scheduled_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS followups (
  id VARCHAR(64) PRIMARY KEY,
  certificate_id VARCHAR(64) NOT NULL,
  company_id VARCHAR(64) NOT NULL,
  stage VARCHAR(40) NOT NULL,
  owner_id VARCHAR(64) NULL,
  next_action_at VARCHAR(40) NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  INDEX idx_fu_cert (certificate_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS followup_logs (
  id VARCHAR(64) PRIMARY KEY,
  followup_id VARCHAR(64) NOT NULL,
  note TEXT NOT NULL,
  created_by VARCHAR(64) NULL,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_fulog_fu (followup_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS submissions (
  id VARCHAR(64) PRIMARY KEY,
  number VARCHAR(64) NOT NULL,
  company_id VARCHAR(64) NOT NULL,
  certificate_type_id VARCHAR(64) NOT NULL,
  type VARCHAR(32) NOT NULL,
  renewal_of_certificate_id VARCHAR(64) NULL,
  status VARCHAR(32) NOT NULL,
  object_description TEXT NULL,
  location VARCHAR(255) NULL,
  preferred_date VARCHAR(16) NULL,
  field_contact_name VARCHAR(191) NULL,
  field_contact_phone VARCHAR(64) NULL,
  form_data LONGTEXT NULL,
  po_number VARCHAR(128) NULL,
  po_date VARCHAR(16) NULL,
  po_notes TEXT NULL,
  review_note TEXT NULL,
  submitted_at VARCHAR(40) NULL,
  submitted_by_name VARCHAR(191) NULL,
  reviewed_at VARCHAR(40) NULL,
  reviewed_by VARCHAR(64) NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  INDEX idx_sub_company (company_id),
  INDEX idx_sub_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(64) PRIMARY KEY,
  number VARCHAR(64) NOT NULL,
  submission_id VARCHAR(64) NOT NULL,
  company_id VARCHAR(64) NOT NULL,
  certificate_type_id VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL,
  po_status VARCHAR(32) NULL,
  po_number VARCHAR(128) NULL,
  po_date VARCHAR(16) NULL,
  po_amount VARCHAR(128) NULL,
  po_verified_at VARCHAR(40) NULL,
  po_verified_by VARCHAR(64) NULL,
  po_notes TEXT NULL,
  assigned_surveyor_id VARCHAR(64) NULL,
  account_officer_id VARCHAR(64) NULL,
  scheduled_at VARCHAR(40) NULL,
  resulting_certificate_id VARCHAR(64) NULL,
  completed_at VARCHAR(40) NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  INDEX idx_ord_company (company_id),
  INDEX idx_ord_status (status),
  INDEX idx_ord_po_status (po_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_status_history (
  id BIGINT PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  note TEXT NULL,
  visible_in_portal TINYINT(1) NOT NULL DEFAULT 1,
  changed_by VARCHAR(64) NULL,
  changed_at VARCHAR(40) NOT NULL,
  INDEX idx_ord_hist_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(64) PRIMARY KEY,
  audience VARCHAR(16) NOT NULL,
  company_id VARCHAR(64) NULL,
  user_id VARCHAR(64) NOT NULL,
  type VARCHAR(32) NOT NULL,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  link VARCHAR(255) NOT NULL,
  entity VARCHAR(64) NULL,
  entity_id VARCHAR(64) NULL,
  created_at VARCHAR(40) NOT NULL,
  read_at VARCHAR(40) NULL,
  INDEX idx_notif_audience_user (audience, user_id),
  INDEX idx_notif_company (company_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT PRIMARY KEY,
  actor_id VARCHAR(64) NULL,
  actor_name VARCHAR(191) NOT NULL,
  action VARCHAR(16) NOT NULL,
  entity VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NULL,
  before_json LONGTEXT NULL,
  after_json LONGTEXT NULL,
  ip VARCHAR(64) NULL,
  at VARCHAR(40) NOT NULL,
  INDEX idx_audit_entity (entity, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_settings (
  id INT PRIMARY KEY,
  send_start VARCHAR(10) NOT NULL DEFAULT '07:00',
  send_end VARCHAR(10) NOT NULL DEFAULT '17:00',
  send_tz VARCHAR(64) NOT NULL DEFAULT 'Asia/Pontianak',
  portal_base_url VARCHAR(255) NOT NULL,
  default_ao_contact VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dev_portal_config (
  id INT PRIMARY KEY,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  mode VARCHAR(32) NOT NULL DEFAULT 'webhook_sse',
  portal_base_url VARCHAR(255) NOT NULL,
  portal_webhook_url VARCHAR(255) NOT NULL,
  shared_sync_secret VARCHAR(191) NOT NULL,
  cors_allowed_origins LONGTEXT NOT NULL,
  supabase_url VARCHAR(255) NULL,
  supabase_anon_key TEXT NULL,
  supabase_service_role_key TEXT NULL,
  realtime_channel VARCHAR(128) NOT NULL DEFAULT 'bki_portal_realtime',
  sync_entities LONGTEXT NOT NULL,
  heartbeat_interval_ms INT NOT NULL DEFAULT 15000,
  retry_max_attempts INT NOT NULL DEFAULT 3,
  updated_at VARCHAR(40) NOT NULL,
  updated_by VARCHAR(64) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_sequences (
  id INT PRIMARY KEY,
  submission INT NOT NULL DEFAULT 1,
  ord INT NOT NULL DEFAULT 1,
  audit INT NOT NULL DEFAULT 1,
  order_history INT NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS master_catalog (
  id TINYINT PRIMARY KEY,
  catalog_json LONGTEXT NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
