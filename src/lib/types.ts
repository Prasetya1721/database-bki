export type StaffRole =
  | "developer"
  | "super_admin"
  | "admin_data"
  | "marketing"
  | "surveyor"
  | "viewer";

export type UserStatus = "aktif" | "nonaktif" | "diundang";

export type CertStatus =
  | "AKTIF"
  | "AKAN_JATUH_TEMPO"
  | "KEDALUWARSA"
  | "DALAM_PERPANJANGAN"
  | "DIPERPANJANG"
  | "DICABUT";

export type ReminderChannel = "EMAIL" | "WHATSAPP" | "INAPP";
export type ReminderStatus =
  | "ANTRI"
  | "TERKIRIM"
  | "GAGAL"
  | "DIBATALKAN"
  | "DILEWATI";
export type ReminderPhase = "SEBELUM" | "SESUDAH";

export type DocCategory =
  | "SERTIFIKAT"
  | "LAPORAN_PEMERIKSAAN"
  | "PO"
  | "LAMPIRAN"
  | "DIUNGGAH_CUSTOMER"
  | "LAINNYA";

export type FollowupStage =
  | "BELUM_DIHUBUNGI"
  | "SUDAH_DIHUBUNGI"
  | "MENUNGGU_DOKUMEN"
  | "PENAWARAN"
  | "SETUJU"
  | "DIJADWALKAN"
  | "SELESAI"
  | "BATAL";

export type SubmissionType = "BARU" | "PERPANJANGAN";
export type SubmissionStatus =
  | "DRAF"
  | "DIKIRIM"
  | "DITINJAU"
  | "PERLU_PERBAIKAN"
  | "DITERIMA"
  | "DITOLAK";

export type PoStatus =
  | "MENUNGGU_PO"
  | "PO_DIKIRIM"
  | "PO_TERVERIFIKASI"
  | "PO_DITOLAK"
  | "TANPA_PO";

export type OrderStatus =
  | "DITERIMA"
  | "PENJADWALAN"
  | "PEMERIKSAAN"
  | "PENERBITAN"
  | "SELESAI"
  | "DIBATALKAN";

export type NotifType =
  | "REMINDER"
  | "SERTIFIKAT"
  | "DOKUMEN"
  | "SUBMISSION"
  | "ORDER"
  | "PESAN"
  | "SISTEM";

export interface StaffProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  status: UserStatus;
  mfa_enabled: boolean;
  mfa_secret?: string | null;
  mfa_enrolled_at?: string | null;
  mfa_backup_hashes?: string[];
  password_hash?: string;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface Company {
  id: string;
  code: string | null;
  name: string;
  parent_company_id?: string | null;
  npwp: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  industry: string | null;
  pic_name: string | null;
  pic_title: string | null;
  pic_email: string | null;
  pic_whatsapp: string | null;
  backup_pic_name: string | null;
  backup_pic_email: string | null;
  backup_pic_whatsapp: string | null;
  extra_reminder_emails: string[];
  reminder_channels: ReminderChannel[];
  account_officer_id: string | null;
  status: "aktif" | "nonaktif";
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  version: number;
  deleted_at: string | null;
}

export type PortalRole = "company_admin" | "company_staff" | "company_viewer";
export type PortalAccessScope = "induk_dan_anak" | "perusahaan_saja";

export interface PortalUser {
  id: string;
  company_id: string;
  parent_company_id?: string | null;
  access_scope?: PortalAccessScope;
  controlled_by_parent?: boolean;
  full_name: string;
  email: string;
  phone: string | null;
  role: PortalRole;
  status: UserStatus;
  mfa_enabled?: boolean;
  mfa_secret?: string | null;
  mfa_enrolled_at?: string | null;
  mfa_backup_hashes?: string[];
  password_hash?: string;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface PortalInvitation {
  id: string;
  company_id: string;
  email: string;
  role: "company_admin" | "company_staff" | "company_viewer";
  token_preview: string;
  expires_at: string;
  accepted_at: string | null;
  invited_by: string | null;
  created_at: string;
}

export interface RequiredDocumentItem {
  key: string;
  label: string;
  required: boolean;
}

export interface ReminderProfile {
  id: string;
  name: string;
  offsets_days: number[];
  channels: ReminderChannel[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface ReminderTemplate {
  id: string;
  profile_id: string | null;
  channel: ReminderChannel;
  phase: ReminderPhase;
  language: string;
  subject: string | null;
  body: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface CertificateType {
  id: string;
  code: string;
  name: string;
  category: string | null;
  description: string | null;
  default_validity_months: number | null;
  has_periodic_inspection: boolean;
  inspection_interval_months: number | null;
  expiring_threshold_days: number;
  required_documents: RequiredDocumentItem[];
  reminder_profile_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface Certificate {
  id: string;
  company_id: string;
  certificate_type_id: string;
  register_no?: string | null;
  inspector_name?: string | null;
  certificate_number: string;
  object_description: string | null;
  keterangan?: string | null;
  location: string | null;
  issue_date: string; // YYYY-MM-DD
  valid_until: string; // YYYY-MM-DD
  next_inspection_date: string | null;
  status: CertStatus;
  renewed_from_id: string | null;
  superseded_by_id: string | null;
  renewal_in_progress: boolean;
  revoked_at: string | null;
  revoked_reason: string | null;
  account_officer_id: string | null;
  reminder_paused_until: string | null;
  pause_reason: string | null;
  source: "manual" | "import" | "portal";
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  version: number;
  deleted_at: string | null;
}

export interface CertificateInternalNote {
  id: string;
  certificate_id: string;
  note: string;
  created_by: string | null;
  created_at: string;
}

export interface CertificateDocument {
  id: string;
  company_id: string;
  certificate_id: string | null;
  submission_id: string | null;
  order_id: string | null;
  category: DocCategory;
  file_path: string;
  file_name: string;
  mime: string;
  size_bytes: number;
  version_no: number;
  replaces_id: string | null;
  visible_in_portal: boolean;
  uploaded_by: string | null;
  uploaded_side: "STAFF" | "PORTAL";
  created_at: string;
  deleted_at: string | null;
}

export interface ReminderRecord {
  id: string;
  certificate_id: string;
  company_id: string;
  profile_id: string | null;
  offset_days: number | null;
  channel: ReminderChannel;
  scheduled_at: string;
  sent_at: string | null;
  read_at: string | null;
  status: ReminderStatus;
  attempts: number;
  last_error: string | null;
  recipient: string | null;
  subject: string | null;
  rendered_body: string | null;
  provider_msg_id: string | null;
  is_manual: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Followup {
  id: string;
  certificate_id: string;
  company_id: string;
  stage: FollowupStage;
  owner_id: string | null;
  next_action_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface FollowupLog {
  id: string;
  followup_id: string;
  note: string;
  created_by: string | null;
  created_at: string;
}

export interface Submission {
  id: string;
  number: string;
  company_id: string;
  certificate_type_id: string;
  type: SubmissionType;
  renewal_of_certificate_id: string | null;
  status: SubmissionStatus;
  object_description: string | null;
  location: string | null;
  preferred_date: string | null;
  field_contact_name: string | null;
  field_contact_phone: string | null;
  form_data: Record<string, string>;
  po_number?: string | null;
  po_date?: string | null;
  po_notes?: string | null;
  review_note: string | null;
  submitted_at: string | null;
  submitted_by_name: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface Order {
  id: string;
  number: string;
  submission_id: string;
  company_id: string;
  certificate_type_id: string;
  status: OrderStatus;
  po_status?: PoStatus;
  po_number?: string | null;
  po_date?: string | null;
  po_amount?: string | null;
  po_verified_at?: string | null;
  po_verified_by?: string | null;
  po_notes?: string | null;
  assigned_surveyor_id: string | null;
  account_officer_id: string | null;
  scheduled_at: string | null;
  resulting_certificate_id: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface OrderStatusHistory {
  id: number;
  order_id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  note: string | null;
  visible_in_portal: boolean;
  changed_by: string | null;
  changed_at: string;
}

export interface NotificationItem {
  id: string;
  audience: "PORTAL" | "STAFF";
  company_id: string | null;
  user_id: string;
  type: NotifType;
  title: string;
  body: string | null;
  link: string | null;
  entity: string | null;
  entity_id: string | null;
  created_at: string;
  read_at: string | null;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  actor_name: string;
  action: "INSERT" | "UPDATE" | "DELETE";
  entity: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  at: string;
}

export interface AppSettings {
  reminder_send_window: {
    start: string;
    end: string;
    tz: string;
  };
  portal_base_url: string;
  default_ao_contact: string;
}

export type PortalSyncMode = "webhook_sse" | "supabase_realtime" | "hybrid";

export type PortalSyncEntity =
  | "certificates"
  | "certificate_documents"
  | "submissions"
  | "orders"
  | "order_status_history"
  | "notifications"
  | "reminders"
  | "companies"
  | "portal_users";

export interface DevPortalConfig {
  enabled: boolean;
  mode: PortalSyncMode;
  portal_base_url: string;
  portal_webhook_url: string;
  shared_sync_secret: string;
  cors_allowed_origins: string[];
  supabase_url: string;
  supabase_anon_key: string;
  supabase_service_role_key: string;
  realtime_channel: string;
  sync_entities: PortalSyncEntity[];
  heartbeat_interval_ms: number;
  retry_max_attempts: number;
  updated_at: string;
  updated_by: string | null;
}

export interface PortalSyncLog {
  id: string;
  direction: "DB_TO_PORTAL" | "PORTAL_TO_DB" | "TEST";
  transport: "WEBHOOK" | "SSE" | "SUPABASE" | "SNAPSHOT";
  entity: string;
  action: string;
  status: "OK" | "FAILED" | "SKIPPED";
  http_status: number | null;
  latency_ms: number | null;
  message: string;
  at: string;
}

export interface MasterDocumentCodeItem {
  id: string;
  code: string;
  name: string;
  category?: string | null;
  is_active: boolean;
}

export interface MasterCompetencyItem {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

export interface MasterMarketItem {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

export interface MasterProductItem {
  id: string;
  code: string;
  name: string;
  certificate_type_id?: string | null;
  is_active: boolean;
}

export interface MasterInspectorItem {
  id: string;
  name: string;
  code?: string | null;
  specialization?: string | null;
  is_active: boolean;
}

export interface MasterCatalog {
  document_codes: MasterDocumentCodeItem[];
  competency_codes: MasterCompetencyItem[];
  market_codes: MasterMarketItem[];
  products: MasterProductItem[];
  inspectors: MasterInspectorItem[];
  updated_at: string;
}

export interface CertTrackDatabase {
  staff_profiles: StaffProfile[];
  companies: Company[];
  portal_users: PortalUser[];
  portal_invitations: PortalInvitation[];
  reminder_profiles: ReminderProfile[];
  reminder_templates: ReminderTemplate[];
  certificate_types: CertificateType[];
  certificates: Certificate[];
  certificate_internal_notes: CertificateInternalNote[];
  certificate_documents: CertificateDocument[];
  reminders: ReminderRecord[];
  followups: Followup[];
  followup_logs: FollowupLog[];
  submissions: Submission[];
  orders: Order[];
  order_status_history: OrderStatusHistory[];
  notifications: NotificationItem[];
  audit_logs: AuditLog[];
  app_settings: AppSettings;
  master_catalog?: MasterCatalog;
  dev_portal_config?: DevPortalConfig;
  sequences: {
    submission: number;
    order: number;
    audit: number;
    order_history: number;
  };
}
