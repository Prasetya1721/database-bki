import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import {
  appendAudit,
  mutateDb,
  planRemindersForCertificate,
  syncCertificateStatus,
} from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "certificate:write")) {
    return NextResponse.json({ error: "Izin ubah sertifikat ditolak." }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await req.json();

  try {
    const updated = await mutateDb(
      (db) => {
        const idx = db.certificates.findIndex((c) => c.id === id && !c.deleted_at);
        if (idx === -1) throw new Error("Sertifikat tidak ditemukan.");
        const existing = db.certificates[idx];

        if (typeof body.version === "number" && body.version !== existing.version) {
          const err = new Error("Data sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru.");
          (err as Error & { statusCode?: number }).statusCode = 409;
          throw err;
        }

        const nextIssue = body.issue_date ? String(body.issue_date) : existing.issue_date;
        const nextValid = body.valid_until ? String(body.valid_until) : existing.valid_until;
        if (nextValid <= nextIssue) {
          throw new Error("Tanggal berlaku sampai harus setelah tanggal terbit.");
        }

        const nextTypeId = body.certificate_type_id ? String(body.certificate_type_id) : existing.certificate_type_id;
        const nextNumber = body.certificate_number ? String(body.certificate_number).trim() : existing.certificate_number;
        const dup = db.certificates.some(
          (c) =>
            c.id !== id &&
            !c.deleted_at &&
            c.certificate_type_id === nextTypeId &&
            c.certificate_number.toLowerCase() === nextNumber.toLowerCase()
        );
        if (dup) throw new Error("Nomor sertifikat sudah digunakan pada jenis sertifikasi ini.");

        const before = { ...existing };
        const next = {
          ...existing,
          company_id: body.company_id ? String(body.company_id) : existing.company_id,
          certificate_type_id: nextTypeId,
          register_no:
            body.register_no !== undefined
              ? body.register_no
                ? String(body.register_no).trim()
                : null
              : existing.register_no,
          inspector_name:
            body.inspector_name !== undefined
              ? body.inspector_name
                ? String(body.inspector_name).trim()
                : null
              : existing.inspector_name,
          certificate_number: nextNumber,
          object_description:
            body.object_description !== undefined
              ? body.object_description
                ? String(body.object_description).trim()
                : null
              : existing.object_description,
          location:
            body.location !== undefined
              ? body.location
                ? String(body.location).trim()
                : null
              : existing.location,
          issue_date: nextIssue,
          valid_until: nextValid,
          next_inspection_date:
            body.next_inspection_date !== undefined
              ? body.next_inspection_date || null
              : existing.next_inspection_date,
          account_officer_id:
            body.account_officer_id !== undefined
              ? body.account_officer_id || null
              : existing.account_officer_id,
          updated_at: new Date().toISOString(),
          updated_by: user.id,
          version: existing.version + 1,
        };

        syncCertificateStatus(db, next);
        db.certificates[idx] = next;

        if (
          next.valid_until !== existing.valid_until ||
          next.certificate_type_id !== existing.certificate_type_id ||
          next.status !== existing.status
        ) {
          planRemindersForCertificate(db, next.id);
        }

        appendAudit(db, user, "UPDATE", "certificates", id, before, next);
        return next;
      },
      { entity: "certificates", action: "UPDATE", entityId: id }
    );
    return NextResponse.json({ certificate: updated });
  } catch (err) {
    const status = (err as Error & { statusCode?: number }).statusCode ?? 400;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui sertifikat." },
      { status }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "certificate:delete")) {
    return NextResponse.json(
      { error: "Hanya Super Admin yang dapat melakukan penghapusan lunak sertifikat." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const reason = String(body.reason ?? "").trim();
  if (!reason) {
    return NextResponse.json({ error: "Alasan penghapusan wajib diisi." }, { status: 400 });
  }

  try {
    await mutateDb(
      (db) => {
        const cert = db.certificates.find((c) => c.id === id && !c.deleted_at);
        if (!cert) throw new Error("Sertifikat tidak ditemukan.");
        const before = { ...cert };
        const now = new Date().toISOString();
        cert.deleted_at = now;
        cert.updated_at = now;
        cert.updated_by = user.id;
        cert.version += 1;
        for (const r of db.reminders) {
          if (r.certificate_id === id && r.status === "ANTRI") {
            r.status = "DIBATALKAN";
            r.updated_at = now;
          }
        }
        appendAudit(db, user, "DELETE", "certificates", id, before, { deleted_at: now, reason });
      },
      { entity: "certificates", action: "DELETE", entityId: id }
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus sertifikat." },
      { status: 400 }
    );
  }
}
