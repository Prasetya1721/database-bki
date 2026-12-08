import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import { appendAudit, mutateDb, syncCertificateStatus } from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";
import { OrderStatus, SubmissionStatus } from "@/lib/types";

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
          sub.review_note = body.review_note ? String(body.review_note).trim() : sub.review_note;
          sub.reviewed_at = now;
          sub.reviewed_by = user.id;
          sub.updated_at = now;
          sub.version += 1;

          // Jika diterima -> buat Order otomatis bila belum ada
          let createdOrder = null;
          if (
            nextStatus === "DITERIMA" &&
            !db.orders.some((o) => o.submission_id === sub.id)
          ) {
            const seq = db.sequences.order++;
            const year = new Date().getFullYear();
            const company = db.companies.find((c) => c.id === sub.company_id);
            createdOrder = {
              id: crypto.randomUUID(),
              number: `ORD-${year}-${String(seq).padStart(6, "0")}`,
              submission_id: sub.id,
              company_id: sub.company_id,
              certificate_type_id: sub.certificate_type_id,
              status: "DITERIMA" as OrderStatus,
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
            db.order_status_history.push({
              id: db.sequences.order_history++,
              order_id: createdOrder.id,
              from_status: null,
              to_status: "DITERIMA",
              note: `Order dibuat dari pengajuan ${sub.number}`,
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
          }

          appendAudit(db, user, "UPDATE", "submissions", sub.id, before, sub);
          return { submission: sub, order: createdOrder };
        }

        if (kind === "order") {
          if (!hasPermission(user.role, "order:write")) {
            throw new Error("Izin memperbarui order ditolak.");
          }
          const ord = db.orders.find((o) => o.id === body.id);
          if (!ord) throw new Error("Order tidak ditemukan.");

          const nextStatus = (body.status as OrderStatus) || ord.status;
          const resultingId = body.resulting_certificate_id ?? ord.resulting_certificate_id;

          if (nextStatus === "SELESAI" && !resultingId) {
            throw new Error(
              "Order berstatus SELESAI wajib ditautkan dengan sertifikat hasil."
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
            ord.resulting_certificate_id = body.resulting_certificate_id || null;
          }
          if (nextStatus === "SELESAI" && !ord.completed_at) {
            ord.completed_at = now;
          }
          ord.updated_at = now;
          ord.version += 1;

          if (nextStatus !== prevStatus || (body.note && String(body.note).trim())) {
            db.order_status_history.push({
              id: db.sequences.order_history++,
              order_id: ord.id,
              from_status: prevStatus,
              to_status: nextStatus,
              note: body.note ? String(body.note).trim() : null,
              visible_in_portal: true,
              changed_by: user.id,
              changed_at: now,
            });
          }

          appendAudit(db, user, "UPDATE", "orders", ord.id, before, ord);
          return { order: ord };
        }

        throw new Error("Parameter kind harus 'submission' atau 'order'.");
      },
      { entity: kind === "submission" ? "submissions" : "orders", action: "UPDATE" }
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses order." },
      { status: 400 }
    );
  }
}
