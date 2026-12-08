import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import {
  appendAudit,
  mutateDb,
  planRemindersForCertificate,
  renderTemplateText,
} from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";
import { ReminderChannel, ReminderPhase } from "@/lib/types";

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });

  const body = await req.json();
  const kind = String(body.kind ?? "");

  if (kind === "template_test_send") {
    const recipient = String(body.recipient ?? user.email).trim();
    const subject = renderTemplateText(String(body.subject ?? "Uji Template CertTrack"), {
      nama_perusahaan: "PT Contoh Sejahtera Pontianak",
      jenis_sertifikat: "Sertifikasi K3 Umum",
      nomor_sertifikat: "BKI-PTK/K3/2026/0001",
      tanggal_jatuh_tempo: "14 Jan 2027",
      sisa_hari: "30",
      nama_pic: "Budi Santoso",
      link_portal: "https://portal.bkikomersil-ptk.id/sertifikat/demo",
      kontak_ao: `${user.full_name} (${user.phone || user.email})`,
    });
    const renderedBody = renderTemplateText(String(body.body ?? ""), {
      nama_perusahaan: "PT Contoh Sejahtera Pontianak",
      jenis_sertifikat: "Sertifikasi K3 Umum",
      nomor_sertifikat: "BKI-PTK/K3/2026/0001",
      tanggal_jatuh_tempo: "14 Jan 2027",
      sisa_hari: "30",
      nama_pic: "Budi Santoso",
      link_portal: "https://portal.bkikomersil-ptk.id/sertifikat/demo",
      kontak_ao: `${user.full_name} (${user.phone || user.email})`,
    });
    return NextResponse.json({
      ok: true,
      message: `Tes kirim berhasil disimulasikan ke ${recipient}`,
      preview: { recipient, subject, body: renderedBody },
    });
  }

  if (!hasPermission(user.role, "master:write")) {
    return NextResponse.json(
      { error: "Hanya Super Admin yang dapat mengelola master data." },
      { status: 403 }
    );
  }

  try {
    const result = await mutateDb(
      (db) => {
        const now = new Date().toISOString();

        if (kind === "certificate_type") {
          const code = String(body.code ?? "").trim().toUpperCase();
          const name = String(body.name ?? "").trim();
          if (!code || !name) throw new Error("Kode dan nama jenis sertifikasi wajib diisi.");

          if (body.id) {
            const idx = db.certificate_types.findIndex((t) => t.id === body.id);
            if (idx === -1) throw new Error("Jenis sertifikasi tidak ditemukan.");
            const before = { ...db.certificate_types[idx] };
            const updated = {
              ...before,
              code,
              name,
              category: body.category ? String(body.category).trim() : null,
              description: body.description ? String(body.description).trim() : null,
              default_validity_months: Number(body.default_validity_months) || 12,
              has_periodic_inspection: Boolean(body.has_periodic_inspection),
              inspection_interval_months: body.has_periodic_inspection
                ? Number(body.inspection_interval_months) || 12
                : null,
              expiring_threshold_days: Number(body.expiring_threshold_days ?? 90),
              required_documents: Array.isArray(body.required_documents)
                ? body.required_documents
                : before.required_documents,
              reminder_profile_id: body.reminder_profile_id || null,
              is_active: body.is_active !== undefined ? Boolean(body.is_active) : before.is_active,
              updated_at: now,
              version: before.version + 1,
            };
            db.certificate_types[idx] = updated;
            appendAudit(db, user, "UPDATE", "certificate_types", updated.id, before, updated);
            return { certificateType: updated };
          } else {
            if (db.certificate_types.some((t) => t.code === code)) {
              throw new Error(`Kode jenis "${code}" sudah digunakan.`);
            }
            const created = {
              id: crypto.randomUUID(),
              code,
              name,
              category: body.category ? String(body.category).trim() : "Lainnya",
              description: body.description ? String(body.description).trim() : null,
              default_validity_months: Number(body.default_validity_months) || 12,
              has_periodic_inspection: Boolean(body.has_periodic_inspection),
              inspection_interval_months: body.has_periodic_inspection
                ? Number(body.inspection_interval_months) || 12
                : null,
              expiring_threshold_days: Number(body.expiring_threshold_days ?? 90),
              required_documents: Array.isArray(body.required_documents)
                ? body.required_documents
                : [],
              reminder_profile_id:
                body.reminder_profile_id || db.reminder_profiles[0]?.id || null,
              is_active: true,
              created_at: now,
              updated_at: now,
              version: 1,
            };
            db.certificate_types.push(created);
            appendAudit(db, user, "INSERT", "certificate_types", created.id, null, created);
            return { certificateType: created };
          }
        }

        if (kind === "reminder_profile") {
          const name = String(body.name ?? "").trim();
          const offsets = Array.isArray(body.offsets_days)
            ? (body.offsets_days as number[]).map(Number).filter((n) => !Number.isNaN(n))
            : [];
          const channels = Array.isArray(body.channels)
            ? (body.channels as ReminderChannel[])
            : (["EMAIL", "INAPP"] as ReminderChannel[]);
          if (!name || offsets.length === 0) {
            throw new Error("Nama profil dan minimal satu jadwal offset hari wajib diisi.");
          }

          if (body.id) {
            const idx = db.reminder_profiles.findIndex((p) => p.id === body.id);
            if (idx === -1) throw new Error("Profil reminder tidak ditemukan.");
            const before = { ...db.reminder_profiles[idx] };
            const updated = {
              ...before,
              name,
              offsets_days: Array.from(new Set(offsets)).sort((a, b) => a - b),
              channels,
              is_active: body.is_active !== undefined ? Boolean(body.is_active) : before.is_active,
              updated_at: now,
              version: before.version + 1,
            };
            db.reminder_profiles[idx] = updated;
            // Rencanakan ulang sertifikat terkait
            for (const c of db.certificates) {
              if (!c.deleted_at) planRemindersForCertificate(db, c.id);
            }
            appendAudit(db, user, "UPDATE", "reminder_profiles", updated.id, before, updated);
            return { reminderProfile: updated };
          } else {
            const created = {
              id: crypto.randomUUID(),
              name,
              offsets_days: Array.from(new Set(offsets)).sort((a, b) => a - b),
              channels,
              is_active: true,
              created_at: now,
              updated_at: now,
              version: 1,
            };
            db.reminder_profiles.push(created);
            appendAudit(db, user, "INSERT", "reminder_profiles", created.id, null, created);
            return { reminderProfile: created };
          }
        }

        if (kind === "reminder_template") {
          const channel = (body.channel as ReminderChannel) || "EMAIL";
          const phase = (body.phase as ReminderPhase) || "SEBELUM";
          const text = String(body.body ?? "").trim();
          if (!text) throw new Error("Isi pesan template wajib diisi.");

          if (body.id) {
            const idx = db.reminder_templates.findIndex((t) => t.id === body.id);
            if (idx === -1) throw new Error("Template tidak ditemukan.");
            const before = { ...db.reminder_templates[idx] };
            const updated = {
              ...before,
              channel,
              phase,
              subject: channel === "EMAIL" ? String(body.subject ?? "").trim() || null : null,
              body: text,
              is_active: body.is_active !== undefined ? Boolean(body.is_active) : before.is_active,
              updated_at: now,
              version: before.version + 1,
            };
            db.reminder_templates[idx] = updated;
            appendAudit(db, user, "UPDATE", "reminder_templates", updated.id, before, updated);
            return { template: updated };
          } else {
            const created = {
              id: crypto.randomUUID(),
              profile_id: null,
              channel,
              phase,
              language: "id",
              subject: channel === "EMAIL" ? String(body.subject ?? "").trim() || null : null,
              body: text,
              is_active: true,
              created_at: now,
              updated_at: now,
              version: 1,
            };
            db.reminder_templates.push(created);
            appendAudit(db, user, "INSERT", "reminder_templates", created.id, null, created);
            return { template: created };
          }
        }

        throw new Error("Jenis master data tidak valid.");
      },
      { entity: "master", action: "UPDATE" }
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan master data." },
      { status: 400 }
    );
  }
}
