# Panduan Presentasi BKI & Deploy Live di Hostinger (1 Database MySQL Bersama Portal)

Dokumen ini merangkum **akun siap presentasi**, **cara menyinkronkan 1 database MySQL bersama Web Portal Customer**, serta **langkah deploy live di Hostinger**.

---

## 1. Daftar Akun Siap Presentasi (Password Default: `bki12345`)

### A. Akun Internal BKI (`/login` & `/dev`)
| Peran | Nama | Email | Keterangan |
| :--- | :--- | :--- | :--- |
| **Developer** | System Developer | `dev@bki-komersil.id` | Login di `/dev` · Access Key default: `bki-dev-2026` (ubah di `.env` saat live!) |
| **Super Admin** | Hendra Wijaya | `hendra.wijaya@bki-komersil.id` | Akses penuh, kelola user internal & portal, konfigurasi MFA |
| **Admin Data** | Siti Rahmawati | `siti.rahma@bki-komersil.id` | CRUD perusahaan, sertifikat (single & multi), permintaan/PO/order |
| **Marketing / AO 1** | Bagus Prasetyo | `bagus.ao@bki-komersil.id` | Follow-up & edit PIC perusahaan binaannya |
| **Marketing / AO 2** | Nadia Kusuma | `nadia.ao@bki-komersil.id` | Follow-up & edit PIC perusahaan binaannya |
| **Surveyor** | Ir. Bambang Sutrisno | `bambang.surveyor@bki-komersil.id` | Update progres inspeksi/penerbitan Order |
| **Kepala Cabang (Viewer)** | Darmawan Putra | `darmawan.kacab@bki-komersil.id` | Read-only seluruh laporan, KPI, dan sertifikat |

### B. Akun Portal Customer (Induk & Anak Perusahaan · Password: `bki12345`)
| Tipe Perusahaan | Perusahaan | Email Portal | Scope Akses |
| :--- | :--- | :--- | :--- |
| **Induk** | PT Sawit Khatulistiwa Nusantara (`CUST-PTK-001`) | `agus.hse@sawitkhatulistiwa.co.id` | `induk_dan_anak` (lihat induk + 2 anak) |
| **Anak** | PT Sawit Khatulistiwa Mill Sungai Ambawang (`CUST-SUB-001`) | `hse.ambawang@sawitkhatulistiwa.co.id` | `perusahaan_saja` (terkontrol induk) |
| **Anak** | PT Sawit Khatulistiwa Pelabuhan CPO (`CUST-SUB-002`) | `ops.pelabuhan@sawitkhatulistiwa.co.id` | `perusahaan_saja` (terkontrol induk) |
| **Induk** | PT Terminal Logistik Kapuas (`CUST-PTK-002`) | `fajar@kapuaslogistik.id` | `induk_dan_anak` (lihat induk + 1 anak) |
| **Anak** | PT Kapuas Cold Storage Logistics (`CUST-SUB-003`) | `qc.coldstorage@kapuaslogistik.id` | `perusahaan_saja` (terkontrol induk) |
| **Mandiri** | PT Energi Borneo Industri (`CUST-PTK-003`) | `taufik.rahman@energiborneo.co.id` | `induk_dan_anak` |
| **Mandiri** | PT. WILMAR CAHAYA INDONESIA TBK (`CUST-PTK-007`) | `hse@wilmarcahaya.co.id` | `induk_dan_anak` (5 sertifikat seri `06372..06376`) |

---

## 2. Mode Database (Lokal Presentasi vs Hostinger Live MySQL)

Aplikasi mendukung **2 mode penyimpanan** secara otomatis di `src/lib/server/db.ts`:
1. **Mode Presentasi Lokal** *(default jika `MYSQL_HOST` kosong)*: memakai `.data/certtrack-db.json` tanpa perlu install MySQL di laptop.
2. **Mode Live Hostinger MySQL** *(otomatis aktif saat `MYSQL_HOST`, `MYSQL_DATABASE`, `MYSQL_USER` diisi di `.env`)*: membaca & menulis ke **21 tabel relasional MySQL** menggunakan pool `mysql2/promise` dan transaksi aman (`GET_LOCK` + `COMMIT`).

---

## 3. Langkah Import Database MySQL di Hostinger hPanel

1. Buka **Hostinger hPanel → Databases → Management**.
2. Buat 1 database MySQL (mis. `u123456_certtrack`), user (mis. `u123456_bki`), dan password kuat. Catat detailnya (`localhost` jika Portal & CRM berada di akun hosting/VPS yang sama, atau host MySQL Remote Hostinger jika berbeda).
3. Buka **phpMyAdmin**, pilih database tersebut, lalu import berurutan:
   - File 1: [`database/mysql-hostinger-schema.sql`](./database/mysql-hostinger-schema.sql) (membuat seluruh 21 tabel).
   - File 2: [`database/mysql-hostinger-seed.sql`](./database/mysql-hostinger-seed.sql) (mengisi akun internal, portal induk-anak, sertifikat, reminder, follow-up, permintaan & PO/order siap demo).
   *(Catatan: Jika tabel masih kosong saat server Node menyala pertama kali, `mysql-driver.ts` juga otomatis menginisialisasi skema & seed).*

---

## 4. Konfigurasi Environment Produksi (`.env`)

Salin `.env.example` menjadi `.env` di server Hostinger:

```env
MYSQL_HOST="localhost"
MYSQL_PORT=3306
MYSQL_DATABASE="u123456_certtrack"
MYSQL_USER="u123456_bki"
MYSQL_PASSWORD="PasswordKuatAnda"
MYSQL_SSL=false

NEXT_PUBLIC_APP_NAME="CertTrack · BKI Komersil"
NEXT_PUBLIC_PORTAL_URL="https://portal.domainanda.com"
APP_SESSION_SECRET="isi-minimal-32-karakter-acak-unik"

DEV_DEMO_EMAIL="dev@bki-komersil.id"
DEV_ACCESS_KEY="GantiDenganAccessKeyRahasiaDev!"
DEV_DEMO_ENABLED="false"
```

---

## 5. Catatan Penting Infrastruktur Hostinger (Web Pro Shared vs Node.js / VPS)

- Aplikasi **CertTrack BKI CRM** adalah **Next.js SSR Fullstack (`next start`) + Realtime SSE (`/api/events`, `/api/portal-sync/events`, `/api/dev/online-accounts`)**.
- Oleh karena itu server wajib menjalankan **Node.js (v20/v22+)**:
  - **Jika akun Web Pro / Cloud Hostinger Anda menyediakan fitur *Node.js Web App Selector* di hPanel:**
    1. Upload project (tanpa `.next` / `node_modules`) atau `git clone`.
    2. Jalankan `npm install && npm run build`.
    3. Set Startup Command ke `npm run start` (`next start`).
  - **Jika Shared Hosting Web Pro tidak mendukung aplikasi Node.js persisten / SSE timeout:**
    - Gunakan **Hostinger VPS KVM** (PM2 + Nginx + MySQL lokal atau Remote MySQL Hostinger) agar `next start` dan koneksi **SSE Realtime** berjalan stabil 24 jam untuk 500–1.000 user Portal Customer.
- Pastikan di **Developer Console (`/dev`)**:
  - Masukkan domain resmi Web Portal ke **CORS Allowed Origins** (mis. `https://portal.domainanda.com`).
  - Samakan **`BKI_SYNC_SECRET`** di `.env` Web Portal Customer untuk endpoint:
    - `POST /api/portal-sync/authenticate` (login portal & cek MFA)
    - `POST /api/portal-sync/verify-mfa` (verifikasi Google Authenticator TOTP / backup code)
    - `POST /api/portal-sync/presence` (heartbeat status online ke `/dev?tab=online`)
    - `GET /api/portal-sync/snapshot` & `GET /api/portal-sync/events` (data & stream SSE)
    - `POST /api/portal-sync/webhook` (pengajuan baru, unggah dokumen, & pengiriman PO dari portal)
