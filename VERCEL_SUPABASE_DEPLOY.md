# Panduan Deploy Demo Klien di Vercel + Supabase

Gunakan panduan ini untuk menjalankan versi **demo online** aplikasi **CertTrack BKI CRM** di **Vercel** yang terhubung ke database permanen **Supabase (PostgreSQL)** agar data tidak ter-reset saat dipresentasikan ke klien BKI.

---

## 1. Setup Database Supabase (PostgreSQL)

1. Login ke [Supabase Dashboard](https://supabase.com/dashboard) lalu buat **New Project** (pilih region terdekat, mis. Singapore `ap-southeast-1`).
2. Buka menu **SQL Editor → New Query**, lalu pilih salah satu cara termudah:
   - **Cara 1 Klik (Direkomendasikan):** Copy–paste seluruh isi [`database/supabase-setup-lengkap.sql`](./database/supabase-setup-lengkap.sql) (gabungan skema 21 tabel + data demo & akun siap pakai) → klik **Run**.
   - **Atau 2 Langkah Terpisah:** Jalankan [`database/supabase-schema.sql`](./database/supabase-schema.sql) terlebih dahulu, lalu jalankan [`database/supabase-seed.sql`](./database/supabase-seed.sql).
     *(Catatan: Jika tabel kosong saat aplikasi pertama kali diakses, `supabase-driver.ts` juga dapat melakukan auto-seed otomatis).*
3. Buka **Project Settings → API**, catat 3 nilai ini:
   - `Project URL` → untuk `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → untuk `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role secret` key → untuk `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. Deploy ke Vercel

1. Push repository terbaru ke GitHub, lalu buka [Vercel Dashboard](https://vercel.com/new) → **Import Project**.
2. Pada bagian **Environment Variables**, tambahkan variabel berikut *(pastikan `MYSQL_*` tidak diisi agar adapter otomatis memakai Supabase)*:

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...

NEXT_PUBLIC_APP_NAME=CertTrack · BKI Komersil (Demo)
NEXT_PUBLIC_PORTAL_URL=https://portal-komersil.vercel.app
APP_SESSION_SECRET=ganti-dengan-string-acak-minimal-32-karakter

# Akses Khusus Developer (Stealth Gate — /dev dikembalikan 404 tanpa route rahasia)
DEV_ROUTE_SLUG=/ops-bki-db-8x4k
DEV_DEMO_EMAIL=dev@bki-komersil.id
DEV_ACCESS_KEY=ganti-dengan-kunci-akses-dev-kuat
DEV_ACCESS_SECRET=ganti-dengan-secret-gate-minimal-32-karakter
DEV_DEMO_ENABLED=false
ENABLE_DEMO_ACCOUNTS=false
```

3. Klik **Deploy**. Setelah live, buka **`https://domain-demo-anda.vercel.app/login`** (untuk admin/staf) atau buka jalur rahasia **`https://domain-demo-anda.vercel.app/<DEV_ROUTE_SLUG>`** (default `/ops-bki-db-8x4k`) terlebih dahulu untuk membuka konsol **`/dev`**.

---

## 3. Daftar Akun Aktif (Password: `bki12345`)

- **Developer Console (`/login` atau Stealth `DEV_ROUTE_SLUG` → `/dev`):** Email sesuai `DEV_DEMO_EMAIL` (default `dev@bki-komersil.id`) · Password/Key sesuai `DEV_ACCESS_KEY` (default lokal `bki-dev-2026`). Bisa masuk langsung lewat `/login` (otomatis membuka `/dev`) atau lewat gerbang rahasia `/ops-bki-db-8x4k`. Akses langsung ke `/dev` atau `/api/dev/*` tanpa login tetap membalas **404 Not Found**.
- **Super Admin (`/login`):** `hendra.wijaya@bki-komersil.id` (kelola seluruh user internal, portal perusahaan induk/anak, sertifikat, permintaan & PO/order).
- **Portal Customer (Test Wilmar):** `hse@wilmarcahaya.co.id` (`PT. WILMAR CAHAYA INDONESIA TBK` · `CUST-PTK-007`, memiliki 5 sertifikat uji `06372..06376`).

---

## 4. Menghubungkan Web Portal Customer Demo di Vercel

Jika Anda juga men-deploy repo **Web Portal Customer** di Vercel untuk demo dua-arah:
1. Di **Developer Console (`/dev`)** pada aplikasi CRM:
   - Isi **Portal Base URL** & **CORS Allowed Origins** dengan domain Vercel Portal Customer.
   - Jika kedua aplikasi memakai **mode Webhook + SSE**, salin `.env.local` dari tab Integrasi (terutama `BKI_DATABASE_API_URL` dan `BKI_SYNC_SECRET`).
   - Jika Portal juga ingin menerima event langsung lewat **Supabase Realtime**, pilih mode **`hybrid`** atau **`supabase_realtime`** di `/dev`, isi **Supabase URL / Anon Key**, lalu klik **Simpan Konfigurasi Bridge**.

> [!NOTE]
> Pada lingkungan serverless Vercel, sistem file `/tmp` bersifat sementara per instance, sedangkan data utama CRM & Portal tersimpan persisten di **Supabase PostgreSQL**. Untuk upload file PDF permanen di demo Vercel berskala besar, Anda dapat menyambungkan bucket Supabase Storage di masa produksi atau menggunakan **Hostinger VPS + MySQL** sesuai [`HOSTINGER_DEPLOY.md`](./HOSTINGER_DEPLOY.md).
