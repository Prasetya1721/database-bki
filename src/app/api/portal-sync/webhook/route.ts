import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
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
import { Submission, SubmissionType } from "@/lib/types";

export const dynamic = "force-dynamic";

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
        (curDb) => {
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
        err instanceof Error ? err.message : "Gagal memproses submission portal.";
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

  if (eventType === "sync.request") {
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
