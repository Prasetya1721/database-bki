import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  UPLOAD_DIR,
  appendAudit,
  mutateDb,
  notifyStaffAdmins,
  readDb,
} from "@/lib/server/db";
import { broadcastRealtime } from "@/lib/server/events";
import {
  buildPortalCorsHeaders,
  ensureDevPortalConfig,
  recordPortalSyncLog,
  verifyPortalAuth,
} from "@/lib/server/portal-bridge";
import {
  resolvePortalIdentityFromDb,
  touchOnlineAccount,
} from "@/lib/server/presence";
import {
  CertificateDocument,
  DocCategory,
  Submission,
  SubmissionType,
} from "@/lib/types";

function trackWebhookPortalPresence(
  curDb: Parameters<typeof resolvePortalIdentityFromDb>[0],
  payload: Record<string, unknown>,
  detail: string
) {
  const actor =
    (payload.actor as Record<string, unknown> | undefined) ?? payload;
  const portalUserId = actor.portal_user_id
    ? String(actor.portal_user_id).trim()
    : payload.portal_user_id
      ? String(payload.portal_user_id).trim()
      : null;
  const email = actor.email
    ? String(actor.email).trim()
    : payload.submitted_by_email
      ? String(payload.submitted_by_email).trim()
      : null;
  const companyId = payload.company_id ? String(payload.company_id).trim() : null;
  const fullName = actor.full_name
    ? String(actor.full_name).trim()
    : payload.submitted_by_name
      ? String(payload.submitted_by_name).trim()
      : null;
  const currentPath = payload.current_path
    ? String(payload.current_path).trim()
    : "/portal";

  const identity = resolvePortalIdentityFromDb(curDb, {
    portalUserId,
    email,
    companyId,
    fullName,
  });
  if (!identity) return;

  touchOnlineAccount({
    accountType: "portal",
    userId: identity.userId,
    fullName: identity.fullName,
    email: identity.email,
    role: identity.role,
    companyId: identity.companyId,
    companyName: identity.companyName,
    parentCompanyId: identity.parentCompanyId,
    parentCompanyName: identity.parentCompanyName,
    transport: "PORTAL_WEBHOOK",
    currentPath,
    logEvent: "AKTIVITAS",
    logDetail: detail,
  });
}

export const dynamic = "force-dynamic";

const ALLOWED_PORTAL_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
]);
const MAX_PORTAL_FILE_BYTES = 20 * 1024 * 1024;

async function savePortalDocumentFile(params: {
  companyId: string;
  targetKey: string;
  fileName: string;
  mime: string;
  contentBase64: string;
}): Promise<{ relPath: string; sizeBytes: number; docId: string }> {
  if (!ALLOWED_PORTAL_MIMES.has(params.mime)) {
    throw new Error("Format dokumen harus PDF, JPG, atau PNG.");
  }
  const cleanB64 = params.contentBase64.replace(/^data:[^;]+;base64,/, "");
  const bytes = Buffer.from(cleanB64, "base64");
  if (bytes.length <= 0 || bytes.length > MAX_PORTAL_FILE_BYTES) {
    throw new Error("Ukuran dokumen maksimal 20 MB.");
  }
  const docId = crypto.randomUUID();
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_") || "dokumen.pdf";
  const relPath = `${params.companyId}/${params.targetKey}/${docId}-${safeName}`;
  const absPath = path.join(UPLOAD_DIR, relPath);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, bytes);
  return { relPath, sizeBytes: bytes.length, docId };
}

export async function OPTIONS(req: Request) {
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  return new Response(null, {
    status: 204,
    headers: buildPortalCorsHeaders(cfg, req.headers.get("origin")),
  });
}

export async function POST(req: Request) {
  const started = Date.now();
  const rawBody = await req.text();
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  const corsHeaders = buildPortalCorsHeaders(cfg, req.headers.get("origin"));

  if (!cfg.enabled) {
    return NextResponse.json(
      { error: "Bridge realtime portal sedang dinonaktifkan." },
      { status: 503, headers: corsHeaders }
    );
  }

  if (!verifyPortalAuth(cfg, req, rawBody)) {
    recordPortalSyncLog({
      direction: "PORTAL_TO_DB",
      transport: "WEBHOOK",
      entity: "system",
      action: "AUTH",
      status: "FAILED",
      http_status: 401,
      latency_ms: Date.now() - started,
      message: "Signature atau secret webhook portal tidak valid.",
    });
    return NextResponse.json(
      { error: "Unauthorized webhook payload." },
      { status: 401, headers: corsHeaders }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody || "{}") as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400, headers: corsHeaders }
    );
  }

  const eventType = String(body.event || body.type || "ping");

  if (eventType === "ping" || body.ping === true) {
    trackWebhookPortalPresence(
      db,
      (body.data as Record<string, unknown>) ?? body,
      "Ping koneksi Portal Customer ke Bridge Webhook"
    );
    recordPortalSyncLog({
      direction: "PORTAL_TO_DB",
      transport: "WEBHOOK",
      entity: "system",
      action: "PING",
      status: "OK",
      http_status: 200,
      latency_ms: Date.now() - started,
      message: "Ping webhook masuk dari Web Portal berhasil diverifikasi",
    });
    return NextResponse.json(
      { ok: true, pong: true, at: new Date().toISOString() },
      { headers: corsHeaders }
    );
  }

  if (eventType === "submission.created") {
    const payload = (body.data ?? body) as Record<string, unknown>;
    const companyId = String(payload.company_id ?? "").trim();
    const certTypeId = String(payload.certificate_type_id ?? "").trim();

    if (!companyId || !certTypeId) {
      return NextResponse.json(
        { error: "company_id dan certificate_type_id wajib disertakan." },
        { status: 400, headers: corsHeaders }
      );
    }

    try {
      const created = await mutateDb(
        async (curDb) => {
          const company = curDb.companies.find(
            (c) => c.id === companyId && !c.deleted_at
          );
          if (!company) throw new Error("Perusahaan tidak ditemukan.");
          const cType = curDb.certificate_types.find((t) => t.id === certTypeId);
          if (!cType) throw new Error("Jenis sertifikasi tidak ditemukan.");

          const now = new Date().toISOString();
          const year = new Date().getFullYear();
          const seq = curDb.sequences.submission++;
          const subType: SubmissionType =
            payload.type === "PERPANJANGAN" ? "PERPANJANGAN" : "BARU";

          const submission: Submission = {
            id: String(payload.id || crypto.randomUUID()),
            number:
              typeof payload.number === "string" && payload.number.trim()
                ? payload.number.trim()
                : `SUB-${year}-${String(seq).padStart(6, "0")}`,
            company_id: companyId,
            certificate_type_id: certTypeId,
            type: subType,
            renewal_of_certificate_id: payload.renewal_of_certificate_id
              ? String(payload.renewal_of_certificate_id)
              : null,
            status: "DIKIRIM",
            object_description: payload.object_description
              ? String(payload.object_description).trim()
              : null,
            location: payload.location ? String(payload.location).trim() : null,
            preferred_date: payload.preferred_date
              ? String(payload.preferred_date).trim()
              : null,
            field_contact_name: payload.field_contact_name
              ? String(payload.field_contact_name).trim()
              : null,
            field_contact_phone: payload.field_contact_phone
              ? String(payload.field_contact_phone).trim()
              : null,
            form_data:
              payload.form_data && typeof payload.form_data === "object"
                ? (payload.form_data as Record<string, string>)
                : {},
            po_number: payload.po_number
              ? String(payload.po_number).trim()
              : null,
            po_date: payload.po_date ? String(payload.po_date).trim() : null,
            po_notes: payload.po_notes ? String(payload.po_notes).trim() : null,
            review_note: null,
            submitted_at: now,
            submitted_by_name: payload.submitted_by_name
              ? String(payload.submitted_by_name).trim()
              : company.pic_name || "Portal Customer",
            reviewed_at: null,
            reviewed_by: null,
            created_at: now,
            updated_at: now,
            version: 1,
          };

          curDb.submissions.unshift(submission);

          // Simpan lampiran dokumen opsional jika dikirim portal
          const docPayload = payload.document as
            | {
                file_name?: string;
                mime?: string;
                content_base64?: string;
                category?: DocCategory;
              }
            | undefined;
          if (
            docPayload?.file_name &&
            docPayload?.mime &&
            docPayload?.content_base64
          ) {
            const saved = await savePortalDocumentFile({
              companyId,
              targetKey: submission.id,
              fileName: docPayload.file_name,
              mime: docPayload.mime,
              contentBase64: docPayload.content_base64,
            });
            const docRec: CertificateDocument = {
              id: saved.docId,
              company_id: companyId,
              certificate_id: null,
              submission_id: submission.id,
              order_id: null,
              category:
                docPayload.category === "PO" ? "PO" : "DIUNGGAH_CUSTOMER",
              file_path: saved.relPath,
              file_name: docPayload.file_name,
              mime: docPayload.mime,
              size_bytes: saved.sizeBytes,
              version_no: 1,
              replaces_id: null,
              visible_in_portal: true,
              uploaded_by: null,
              uploaded_side: "PORTAL",
              created_at: now,
              deleted_at: null,
            };
            curDb.certificate_documents.unshift(docRec);
          }

          notifyStaffAdmins(
            curDb,
            "SUBMISSION",
            `Pengajuan Portal Baru: ${submission.number}`,
            `${company.name} mengajukan ${subType === "PERPANJANGAN" ? "perpanjangan" : "layanan baru"} ${cType.name}.`,
            "/order",
            "submissions",
            submission.id
          );
          appendAudit(
            curDb,
            { id: null, full_name: "Web Portal Bridge" },
            "INSERT",
            "submissions",
            submission.id,
            null,
            submission
          );
          return submission;
        },
        {
          entity: "submissions",
          action: "INSERT",
          summary: "Pengajuan baru masuk dari Web Portal",
        }
      );

      trackWebhookPortalPresence(
        db,
        { ...payload, company_id: created.company_id },
        `Mengajukan permohonan Portal ${created.number}`
      );

      recordPortalSyncLog({
        direction: "PORTAL_TO_DB",
        transport: "WEBHOOK",
        entity: "submissions",
        action: "INSERT",
        status: "OK",
        http_status: 201,
        latency_ms: Date.now() - started,
        message: `Pengajuan ${created.number} disinkronkan realtime ke Web Database`,
      });

      return NextResponse.json(
        { ok: true, submission: created },
        { status: 201, headers: corsHeaders }
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memproses submission portal.";
      recordPortalSyncLog({
        direction: "PORTAL_TO_DB",
        transport: "WEBHOOK",
        entity: "submissions",
        action: "INSERT",
        status: "FAILED",
        http_status: 400,
        latency_ms: Date.now() - started,
        message: msg,
      });
      return NextResponse.json(
        { error: msg },
        { status: 400, headers: corsHeaders }
      );
    }
  }

  if (eventType === "submission.updated") {
    const payload = (body.data ?? body) as Record<string, unknown>;
    const subId = String(payload.id ?? payload.submission_id ?? "").trim();
    if (!subId) {
      return NextResponse.json(
        { error: "id submission wajib disertakan." },
        { status: 400, headers: corsHeaders }
      );
    }

    try {
      const updated = await mutateDb(
        (curDb) => {
          const sub = curDb.submissions.find((s) => s.id === subId);
          if (!sub) throw new Error("Submission tidak ditemukan.");
          const before = { ...sub };
          const now = new Date().toISOString();

          if (payload.object_description !== undefined) {
            sub.object_description = payload.object_description
              ? String(payload.object_description).trim()
              : null;
          }
          if (payload.location !== undefined) {
            sub.location = payload.location
              ? String(payload.location).trim()
              : null;
          }
          if (payload.preferred_date !== undefined) {
            sub.preferred_date = payload.preferred_date
              ? String(payload.preferred_date).trim()
              : null;
          }
          if (payload.field_contact_name !== undefined) {
            sub.field_contact_name = payload.field_contact_name
              ? String(payload.field_contact_name).trim()
              : null;
          }
          if (payload.field_contact_phone !== undefined) {
            sub.field_contact_phone = payload.field_contact_phone
              ? String(payload.field_contact_phone).trim()
              : null;
          }
          if (payload.po_number !== undefined) {
            sub.po_number = payload.po_number
              ? String(payload.po_number).trim()
              : null;
          }
          if (payload.po_date !== undefined) {
            sub.po_date = payload.po_date
              ? String(payload.po_date).trim()
              : null;
          }
          sub.status = "DIKIRIM";
          sub.submitted_at = now;
          sub.updated_at = now;
          sub.version += 1;

          notifyStaffAdmins(
            curDb,
            "SUBMISSION",
            `Perbaikan Pengajuan: ${sub.number}`,
            `Customer mengirimkan pembaruan pengajuan ${sub.number} untuk ditinjau ulang.`,
            "/order",
            "submissions",
            sub.id
          );
          appendAudit(
            curDb,
            { id: null, full_name: "Web Portal Bridge" },
            "UPDATE",
            "submissions",
            sub.id,
            before,
            sub
          );
          return sub;
        },
        {
          entity: "submissions",
          action: "UPDATE",
          entityId: subId,
          summary: "Perbaikan pengajuan masuk dari Web Portal",
        }
      );

      recordPortalSyncLog({
        direction: "PORTAL_TO_DB",
        transport: "WEBHOOK",
        entity: "submissions",
        action: "UPDATE",
        status: "OK",
        http_status: 200,
        latency_ms: Date.now() - started,
        message: `Perbaikan pengajuan ${updated.number} diterima dari Web Portal`,
      });

      return NextResponse.json(
        { ok: true, submission: updated },
        { headers: corsHeaders }
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memperbarui pengajuan dari portal.";
      return NextResponse.json(
        { error: msg },
        { status: 400, headers: corsHeaders }
      );
    }
  }

  if (eventType === "po.submitted") {
    const payload = (body.data ?? body) as Record<string, unknown>;
    const orderId = String(payload.order_id ?? "").trim();
    const orderNumber = String(payload.order_number ?? "").trim();
    const submissionId = String(payload.submission_id ?? "").trim();
    const poNumber = String(payload.po_number ?? "").trim();

    if ((!orderId && !orderNumber && !submissionId) || !poNumber) {
      return NextResponse.json(
        {
          error:
            "order_id/order_number/submission_id dan po_number wajib disertakan.",
        },
        { status: 400, headers: corsHeaders }
      );
    }

    try {
      const updated = await mutateDb(
        async (curDb) => {
          const ord = curDb.orders.find(
            (o) =>
              (orderId && o.id === orderId) ||
              (orderNumber && o.number === orderNumber) ||
              (submissionId && o.submission_id === submissionId)
          );
          if (!ord) throw new Error("Order tidak ditemukan.");

          const before = { ...ord };
          const now = new Date().toISOString();

          ord.po_number = poNumber;
          ord.po_date = payload.po_date
            ? String(payload.po_date).trim()
            : now.slice(0, 10);
          if (payload.po_amount !== undefined) {
            ord.po_amount = payload.po_amount
              ? String(payload.po_amount).trim()
              : null;
          }
          if (payload.po_notes !== undefined) {
            ord.po_notes = payload.po_notes
              ? String(payload.po_notes).trim()
              : null;
          }
          ord.po_status = "PO_DIKIRIM";
          ord.updated_at = now;
          ord.version += 1;

          // Simpan dokumen PO jika dikirim dalam base64
          const docPayload = payload.document as
            | { file_name?: string; mime?: string; content_base64?: string }
            | undefined;
          let savedDoc: CertificateDocument | null = null;
          if (
            docPayload?.file_name &&
            docPayload?.mime &&
            docPayload?.content_base64
          ) {
            const saved = await savePortalDocumentFile({
              companyId: ord.company_id,
              targetKey: ord.id,
              fileName: docPayload.file_name,
              mime: docPayload.mime,
              contentBase64: docPayload.content_base64,
            });
            savedDoc = {
              id: saved.docId,
              company_id: ord.company_id,
              certificate_id: ord.resulting_certificate_id ?? null,
              submission_id: ord.submission_id,
              order_id: ord.id,
              category: "PO",
              file_path: saved.relPath,
              file_name: docPayload.file_name,
              mime: docPayload.mime,
              size_bytes: saved.sizeBytes,
              version_no: 1,
              replaces_id: null,
              visible_in_portal: true,
              uploaded_by: null,
              uploaded_side: "PORTAL",
              created_at: now,
              deleted_at: null,
            };
            curDb.certificate_documents.unshift(savedDoc);
          }

          curDb.order_status_history.push({
            id: curDb.sequences.order_history++,
            order_id: ord.id,
            from_status: ord.status,
            to_status: ord.status,
            note: `PO No. ${poNumber} dikirim dari Portal Customer, menunggu verifikasi BKI.`,
            visible_in_portal: true,
            changed_by: null,
            changed_at: now,
          });

          const co = curDb.companies.find((c) => c.id === ord.company_id);
          notifyStaffAdmins(
            curDb,
            "ORDER",
            `PO Masuk untuk ${ord.number}`,
            `${co?.name || "Customer"} mengirimkan PO No. ${poNumber}. Silakan verifikasi di menu Order.`,
            "/order",
            "orders",
            ord.id
          );
          appendAudit(
            curDb,
            { id: null, full_name: "Web Portal Bridge" },
            "UPDATE",
            "orders",
            ord.id,
            before,
            ord
          );
          return { order: ord, document: savedDoc };
        },
        {
          entity: "orders",
          action: "UPDATE",
          entityId: orderId || submissionId || undefined,
          summary: `PO ${poNumber} masuk dari Portal Customer`,
        }
      );

      trackWebhookPortalPresence(
        db,
        {
          ...((body.data ?? body) as Record<string, unknown>),
          company_id: updated.order.company_id,
        },
        `Mengirim PO ${poNumber} untuk ${updated.order.number}`
      );

      recordPortalSyncLog({
        direction: "PORTAL_TO_DB",
        transport: "WEBHOOK",
        entity: "orders",
        action: "UPDATE",
        status: "OK",
        http_status: 200,
        latency_ms: Date.now() - started,
        message: `PO ${poNumber} untuk ${updated.order.number} diterima dari Web Portal`,
      });

      return NextResponse.json(
        { ok: true, ...updated },
        { headers: corsHeaders }
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal memproses PO portal.";
      recordPortalSyncLog({
        direction: "PORTAL_TO_DB",
        transport: "WEBHOOK",
        entity: "orders",
        action: "UPDATE",
        status: "FAILED",
        http_status: 400,
        latency_ms: Date.now() - started,
        message: msg,
      });
      return NextResponse.json(
        { error: msg },
        { status: 400, headers: corsHeaders }
      );
    }
  }

  if (eventType === "document.uploaded") {
    const payload = (body.data ?? body) as Record<string, unknown>;
    const fileName = String(payload.file_name ?? "").trim();
    const mime = String(payload.mime ?? "").trim();
    const contentBase64 = String(payload.content_base64 ?? "").trim();
    const orderId = payload.order_id ? String(payload.order_id).trim() : null;
    const submissionId = payload.submission_id
      ? String(payload.submission_id).trim()
      : null;
    const certificateId = payload.certificate_id
      ? String(payload.certificate_id).trim()
      : null;

    if (!fileName || !mime || !contentBase64 || (!orderId && !submissionId && !certificateId)) {
      return NextResponse.json(
        {
          error:
            "file_name, mime, content_base64, dan minimal satu target (order_id/submission_id/certificate_id) wajib diisi.",
        },
        { status: 400, headers: corsHeaders }
      );
    }

    try {
      const doc = await mutateDb(
        async (curDb) => {
          const ord = orderId
            ? curDb.orders.find((o) => o.id === orderId)
            : null;
          const sub = submissionId
            ? curDb.submissions.find((s) => s.id === submissionId)
            : null;
          const cert = certificateId
            ? curDb.certificates.find(
                (c) => c.id === certificateId && !c.deleted_at
              )
            : null;
          const companyId =
            cert?.company_id || ord?.company_id || sub?.company_id;
          if (!companyId) {
            throw new Error("Entitas target dokumen tidak ditemukan.");
          }

          const category: DocCategory =
            payload.category === "PO" ? "PO" : "DIUNGGAH_CUSTOMER";
          const saved = await savePortalDocumentFile({
            companyId,
            targetKey: cert?.id || ord?.id || sub?.id || crypto.randomUUID(),
            fileName,
            mime,
            contentBase64,
          });
          const now = new Date().toISOString();
          const record: CertificateDocument = {
            id: saved.docId,
            company_id: companyId,
            certificate_id: cert?.id ?? ord?.resulting_certificate_id ?? null,
            submission_id: sub?.id ?? ord?.submission_id ?? null,
            order_id: ord?.id ?? null,
            category,
            file_path: saved.relPath,
            file_name: fileName,
            mime,
            size_bytes: saved.sizeBytes,
            version_no: 1,
            replaces_id: null,
            visible_in_portal: true,
            uploaded_by: null,
            uploaded_side: "PORTAL",
            created_at: now,
            deleted_at: null,
          };
          curDb.certificate_documents.unshift(record);
          notifyStaffAdmins(
            curDb,
            "DOKUMEN",
            `Dokumen Baru dari Portal`,
            `Customer mengunggah "${fileName}" (${category}).`,
            ord || sub ? "/order" : `/sertifikat/${cert?.id}`,
            "certificate_documents",
            record.id
          );
          appendAudit(
            curDb,
            { id: null, full_name: "Web Portal Bridge" },
            "INSERT",
            "certificate_documents",
            record.id,
            null,
            record
          );
          return record;
        },
        {
          entity: "certificate_documents",
          action: "INSERT",
          entityId: certificateId || orderId || submissionId || undefined,
        }
      );

      trackWebhookPortalPresence(
        db,
        {
          ...((body.data ?? body) as Record<string, unknown>),
          company_id: doc.company_id,
        },
        `Mengunggah dokumen "${fileName}" dari Portal Customer`
      );

      recordPortalSyncLog({
        direction: "PORTAL_TO_DB",
        transport: "WEBHOOK",
        entity: "certificate_documents",
        action: "INSERT",
        status: "OK",
        http_status: 201,
        latency_ms: Date.now() - started,
        message: `Dokumen "${fileName}" diterima dari Web Portal`,
      });

      return NextResponse.json(
        { ok: true, document: doc },
        { status: 201, headers: corsHeaders }
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan dokumen portal.";
      return NextResponse.json(
        { error: msg },
        { status: 400, headers: corsHeaders }
      );
    }
  }

  if (eventType === "sync.request") {
    trackWebhookPortalPresence(
      db,
      (body.data as Record<string, unknown>) ?? body,
      "Memicu sync refresh realtime dari Portal Customer"
    );
    broadcastRealtime({
      entity: "system",
      action: "SYNC",
      summary: "Permintaan refresh realtime dari Web Portal",
    });
    recordPortalSyncLog({
      direction: "PORTAL_TO_DB",
      transport: "WEBHOOK",
      entity: "system",
      action: "SYNC",
      status: "OK",
      http_status: 200,
      latency_ms: Date.now() - started,
      message: "Sync pulse dipicu oleh Web Portal",
    });
    return NextResponse.json({ ok: true }, { headers: corsHeaders });
  }

  return NextResponse.json(
    { error: `Event "${eventType}" tidak dikenali.` },
    { status: 400, headers: corsHeaders }
  );
}
