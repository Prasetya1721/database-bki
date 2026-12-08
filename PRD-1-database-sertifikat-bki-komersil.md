# PRD 1 — Database Sertifikat & Reminder (Sisi Internal BKI Komersil Pontianak)

| | |
|---|---|
| **Nama kode produk** | CertTrack Internal |
| **Pengguna** | Staf internal BKI Cabang Komersil Pontianak |
| **Pasangan dokumen** | `PRD-2-portal-customer-bki-komersil.md` (Portal Customer) |
| **Versi / Status** | v1.0 — Draft untuk review |
| **Zona waktu sistem** | Asia/Pontianak (WIB, UTC+7) |
| **Bahasa antarmuka** | Bahasa Indonesia |

---

## 0. Penekanan Scope (WAJIB DIBACA)

> **Aplikasi ini hanya untuk BKI Komersil Pontianak. BUKAN untuk BKI Kelas (Klasifikasi).**

| Termasuk (in scope) | Tidak termasuk (out of scope) |
|---|---|
| Sertifikat jasa komersil: inspeksi/sertifikasi K3, penangkal petir, dan jenis sertifikasi komersil lain yang dapat ditambah lewat master data | Sertifikat klas kapal, survei klas, status klas, *class record* |
| Data perusahaan customer sebagai pemilik sertifikat | Proses, istilah, dan alur Cabang Madya Klas (mis. "dimintakan kepada Klas lain") |
| Reminder jatuh tempo ke perusahaan | Data lambung/kapal sebagai objek utama |
| Sinkronisasi realtime ke Portal Customer | Penagihan/akuntansi penuh (cukup status order) |

Aturan turunan:
1. Objek utama sertifikat adalah **perusahaan + jenis sertifikasi**, bukan kapal. Objek yang disertifikasi (mis. instalasi, alat, lokasi) dicatat sebagai teks/atribut opsional.
2. Tidak ada field, menu, atau label yang menyebut "klas" dalam aplikasi ini.
3. Jenis sertifikasi dikelola lewat **master data** sehingga tim dapat menambah jenis baru tanpa perubahan kode.

---

## 1. Ringkasan

Aplikasi web internal sebagai **sumber data tunggal (single source of truth)** seluruh sertifikat yang diterbitkan BKI Komersil Pontianak. Fungsi utama:

1. **Mencatat** sertifikat yang sedang berjalan.
2. **Mendeteksi** sertifikat yang mendekati dan sudah melewati jatuh tempo.
3. **Mengirim reminder** terjadwal ke perusahaan (email, WhatsApp, notifikasi portal).
4. **Menyinkronkan secara realtime** setiap perubahan ke Portal Customer.

## 2. Latar Belakang & Masalah

- Pencatatan sertifikat tersebar (Excel, arsip fisik), sehingga jatuh tempo mudah terlewat.
- Reminder ke perusahaan dilakukan manual dan tidak konsisten.
- Perusahaan tidak punya cara mandiri untuk melihat status sertifikatnya.
- Kehilangan peluang perpanjangan akibat terlambat menghubungi customer.

## 3. Tujuan & Metrik Keberhasilan

| Tujuan | Metrik | Target |
|---|---|---|
| Tidak ada sertifikat terlewat | Sertifikat jatuh tempo tanpa reminder terkirim | 0 |
| Data akurat dan lengkap | Sertifikat dengan field wajib lengkap | ≥ 98% |
| Reminder otomatis | Reminder terkirim tepat jadwal (±15 menit) | ≥ 99% |
| Realtime | Latensi perubahan data sampai terlihat di portal | < 3 detik (p95) |
| Konversi perpanjangan | Sertifikat diperpanjang sebelum kedaluwarsa | Naik bertahap (baseline diukur 3 bulan pertama) |

**Non-goals v1:** pembayaran online, tanda tangan digital, aplikasi mobile native, integrasi sistem akuntansi.

## 4. Peran Pengguna (RBAC)

| Peran | Deskripsi |
|---|---|
| **Super Admin** | Kelola pengguna internal, master data, konfigurasi reminder, seluruh data |
| **Admin Data** | CRUD perusahaan, sertifikat, dokumen; import data |
| **Staf Marketing / Account Officer** | Lihat sertifikat, kelola follow-up perpanjangan perusahaan yang ditangani |
| **Surveyor / Inspektur** | Lihat sertifikat dan jadwal; unggah dokumen hasil |
| **Manajemen (Viewer)** | Dashboard dan laporan, read-only |

Matriks akses ringkas:

| Fitur | Super Admin | Admin Data | Marketing | Surveyor | Viewer |
|---|:-:|:-:|:-:|:-:|:-:|
| Master jenis sertifikasi & aturan reminder | ✅ | ❌ | ❌ | ❌ | ❌ |
| CRUD perusahaan & akun portal | ✅ | ✅ | ✏️ (PIC) | ❌ | ❌ |
| CRUD sertifikat | ✅ | ✅ | ❌ | ✏️ (dokumen) | ❌ |
| Follow-up perpanjangan | ✅ | ✅ | ✅ | ❌ | ❌ |
| Kirim reminder manual | ✅ | ✅ | ✅ | ❌ | ❌ |
| Lihat dashboard & laporan | ✅ | ✅ | ✅ | ✅ | ✅ |
| Audit log | ✅ | ❌ | ❌ | ❌ | ❌ |

## 5. Fitur & Kebutuhan Fungsional

Prioritas: **P0** = wajib rilis pertama, **P1** = rilis kedua, **P2** = nanti.

### 5.1 Dashboard (P0)
- Kartu ringkas: Total aktif · Akan jatuh tempo (≤ 90 hari) · Kedaluwarsa · Dalam perpanjangan.
- Daftar "Perlu Tindakan Minggu Ini" (jatuh tempo ≤ 30 hari, belum ada follow-up).
- Grafik jatuh tempo per bulan (12 bulan ke depan) dan per jenis sertifikasi.
- Widget status reminder: terkirim hari ini, gagal, menunggu.
- Indikator koneksi realtime.

### 5.2 Manajemen Perusahaan (P0)
- Data: nama, NPWP (opsional), alamat, kota/provinsi, bidang usaha, PIC (nama, jabatan, email, WhatsApp), PIC cadangan, Account Officer BKI yang menangani.
- Satu perusahaan dapat memiliki banyak sertifikat dan banyak akun portal.
- Status perusahaan: Aktif / Nonaktif.
- Tombol **Undang ke Portal** (kirim email undangan; lihat PRD 2).

### 5.3 Master Jenis Sertifikasi (P0)
- Field: kode, nama, kategori (mis. K3, Proteksi Petir, Lainnya), masa berlaku default (bulan), apakah ada inspeksi berkala, dokumen wajib, **profil reminder** default.
- Seed awal contoh: K3, Penangkal Petir. Tambahan dilakukan admin sesuai layanan BKI Komersil yang berjalan.
- Jenis dapat dinonaktifkan tanpa menghapus histori.

### 5.4 Registri Sertifikat (P0) — inti aplikasi
- CRUD sertifikat dengan field pada bagian 7.
- Daftar dengan filter: perusahaan, jenis, status, rentang jatuh tempo, account officer; pencarian nomor sertifikat; ekspor Excel/PDF.
- Halaman detail: data, dokumen, timeline (terbit → reminder → follow-up → perpanjangan), riwayat versi.
- **Perpanjangan** membuat sertifikat baru yang tertaut ke sertifikat lama (`renewed_from_id`), sertifikat lama berstatus *Diperpanjang* (histori tidak dihapus).
- **Status otomatis** (lihat 8.1) — tidak diubah manual kecuali Dicabut/Dibatalkan.
- Import massal dari Excel dengan template, validasi baris, dan pratinjau sebelum simpan (P0, untuk migrasi data awal).

### 5.5 Mesin Reminder (P0)
- **Profil reminder** per jenis sertifikasi, contoh default: H-90, H-60, H-30, H-14, H-7, H-1, lalu H+1 dan H+7 (kedaluwarsa). Semua dapat diubah.
- **Kanal:** Email (P0), Notifikasi Portal (P0), WhatsApp via penyedia resmi/WA Business API (P1).
- **Template pesan** dengan variabel: `{nama_perusahaan}`, `{jenis_sertifikat}`, `{nomor_sertifikat}`, `{tanggal_jatuh_tempo}`, `{sisa_hari}`, `{nama_pic}`, `{link_portal}`, `{kontak_ao}`.
- **Penjadwalan:** job harian pukul 07:00 WIB membangkitkan reminder jatuh tempo hari itu; antrean pengiriman dengan *retry* (3 kali, backoff eksponensial).
- **Idempoten:** satu kombinasi (sertifikat, level, kanal) hanya terkirim sekali.
- **Penghentian otomatis:** reminder berhenti bila sertifikat diperpanjang/dicabut.
- **Eskalasi:** bila H-30 belum ada respons/follow-up, notifikasi internal ke Account Officer dan Super Admin.
- **Kirim manual** dan **jeda (snooze)** per sertifikat dengan alasan wajib.
- **Log pengiriman:** status (Antri/Terkirim/Gagal/Dibaca bila tersedia), waktu, penerima, kanal, isi final.
- Pratinjau dan tes kirim template ke alamat sendiri.

### 5.6 Follow-up Perpanjangan (P1)
- Papan status per sertifikat yang mendekati jatuh tempo: *Belum dihubungi → Sudah dihubungi → Menunggu dokumen → Penawaran → Setuju → Dijadwalkan → Selesai/Batal*.
- Catatan kontak, tanggal tindak lanjut berikutnya, pengingat internal.

### 5.7 Permintaan Masuk dari Portal (P1)
- Menerima Submission pengajuan/perpanjangan dari customer (lihat PRD 2), diproses menjadi Order.
- Status order yang diubah staf langsung terlihat di portal.

### 5.8 Dokumen (P0)
- Unggah PDF/JPG/PNG (maks 20 MB per file), versi dokumen, kategori (Sertifikat, Laporan Pemeriksaan, Lampiran, Lainnya).
- Atribut **Tampilkan di Portal** (ya/tidak) per dokumen; default: sertifikat final = ya, dokumen internal = tidak.

### 5.9 Pengguna & Audit (P0)
- Manajemen pengguna internal dan peran.
- **Audit log** tak dapat diubah: siapa, kapan, entitas, nilai sebelum/sesudah.

### 5.10 Laporan (P1)
- Daftar jatuh tempo per periode, rekap reminder, rekap perpanjangan per account officer, ekspor Excel/PDF.

## 6. Integrasi Realtime dengan Portal Customer

**Prinsip arsitektur:** dua aplikasi web terpisah (UI, domain, dan hak akses berbeda) yang berbagi **satu backend data** sehingga sinkronisasi realtime bersifat native dan tidak membutuhkan proses salin data.

```
 ┌───────────────────┐        ┌────────────────────────────┐        ┌────────────────────┐
 │ App Internal BKI  │◄──────►│  Backend Bersama           │◄──────►│ Portal Customer    │
 │ (PRD 1)           │  WSS   │  Postgres + Realtime +     │  WSS   │ (PRD 2)            │
 │ Role: staf BKI    │        │  Auth + Storage + Jobs     │        │ Role: customer     │
 └───────────────────┘        │  Row Level Security (RLS)  │        └────────────────────┘
                              └────────────────────────────┘
```

| Aspek | Ketentuan |
|---|---|
| Teknologi realtime | Postgres change feed melalui WebSocket (rekomendasi: Supabase Realtime) |
| Isolasi data | **RLS per `company_id`**; customer hanya melihat baris milik perusahaannya |
| Kanal | `company:{company_id}` untuk portal; `staff:alerts` untuk internal |
| Event yang disinkronkan | sertifikat dibuat/diubah/berubah status, dokumen baru, reminder terkirim, status submission/order, notifikasi baru |
| Latensi | < 3 detik p95 |
| Ketahanan | Bila WebSocket putus: reconnect otomatis dan *re-fetch* data terbaru; fallback polling 30 detik |
| Konflik edit | Optimistic locking (`version`); pesan "Data sudah diubah pengguna lain" |
| Dua database terpisah? | Tidak disarankan. Pemisahan dilakukan di **level aplikasi, peran, dan RLS**, bukan menduplikasi data. Jika kebijakan mewajibkan DB terpisah, gunakan replikasi logis (publikasi dari DB internal ke DB portal) dengan skema yang sama pada bagian 7. |

## 7. Model Data (Kontrak Bersama Kedua Aplikasi)

Semua tabel memiliki `id (uuid)`, `created_at`, `updated_at`, `created_by`, `version`.

**`companies`** — `name`, `npwp`, `address`, `city`, `province`, `industry`, `pic_name`, `pic_title`, `pic_email`, `pic_whatsapp`, `backup_pic_*`, `account_officer_id`, `status`

**`certificate_types`** — `code`, `name`, `category`, `default_validity_months`, `has_periodic_inspection`, `required_documents (jsonb)`, `reminder_profile_id`, `is_active`

**`certificates`**
| Field | Keterangan |
|---|---|
| `company_id` | FK perusahaan (wajib) |
| `certificate_type_id` | FK jenis (wajib) |
| `certificate_number` | Unik per jenis; wajib |
| `object_description` | Objek yang disertifikasi (teks bebas, opsional): instalasi/alat/lokasi |
| `location` | Lokasi objek |
| `issue_date` | Tanggal terbit (wajib) |
| `valid_until` | Tanggal berlaku sampai (wajib) |
| `next_inspection_date` | Inspeksi berkala berikutnya (opsional) |
| `status` | `AKTIF`, `AKAN_JATUH_TEMPO`, `KEDALUWARSA`, `DALAM_PERPANJANGAN`, `DIPERPANJANG`, `DICABUT` |
| `renewed_from_id` | Tautan ke sertifikat sebelumnya |
| `account_officer_id` | Penanggung jawab BKI |
| `reminder_paused_until`, `pause_reason` | Snooze |
| `notes_internal` | Catatan internal (tidak tampil di portal) |

**`certificate_documents`** — `certificate_id`, `category`, `file_path`, `file_name`, `mime`, `size`, `visible_in_portal`, `uploaded_by`

**`reminder_profiles`** — `name`, `offsets_days (int[])` (negatif = sebelum, positif = sesudah), `channels (text[])`, `template_ids`

**`reminder_templates`** — `channel`, `subject`, `body`, `language`

**`reminders`** — `certificate_id`, `offset_days`, `channel`, `scheduled_at`, `sent_at`, `status`, `error`, `recipient`, `rendered_body`; **unique** `(certificate_id, offset_days, channel)`

**`followups`** — `certificate_id`, `stage`, `contact_note`, `next_action_at`, `owner_id`

**`submissions`**, **`orders`** — didefinisikan di PRD 2 dan diproses di aplikasi ini.

**`notifications`** — `company_id`, `user_id`, `type`, `title`, `body`, `link`, `read_at`

**`staff_profiles`**, **`portal_users`** — `portal_users` memiliki `company_id` dan peran portal.

**`audit_logs`** — `actor_id`, `action`, `entity`, `entity_id`, `before`, `after`, `ip`, `at`

## 8. Aturan Bisnis

### 8.1 Status Otomatis
Dihitung dari `valid_until` terhadap tanggal hari ini (WIB), dipersistenkan oleh job harian dan juga saat data diubah:

| Kondisi | Status |
|---|---|
| `valid_until` − hari ini > ambang (default 90 hari) | `AKTIF` |
| 0 ≤ `valid_until` − hari ini ≤ ambang | `AKAN_JATUH_TEMPO` |
| `valid_until` < hari ini | `KEDALUWARSA` |
| Ada follow-up tahap *Setuju* atau order perpanjangan berjalan | `DALAM_PERPANJANGAN` |
| Sudah ada sertifikat pengganti | `DIPERPANJANG` |
| Dicabut manual (alasan wajib) | `DICABUT` |

Ambang "akan jatuh tempo" dapat diatur per jenis sertifikasi.

### 8.2 Validasi
- `valid_until` harus setelah `issue_date`.
- Nomor sertifikat unik per jenis.
- Sertifikat tidak dapat dihapus permanen; hanya *soft delete* oleh Super Admin dengan alasan.
- Perusahaan tanpa PIC email/WhatsApp ditandai "Tidak dapat menerima reminder" pada dashboard.

### 8.3 Reminder
- Penerima: PIC; jika kosong atau gagal 3 kali, PIC cadangan; tembusan ke Account Officer.
- Jam kirim: 07:00–17:00 WIB; di luar jam ditunda ke jam kerja berikutnya (kecuali kanal portal).
- Reminder untuk sertifikat yang jatuh tempo pada akhir pekan tetap dijadwalkan, dikirim pada hari kerja terdekat sebelumnya.

## 9. Kebutuhan Non-Fungsional

| Kategori | Kebutuhan |
|---|---|
| Kinerja | Daftar 10.000 sertifikat dimuat < 2 detik (paginasi server-side, indeks pada `valid_until`, `status`, `company_id`) |
| Keamanan | HTTPS, RLS, MFA untuk Super Admin dan Admin Data, enkripsi file saat disimpan, *signed URL* kedaluwarsa pendek untuk unduhan |
| Privasi | Mengikuti UU PDP: data PIC hanya untuk keperluan layanan |
| Ketersediaan | 99,5% pada jam kerja; backup harian, retensi 30 hari, uji pemulihan tiap kuartal |
| Audit | Semua perubahan data sertifikat tercatat |
| Aksesibilitas & UI | Responsif (desktop utama, tablet), bahasa Indonesia, format tanggal `dd MMM yyyy` |
| Observabilitas | Log error, metrik antrean reminder, alarm bila job harian gagal |

## 10. Rekomendasi Teknis

| Lapisan | Rekomendasi |
|---|---|
| Frontend | Next.js (React) + TypeScript + Tailwind + komponen tabel/formulir |
| Backend | Supabase (Postgres, Auth, Storage, Realtime, Edge Functions) atau Node.js + Postgres + Redis (BullMQ) |
| Job terjadwal | `pg_cron`/Scheduler + antrean pengiriman |
| Email | Penyedia SMTP/transaksional (mis. Resend, SES) |
| WhatsApp | WhatsApp Business API melalui penyedia resmi (P1) |
| Deploy | Dua proyek frontend terpisah (subdomain `internal.` dan `portal.`), satu backend |

## 11. Layar Utama

1. Login + MFA
2. Dashboard
3. Daftar Perusahaan → Detail Perusahaan
4. Daftar Sertifikat → Form Sertifikat → Detail Sertifikat (tab: Data, Dokumen, Timeline, Reminder)
5. Import Excel
6. Master Jenis Sertifikasi dan Profil Reminder
7. Template Pesan
8. Log Reminder
9. Papan Follow-up (P1)
10. Permintaan Masuk / Order (P1)
11. Laporan (P1)
12. Pengguna & Audit Log

## 12. Kriteria Penerimaan (Acceptance Criteria)

1. Admin Data dapat menambah sertifikat dan dalam < 3 detik sertifikat itu muncul di portal perusahaan terkait, dan **tidak** muncul di portal perusahaan lain.
2. Sertifikat dengan `valid_until` 30 hari ke depan otomatis berstatus *Akan Jatuh Tempo* dan menerima reminder H-30 tepat satu kali per kanal.
3. Mengunggah sertifikat perpanjangan menghentikan sisa reminder sertifikat lama.
4. Kegagalan kirim email dicoba ulang 3 kali dan tercatat di log; PIC cadangan dipakai setelahnya.
5. Dokumen bertanda "tidak tampil di portal" tidak dapat diakses customer, termasuk lewat URL langsung.
6. Seluruh perubahan sertifikat tercatat di audit log.
7. Tidak ada teks, field, atau menu yang merujuk ke BKI Kelas/klasifikasi kapal.
8. Import Excel menolak baris tidak valid dengan pesan per baris dan tidak menyimpan sebagian secara diam-diam.

## 13. Rencana Rilis

| Fase | Isi | Estimasi |
|---|---|---|
| **M1 — Fondasi** | Auth, RBAC, perusahaan, master jenis, registri sertifikat, dokumen, audit | 3–4 minggu |
| **M2 — Reminder & Realtime** | Mesin reminder email + portal, status otomatis, sinkronisasi ke portal, dashboard, import Excel | 3 minggu |
| **M3 — Perpanjangan** | Follow-up, permintaan masuk/order, WhatsApp, laporan | 3–4 minggu |
| **M4 — Hardening** | UAT bersama staf BKI Komersil, migrasi data, pelatihan | 2 minggu |

## 14. Risiko & Pertanyaan Terbuka

| # | Risiko / Pertanyaan | Mitigasi / Keputusan yang dibutuhkan |
|---|---|---|
| 1 | Kualitas data lama (Excel) buruk | Template import ketat, tahap pembersihan data sebelum go-live |
| 2 | WhatsApp memerlukan akun dan template yang disetujui penyedia | Mulai dari email; ajukan WA di M2 |
| 3 | Daftar final jenis sertifikasi BKI Komersil Pontianak | **Perlu konfirmasi**: daftar lengkap jenis, masa berlaku, dan interval inspeksi berkala |
| 4 | Siapa penerima reminder resmi (PIC vs manajemen) | **Perlu konfirmasi** dengan tim marketing |
| 5 | Apakah kebijakan BKI mengizinkan data di cloud pihak ketiga | **Perlu konfirmasi** dengan IT/kepatuhan; alternatif: hosting lokal |
| 6 | Isi dan nada pesan reminder | Disusun dan disetujui tim BKI Komersil |

## 15. Lampiran: Prompt Ringkas untuk Code Agent

```
Bangun aplikasi web internal "CertTrack Internal" untuk BKI Cabang Komersil Pontianak
(BUKAN BKI Kelas; jangan ada fitur klasifikasi kapal) sesuai PRD-1.
Stack: Next.js + TypeScript + Tailwind + Supabase (Postgres, Auth, Storage, Realtime).
Mulai dari M1: skema database (bagian 7) + RLS, auth + RBAC, CRUD perusahaan,
master jenis sertifikasi, registri sertifikat, upload dokumen, audit log.
Gunakan zona waktu Asia/Pontianak. Semua teks UI dalam Bahasa Indonesia.
Kerjakan bertahap dan tunjukkan hasil tiap milestone sebelum lanjut.
```
