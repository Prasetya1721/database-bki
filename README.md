# CertTrack Internal — BKI Komersil Pontianak

Aplikasi web internal **CertTrack Internal** untuk pencatatan sertifikat jasa komersil (K3, Penangkal Petir, Bejana Tekan, Instalasi Listrik, Pesawat Angkat & Angkut, dan jenis layanan komersil lain), mesin reminder terjadwal, pipeline follow-up, pengelolaan permintaan/order portal, dan laporan operasional Cabang Komersil Pontianak.

> **Cakupan:** Khusus BKI **Komersil** Cabang Pontianak (bukan BKI Kelas / klasifikasi kapal).

## Menjalankan Aplikasi Secara Lokal

1. Pastikan dependensi terpasang:
   ```bash
   npm install
   ```
2. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```
3. Buka [http://localhost:3000](http://localhost:3000) di browser.
   Aplikasi langsung siap dijalankan tanpa konfigurasi eksternal menggunakan penyimpanan persisten lokal (`.data/certtrack-db.json`).

### Akun Uji RBAC (Kata sandi default: `bki12345`)
- **Super Admin (MFA 6 digit bebas, mis. `123456`):** `hendra.wijaya@bki-komersil.id`
- **Admin Data (MFA 6 digit bebas, mis. `123456`):** `siti.rahma@bki-komersil.id`
- **Staf Marketing / AO:** `bagus.ao@bki-komersil.id`
- **Surveyor / Inspektur:** `bambang.surveyor@bki-komersil.id`
- **Manajemen (Viewer):** `darmawan.kacab@bki-komersil.id`

## Skema Database Supabase

Seluruh berkas migrasi SQL sesuai kontrak `database.md` tersedia berurutan di folder `supabase/migrations/` (`001_extensions_enums.sql` s.d. `014_seed.sql`).

## Kalibrasi Identitas Visual

Token desain berada di `src/styles/tokens.css` dan aset logo berada di `public/brand/*.svg` (dirender terpusat lewat `src/components/brand/Logo.tsx`). Ganti berkas SVG placeholder dengan aset resmi dari Corporate Communication BKI sebelum rilis produksi.
