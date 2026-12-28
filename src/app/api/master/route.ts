import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  createDefaultMasterCatalog,
  ensureMasterCatalog,
  syncCertificateTypesWithProducts,
} from "@/lib/master-catalog-defaults";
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
            const mcSync = ensureMasterCatalog(db);
            const pIdx = mcSync.products.findIndex(
              (p) => p.code.toUpperCase() === code
            );
            if (pIdx >= 0) {
              mcSync.products[pIdx] = {
                ...mcSync.products[pIdx],
                code,
                name,
                is_active: updated.is_active,
              };
            } else {
              mcSync.products.push({
                id: `prod-${crypto.randomUUID().slice(0, 8)}`,
                code,
                name,
                is_active: updated.is_active,
              });
            }
            mcSync.updated_at = now;
            appendAudit(db, user, "UPDATE", "certificate_types", updated.id, before, updated);
            return { certificateType: updated, master_catalog: mcSync };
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
            const mcSync = ensureMasterCatalog(db);
            if (!mcSync.products.some((p) => p.code.toUpperCase() === code)) {
              mcSync.products.push({
                id: `prod-${crypto.randomUUID().slice(0, 8)}`,
                code,
                name,
                is_active: true,
              });
              mcSync.updated_at = now;
            }
            appendAudit(db, user, "INSERT", "certificate_types", created.id, null, created);
            return { certificateType: created, master_catalog: mcSync };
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

        const mc = ensureMasterCatalog(db);
        const mode = body.action === "delete" ? "delete" : "upsert";

        if (kind === "document_code") {
          if (mode === "delete") {
            const id = String(body.id ?? "");
            const idx = mc.document_codes.findIndex((d) => d.id === id);
            if (idx === -1) throw new Error("Kode dokumen tidak ditemukan.");
            const [removed] = mc.document_codes.splice(idx, 1);
            mc.updated_at = now;
            appendAudit(db, user, "DELETE", "master_document_codes", id, removed, null);
            return { master_catalog: mc };
          }
          const code = String(body.code ?? "").trim();
          const name = String(body.name ?? "").trim();
          const category = body.category ? String(body.category).trim() : null;
          if (!code || !name) throw new Error("Kode dan nama dokumen wajib diisi.");

          if (body.id) {
            const idx = mc.document_codes.findIndex((d) => d.id === body.id);
            if (idx === -1) throw new Error("Kode dokumen tidak ditemukan.");
            const before = { ...mc.document_codes[idx] };
            const dup = mc.document_codes.some(
              (d) => d.id !== body.id && d.code.toLowerCase() === code.toLowerCase()
            );
            if (dup) throw new Error(`Kode dokumen "${code}" sudah terdaftar.`);
            mc.document_codes[idx] = {
              ...before,
              code,
              name,
              category,
              is_active: body.is_active !== undefined ? Boolean(body.is_active) : before.is_active,
            };
            mc.updated_at = now;
            appendAudit(db, user, "UPDATE", "master_document_codes", before.id, before, mc.document_codes[idx]);
            return { master_catalog: mc };
          }
          if (mc.document_codes.some((d) => d.code.toLowerCase() === code.toLowerCase())) {
            throw new Error(`Kode dokumen "${code}" sudah terdaftar.`);
          }
          const created = {
            id: `doc-${crypto.randomUUID().slice(0, 8)}`,
            code,
            name,
            category,
            is_active: true,
          };
          mc.document_codes.push(created);
          mc.updated_at = now;
          appendAudit(db, user, "INSERT", "master_document_codes", created.id, null, created);
          return { master_catalog: mc };
        }

        if (kind === "competency_code" || kind === "market_code" || kind === "product") {
          const listKey =
            kind === "competency_code"
              ? "competency_codes"
              : kind === "market_code"
                ? "market_codes"
                : "products";
          const label =
            kind === "competency_code"
              ? "Kompetensi"
              : kind === "market_code"
                ? "Pasar"
                : "Produk Sertifikat";
          const list = mc[listKey];

          if (mode === "delete") {
            const id = String(body.id ?? "");
            const idx = list.findIndex((item) => item.id === id);
            if (idx === -1) throw new Error(`${label} tidak ditemukan.`);
            const [removed] = list.splice(idx, 1);
            mc.updated_at = now;
            if (kind === "product") syncCertificateTypesWithProducts(db, now);
            appendAudit(db, user, "DELETE", `master_${listKey}`, id, removed, null);
            return { master_catalog: mc, certificate_types: db.certificate_types };
          }

          const code = String(body.code ?? "").trim().toUpperCase();
          const name = String(body.name ?? "").trim();
          if (!code || !name) throw new Error(`Kode dan nama ${label} wajib diisi.`);

          if (body.id) {
            const idx = list.findIndex((item) => item.id === body.id);
            if (idx === -1) throw new Error(`${label} tidak ditemukan.`);
            const before = { ...list[idx] };
            const dup = list.some(
              (item) => item.id !== body.id && item.code.toLowerCase() === code.toLowerCase()
            );
            if (dup) throw new Error(`Kode "${code}" sudah terdaftar.`);
            list[idx] = {
              ...before,
              code,
              name,
              is_active: body.is_active !== undefined ? Boolean(body.is_active) : before.is_active,
            };
            mc.updated_at = now;
            if (kind === "product") syncCertificateTypesWithProducts(db, now);
            appendAudit(db, user, "UPDATE", `master_${listKey}`, before.id, before, list[idx]);
            return { master_catalog: mc, certificate_types: db.certificate_types };
          }

          if (list.some((item) => item.code.toLowerCase() === code.toLowerCase())) {
            throw new Error(`Kode "${code}" sudah terdaftar.`);
          }
          const created = {
            id: `${kind.slice(0, 4)}-${crypto.randomUUID().slice(0, 8)}`,
            code,
            name,
            is_active: true,
          };
          list.push(created);
          mc.updated_at = now;
          if (kind === "product") syncCertificateTypesWithProducts(db, now);
          appendAudit(db, user, "INSERT", `master_${listKey}`, created.id, null, created);
          return { master_catalog: mc, certificate_types: db.certificate_types };
        }

        if (kind === "inspector") {
          if (mode === "delete") {
            const id = String(body.id ?? "");
            const idx = mc.inspectors.findIndex((i) => i.id === id);
            if (idx === -1) throw new Error("Data inspektur tidak ditemukan.");
            const [removed] = mc.inspectors.splice(idx, 1);
            mc.updated_at = now;
            appendAudit(db, user, "DELETE", "master_inspectors", id, removed, null);
            return { master_catalog: mc };
          }

          const name = String(body.name ?? "").replace(/\s+/g, " ").trim();
          const code = body.code ? String(body.code).trim().toUpperCase() : null;
          const specialization = body.specialization
            ? String(body.specialization).trim()
            : null;
          if (!name) throw new Error("Nama inspektur wajib diisi.");

          if (body.id) {
            const idx = mc.inspectors.findIndex((i) => i.id === body.id);
            if (idx === -1) throw new Error("Data inspektur tidak ditemukan.");
            const before = { ...mc.inspectors[idx] };
            mc.inspectors[idx] = {
              ...before,
              name,
              code: code ?? before.code ?? null,
              specialization,
              is_active: body.is_active !== undefined ? Boolean(body.is_active) : before.is_active,
            };
            mc.updated_at = now;
            appendAudit(db, user, "UPDATE", "master_inspectors", before.id, before, mc.inspectors[idx]);
            return { master_catalog: mc };
          }

          if (mc.inspectors.some((i) => i.name.toUpperCase() === name.toUpperCase())) {
            throw new Error(`Inspektur "${name}" sudah terdaftar.`);
          }
          const created = {
            id: `insp-${crypto.randomUUID().slice(0, 8)}`,
            name,
            code: code || `INSP-${String(mc.inspectors.length + 1).padStart(3, "0")}`,
            specialization,
            is_active: true,
          };
          mc.inspectors.unshift(created);
          mc.updated_at = now;
          appendAudit(db, user, "INSERT", "master_inspectors", created.id, null, created);
          return { master_catalog: mc };
        }

        if (kind === "reset_master_catalog") {
          const defaults = createDefaultMasterCatalog();
          db.master_catalog = defaults;
          syncCertificateTypesWithProducts(db, now);
          appendAudit(db, user, "UPDATE", "master_catalog", "1", null, {
            reset: true,
            products: defaults.products.length,
            inspectors: defaults.inspectors.length,
          });
          return { master_catalog: defaults, certificate_types: db.certificate_types };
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
