import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import {
  appendAudit,
  mutateDb,
  notifyPortalCompany,
  syncCertificateStatus,
} from "@/lib/server/db";
import { broadcastRealtime } from "@/lib/server/events";
import { getSessionStaff } from "@/lib/server/session";
import {
  OrderStatus,
  PoStatus,
  Submission,
  SubmissionStatus,
  SubmissionType,
} from "@/lib/types";

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (
    !hasPermission(user.role, "submission:review") &&
    !hasPermission(user.role, "order:write")
  ) {
    return NextResponse.json(
      { error: "Izin mencatat permintaan & order ditolak." },
      { status: 403 }
    );
  }

  const body = await req.json();
  const companyId = String(body.company_id ?? "").trim();
  const typeId = String(body.certificate_type_id ?? "").trim();
  if (!companyId || !typeId) {
    return NextResponse.json(
      { error: "Perusahaan dan jenis sertifikasi wajib dipilih." },
      { status: 400 }
    );
  }

  try {
    const result = await mutateDb(
      (db) => {
        const company = db.companies.find(
          (c) => c.id === companyId && !c.deleted_at
        );
        if (!company) throw new Error("Perusahaan tidak ditemukan.");
        const cType = db.certificate_types.find((t) => t.id === typeId);
        if (!cType) throw new Error("Jenis sertifikasi tidak ditemukan.");

        const now = new Date().toISOString();
        const year = new Date().getFullYear();
        const subSeq = db.sequences.submission++;
        const subType: SubmissionType =
          body.type === "PERPANJANGAN" ? "PERPANJANGAN" : "BARU";
        const autoAccept = Boolean(body.auto_accept);

        const poNumber = body.po_number ? String(body.po_number).trim() : null;
        const poDate = body.po_date ? String(body.po_date).trim() : null;
        const poNotes = body.po_notes ? String(body.po_notes).trim() : null;

        const submission: Submission = {
          id: crypto.randomUUID(),
          number: `SUB-${year}-${String(subSeq).padStart(6, "0")}`,
          company_id: companyId,
          certificate_type_id: typeId,
          type: subType,
          renewal_of_certificate_id: body.renewal_of_certificate_id
            ? String(body.renewal_of_certificate_id)
            : null,
          status: autoAccept ? "DITERIMA" : "DIKIRIM",
          object_description: body.object_description
            ? String(body.object_description).trim()
            : null,
          location: body.location ? String(body.location).trim() : null,
          preferred_date: body.preferred_date
            ? String(body.preferred_date).trim()
            : null,
          field_contact_name: body.field_contact_name
            ? String(body.field_contact_name).trim()
            : company.pic_name || null,
          field_contact_phone: body.field_contact_phone
            ? String(body.field_contact_phone).trim()
            : company.pic_whatsapp || null,
          form_data: {},
          po_number: poNumber,
          po_date: poDate,
          po_notes: poNotes,
          review_note: autoAccept
            ? "Dicatat langsung oleh staf BKI & diteruskan ke Order."
            : null,
          submitted_at: now,
          submitted_by_name: body.submitted_by_name
            ? String(body.submitted_by_name).trim()
            : company.pic_name || user.full_name,
          reviewed_at: autoAccept ? now : null,
          reviewed_by: autoAccept ? user.id : null,
          created_at: now,
          updated_at: now,
          version: 1,
        };

        db.submissions.unshift(submission);
        appendAudit(
          db,
          user,
          "INSERT",
          "submissions",
          submission.id,
          null,
          submission
        );

        let createdOrder = null;
        if (autoAccept) {
          const ordSeq = db.sequences.order++;
          const poVerified = Boolean(body.po_verified);
          const poStatus: PoStatus = poNumber
            ? poVerified
              ? "PO_TERVERIFIKASI"
              : "PO_DIKIRIM"
            : body.without_po
            ? "TANPA_PO"
            : "MENUNGGU_PO";

          createdOrder = {
            id: crypto.randomUUID(),
            number: `ORD-${year}-${String(ordSeq).padStart(6, "0")}`,
            submission_id: submission.id,
            company_id: companyId,
            certificate_type_id: typeId,
            status: (poVerified || body.without_po
              ? "PENJADWALAN"
              : "DITERIMA") as OrderStatus,
            po_status: poStatus,
            po_number: poNumber,
            po_date: poDate,
            po_amount: body.po_amount ? String(body.po_amount).trim() : null,
            po_verified_at: poVerified || body.without_po ? now : null,
            po_verified_by: poVerified || body.without_po ? user.id : null,
            po_notes: poNotes,
            assigned_surveyor_id: null,
            account_officer_id: company.account_officer_id || null,
            scheduled_at: null,
            resulting_certificate_id: null,
            completed_at: null,
            created_at: now,
            updated_at: now,
            version: 1,
          };
          db.orders.unshift(createdOrder);
          db.order_status_history.push({
            id: db.sequences.order_history++,
            order_id: createdOrder.id,
            from_status: null,
            to_status: createdOrder.status,
            note:
              poStatus === "MENUNGGU_PO"
                ? `Order dibuat dari permintaan ${submission.number}. Menunggu PO dari Customer.`
                : poNumber
                ? `Order dibuat dari permintaan ${submission.number} (PO: ${poNumber})`
                : `Order dibuat dari permintaan ${submission.number}`,
            visible_in_portal: true,
            changed_by: user.id,
            changed_at: now,
          });

          if (submission.renewal_of_certificate_id) {
            const oldCert = db.certificates.find(
              (c) =>
                c.id === submission.renewal_of_certificate_id && !c.deleted_at
            );
            if (oldCert) {
              oldCert.renewal_in_progress = true;
              syncCertificateStatus(db, oldCert);
            }
          }

          notifyPortalCompany(
            db,
            companyId,
            "ORDER",
            `Order Baru ${createdOrder.number}`,
            poStatus === "MENUNGGU_PO"
              ? `Permintaan ${submission.number} (${cType.name}) diterima dan Order ${createdOrder.number} dibuat. Silakan lanjutkan dengan unggah/konfirmasi PO.`
              : `Permintaan ${submission.number} (${cType.name}) telah diproses menjadi Order ${createdOrder.number}.`,
            `/order/${createdOrder.id}`,
            "orders",
            createdOrder.id
          );
          appendAudit(
            db,
            user,
            "INSERT",
            "orders",
            createdOrder.id,
            null,
            createdOrder
          );
        }

        return { submission, order: createdOrder };
      },
      {
        entity: "submissions",
        action: "INSERT",
        summary: "Permintaan layanan baru dicatat",
      }
    );
    if (result.order) {
      broadcastRealtime({
        entity: "orders",
        action: "INSERT",
        entityId: result.order.id,
        summary: `Order ${result.order.number} dibuat`,
      });
    }
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal mencatat permintaan.",
      },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });

  const body = await req.json();
  const kind = String(body.kind ?? "");

  try {
    const result = await mutateDb(
      (db) => {
        const now = new Date().toISOString();

        if (kind === "submission") {
          if (!hasPermission(user.role, "submission:review")) {
            throw new Error("Izin memproses permintaan masuk ditolak.");
          }
          const sub = db.submissions.find((s) => s.id === body.id);
          if (!sub) throw new Error("Submission tidak ditemukan.");

          const nextStatus = String(body.status) as SubmissionStatus;
          const before = { ...sub };
          sub.status = nextStatus;
          sub.review_note = body.review_note
            ? String(body.review_note).trim()
            : sub.review_note;
          if (body.po_number !== undefined) {
            sub.po_number = body.po_number
              ? String(body.po_number).trim()
              : null;
          }
          if (body.po_date !== undefined) {
            sub.po_date = body.po_date ? String(body.po_date).trim() : null;
          }
          sub.reviewed_at = now;
          sub.reviewed_by = user.id;
          sub.updated_at = now;
          sub.version += 1;

          const cType = db.certificate_types.find(
            (t) => t.id === sub.certificate_type_id
          );

          // Jika diterima -> buat Order otomatis bila belum ada
          let createdOrder = null;
          if (
            nextStatus === "DITERIMA" &&
            !db.orders.some((o) => o.submission_id === sub.id)
          ) {
            const seq = db.sequences.order++;
            const year = new Date().getFullYear();
            const company = db.companies.find((c) => c.id === sub.company_id);
            const poNumber = sub.po_number ?? null;
            const poVerified = Boolean(body.po_verified);
            const withoutPo = Boolean(body.without_po);
            const poStatus: PoStatus = poNumber
              ? poVerified
                ? "PO_TERVERIFIKASI"
                : "PO_DIKIRIM"
              : withoutPo
              ? "TANPA_PO"
              : "MENUNGGU_PO";

            createdOrder = {
              id: crypto.randomUUID(),
              number: `ORD-${year}-${String(seq).padStart(6, "0")}`,
              submission_id: sub.id,
              company_id: sub.company_id,
              certificate_type_id: sub.certificate_type_id,
              status: "DITERIMA" as OrderStatus,
              po_status: poStatus,
              po_number: poNumber,
              po_date: sub.po_date ?? null,
              po_amount: body.po_amount ? String(body.po_amount).trim() : null,
              po_verified_at: poVerified || withoutPo ? now : null,
              po_verified_by: poVerified || withoutPo ? user.id : null,
              po_notes: sub.po_notes ?? null,
              assigned_surveyor_id: body.assigned_surveyor_id || null,
              account_officer_id: company?.account_officer_id || null,
              scheduled_at: null,
              resulting_certificate_id: null,
              completed_at: null,
              created_at: now,
              updated_at: now,
              version: 1,
            };
            db.orders.unshift(createdOrder);

            // Tautkan dokumen submission ke order yang baru dibuat
            for (const doc of db.certificate_documents) {
              if (
                !doc.deleted_at &&
                doc.submission_id === sub.id &&
                !doc.order_id
              ) {
                doc.order_id = createdOrder.id;
              }
            }

            db.order_status_history.push({
              id: db.sequences.order_history++,
              order_id: createdOrder.id,
              from_status: null,
              to_status: "DITERIMA",
              note:
                poStatus === "MENUNGGU_PO"
                  ? `Order dibuat dari pengajuan ${sub.number}. Menunggu PO dari Customer.`
                  : `Order dibuat dari pengajuan ${sub.number}${poNumber ? ` (PO: ${poNumber})` : ""}.`,
              visible_in_portal: true,
              changed_by: user.id,
              changed_at: now,
            });

            if (sub.renewal_of_certificate_id) {
              const oldCert = db.certificates.find(
                (c) => c.id === sub.renewal_of_certificate_id && !c.deleted_at
              );
              if (oldCert) {
                oldCert.renewal_in_progress = true;
                syncCertificateStatus(db, oldCert);
              }
            }

            notifyPortalCompany(
              db,
              sub.company_id,
              "ORDER",
              `Pengajuan ${sub.number} Diterima`,
              poStatus === "MENUNGGU_PO"
                ? `Order ${createdOrder.number} (${cType?.name || "Sertifikasi"}) telah dibuat. Silakan unggah PO Anda melalui Portal Customer.`
                : `Order ${createdOrder.number} (${cType?.name || "Sertifikasi"}) telah dibuat dan sedang diproses.`,
              `/order/${createdOrder.id}`,
              "orders",
              createdOrder.id
            );
          } else if (
            nextStatus === "PERLU_PERBAIKAN" ||
            nextStatus === "DITOLAK"
          ) {
            notifyPortalCompany(
              db,
              sub.company_id,
              "SUBMISSION",
              nextStatus === "PERLU_PERBAIKAN"
                ? `Pengajuan ${sub.number} Perlu Perbaikan`
                : `Pengajuan ${sub.number} Ditolak`,
              sub.review_note ||
                "Silakan periksa catatan tim BKI Komersil pada Portal Customer.",
              `/submissions/${sub.id}`,
              "submissions",
              sub.id
            );
          }

          appendAudit(db, user, "UPDATE", "submissions", sub.id, before, sub);
          return { submission: sub, order: createdOrder };
        }

        if (kind === "po") {
          if (!hasPermission(user.role, "order:write")) {
            throw new Error("Izin mengelola PO order ditolak.");
          }
          const ord = db.orders.find((o) => o.id === body.id);
          if (!ord) throw new Error("Order tidak ditemukan.");

          const nextPoStatus = (body.po_status as PoStatus) || ord.po_status || "MENUNGGU_PO";
          const nextPoNumber =
            body.po_number !== undefined
              ? body.po_number
                ? String(body.po_number).trim()
                : null
              : ord.po_number ?? null;

          if (nextPoStatus === "PO_TERVERIFIKASI" && !nextPoNumber) {
            throw new Error(
              "Nomor PO wajib diisi sebelum memverifikasi PO."
            );
          }

          const before = { ...ord };
          const prevStatus = ord.status;

          ord.po_status = nextPoStatus;
          ord.po_number = nextPoNumber;
          if (body.po_date !== undefined) {
            ord.po_date = body.po_date ? String(body.po_date).trim() : null;
          }
          if (body.po_amount !== undefined) {
            ord.po_amount = body.po_amount
              ? String(body.po_amount).trim()
              : null;
          }
          if (body.po_notes !== undefined) {
            ord.po_notes = body.po_notes
              ? String(body.po_notes).trim()
              : null;
          }

          if (
            nextPoStatus === "PO_TERVERIFIKASI" ||
            nextPoStatus === "TANPA_PO"
          ) {
            ord.po_verified_at = now;
            ord.po_verified_by = user.id;
            if (body.advance_to_scheduling && ord.status === "DITERIMA") {
              ord.status = "PENJADWALAN";
            }
          } else {
            ord.po_verified_at = null;
            ord.po_verified_by = null;
          }

          ord.updated_at = now;
          ord.version += 1;

          const poNoteMap: Record<PoStatus, string> = {
            MENUNGGU_PO: "Menunggu dokumen/nomor PO dari Customer.",
            PO_DIKIRIM: `PO ${nextPoNumber || ""} diterima, menunggu verifikasi.`,
            PO_TERVERIFIKASI: `PO ${nextPoNumber || ""} telah diverifikasi.${
              ord.status === "PENJADWALAN" ? " Order lanjut ke tahap Penjadwalan." : ""
            }`,
            PO_DITOLAK: `PO ditolak${ord.po_notes ? `: ${ord.po_notes}` : ". Mohon kirim ulang PO yang sesuai."}`,
            TANPA_PO: "Order diproses tanpa dokumen PO.",
          };

          db.order_status_history.push({
            id: db.sequences.order_history++,
            order_id: ord.id,
            from_status: prevStatus,
            to_status: ord.status,
            note: poNoteMap[nextPoStatus],
            visible_in_portal: true,
            changed_by: user.id,
            changed_at: now,
          });

          notifyPortalCompany(
            db,
            ord.company_id,
            "ORDER",
            `Pembaruan PO Order ${ord.number}`,
            poNoteMap[nextPoStatus],
            `/order/${ord.id}`,
            "orders",
            ord.id
          );

          appendAudit(db, user, "UPDATE", "orders", ord.id, before, ord);
          return { order: ord };
        }

        if (kind === "order") {
          if (!hasPermission(user.role, "order:write")) {
            throw new Error("Izin memperbarui order ditolak.");
          }
          const ord = db.orders.find((o) => o.id === body.id);
          if (!ord) throw new Error("Order tidak ditemukan.");

          const nextStatus = (body.status as OrderStatus) || ord.status;
          const resultingId =
            body.resulting_certificate_id ?? ord.resulting_certificate_id;

          if (nextStatus === "SELESAI" && !resultingId) {
            throw new Error(
              "Order berstatus SELESAI wajib ditautkan dengan sertifikat hasil."
            );
          }

          if (
            (nextStatus === "PEMERIKSAAN" ||
              nextStatus === "PENERBITAN" ||
              nextStatus === "SELESAI") &&
            ord.po_status === "PO_DITOLAK"
          ) {
            throw new Error(
              "PO saat ini berstatus Ditolak. Verifikasi PO atau ubah ke Tanpa PO sebelum melanjutkan."
            );
          }

          const before = { ...ord };
          const prevStatus = ord.status;
          ord.status = nextStatus;
          if (body.assigned_surveyor_id !== undefined) {
            ord.assigned_surveyor_id = body.assigned_surveyor_id || null;
          }
          if (body.scheduled_at !== undefined) {
            ord.scheduled_at = body.scheduled_at || null;
          }
          if (body.resulting_certificate_id !== undefined) {
            ord.resulting_certificate_id =
              body.resulting_certificate_id || null;
          }
          if (body.po_number !== undefined) {
            ord.po_number = body.po_number
              ? String(body.po_number).trim()
              : null;
          }
          if (body.po_status !== undefined) {
            ord.po_status = body.po_status as PoStatus;
          }
          if (nextStatus === "SELESAI" && !ord.completed_at) {
            ord.completed_at = now;
          }
          ord.updated_at = now;
          ord.version += 1;

          if (
            nextStatus !== prevStatus ||
            (body.note && String(body.note).trim())
          ) {
            const historyNote = body.note
              ? String(body.note).trim()
              : `Status order diperbarui menjadi ${nextStatus}.`;
            db.order_status_history.push({
              id: db.sequences.order_history++,
              order_id: ord.id,
              from_status: prevStatus,
              to_status: nextStatus,
              note: historyNote,
              visible_in_portal: true,
              changed_by: user.id,
              changed_at: now,
            });

            notifyPortalCompany(
              db,
              ord.company_id,
              "ORDER",
              `Progres Order ${ord.number}: ${nextStatus}`,
              historyNote,
              `/order/${ord.id}`,
              "orders",
              ord.id
            );
          }

          appendAudit(db, user, "UPDATE", "orders", ord.id, before, ord);
          return { order: ord };
        }

        throw new Error(
          "Parameter kind harus 'submission', 'po', atau 'order'."
        );
      },
      {
        entity: kind === "submission" ? "submissions" : "orders",
        action: "UPDATE",
      }
    );

    if (kind === "submission" && result && "order" in result && result.order) {
      broadcastRealtime({
        entity: "orders",
        action: "INSERT",
        entityId: result.order.id,
        summary: `Order ${result.order.number} dibuat dari pengajuan`,
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses order." },
      { status: 400 }
    );
  }
}
