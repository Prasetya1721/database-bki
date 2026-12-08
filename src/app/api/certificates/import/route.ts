import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import {
  appendAudit,
  mutateDb,
  planRemindersForCertificate,
  readDb,
  syncCertificateStatus,
} from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";
import { createManualReminder } from "@/lib/server/db";
import { ReminderChannel } from "@/lib/types";

interface ImportRowInput {
  rowNo: number;
  company_code?: string;
  company_name?: string;
  type_code?: string;
  certificate_number?: string;
  object_description?: string;
  location?: string;
  issue_date?: string;
  valid_until?: string;
}

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });

  const body = await req.json();

  // Kirim reminder massal
  if (body.action === "bulk_reminder") {
    if (!hasPermission(user.role, "reminder:send_manual")) {
      return NextResponse.json({ error: "Izin kirim reminder massal ditolak." }, { status: 403 });
    }
    const ids = Array.isArray(body.certificate_ids) ? (body.certificate_ids as string[]) : [];
    const channel: ReminderChannel =
      body.channel === "WHATSAPP" || body.channel === "INAPP" ? body.channel : "EMAIL";
    if (ids.length === 0) {
      return NextResponse.json({ error: "Pilih minimal satu sertifikat." }, { status: 400 });
    }
    const summary = await mutateDb(
      (db) => {
        let sent = 0;
        let failed = 0;
        for (const certId of ids) {
          const cert = db.certificates.find((c) => c.id === certId && !c.deleted_at);
          if (!cert) continue;
          const r = createManualReminder(db, cert, channel, user.id);
          if (r.status === "TERKIRIM") sent++;
          else failed++;
        }
        return { sent, failed };
      },
      { entity: "reminders", action: "INSERT", summary: `Reminder massal (${ids.length} sertifikat)` }
    );
    return NextResponse.json(summary);
  }

  // Validasi & Import Excel
  if (!hasPermission(user.role, "certificate:write")) {
    return NextResponse.json({ error: "Izin import data sertifikat ditolak." }, { status: 403 });
  }

  const rows = Array.isArray(body.rows) ? (body.rows as ImportRowInput[]) : [];
  const commit = Boolean(body.commit);
  if (rows.length === 0) {
    return NextResponse.json({ error: "Tidak ada baris data pada file." }, { status: 400 });
  }

  const dbSnapshot = await readDb();
  const seenKeys = new Set<string>();

  const evaluated = rows.map((row, index) => {
    const errors: string[] = [];
    const rowNo = row.rowNo || index + 2;
    const companyKey = (row.company_code || "").trim().toLowerCase();
    const companyNameKey = (row.company_name || "").trim().toLowerCase();
    const company = dbSnapshot.companies.find(
      (c) =>
        !c.deleted_at &&
        ((companyKey && c.code?.toLowerCase() === companyKey) ||
          (companyNameKey && c.name.toLowerCase() === companyNameKey))
    );
    if (!company) {
      errors.push("Perusahaan tidak ditemukan (cek kode atau nama perusahaan)");
    }

    const typeCode = (row.type_code || "").trim().toLowerCase();
    const certType = dbSnapshot.certificate_types.find(
      (t) => t.code.toLowerCase() === typeCode || t.name.toLowerCase() === typeCode
    );
    if (!certType) {
      errors.push(`Jenis sertifikasi "${row.type_code || ""}" tidak ditemukan di master`);
    }

    const certNumber = (row.certificate_number || "").trim();
    if (!certNumber) {
      errors.push("Nomor sertifikat wajib diisi");
    }

    const issueDate = (row.issue_date || "").trim();
    const validUntil = (row.valid_until || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
      errors.push("Format tanggal terbit harus YYYY-MM-DD");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
      errors.push("Format tanggal berlaku harus YYYY-MM-DD");
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(issueDate) && /^\d{4}-\d{2}-\d{2}$/.test(validUntil) && validUntil <= issueDate) {
      errors.push("Tanggal berlaku harus setelah tanggal terbit");
    }

    if (certType && certNumber) {
      const dupInDb = dbSnapshot.certificates.some(
        (c) =>
          !c.deleted_at &&
          c.certificate_type_id === certType.id &&
          c.certificate_number.toLowerCase() === certNumber.toLowerCase()
      );
      if (dupInDb) {
        errors.push(`Nomor "${certNumber}" sudah ada di database`);
      }
      const key = `${certType.id}::${certNumber.toLowerCase()}`;
      if (seenKeys.has(key)) {
        errors.push(`Nomor "${certNumber}" duplikat di dalam file import`);
      }
      seenKeys.add(key);
    }

    return {
      rowNo,
      raw: row,
      companyId: company?.id ?? null,
      companyName: company?.name ?? row.company_name ?? "-",
      typeId: certType?.id ?? null,
      typeName: certType?.name ?? row.type_code ?? "-",
      isValid: errors.length === 0,
      errors,
    };
  });

  const invalidRows = evaluated.filter((r) => !r.isValid);

  if (!commit) {
    return NextResponse.json({
      total: evaluated.length,
      validCount: evaluated.length - invalidRows.length,
      invalidCount: invalidRows.length,
      rows: evaluated,
    });
  }

  // Aturan PRD 12.8: tolak jika masih ada baris tidak valid (tidak menyimpan sebagian secara diam-diam)
  if (invalidRows.length > 0) {
    return NextResponse.json(
      {
        error: `Import ditolak: terdapat ${invalidRows.length} baris tidak valid. Perbaiki semua baris sebelum menyimpan.`,
        rows: evaluated,
      },
      { status: 400 }
    );
  }

  const inserted = await mutateDb(
    (db) => {
      const now = new Date().toISOString();
      let count = 0;
      for (const item of evaluated) {
        const company = db.companies.find((c) => c.id === item.companyId);
        const record = syncCertificateStatus(db, {
          id: crypto.randomUUID(),
          company_id: item.companyId!,
          certificate_type_id: item.typeId!,
          certificate_number: item.raw.certificate_number!.trim(),
          object_description: item.raw.object_description?.trim() || null,
          location: item.raw.location?.trim() || null,
          issue_date: item.raw.issue_date!.trim(),
          valid_until: item.raw.valid_until!.trim(),
          next_inspection_date: null,
          status: "AKTIF",
          renewed_from_id: null,
          superseded_by_id: null,
          renewal_in_progress: false,
          revoked_at: null,
          revoked_reason: null,
          account_officer_id: company?.account_officer_id || null,
          reminder_paused_until: null,
          pause_reason: null,
          source: "import",
          created_at: now,
          updated_at: now,
          created_by: user.id,
          updated_by: user.id,
          version: 1,
          deleted_at: null,
        });
        db.certificates.unshift(record);
        planRemindersForCertificate(db, record.id);
        count++;
      }
      appendAudit(db, user, "INSERT", "certificates_import", null, null, {
        imported_count: count,
      });
      return count;
    },
    { entity: "certificates", action: "INSERT", summary: `Import ${evaluated.length} sertifikat` }
  );

  return NextResponse.json({ importedCount: inserted });
}
