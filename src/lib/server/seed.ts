import crypto from "node:crypto";
import { computeExpectedStatus, todayWibStr } from "../date-wib";
import { createDefaultMasterCatalog } from "../master-catalog-defaults";
import { CertTrackDatabase } from "../types";

export function hashPassword(plain: string): string {
  return crypto.createHash("sha256").update(`certtrack:${plain}`).digest("hex");
}

export function createSeedDatabase(): CertTrackDatabase {
  const today = todayWibStr();
  const nowIso = new Date().toISOString();

  const STAFF = {
    superAdmin: "10000000-0000-4000-8000-000000000001",
  };

  const RP_STANDARD = "20000000-0000-4000-8000-000000000001";
  const RP_SHORT = "20000000-0000-4000-8000-000000000002";

  const CT = {
    k3: "30000000-0000-4000-8000-000000000001",
    petir: "30000000-0000-4000-8000-000000000002",
    bejana: "30000000-0000-4000-8000-000000000003",
    listrik: "30000000-0000-4000-8000-000000000004",
    angkat: "30000000-0000-4000-8000-000000000005",
  };

  const CO = {
    wilmar: "40000000-0000-4000-8000-000000000007",
  };

  const defaultPass = hashPassword("bki12345");

  // 1 Akun Internal BKI (Super Admin). Akun Developer (/dev) berjalan terpisah lewat dev-auth.
  const staff_profiles = [
    {
      id: STAFF.superAdmin,
      full_name: "Hendra Wijaya",
      email: "hendra.wijaya@bki-komersil.id",
      phone: "08115700101",
      role: "super_admin" as const,
      status: "aktif" as const,
      mfa_enabled: true,
      password_hash: defaultPass,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
  ];

  // 1 Perusahaan Uji (PT. WILMAR CAHAYA INDONESIA TBK)
  const companies = [
    {
      id: CO.wilmar,
      code: "CUST-PTK-007",
      name: "PT. WILMAR CAHAYA INDONESIA TBK",
      parent_company_id: null,
      npwp: null,
      address: "Jl. Khatulistiwa KM 4.5, Pontianak Utara",
      city: "Pontianak",
      province: "Kalimantan Barat",
      industry: "Pengolahan Minyak Nabati & Refinasi",
      pic_name: "PIC K3 Wilmar",
      pic_title: "HSE Officer",
      pic_email: "hse@wilmarcahaya.co.id",
      pic_whatsapp: null,
      backup_pic_name: null,
      backup_pic_email: null,
      backup_pic_whatsapp: null,
      extra_reminder_emails: [],
      reminder_channels: ["EMAIL" as const, "INAPP" as const],
      account_officer_id: STAFF.superAdmin,
      status: "aktif" as const,
      created_at: nowIso,
      updated_at: nowIso,
      created_by: STAFF.superAdmin,
      updated_by: STAFF.superAdmin,
      version: 1,
      deleted_at: null,
    },
  ];

  // 1 Akun Portal Perusahaan Wilmar untuk pengujian integrasi Portal Customer
  const portal_users = [
    {
      id: "60000000-0000-4000-8000-000000000007",
      company_id: CO.wilmar,
      parent_company_id: null,
      access_scope: "induk_dan_anak" as const,
      controlled_by_parent: false,
      full_name: "PIC K3 Wilmar",
      email: "hse@wilmarcahaya.co.id",
      phone: null,
      role: "company_admin" as const,
      status: "aktif" as const,
      mfa_enabled: false,
      password_hash: defaultPass,
      last_login_at: null,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
  ];

  const reminder_profiles = [
    {
      id: RP_STANDARD,
      name: "Standar 90-60-30-14-7-1 / +1 +7",
      offsets_days: [-90, -60, -30, -14, -7, -1, 1, 7],
      channels: ["EMAIL" as const, "INAPP" as const],
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: RP_SHORT,
      name: "Intensif 60-30-14-7-1 / +1 +3 +7",
      offsets_days: [-60, -30, -14, -7, -1, 1, 3, 7],
      channels: ["EMAIL" as const, "INAPP" as const, "WHATSAPP" as const],
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
  ];

  const reminder_templates = [
    {
      id: "70000000-0000-4000-8000-000000000001",
      profile_id: null,
      channel: "EMAIL" as const,
      phase: "SEBELUM" as const,
      language: "id",
      subject:
        "Pengingat: Sertifikat {jenis_sertifikat} berakhir {tanggal_jatuh_tempo}",
      body: "Yth. {nama_pic},\n\nSertifikat {jenis_sertifikat} nomor {nomor_sertifikat} milik {nama_perusahaan} akan berakhir pada {tanggal_jatuh_tempo} ({sisa_hari} hari lagi).\n\nAjukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao}.\n\nSalam hormat,\nBKI Komersil Pontianak",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: "70000000-0000-4000-8000-000000000002",
      profile_id: null,
      channel: "EMAIL" as const,
      phase: "SESUDAH" as const,
      language: "id",
      subject: "Perhatian: Sertifikat {jenis_sertifikat} telah berakhir",
      body: "Yth. {nama_pic},\n\nSertifikat {jenis_sertifikat} nomor {nomor_sertifikat} milik {nama_perusahaan} telah berakhir sejak {tanggal_jatuh_tempo}.\n\nSegera ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao} agar operasional layanan Anda tidak terganggu.\n\nSalam hormat,\nBKI Komersil Pontianak",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: "70000000-0000-4000-8000-000000000003",
      profile_id: null,
      channel: "INAPP" as const,
      phase: "SEBELUM" as const,
      language: "id",
      subject: null,
      body: "Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) berakhir {tanggal_jatuh_tempo}, {sisa_hari} hari lagi.",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: "70000000-0000-4000-8000-000000000004",
      profile_id: null,
      channel: "INAPP" as const,
      phase: "SESUDAH" as const,
      language: "id",
      subject: null,
      body: "Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) telah berakhir sejak {tanggal_jatuh_tempo}.",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: "70000000-0000-4000-8000-000000000005",
      profile_id: null,
      channel: "WHATSAPP" as const,
      phase: "SEBELUM" as const,
      language: "id",
      subject: null,
      body: "[BKI Komersil Pontianak] Yth. {nama_pic}, Sertifikat {jenis_sertifikat} No. {nomor_sertifikat} ({nama_perusahaan}) akan berakhir pada {tanggal_jatuh_tempo} ({sisa_hari} hari lagi). Info perpanjangan: {link_portal} atau hubungi {kontak_ao}.",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
  ];

  const certificate_types = [
    {
      id: CT.k3,
      code: "K3",
      name: "Sertifikasi K3 Umum & Lingkungan Kerja",
      category: "K3",
      description:
        "Pemeriksaan dan sertifikasi Keselamatan dan Kesehatan Kerja pada fasilitas operasional perusahaan.",
      default_validity_months: 12,
      has_periodic_inspection: true,
      inspection_interval_months: 12,
      expiring_threshold_days: 90,
      required_documents: [
        { key: "surat_permohonan", label: "Surat Permohonan Resmi", required: true },
        { key: "denah_fasilitas", label: "Denah Fasilitas / Area Kerja", required: true },
        { key: "sertifikat_sebelumnya", label: "Sertifikat Periode Sebelumnya", required: false },
      ],
      reminder_profile_id: RP_STANDARD,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: CT.petir,
      code: "PETIR",
      name: "Penangkal Petir & Sistem Pembumian",
      category: "Proteksi Petir",
      description:
        "Inspeksi dan sertifikasi instalasi penyalur petir serta pengukuran tahanan pembumian.",
      default_validity_months: 12,
      has_periodic_inspection: true,
      inspection_interval_months: 12,
      expiring_threshold_days: 90,
      required_documents: [
        { key: "gambar_instalasi", label: "Gambar Instalasi Penyalur Petir", required: true },
        { key: "data_ukur_grounding", label: "Hasil Pengukuran Grounding Awal", required: false },
      ],
      reminder_profile_id: RP_STANDARD,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: CT.bejana,
      code: "BEJANA",
      name: "Bejana Tekan & Tangki Timbun",
      category: "Peralatan Tekan",
      description:
        "Pengujian berkala integritas bejana tekan, boiler industri, dan tangki penyimpanan bertekanan.",
      default_validity_months: 24,
      has_periodic_inspection: true,
      inspection_interval_months: 12,
      expiring_threshold_days: 90,
      required_documents: [
        { key: "datasheet_bejana", label: "Spesifikasi Teknis / Datasheet", required: true },
        { key: "laporan_ndt", label: "Laporan Pengujian NDT Sebelumnya", required: false },
      ],
      reminder_profile_id: RP_SHORT,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: CT.listrik,
      code: "LISTRIK",
      name: "Instalasi Listrik Industri",
      category: "Kelistrikan",
      description:
        "Pemeriksaan kelayakan instalasi daya, panel distribusi utama, dan sistem proteksi arus.",
      default_validity_months: 12,
      has_periodic_inspection: true,
      inspection_interval_months: 12,
      expiring_threshold_days: 90,
      required_documents: [
        { key: "single_line", label: "Single Line Diagram (SLD)", required: true },
      ],
      reminder_profile_id: RP_STANDARD,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
    {
      id: CT.angkat,
      code: "PAA",
      name: "Pesawat Angkat & Angkut (Crane / Forklift)",
      category: "Mekanik",
      description:
        "Sertifikasi kelayakan operasi crane darat, hoist gudang, dan forklift area pabrik.",
      default_validity_months: 12,
      has_periodic_inspection: true,
      inspection_interval_months: 12,
      expiring_threshold_days: 90,
      required_documents: [
        { key: "manual_alat", label: "Buku Manual & Kapasitas Beban", required: true },
        { key: "sertifikat_operator", label: "Sertifikat Operator Alat", required: false },
      ],
      reminder_profile_id: RP_STANDARD,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    },
  ];

  // Pertahankan 5 sertifikat uji PT. WILMAR CAHAYA INDONESIA TBK
  const wilmarCerts = [
    {
      id: "50000000-0000-4000-8000-000000000013",
      certificate_number: "06372-03-PKC/1009/E06-L11/P8/2025",
    },
    {
      id: "50000000-0000-4000-8000-000000000014",
      certificate_number: "06373-03-PKC/1009/E06-L11/P8/2025",
    },
    {
      id: "50000000-0000-4000-8000-000000000015",
      certificate_number: "06374-03-PKC/1009/E06-L11/P8/2025",
    },
    {
      id: "50000000-0000-4000-8000-000000000016",
      certificate_number: "06375-03-PKC/1009/E06-L11/P8/2025",
    },
    {
      id: "50000000-0000-4000-8000-000000000017",
      certificate_number: "06376-03-PKC/1009/E06-L11/P8/2025",
    },
  ].map((item) => {
    const validUntil = "2026-12-10";
    return {
      id: item.id,
      company_id: CO.wilmar,
      certificate_type_id: CT.angkat,
      register_no: "478",
      certificate_number: item.certificate_number,
      object_description: "HOIST CRANE",
      keterangan: "Data uji Wilmar",
      location: "Pontianak",
      issue_date: "2025-12-10",
      valid_until: validUntil,
      next_inspection_date: validUntil,
      status: computeExpectedStatus({
        validUntil,
        thresholdDays: 90,
        revokedAt: null,
        supersededById: null,
        renewalInProgress: false,
        todayStr: today,
      }),
      renewed_from_id: null,
      superseded_by_id: null,
      renewal_in_progress: false,
      revoked_at: null,
      revoked_reason: null,
      account_officer_id: STAFF.superAdmin,
      reminder_paused_until: null,
      pause_reason: null,
      source: "import" as const,
      created_at: nowIso,
      updated_at: nowIso,
      created_by: STAFF.superAdmin,
      updated_by: STAFF.superAdmin,
      version: 1,
      deleted_at: null,
    };
  });

  return {
    staff_profiles,
    companies,
    portal_users,
    portal_invitations: [],
    reminder_profiles,
    reminder_templates,
    certificate_types,
    certificates: wilmarCerts,
    certificate_internal_notes: [],
    certificate_documents: [],
    reminders: [],
    followups: [],
    followup_logs: [],
    submissions: [],
    orders: [],
    order_status_history: [],
    notifications: [],
    audit_logs: [],
    app_settings: {
      reminder_send_window: {
        start: "07:00",
        end: "17:00",
        tz: "Asia/Pontianak",
      },
      portal_base_url: "https://portal-komersil.vercel.app",
      default_ao_contact: "BKI Komersil Pontianak (0561-734123)",
    },
    master_catalog: createDefaultMasterCatalog(),
    sequences: {
      submission: 1,
      order: 1,
      audit: 1,
      order_history: 1,
    },
  };
}
