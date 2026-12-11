# Buku Panduan Penggunaan — CertTrack Internal (BKI Komersil Pontianak)

> **Cakupan Sistem:** Aplikasi ini khusus digunakan untuk pengelolaan sertifikat jasa **BKI Komersil Cabang Pontianak** (K3, Penangkal Petir, Bejana Tekan, Instalasi Listrik, Pesawat Angkat & Angkut, serta layanan komersil lainnya), **bukan** untuk BKI Kelas (klasifikasi kapal).  
> **Zona Waktu Sistem:** Seluruh tanggal, jadwal reminder, dan log menggunakan **WIB (`Asia/Pontianak`, UTC+7)**.

---

## Daftar Isi
1. [Cara Masuk (Login) & Keamanan Akun](#1-cara-masuk-login--keamanan-akun)
2. [Peran Pengguna & Hak Akses (RBAC)](#2-peran-pengguna--hak-akses-rbac)
3. [Mengenal Antarmuka & Fitur Umum](#3-mengenal-antarmuka--fitur-umum)
4. [Dashboard (`/`)](#4-dashboard-)
5. [Manajemen Perusahaan (`/perusahaan`)](#5-manajemen-perusahaan-perusahaan)
6. [Registri Sertifikat (`/sertifikat`)](#6-registri-sertifikat-sertifikat)
7. [Mesin Reminder & Master Sertifikasi (`/reminder`)](#7-mesin-reminder--master-sertifikasi-reminder)
8. [Papan Follow-up Perpanjangan (`/follow-up`)](#8-papan-follow-up-perpanjangan-follow-up)
9. [Permintaan Portal & Order Layanan (`/order`)](#9-permintaan-portal--order-layanan-order)
10. [Laporan & Rekapitulasi (`/laporan`)](#10-laporan--rekapitulasi-laporan)
11. [Pengguna, Audit Log & Pengaturan (`/pengaturan`)](#11-pengguna-audit-log--pengaturan-pengaturan)
12. [Panduan Khusus Developer: Koneksi Realtime Portal ↔ Database (`/dev`)](#12-panduan-khusus-developer-koneksi-realtime-portal--database-dev)
13. [Penjelasan Status Sertifikat & Pemecahan Masalah](#13-penjelasan-status-sertifikat--pemecahan-masalah)

---

## 1. Cara Masuk (Login) & Keamanan Akun

1. Buka halaman utama aplikasi. Jika belum masuk, sistem mengarahkan ke halaman **`/login`**.
2. Isi **Email** dan **Kata Sandi** akun staf BKI Anda.
3. Ketik ulang **Kode Keamanan (5 karakter)** yang tampil di layar (tidak peka huruf besar/kecil). Klik tombol muat ulang di samping kode jika sulit dibaca.
4. Klik tombol **Masuk**.
5. **Verifikasi MFA (khusus Super Admin & Admin Data):** jika MFA aktif pada akun Anda, sistem akan meminta **6 digit kode verifikasi MFA** sebelum masuk ke Dashboard (pada mode demo lokal, masukkan 6 digit angka misalnya `123456`).

### Akun Uji Lokal (Kata sandi default: `bki12345`)
| Peran | Nama | Email | Keterangan |
|---|---|---|---|
| **Super Admin** | Hendra Wijaya | `hendra.wijaya@bki-komersil.id` | MFA aktif (6 digit bebas, mis. `123456`) |
| **Admin Data** | Siti Rahmawati | `siti.rahma@bki-komersil.id` | MFA aktif (6 digit bebas, mis. `123456`) |
| **Staf Marketing / AO** | Bagus Prasetyo | `bagus.ao@bki-komersil.id` | Tanpa MFA |
| **Surveyor / Inspektur** | Ir. Bambang Sutrisno | `bambang.surveyor@bki-komersil.id` | Tanpa MFA |
| **Manajemen (Viewer)** | Darmawan Putra | `darmawan.kacab@bki-komersil.id` | Read-only, tanpa MFA |

---

## 2. Peran Pengguna & Hak Akses (RBAC)

Setiap pengguna memiliki batasan akses sesuai perannya:

| Fitur / Tindakan | Super Admin | Admin Data | Marketing / AO | Surveyor | Viewer |
|---|:---:|:---:|:---:|:---:|:---:|
| Lihat Dashboard & Laporan | ✅ | ✅ | ✅ | ✅ | ✅ |
| Kelola Perusahaan (Tambah / Ubah) | ✅ | ✅ | ✏️ PIC saja | ❌ | ❌ |
| Undang Customer ke Portal | ✅ | ✅ | ❌ | ❌ | ❌ |
| Tambah / Edit / Perpanjang / Cabut Sertifikat | ✅ | ✅ | ❌ | ❌ | ❌ |
| Import Massal Sertifikat (Excel) | ✅ | ✅ | ❌ | ❌ | ❌ |
| Hapus Lunak (*Soft Delete*) Sertifikat | ✅ | ❌ | ❌ | ❌ | ❌ |
| Unggah Dokumen Sertifikat & Hasil Inspeksi | ✅ | ✅ | ❌ | ✅ | ❌ |
| Kirim Reminder Manual & Jalankan Batch | ✅ | ✅ | ✅ | ❌ | ❌ |
| Kelola Follow-up Perpanjangan | ✅ | ✅ | ✅ | ❌ | ❌ |
| Tinjau Pengajuan Portal (`submissions`) | ✅ | ✅ | ✅ | ❌ | ❌ |
| Kelola Progres Order Layanan | ✅ | ✅ | ✅ | ✅ | ❌ |
| Master Jenis Sertifikasi, Profil & Template Reminder | ✅ | ❌ | ❌ | ❌ | ❌ |
| Kelola Staf Internal, Pengaturan Sistem & Audit Log | ✅ | ❌ | ❌ | ❌ | ❌ |

> **Catatan:** Untuk keperluan uji peran cepat di lingkungan internal, klik menu profil di pojok kanan atas lalu gunakan fitur pindah akun demo (*Demo Switch*).

---

## 3. Mengenal Antarmuka & Fitur Umum

Di bagian atas (*Header*) dan samping (*Sidebar*) tersedia komponen yang selalu aktif:
- **Pencarian Global (Bar Atas):** Ketik nama perusahaan, kode perusahaan, nomor sertifikat, atau objek sertifikasi untuk langsung melompat ke halaman detailnya.
- **Indikator Koneksi Realtime:**
  - **Live (hijau):** Data tersinkron otomatis secara *realtime* melalui SSE (`/api/events`).
  - **Menyambung ulang… (kuning):** Koneksi stream sedang dipulihkan.
  - **Offline (abu-abu):** Klik indikator tersebut untuk menyambungkan ulang koneksi secara manual. (Aplikasi juga melakukan sinkronisasi cadangan otomatis setiap 30 detik.)
- **Lonceng Notifikasi:** Menampilkan jumlah notifikasi belum dibaca (misalnya pengajuan baru dari Portal Customer atau eskalasi H-30). Klik **Tandai semua dibaca** untuk membersihkan tanda belum dibaca.
- **Tutup / Buka Sidebar:** Gunakan tombol panel di bagian bawah sidebar untuk memperluas area kerja tabel.

---

## 4. Dashboard (`/`)

Halaman utama untuk memantau kondisi sertifikat dan reminder dalam satu layar:
1. **4 Kartu Ringkas (KPI):**
   - **Total Aktif**
   - **Akan Jatuh Tempo** (dalam ambang batas ≤ 90 hari)
   - **Kedaluwarsa**
   - **Dalam Perpanjangan**
2. **Daftar "Perlu Tindakan Minggu Ini":** Menampilkan sertifikat yang akan jatuh tempo **≤ 30 hari** atau sudah kedaluwarsa dan **belum memiliki follow-up aktif**, diurutkan dari yang paling mendesak.
3. **Peringatan Kontak PIC Kosong:** Daftar perusahaan aktif yang belum memiliki Email maupun WhatsApp PIC (sehingga reminder tidak dapat terkirim).
4. **Grafik Jatuh Tempo 12 Bulan ke Depan & Distribusi Jenis Sertifikasi:** Bisa diubah antara mode **Grafik** dan mode **Tabel** lewat tombol di sudut kanan kartu grafik.
5. **Widget Status Reminder:** Menampilkan jumlah reminder terkirim hari ini, total terkirim, antri, dan gagal. Staf berwenang dapat menekan tombol jalankan pengiriman batch reminder langsung dari widget ini.

---

## 5. Manajemen Perusahaan (`/perusahaan`)

### A. Melihat & Mencari Perusahaan
- Gunakan kotak pencarian (nama, kode, kota, nama PIC) serta filter **Status** (`Aktif` / `Nonaktif`) dan **Account Officer**.

### B. Menambah / Mengubah Perusahaan
1. Klik **+ Tambah Perusahaan** (atau klik **Ubah** pada baris perusahaan).
2. Lengkapi data identitas (Kode, Nama Perusahaan, NPWP, Alamat, Kota, Provinsi, Bidang Usaha), **PIC Utama** (Nama, Jabatan, Email, WhatsApp), **PIC Cadangan** (opsional), **Account Officer** penanggung jawab, serta **Status**.
   - *Tips:* Pastikan **Email PIC** atau **WhatsApp PIC** terisi agar reminder jatuh tempo otomatis dapat terkirim.
3. Klik **Simpan**.

### C. Mengundang Customer ke Portal (`/perusahaan/[id]`)
1. Buka **Detail** perusahaan yang dituju.
2. Pada bagian akun portal, klik **Undang ke Portal**.
3. Isi **Nama Lengkap**, **Email**, dan pilih **Peran Portal** (`company_admin`, `company_staff`, atau `company_viewer`).
4. Klik **Kirim Undangan**. Token/tautan undangan akan dibuat untuk diberikan ke PIC perusahaan.

---

## 6. Registri Sertifikat (`/sertifikat`)

Halaman inti untuk mengelola seluruh sertifikat BKI Komersil.

### A. Mencari, Menyaring & Mengekspor Data
- **Filter tersedia:** Pencarian teks (nomor sertifikat, perusahaan, objek, lokasi), Perusahaan, Jenis Sertifikasi, Status, Account Officer, dan Rentang Jatuh Tempo (`30 hari`, `90 hari`, `Kedaluwarsa`).
- **Paginasi:** Tabel menampilkan **10 baris per halaman** dengan tombol **Sebelumnya** dan **Berikutnya**.
- **Kirim Reminder Massal:** Centang beberapa baris sertifikat lalu klik **Kirim Reminder (N terpilih)** di toolbar.
- **Ekspor Excel & Cetak PDF:**
  - Klik **Ekspor Excel** untuk mengunduh file `.xlsx` sesuai data yang sedang terfilter.
  - Klik **Cetak / PDF** untuk mencetak atau menyimpan PDF lengkap dengan kop laporan BKI Komersil Pontianak.

### B. Menambah Sertifikat Baru (`/sertifikat/baru`)
1. Klik tombol **+ Sertifikat**.
2. Pilih **Perusahaan Pemilik Sertifikat** (dapat menggunakan dropdown atau mengetik di kotak **Cari perusahaan manual…** yang dilengkapi paginasi hasil).
3. Pilih **Jenis Sertifikasi** dan isi **Nomor Sertifikat** (harus unik per jenis sertifikasi).
4. Isi **Objek / Instalasi / Alat yang Disertifikasi** dan **Lokasi Objek**.
5. Atur tanggal masa berlaku:
   - **Tanggal Terbit (\*):** Default hari ini (WIB), dapat diubah sesuai tanggal terbit dokumen.
   - **Periode Sertifikat (Tahun):** Pilih `1 Tahun` s.d. `5 Tahun` untuk menghitung **Tanggal Expired** otomatis, atau pilih `Manual`.
   - **Tanggal Expired (\*):** Terisi otomatis dari periode yang dipilih, **atau dapat langsung diisi/diubah secara manual**. Jika diisi manual, dropdown Periode otomatis berpindah ke `Manual` agar tanggal tidak tertimpa saat Tanggal Terbit diubah.
6. Pilih **Reminder (Hari Sebelum Jatuh Tempo)**, **Inspeksi Berkala Berikutnya (Opsional)**, dan **Account Officer Penanggung Jawab**.
7. Klik **Simpan Sertifikat**. Sistem otomatis menghitung status sertifikat dan menyiapkan jadwal reminder.

### C. Aksi Langsung dari Tabel Registri (`Detail`, `Edit`, `Hapus`)
Pada kolom **Aksi** di sebelah kanan setiap baris (maupun pada kartu tampilan ponsel):
1. **Detail:** Membuka halaman lengkap sertifikat (`/sertifikat/[id]`).
2. **Edit** *(muncul untuk Super Admin & Admin Data, selama sertifikat tidak berstatus `Dicabut`)*:
   - Membuka jendela modal **Edit Sertifikat** untuk mengubah Perusahaan, Jenis Sertifikasi, Nomor Sertifikat, Account Officer, Objek, Lokasi, Tanggal Terbit, Tanggal Expired, dan Inspeksi Berkala.
   - Menggunakan proteksi versi (*optimistic locking*): jika data baru saja diubah staf lain, sistem memberi peringatan konflik (`409`) agar Anda memuat ulang data terbaru sebelum menimpa.
3. **Hapus** *(khusus Super Admin)*:
   - Membuka modal konfirmasi **Hapus Sertifikat** (*soft delete*).
   - Wajib mengisi **Alasan Penghapusan**. Sertifikat yang dihapus akan dihilangkan dari registri aktif, sisa reminder yang mengantri dibatalkan otomatis, dan penghapusan dicatat permanen di **Audit Log**.

### D. Halaman Detail Sertifikat (`/sertifikat/[id]`)
Menampilkan 4 tab informasi dan panel aksi di sisi kanan:
- **Tab Data:** Melihat & mengubah atribut sertifikat serta menambahkan **Catatan Internal**.
- **Tab Dokumen:** Unggah berkas (drag & drop atau pilih file) dengan kategori (`Sertifikat`, `Laporan Pemeriksaan`, `Lampiran`, `Lainnya`) serta pengaturan apakah dokumen tampil di **Portal Customer** (`visible_in_portal`).
- **Tab Timeline:** Kronologi lengkap mulai dari terbit, reminder terkirim, progres follow-up, hingga perpanjangan/kedaluwarsa.
- **Tab Reminder:** Daftar jadwal & status seluruh reminder untuk sertifikat ini.
- **Aksi Lanjutan (Panel Kanan):**
  - **Terbitkan Perpanjangan:** Membuka formulir sertifikat baru yang tertaut ke sertifikat lama (`renewed_from_id`). Setelah terbit, sertifikat lama otomatis berstatus **Diperpanjang** dan sisa reminder lama dihentikan.
  - **Kirim Reminder Manual:** Mengirim pengingat langsung via kanal Email / WhatsApp / In-App.
  - **Jeda Reminder (Snooze):** Menunda pengiriman reminder hingga tanggal tertentu dengan alasan wajib.
  - **Cabut Sertifikat:** Mengubah status menjadi **Dicabut** secara permanen (dengan alasan wajib) dan menghentikan semua reminder.
  - **Hapus Lunak (Super Admin):** Menghapus lunak sertifikat dengan alasan wajib.

### E. Import Massal Excel (`/sertifikat/import`)
1. Klik **Import Excel** di halaman Registri Sertifikat.
2. Klik **Unduh Template Excel** untuk mendapatkan format kolom baku (`kode_perusahaan`, `nama_perusahaan`, `kode_jenis`, `nomor_sertifikat`, `objek`, `lokasi`, `tanggal_terbit`, `berlaku_sampai`).
3. Unggah berkas `.xlsx` / `.csv`. Sistem menampilkan pratinjau validasi baris per baris (valid vs error).
4. Jika seluruh baris valid (`invalidCount === 0`), klik **Impor Sertifikat** untuk menyimpan semuanya sekaligus dan menjadwalkan reminder otomatis.

---

## 7. Mesin Reminder & Master Sertifikasi (`/reminder`)

Halaman ini memiliki 4 tab:
1. **Log Pengiriman Reminder:**
   - Filter berdasarkan **Status** (`Antri`, `Terkirim`, `Gagal`, `Dibatalkan`, `Dilewati`) dan **Kanal** (`EMAIL`, `WHATSAPP`, `INAPP`).
   - Klik **Jalankan Pengiriman Reminder** untuk memproses antrean reminder yang sudah jatuh jadwalnya.
2. **Template Pesan & Variabel:**
   - Edit subjek & isi pesan per kanal dan fase (`Sebelum Jatuh Tempo` / `Sesudah Jatuh Tempo`).
   - Mendukung variabel dinamis: `{nama_perusahaan}`, `{jenis_sertifikat}`, `{nomor_sertifikat}`, `{tanggal_jatuh_tempo}`, `{sisa_hari}`, `{nama_pic}`, `{link_portal}`, `{kontak_ao}`.
   - Tersedia **Pratinjau Langsung** dan tombol **Kirim Test Email** untuk menguji hasil render template.
3. **Profil Reminder** *(Super Admin)*:
   - Mengatur jadwal offset hari (misalnya `-90,-60,-30,-14,-7,-1,1,7`) dan kanal aktif (`EMAIL`, `INAPP`, `WHATSAPP`).
4. **Master Jenis Sertifikasi** *(Super Admin)*:
   - Tambah/ubah jenis layanan komersil (Kode, Nama, Kategori, Masa Berlaku Default, Ambang Jatuh Tempo, Inspeksi Berkala, Profil Reminder Default, Status Aktif/Nonaktif) tanpa mengubah kode aplikasi.

---

## 8. Papan Follow-up Perpanjangan (`/follow-up`)

Digunakan tim Marketing / AO untuk menindaklanjuti sertifikat yang akan jatuh tempo, kedaluwarsa, atau sedang dalam perpanjangan:
1. Saring daftar berdasarkan tahapan:
   - `Belum Dihubungi` → `Sudah Dihubungi` → `Menunggu Dokumen` → `Penawaran` → `Setuju` → `Dijadwalkan` → `Selesai` / `Batal`.
2. Klik **Update Follow-up** pada sertifikat terkait, pilih tahap baru, tentukan **Tanggal Tindak Lanjut Berikutnya** (opsional), dan tulis catatan percakapan dengan customer.
3. **Otomatisasi Status:** Mengubah tahap ke **`Setuju`** atau **`Dijadwalkan`** secara otomatis mengubah status sertifikat menjadi **Dalam Perpanjangan**.

---

## 9. Permintaan Portal & Order Layanan (`/order`)

Terdiri dari 2 tab utama:
1. **Permintaan Masuk (Pengajuan Portal):**
   - Menampilkan pengajuan sertifikasi baru maupun perpanjangan yang dikirim customer dari Portal Customer.
   - Staf berwenang dapat memproses dengan status:
     - **Terima:** Otomatis membuat nomor **Order Layanan** (`ORD-YYYY-XXXXXX`) dan menandai sertifikat lama sebagai *Dalam Perpanjangan* (jika pengajuan perpanjangan).
     - **Perlu Perbaikan** atau **Tolak:** Sertakan catatan peninjauan untuk customer.
2. **Order Layanan:**
   - Kelola alur pengerjaan order: `Diterima` → `Penjadwalan` → `Pemeriksaan` → `Penerbitan` → `Selesai` (atau `Dibatalkan`).
   - Tugaskan **Surveyor / Inspektur** dan tentukan jadwal pemeriksaan.
   - **Syarat Selesai:** Order dengan status **`Selesai`** wajib ditautkan ke **Sertifikat Hasil** (atau terbit otomatis saat membuat sertifikat baru dari alur order).

---

## 10. Laporan & Rekapitulasi (`/laporan`)

1. Tentukan rentang tanggal jatuh tempo (**Dari Tanggal** dan **Sampai Tanggal**).
2. Tinjau ringkasan:
   - Daftar sertifikat jatuh tempo pada rentang tersebut.
   - Rekap efektivitas pengiriman reminder (tingkat keberhasilan `%`, terkirim, antri, gagal, dibatalkan).
   - Rekap kinerja per **Account Officer** (total sertifikat, dalam perpanjangan, diperpanjang, kedaluwarsa).
3. Klik **Ekspor Excel** untuk mengunduh workbook `.xlsx` (berisi 2 sheet: *Jatuh Tempo* dan *Rekap Per AO*) atau **Cetak / Simpan PDF** untuk mencetak laporan resmi berkop BKI.

---

## 11. Pengguna, Audit Log & Pengaturan (`/pengaturan`)

1. **Pengguna Internal:** Super Admin dapat menambah akun staf baru, mengubah peran RBAC, menonaktifkan akun, atau mengatur status MFA.
2. **Audit Log:** Catatan permanen (*append-only*) seluruh perubahan data (`INSERT`, `UPDATE`, `DELETE`) lengkap dengan waktu WIB, aktor, entitas, dan ringkasan perubahan. Hanya dapat dilihat oleh **Super Admin**.
3. **Sistem & Kalibrasi Merek:**
   - Mengatur **Jam Kirim Reminder (WIB)**, **URL Dasar Portal Customer**, dan **Kontak Default Cabang Pontianak**.
   - Panduan token warna merek BKI (`src/styles/tokens.css`) dan aset logo (`public/brand/*.svg`).

---

## 12. Panduan Khusus Developer: Koneksi Realtime Portal ↔ Database (`/dev`)

Fitur ini tersembunyi dari menu staf dan **hanya dapat diakses oleh Developer** untuk menghubungkan aplikasi **Web Database (`CertTrack Internal`)** dengan aplikasi **Web Portal Customer** secara *realtime*.

### A. Akun Demo Khusus Developer & Cara Mengakses
Akun Developer **dipisahkan sepenuhnya** dari daftar akun demo staf biasa (*Pilih Akun Uji Cepat RBAC* di `/login` maupun menu *Uji Peran RBAC* di header) dan memiliki peran khusus **`Developer (Akses Khusus)`** (`dev:console` + seluruh izin operasional CRM):
1. Pastikan variabel environment server `DEV_ACCESS_KEY` (default lokal `bki-dev-2026`) dan `DEV_DEMO_EMAIL` (default `dev@bki-komersil.id`) tersedia di `.env` (lihat `.env.example`).
2. Buka langsung URL **`/dev`** di browser (atau klik tautan terpisah **Portal Akses Khusus Developer (`/dev`)** di bagian bawah halaman `/login`).
3. Anda dapat masuk melalui dua cara:
   - Mengisi **Email Developer** (`dev@bki-komersil.id`) dan **Developer Access Key / Password**, atau
   - Pada mode lokal/demo, klik tombol **Masuk sebagai Demo Developer** di kotak **Akun Demo Khusus Developer** pada halaman `/dev`.
4. Setelah masuk, sesi developer menerbitkan cookie khusus (`certtrack_dev_session` + sesi internal peran `developer`). Pada menu sidebar aplikasi internal, akan muncul menu khusus **Dev Console (`/dev`)** yang **tidak terlihat oleh akun staf biasa maupun Super Admin**.

### B. Mengatur Jembatan Realtime
Pada halaman `/dev`, Developer dapat mengatur:
1. **Aktifkan Bridge:** Sakelar utama untuk menyalakan/mematikan sinkronisasi portal.
2. **Mode Transport Realtime:**
   - **`Webhook + SSE Bridge`:** Push instan via HTTP Webhook bertanda tangan HMAC-SHA256 saat ada perubahan di database + stream `EventSource` (SSE) langsung ke Web Portal. Cocok jika belum memakai Supabase Cloud.
   - **`Supabase Realtime`:** Menggunakan Postgres CDC & Supabase Realtime Channel (`supabase_url`, `anon_key`, `service_role_key`, `realtime_channel`).
   - **`Hybrid`:** Menggabungkan Webhook + SSE dan Supabase Realtime sekaligus.
3. **URL & Keamanan:**
   - **URL Dasar Web Portal** (otomatis disinkronkan dengan `app_settings.portal_base_url`).
   - **Endpoint Webhook Web Portal** (contoh: `https://portal.bkikomersil-ptk.id/api/sync/webhook`).
   - **Shared Sync Secret:** Kunci rahasia untuk autentikasi Bearer/Header dan tanda tangan `X-BKI-Signature` (`sha256=...`). Gunakan **Generate Secret Baru** untuk merotasi kunci.
   - **CORS Allowed Origins:** Daftar origin Web Portal yang diizinkan mengakses endpoint `/api/portal-sync/*`.
   - **Heartbeat SSE (ms)** dan **Retry Pengiriman Webhook Maksimal**.
4. **Entitas Tersinkron:** Pilih tabel mana saja yang dipublikasikan realtime ke portal (`certificates`, `certificate_documents`, `submissions`, `orders`, `order_status_history`, `notifications`, `reminders`, `companies`).
5. Klik **Simpan Konfigurasi Bridge**.

### C. Pengujian & Integrasi di Repo Web Portal
- Gunakan tombol **Test Koneksi Portal** untuk menguji jangkauan URL Portal, handshake HMAC ke webhook portal, dan status Supabase beserta latensi (`ms`).
- Gunakan tombol **Broadcast Full Sync** untuk memicu sinyal pembaruan realtime ke seluruh klien SSE yang sedang terhubung.
- Salin kode siap pakai pada kartu **Integrasi di Repo Web Portal** (tab `.env.local`, `SSE Client`, dan `Webhook Route`) untuk dipasang pada proyek Web Portal.

### D. Daftar Endpoint Bridge (Sisi Web Database)
| Endpoint | Metode | Fungsi | Autentikasi |
|---|---|---|---|
| `/api/portal-sync/events` | `GET` | Stream SSE realtime perubahan data | `X-BKI-Sync-Secret` / `Bearer` / `?secret=` |
| `/api/portal-sync/snapshot` | `GET` | Mengambil snapshot data aman-portal (filter `company_id`, `since`) | `X-BKI-Sync-Secret` / `Bearer` / `?secret=` |
| `/api/portal-sync/webhook` | `POST` | Menerima event masuk dari Web Portal (`ping`, `submission.created`, `sync.request`) | `X-BKI-Sync-Secret` / `Bearer` / `X-BKI-Signature` |

---

## 13. Penjelasan Status Sertifikat & Pemecahan Masalah

### Arti Status Sertifikat (Dihitung Otomatis)
- **Aktif:** Sertifikat berlaku dan masih di atas ambang jatuh tempo (> 90 hari atau sesuai aturan jenis sertifikasi).
- **Akan Jatuh Tempo:** Masa berlaku tersisa `0` s.d. ambang batas jatuh tempo (default ≤ 90 hari).
- **Dalam Perpanjangan:** Sudah masuk tahap follow-up `Setuju`/`Dijadwalkan` atau pengajuan perpanjangan telah diterima menjadi Order.
- **Kedaluwarsa:** Sudah melewati Tanggal Expired.
- **Diperpanjang:** Telah diterbitkan sertifikat pengganti yang baru (arsip histori, reminder lama dihentikan).
- **Dicabut:** Dicabut secara resmi (permanen, reminder dihentikan).

### Pemecahan Masalah Umum
- **Muncul error konflik versi (`409`) saat menyimpan edit sertifikat:** Data sertifikat tersebut baru saja diperbarui oleh staf lain. Tutup modal/muat ulang halaman agar mendapat versi terbaru, lalu ulangi pengeditan.
- **Reminder gagal terkirim:** Periksa data perusahaan di `/perusahaan` dan pastikan minimal salah satu kontak **Email PIC** atau **WhatsApp PIC** terisi.
- **Indikator header bertuliskan `Offline`:** Klik tulisan `Offline` di pojok kanan atas untuk menyambung ulang stream SSE `/api/events`.
- **Web Portal tidak menerima pembaruan realtime:** Buka `/dev`, pastikan **Aktifkan Bridge** dicentang, cek **CORS Allowed Origins**, pastikan `Shared Sync Secret` di Web Portal sama dengan di `/dev`, lalu jalankan **Test Koneksi Portal** dan cek tabel **Log Aktivitas Bridge Realtime**.
