import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import {
  appendAudit,
  mutateDb,
  notifyPortalCompany,
  planRemindersForCertificate,
  syncCertificateStatus,
} from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "certificate:write")) {
    return NextResponse.json({ error: "Izin tambah sertifikat ditolak." }, { status: 403 });
  }

  const body = await req.json();
  const companyId = String(body.company_id ?? "").trim();
  const typeId = String(body.certificate_type_id ?? "").trim();
  const certNumber = String(body.certificate_number ?? "").trim();
  const issueDate = String(body.issue_date ?? "").trim();
  const validUntil = String(body.valid_until ?? "").trim();

  if (!companyId || !typeId || !certNumber || !issueDate || !validUntil) {
    return NextResponse.json(
      { error: "Perusahaan, jenis sertifikasi, nomor, tanggal terbit, dan tanggal berlaku wajib diisi." },
      { status: 400 }
    );
  }

  if (validUntil <= issueDate) {
    return NextResponse.json(
      { error: "Tanggal berlaku sampai harus setelah tanggal terbit." },
      { status: 400 }
    );
  }

  try {
    const certificate = await mutateDb(
      (db) => {
        const company = db.companies.find((c) => c.id === companyId && !c.deleted_at);
        if (!company) throw new Error("Perusahaan tidak ditemukan.");
        const cType = db.certificate_types.find((t) => t.id === typeId);
        if (!cType) throw new Error("Jenis sertifikasi tidak ditemukan.");

        const duplicate = db.certificates.some(
          (c) =>
            !c.deleted_at &&
            c.certificate_type_id === typeId &&
            c.certificate_number.toLowerCase() === certNumber.toLowerCase()
        );
        if (duplicate) {
          throw new Error(`Nomor sertifikat "${certNumber}" sudah terdaftar pada jenis ${cType.name}.`);
        }

        const now = new Date().toISOString();
        const certId = crypto.randomUUID();
        const renewedFromId = body.renewed_from_id ? String(body.renewed_from_id) : null;

        const record = syncCertificateStatus(db, {
          id: certId,
          company_id: companyId,
          certificate_type_id: typeId,
          register_no: body.register_no ? String(body.register_no).trim() : null,
          certificate_number: certNumber,
          object_description: body.object_description ? String(body.object_description).trim() : null,
          keterangan: body.keterangan ? String(body.keterangan).trim() : null,
          location: body.location ? String(body.location).trim() : null,
          issue_date: issueDate,
          valid_until: validUntil,
          next_inspection_date: body.next_inspection_date ? String(body.next_inspection_date) : null,
          status: "AKTIF",
          renewed_from_id: renewedFromId,
          superseded_by_id: null,
          renewal_in_progress: false,
          revoked_at: null,
          revoked_reason: null,
          account_officer_id: body.account_officer_id || company.account_officer_id || null,
          reminder_paused_until: null,
          pause_reason: null,
          source: "manual",
          created_at: now,
          updated_at: now,
          created_by: user.id,
          updated_by: user.id,
          version: 1,
          deleted_at: null,
        });

        db.certificates.unshift(record);

        // Supersede sertifikat lama jika ini perpanjangan
        if (renewedFromId) {
          const oldCert = db.certificates.find((c) => c.id === renewedFromId && !c.deleted_at);
          if (oldCert) {
            const oldBefore = { ...oldCert };
            oldCert.superseded_by_id = record.id;
            oldCert.renewal_in_progress = false;
            oldCert.updated_at = now;
            oldCert.version += 1;
            syncCertificateStatus(db, oldCert);

            // Hentikan sisa reminder sertifikat lama
            for (const rem of db.reminders) {
              if (rem.certificate_id === oldCert.id && rem.status === "ANTRI") {
                rem.status = "DIBATALKAN";
                rem.updated_at = now;
              }
            }
            // Tutup follow-up lama
            for (const fu of db.followups) {
              if (fu.certificate_id === oldCert.id && fu.stage !== "SELESAI" && fu.stage !== "BATAL") {
                fu.stage = "SELESAI";
                fu.updated_at = now;
                fu.version += 1;
              }
            }
            appendAudit(db, user, "UPDATE", "certificates", oldCert.id, oldBefore, oldCert);
          }
        }

        // Jika berasal dari Order, tautkan resulting_certificate_id & dokumen order
        if (body.order_id) {
          const ord = db.orders.find((o) => o.id === body.order_id);
          if (ord) {
            const prevStatus = ord.status;
            ord.resulting_certificate_id = record.id;
            ord.status = "SELESAI";
            ord.completed_at = now;
            ord.updated_at = now;
            ord.version += 1;
            db.order_status_history.push({
              id: db.sequences.order_history++,
              order_id: ord.id,
              from_status: prevStatus,
              to_status: "SELESAI",
              note: `Sertifikat ${record.certificate_number} diterbitkan.`,
              visible_in_portal: true,
              changed_by: user.id,
              changed_at: now,
            });
            for (const doc of db.certificate_documents) {
              if (
                !doc.deleted_at &&
                !doc.certificate_id &&
                (doc.order_id === ord.id || doc.submission_id === ord.submission_id)
              ) {
                doc.certificate_id = record.id;
              }
            }
          }
        }

        notifyPortalCompany(
          db,
          companyId,
          "SERTIFIKAT",
          `Sertifikat Baru Terbit: ${record.certificate_number}`,
          `Sertifikat ${cType.name} (${record.certificate_number}) telah diterbitkan dan berlaku hingga ${record.valid_until}.`,
          `/sertifikat/${record.id}`,
          "certificates",
          record.id
        );

        planRemindersForCertificate(db, record.id);
        appendAudit(db, user, "INSERT", "certificates", record.id, null, record);
        return record;
      },
      { entity: "certificates", action: "INSERT", summary: `Sertifikat baru: ${certNumber}` }
    );

    return NextResponse.json({ certificate }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan sertifikat." },
      { status: 400 }
    );
  }
}
