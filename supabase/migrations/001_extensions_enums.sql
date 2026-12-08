-- CertTrack BKI Komersil Pontianak: Migrasi 001 (Ekstensi & Enum)
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create extension if not exists pg_cron;
create schema if not exists app;

create type staff_role        as enum ('super_admin','admin_data','marketing','surveyor','viewer');
create type portal_role       as enum ('company_admin','company_staff','company_viewer');
create type user_status       as enum ('aktif','nonaktif','diundang');
create type cert_status       as enum ('AKTIF','AKAN_JATUH_TEMPO','KEDALUWARSA','DALAM_PERPANJANGAN','DIPERPANJANG','DICABUT');
create type reminder_channel  as enum ('EMAIL','WHATSAPP','INAPP');
create type reminder_status   as enum ('ANTRI','TERKIRIM','GAGAL','DIBATALKAN','DILEWATI');
create type reminder_phase    as enum ('SEBELUM','SESUDAH');
create type doc_category      as enum ('SERTIFIKAT','LAPORAN_PEMERIKSAAN','LAMPIRAN','DIUNGGAH_CUSTOMER','LAINNYA');
create type followup_stage    as enum ('BELUM_DIHUBUNGI','SUDAH_DIHUBUNGI','MENUNGGU_DOKUMEN','PENAWARAN','SETUJU','DIJADWALKAN','SELESAI','BATAL');
create type submission_type   as enum ('BARU','PERPANJANGAN');
create type submission_status as enum ('DRAF','DIKIRIM','DITINJAU','PERLU_PERBAIKAN','DITERIMA','DITOLAK');
create type order_status      as enum ('DITERIMA','PENJADWALAN','PEMERIKSAAN','PENERBITAN','SELESAI','DIBATALKAN');
create type notif_audience    as enum ('PORTAL','STAFF');
create type notif_type        as enum ('REMINDER','SERTIFIKAT','DOKUMEN','SUBMISSION','ORDER','PESAN','SISTEM');
