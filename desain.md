# desain.md — Sistem Desain CertTrack (BKI Komersil Pontianak)

Berlaku untuk **dua aplikasi**: *CertTrack Internal* (PRD 1) dan *CertTrack Portal* (PRD 2). Keduanya harus terlihat sebagai satu keluarga produk yang selaras dengan identitas **BKI**, **IDSurvey**, dan **Danantara Indonesia**.

> **Scope:** BKI **Komersil** Cabang Pontianak, bukan BKI Kelas. Nama produk pada UI memakai "BKI Komersil", tanpa istilah klas/klasifikasi kapal. Nama badan hukum "PT Biro Klasifikasi Indonesia (Persero)" hanya muncul sebagai teks legal di footer dan email.

---

## 0. Status Verifikasi Identitas Visual (BACA DULU)

Dokumen ini disusun dari pengamatan struktur situs resmi bki.co.id dan pemberitaan tentang logo Danantara. **Kode warna heksadesimal dan font resmi tidak tercantum di sumber publik yang saya akses**, jadi nilainya di bagian 2–3 adalah **nilai awal (placeholder) yang harus dikalibrasi** sebelum rilis.

| Item | Status | Dasar |
|---|---|---|
| Pola penempatan logo (header gelap dengan logo putih; footer "Part of" berisi KBUMN dan IDSurvey versi putih) | ✅ Diamati | Struktur halaman bki.co.id (Des 2026) |
| Logo Danantara: huruf **D** dengan gambar kepala burung merah-putih, teks "Danantara Indonesia Sovereign Fund" berwarna hitam dengan aksen merah-putih | ✅ Dilaporkan media | Bisnis.com dan Republika (Feb 2025) |
| Hubungan merek: BKI adalah induk holding IDSurvey; IDSurvey dibentuk di bawah Danantara | ✅ Dilaporkan | bki.co.id, idsurvey.id |
| Hex warna biru BKI, merah Danantara, warna IDSurvey | ⚠️ **Belum terverifikasi** | Kalibrasi dari file logo resmi |
| Font resmi BKI | ⚠️ **Belum terverifikasi** | Minta ke brand guideline |
| Aturan jarak aman/ukuran minimum logo resmi | ⚠️ **Belum terverifikasi** | Minta ke brand guideline |

**Langkah kalibrasi (30 menit):**
1. Minta **berkas logo asli (SVG/PNG, versi berwarna dan putih)** dan **brand guideline** ke Corporate Communication BKI (kontak di situs: crc@bki.co.id).
2. Ambil warna dengan eyedropper dari SVG, isi kolom "Hex final" pada tabel bagian 2.
3. Ubah hanya nilai token di `tokens.css`; tidak perlu mengubah komponen.
4. Pastikan penggunaan logo Danantara dan IDSurvey pada aplikasi cabang disetujui oleh Corporate Communication BKI.

---

## 1. Prinsip Desain

| Prinsip | Penerapan |
|---|---|
| **Institusional dan tepercaya** | Dominan biru tua, putih, ruang lega; tanpa gradient mencolok atau animasi dekoratif |
| **Data lebih dulu** | Tabel padat tetapi terbaca, angka tabular, status selalu dengan teks + ikon |
| **Satu keluarga merek** | Internal dan portal memakai token yang sama; beda hanya pada layout dan kepadatan |
| **Mobile-first untuk portal** | PIC customer sering memakai ponsel; target sentuh ≥ 44 px |
| **Tenang saat realtime** | Pembaruan live tidak membuat layar melompat; gunakan penanda halus |
| **Bahasa Indonesia** | Seluruh teks UI, format tanggal `dd MMM yyyy`, zona WIB |

---

## 2. Identitas Merek dan Logo

### 2.1 Hierarki Logo

| Logo | Peran | Prioritas |
|---|---|---|
| **BKI** (logo utama) | Identitas produk, selalu tampil | **Utama** |
| **Danantara Indonesia** | Endorser induk negara; tampil sebagai lockup dengan BKI di header (mengikuti pola bki.co.id) dan di footer | Sekunder |
| **IDSurvey** | Endorser holding jasa survei; tampil di footer "Part of" dan layar login | Sekunder |

Aturan hierarki: **BKI tidak pernah lebih kecil dari logo endorser.** Tinggi logo Danantara dan IDSurvey ≈ 70–80% tinggi logo BKI bila berdampingan.

### 2.2 Penempatan

| Lokasi | Komposisi | Versi logo |
|---|---|---|
| **Header aplikasi** (internal dan portal) | Kiri: logo BKI (atau lockup Danantara–BKI bila file resmi tersedia) + label "Komersil · Pontianak" | Putih di atas biru tua |
| **Layar Login** | Panel kiri hero biru tua dengan logo BKI putih besar; di bagian bawah baris "Bagian dari" + IDSurvey + Danantara | Putih di biru tua; berwarna di panel putih |
| **Footer** | Teks "Bagian dari" diikuti logo IDSurvey dan Danantara, lalu teks legal, kebijakan privasi | Putih di biru tua |
| **Email reminder** | Header putih/biru dengan logo BKI; footer logo IDSurvey dan Danantara kecil | Berwarna di putih |
| **PDF/ekspor laporan** | Kop: logo BKI kiri atas; footer: IDSurvey + Danantara kecil + nomor halaman | Berwarna |
| **Favicon dan ikon PWA** | Hanya lambang BKI (tanpa teks), latar biru tua | Lambang saja |

### 2.3 Aturan Penggunaan

1. Gunakan **berkas asli** dari BKI; jangan menggambar ulang, mengubah proporsi, memutar, memberi bayangan, outline, atau efek.
2. **Jarak aman** di sekeliling logo minimal setara tinggi huruf "B" pada logo BKI (nilai final ikut brand guideline).
3. **Ukuran minimum** awal: logo BKI 24 px tinggi (layar), 12 mm (cetak); logo endorser 20 px. Kalibrasi dengan guideline.
4. Di atas latar gelap pakai **versi putih**; di atas latar putih pakai **versi berwarna**. Jangan menaruh logo berwarna di atas biru tua.
5. Logo tidak boleh ditaruh di atas foto ramai tanpa overlay biru tua minimal 70%.
6. Warna merah Danantara **hanya** muncul di dalam logonya; tidak dijadikan warna aksen UI (menghindari kebingungan dengan status bahaya).
7. Jangan menampilkan logo klas atau elemen visual BKI Kelas pada produk ini.

### 2.4 Struktur Aset

```
/public/brand/
  bki-color.svg        bki-white.svg        bki-mark.svg   (lambang saja)
  idsurvey-color.svg   idsurvey-white.svg
  danantara-color.svg  danantara-white.svg
  lockup-danantara-bki-white.svg   (jika disediakan resmi)
  favicon.ico  apple-touch-icon.png  icon-192.png  icon-512.png
```
Semua aset **SVG** dengan `alt` bermakna: "Logo BKI", "Logo IDSurvey", "Logo Danantara Indonesia".

---

## 3. Warna

### 3.1 Palet Merek (nilai awal; kalibrasi dengan logo resmi)

| Token | Nilai awal | Hex final (isi setelah kalibrasi) | Pemakaian |
|---|---|---|---|
| `--brand-navy-900` | `#0A2540` | ______ | Header, sidebar, hero login, footer |
| `--brand-navy-800` | `#0D3159` | ______ | Hover pada area gelap |
| `--brand-blue-700` | `#0B4A9E` | ______ | **Warna primer**: tombol utama, tautan, fokus |
| `--brand-blue-600` | `#145DBF` | ______ | Hover tombol primer |
| `--brand-blue-500` | `#2A7BDB` | ______ | Grafik seri utama, ikon aktif |
| `--brand-blue-100` | `#E3EEFB` | ______ | Latar terpilih, baris hover |
| `--brand-blue-50`  | `#F2F7FD` | ______ | Latar halaman bagian |
| `--brand-cyan-500` | `#18A3C9` | ______ | Aksen sekunder grafik (opsional) |

### 3.2 Netral

| Token | Nilai | Pemakaian |
|---|---|---|
| `--gray-900` | `#101828` | Teks utama |
| `--gray-700` | `#344054` | Teks sekunder |
| `--gray-500` | `#667085` | Teks bantu, placeholder |
| `--gray-300` | `#D0D5DD` | Border input |
| `--gray-200` | `#E4E7EC` | Pemisah, border kartu |
| `--gray-100` | `#F2F4F7` | Latar zebra tabel |
| `--gray-50`  | `#F9FAFB` | Latar halaman |
| `--white`    | `#FFFFFF` | Kartu, input |

### 3.3 Warna Semantik Status Sertifikat

Selalu ditampilkan sebagai **badge: ikon + teks + warna** (tidak hanya warna).

| Status | Teks badge | Latar | Teks/border | Ikon (Lucide) |
|---|---|---|---|---|
| `AKTIF` | Aktif | `#E7F6EC` | `#0F7B3F` | `check-circle-2` |
| `AKAN_JATUH_TEMPO` | Akan Jatuh Tempo | `#FFF4DB` | `#9A5B00` | `clock-alert` |
| `KEDALUWARSA` | Kedaluwarsa | `#FDE8E7` | `#B42318` | `octagon-alert` |
| `DALAM_PERPANJANGAN` | Dalam Perpanjangan | `#E3EEFB` | `#0B4A9E` | `refresh-cw` |
| `DIPERPANJANG` | Diperpanjang | `#EEF0F3` | `#475467` | `archive` |
| `DICABUT` | Dicabut | `#EEF0F3` | `#475467` (coret ringan) | `ban` |

Warna umpan balik: sukses `#0F7B3F`, peringatan `#9A5B00`, bahaya `#B42318`, info `#0B4A9E`.

### 3.4 Kontras dan Mode Gelap
- Teks normal minimal **WCAG AA 4,5:1**, teks besar dan ikon 3:1. Verifikasi seluruh pasangan dengan alat kontras setelah hex final terisi.
- v1 hanya **mode terang** (konsisten dengan situs BKI). Token disiapkan agar mode gelap dapat ditambah (v2).

### 3.5 `tokens.css`

```css
:root {
  /* merek */
  --brand-navy-900:#0A2540; --brand-navy-800:#0D3159;
  --brand-blue-700:#0B4A9E; --brand-blue-600:#145DBF; --brand-blue-500:#2A7BDB;
  --brand-blue-100:#E3EEFB; --brand-blue-50:#F2F7FD; --brand-cyan-500:#18A3C9;
  /* netral */
  --gray-900:#101828; --gray-700:#344054; --gray-500:#667085;
  --gray-300:#D0D5DD; --gray-200:#E4E7EC; --gray-100:#F2F4F7; --gray-50:#F9FAFB; --white:#fff;
  /* semantik */
  --success:#0F7B3F; --warning:#9A5B00; --danger:#B42318; --info:#0B4A9E;
  /* peran */
  --bg-page:var(--gray-50); --bg-card:var(--white); --bg-chrome:var(--brand-navy-900);
  --text:var(--gray-900); --text-muted:var(--gray-500); --text-on-chrome:#fff;
  --primary:var(--brand-blue-700); --primary-hover:var(--brand-blue-600);
  --border:var(--gray-200); --focus-ring:0 0 0 3px rgba(42,123,219,.45);
  /* bentuk */
  --radius-sm:6px; --radius-md:8px; --radius-lg:12px;
  --shadow-sm:0 1px 2px rgba(16,24,40,.06);
  --shadow-md:0 4px 12px rgba(16,24,40,.08);
  /* font */
  --font-sans:"Inter","Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;
}
```

### 3.6 Pemetaan Tailwind

```js
// tailwind.config.js (potongan)
theme: { extend: {
  colors: {
    navy:  { 900:"var(--brand-navy-900)", 800:"var(--brand-navy-800)" },
    brand: { 700:"var(--brand-blue-700)", 600:"var(--brand-blue-600)", 500:"var(--brand-blue-500)",
             100:"var(--brand-blue-100)", 50:"var(--brand-blue-50)" },
  },
  fontFamily: { sans: ["var(--font-sans)"] },
  borderRadius: { md:"var(--radius-md)", lg:"var(--radius-lg)" },
}}
```

---

## 4. Tipografi

| Aspek | Ketentuan |
|---|---|
| Font | **Inter** (UI dan judul) sebagai pengganti sampai font resmi BKI dikonfirmasi; fallback `Segoe UI`, `system-ui`. Muat lokal (self-host) agar cepat |
| Angka | `font-variant-numeric: tabular-nums` pada tabel, KPI, tanggal |
| Bobot | 400 isi, 500 label/menu, 600 judul, 700 angka KPI |

| Gaya | Ukuran / tinggi baris | Bobot | Pemakaian |
|---|---|---|---|
| Display | 32 / 40 | 700 | Hero login |
| H1 | 24 / 32 | 600 | Judul halaman |
| H2 | 20 / 28 | 600 | Judul bagian |
| H3 | 16 / 24 | 600 | Judul kartu |
| Body | 14 / 22 | 400 | Isi, tabel (desktop) |
| Body-lg | 16 / 24 | 400 | Isi di ponsel |
| Caption | 12 / 18 | 500 | Label, badge, bantuan |
| KPI | 32 / 36 | 700 | Angka kartu ringkasan |

Teks isi pada ponsel minimal 16 px untuk input (mencegah zoom otomatis iOS).

---

## 5. Gaya Visual

- **Karakter:** korporat BUMN modern: bersih, biru tua, banyak ruang putih, sudut membulat sedang (8 px), bayangan halus.
- **Chrome gelap, konten terang:** header/sidebar biru tua (`--brand-navy-900`) dengan logo putih seperti bki.co.id; area kerja putih/abu muda.
- **Fotografi:** hanya pada layar login/hero; tema maritim-industri, inspeksi, instalasi; wajib overlay biru tua. Tidak ada foto stok orang berpose berlebihan.
- **Ikon:** Lucide, stroke 1,75 px, ukuran 16/20/24 px, warna mengikuti teks.
- **Grafik:** seri utama `--brand-blue-500`, pembanding `--brand-cyan-500`, status memakai warna semantik; label langsung/legenda jelas, tidak mengandalkan warna saja.
- **Gerak:** transisi 150–200 ms (hover, buka panel); tanpa parallax; hormati `prefers-reduced-motion`.
- **Pola dekoratif:** boleh satu pola garis gelombang tipis (opacity 6%) di hero login sebagai nuansa maritim; tidak di area kerja.

---

## 6. Layout dan Grid

| Breakpoint | Lebar | Kolom | Margin |
|---|---|---|---|
| Ponsel | < 640 px | 4 | 16 px |
| Tablet | 640–1023 px | 8 | 24 px |
| Desktop | 1024–1439 px | 12 | 32 px |
| Lebar | ≥ 1440 px | 12 (maks 1280 px konten) | otomatis |

Skala spasi: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64.

### 6.1 Shell Aplikasi Internal
```
┌─────────────────────────────────────────────────────────────────────┐
│ [BKI logo putih] Komersil · Pontianak   🔎 Cari…   ● Live  🔔  Nama ▾ │ ← header navy, 56 px
├───────────┬─────────────────────────────────────────────────────────┤
│ Dashboard │  Judul halaman                          [Aksi utama]     │
│ Perusahaan│  ─────────────────────────────────────────────────────  │
│ Sertifikat│  Konten (kartu, tabel, filter)                           │
│ Reminder  │                                                          │
│ Follow-up │                                                          │
│ Order     │                                                          │
│ Laporan   │                                                          │
│ Pengaturan│                                                          │
├───────────┴─────────────────────────────────────────────────────────┤
│ Bagian dari  [IDSurvey putih]  [Danantara putih]   © BKI · Privasi   │ ← footer tipis
└─────────────────────────────────────────────────────────────────────┘
```
Sidebar navy 240 px (collapse menjadi ikon 64 px). Item aktif: latar `--brand-navy-800` + garis kiri 3 px `--brand-blue-500`.

### 6.2 Shell Portal Customer (mobile-first)
- **Desktop:** header navy + tab horizontal (Dashboard · My Company · My Sertifikat · My Dokumen · Submission · My Order), konten maks 1200 px.
- **Ponsel:** header navy ringkas (logo BKI + lonceng + menu), **navigasi bawah** 5 ikon (Dashboard, Sertifikat, Dokumen, Submission, Lainnya).
- Footer "Bagian dari IDSurvey dan Danantara" di akhir halaman.

---

## 7. Komponen

### 7.1 Tombol
| Varian | Gaya | Pemakaian |
|---|---|---|
| Primer | Latar `--primary`, teks putih, tinggi 40 (ponsel 44) | Satu aksi utama per layar |
| Sekunder | Border `--gray-300`, teks `--gray-900` | Aksi pendukung |
| Tersier | Teks `--primary`, tanpa border | Tautan aksi |
| Bahaya | Latar `--danger` | Cabut, hapus (selalu dengan dialog konfirmasi) |
Fokus: `--focus-ring`. Status loading: spinner + teks "Menyimpan…", tombol dinonaktifkan.

### 7.2 Formulir
Label di atas input, wajib ditandai `*`, teks bantu 12 px, pesan galat merah dengan ikon di bawah input. Tanggal memakai pemilih dengan format `dd MMM yyyy`; unggah file dengan area tarik-lepas, daftar file, ukuran, progres, ikon hapus.

### 7.3 Tabel Data
Header latar `--gray-50`, teks 12 px kapital ringan; baris 48 px (padat 40 px); hover `--brand-blue-50`; kolom angka rata kanan; kolom **Sisa hari** diberi warna sesuai status; paginasi server-side; pada ponsel tabel berubah menjadi **kartu bertumpuk**.

### 7.4 Kartu KPI (Dashboard)
Ikon kecil, label, angka besar (KPI), keterangan "+n minggu ini". Empat kartu: Aktif (hijau), Akan Jatuh Tempo (kuning), Kedaluwarsa (merah), Dalam Perpanjangan (biru). Kartu dapat diklik untuk menyaring daftar.

### 7.5 Timeline Sertifikat
Garis vertikal 2 px `--gray-200`, titik 10 px berwarna jenis peristiwa: Terbit (hijau), Reminder (biru), Follow-up (kuning), Perpanjangan (biru tua), Kedaluwarsa (merah). Setiap entri: ikon, judul, waktu relatif + tanggal absolut (WIB).

### 7.6 Indikator Realtime
| Keadaan | Tampilan |
|---|---|
| Tersambung | Titik hijau 8 px + "Live" |
| Menyambung ulang | Titik kuning berkedip lambat + "Menyambung ulang…" |
| Terputus | Titik abu + "Offline (data mungkin tertunda)" + tombol Muat ulang |
Perubahan data masuk: baris yang berubah disorot `--brand-blue-100` selama 2 detik. Bila pengguna sedang mengisi formulir: tampilkan banner "Data diperbarui oleh pengguna lain — Muat ulang" tanpa menimpa isian.

### 7.7 Notifikasi
Lonceng dengan lencana angka (maks "99+"), panel dropdown daftar 10 terbaru, tautan "Lihat semua", tandai semua dibaca. Toast muncul kanan atas (desktop) / atas (ponsel) 5 detik.

### 7.8 Stepper Submission (Portal)
Empat langkah horizontal (ponsel: indikator "Langkah 2 dari 4"): **Jenis Sertifikasi → Data → Dokumen → Tinjau**. Langkah pertama berupa **kartu jenis sertifikasi** (ikon, nama, deskripsi singkat), bukan pemilihan kapal.

### 7.9 Dialog, Empty State, Skeleton
Dialog lebar 480/640 px, judul + isi + dua tombol (batal kiri, aksi kanan). Empty state: ikon, kalimat ramah, satu tombol aksi. Skeleton untuk tabel dan kartu saat memuat (bukan spinner penuh halaman).

---

## 8. Halaman Kunci (Wireframe)

### 8.1 Login (kedua aplikasi)
```
┌──────────────────────────────┬─────────────────────────────────┐
│ [BKI putih]                  │   Masuk                          │
│                              │   Email  [______________]        │
│  Pantau sertifikat           │   Kata sandi [__________] 👁     │
│  BKI Komersil Anda,          │   [ Masuk ]   Lupa kata sandi?   │
│  kapan saja.                 │                                  │
│  (hero navy + overlay foto)  │   (portal) Akun dibuat lewat      │
│                              │   undangan BKI Komersil.         │
│  Bagian dari [IDSurvey]      │                                  │
│  [Danantara]                 │   Bantuan: cs@bki.co.id          │
└──────────────────────────────┴─────────────────────────────────┘
```

### 8.2 Dashboard Portal
```
 Halo, PT Contoh Sejahtera                       ● Live
 ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐
 │ Aktif  │ │ Akan   │ │ Kedalu-│ │ Dalam  │
 │  12    │ │ JT  3  │ │ warsa 1│ │ Perp. 2│
 └────────┘ └────────┘ └────────┘ └────────┘
 Perlu Perhatian
 ┌──────────────────────────────────────────────────────────────┐
 │ ⚠ K3 · No. 123/…   berlaku s.d. 14 Jan 2027  · 38 hari  [Ajukan Perpanjangan] │
 │ ⛔ Penangkal Petir · 077/… kedaluwarsa 02 Des 2026 · −5 hari [Ajukan Perpanjangan] │
 └──────────────────────────────────────────────────────────────┘
 Jatuh tempo 12 bulan ke depan  ▇ ▂ ▁ ▃ ▁ ▁ ▅ …        Notifikasi terbaru
```

### 8.3 Detail Sertifikat
Header: jenis + nomor + badge status + penghitung "38 hari lagi". Tab: **Data · Dokumen · Timeline · Reminder** (Reminder hanya di internal). Sisi kanan: kartu "Account Officer BKI" dengan kontak, dan tombol **Ajukan Perpanjangan** (portal) / **Kirim Reminder** (internal).

### 8.4 Daftar Sertifikat (Internal)
Toolbar: pencarian, filter (perusahaan, jenis, status, rentang jatuh tempo, AO), tombol **+ Sertifikat**, **Import Excel**, **Ekspor**. Tabel kolom: Perusahaan, Jenis, Nomor, Terbit, Berlaku s.d., Sisa hari, Status, AO, Aksi. Pilih banyak baris → aksi massal "Kirim reminder".

---

## 9. Konten dan Microcopy

| Konteks | Teks |
|---|---|
| Nama produk | "CertTrack · BKI Komersil" |
| Tag header | "Komersil · Pontianak" |
| Reminder 30 hari | "Sertifikat {jenis} nomor {nomor} milik {perusahaan} akan berakhir pada {tanggal} ({sisa} hari lagi). Ajukan perpanjangan melalui portal atau hubungi {kontak_ao}." |
| Sudah kedaluwarsa | "Sertifikat telah berakhir sejak {tanggal}. Segera ajukan perpanjangan agar layanan Anda tidak terganggu." |
| Kosong (sertifikat) | "Belum ada sertifikat tercatat. Hubungi Account Officer BKI Komersil Anda." |
| Galat umum | "Terjadi kendala. Coba lagi beberapa saat atau hubungi cs@bki.co.id." |
| Konflik data | "Data sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru." |

Gaya bahasa: formal, ramah, kalimat aktif, hindari singkatan internal. Tanggal `07 Des 2026`; waktu `14.30 WIB`; angka `1.250.000`.

### 9.1 Email
Lebar 600 px; header putih dengan logo BKI berwarna; judul 20 px; kartu ringkasan sertifikat (jenis, nomor, tanggal, sisa hari + badge); satu tombol primer "Buka Portal"; footer: logo IDSurvey dan Danantara kecil, alamat BKI, tautan berhenti menerima email, teks legal. Uji di Gmail dan Outlook; sertakan versi teks polos.

### 9.2 PDF/Ekspor
A4, margin 20 mm, kop logo BKI, judul laporan, periode, tanggal cetak (WIB), tabel dengan header berulang, footer endorser + "Halaman x dari y".

---

## 10. Aksesibilitas dan Responsif

- Target kontras AA; fokus terlihat pada semua kontrol; urutan Tab logis; `aria-live="polite"` untuk notifikasi realtime dan toast.
- Badge status memakai ikon + teks; grafik punya tabel alternatif.
- Seluruh fungsi dapat dipakai dengan keyboard; dialog menjebak fokus dan menutup dengan Esc.
- Target sentuh ≥ 44 × 44 px di portal; input 16 px di ponsel.
- Uji pada lebar 360, 768, 1280, 1440 px; Chrome, Edge, Safari iOS, Chrome Android.
- Hormati `prefers-reduced-motion`; teks tidak boleh dikunci pada gambar.

---

## 11. Implementasi

| Hal | Ketentuan |
|---|---|
| Stack UI | Next.js + Tailwind + shadcn/ui; token dari `tokens.css`; ikon `lucide-react` |
| Struktur | `/styles/tokens.css`, `/components/ui/*` (komponen dasar), `/components/brand/Logo.tsx` (komponen logo dengan prop `variant="color|white|mark"` dan `size`) |
| Komponen logo | Satu-satunya tempat yang boleh me-render logo; menegakkan jarak aman dan ukuran minimum |
| Pengujian visual | Storybook + uji snapshot untuk Button, Badge status, Tabel, KPI, Stepper |
| Performa | Font self-host `font-display: swap`; SVG logo inline/di-cache; LCP < 2,5 detik |

---

## 12. Checklist Kepatuhan Merek (sebelum rilis)

- [ ] Logo BKI, IDSurvey, Danantara memakai berkas resmi, versi benar (putih di gelap, berwarna di terang)
- [ ] Jarak aman dan ukuran minimum sesuai brand guideline
- [ ] Hex final terisi di tabel 3.1 dan `tokens.css` diperbarui
- [ ] Font sesuai guideline (atau persetujuan memakai Inter)
- [ ] Tidak ada istilah/logo klas di UI, email, PDF
- [ ] Merah Danantara tidak dipakai sebagai warna UI
- [ ] Kontras AA lolos untuk seluruh pasangan warna
- [ ] Persetujuan Corporate Communication BKI atas penggunaan logo endorser
- [ ] Email dan PDF diuji dengan kop dan footer lengkap

## 13. Aset dan Keputusan yang Dibutuhkan

| # | Kebutuhan | Pemilik |
|---|---|---|
| 1 | File logo resmi BKI, IDSurvey, Danantara (SVG, versi berwarna dan putih) | Corporate Communication BKI |
| 2 | Brand guideline: hex, font, jarak aman, ukuran minimum | Corporate Communication BKI |
| 3 | Ada tidaknya lockup resmi Danantara–BKI untuk header | Corporate Communication BKI |
| 4 | Persetujuan penggunaan logo endorser pada aplikasi cabang | Manajemen cabang / Corporate Communication |
| 5 | Foto hero (maritim/industri) berlisensi milik BKI | Marketing BKI Komersil |
