-- Migrasi 014: Data Seed Awal BKI Komersil Pontianak
insert into public.reminder_profiles(name, offsets_days, channels)
values ('Standar 90-60-30-14-7-1 / +1 +7', '{-90,-60,-30,-14,-7,-1,1,7}', '{EMAIL,INAPP}');

insert into public.certificate_types(code, name, category, default_validity_months, has_periodic_inspection,
                                     expiring_threshold_days, reminder_profile_id, required_documents)
select v.code, v.name, v.category, v.months, v.periodic, 90, p.id, v.docs::jsonb
from public.reminder_profiles p,
     (values
       ('K3',   'Sertifikasi K3',       'K3',             12, true,  '[{"key":"surat_permohonan","label":"Surat permohonan","required":true}]'),
       ('PETIR','Penangkal Petir',      'Proteksi Petir', 12, true,  '[{"key":"gambar_instalasi","label":"Gambar instalasi","required":false}]')
     ) as v(code, name, category, months, periodic, docs)
where p.name like 'Standar%';

insert into public.reminder_templates(channel, phase, subject, body) values
 ('EMAIL','SEBELUM','Pengingat: sertifikat {jenis_sertifikat} berakhir {tanggal_jatuh_tempo}',
  'Yth. {nama_pic},' || E'\n\n' ||
  'Sertifikat {jenis_sertifikat} nomor {nomor_sertifikat} milik {nama_perusahaan} akan berakhir pada {tanggal_jatuh_tempo} ({sisa_hari} hari lagi). ' ||
  'Ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao}.' || E'\n\nSalam,\nBKI Komersil Pontianak'),
 ('EMAIL','SESUDAH','Sertifikat {jenis_sertifikat} telah berakhir',
  'Yth. {nama_pic},' || E'\n\n' ||
  'Sertifikat {jenis_sertifikat} nomor {nomor_sertifikat} telah berakhir sejak {tanggal_jatuh_tempo}. ' ||
  'Segera ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao}.' || E'\n\nSalam,\nBKI Komersil Pontianak'),
 ('INAPP','SEBELUM',null,'Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) berakhir {tanggal_jatuh_tempo}, {sisa_hari} hari lagi.'),
 ('INAPP','SESUDAH',null,'Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) telah berakhir sejak {tanggal_jatuh_tempo}.');

insert into public.app_settings(key, value) values
 ('reminder_send_window', '{"start":"07:00","end":"17:00","tz":"Asia/Pontianak"}'),
 ('portal_base_url',      '"https://portal.example.id"');
