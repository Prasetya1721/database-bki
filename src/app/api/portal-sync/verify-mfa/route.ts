import { NextResponse } from "next/server";
import { appendAudit, mutateDb, readDb } from "@/lib/server/db";
import {
  buildPortalCorsHeaders,
  ensureDevPortalConfig,
  verifyPortalAuth,
} from "@/lib/server/portal-bridge";
import {
  resolvePortalIdentityFromDb,
  touchOnlineAccount,
} from "@/lib/server/presence";
import { consumeBackupCode, verifyTotpCode } from "@/lib/server/totp";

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
  const rawBody = await req.text();
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  const corsHeaders = buildPortalCorsHeaders(cfg, req.headers.get("origin"));

  if (!verifyPortalAuth(cfg, req, rawBody)) {
    return NextResponse.json(
      { error: "Unauthorized MFA verification request." },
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

  const email = body.email ? String(body.email).trim().toLowerCase() : "";
  const portalUserId = body.portal_user_id
    ? String(body.portal_user_id).trim()
    : "";
  const code = String(body.code ?? "").trim();

  const target = db.portal_users.find(
    (u) =>
      u.status === "aktif" &&
      ((portalUserId && u.id === portalUserId) ||
        (email && u.email.toLowerCase() === email))
  );

  if (!target) {
    return NextResponse.json(
      { error: "Akun portal aktif tidak ditemukan." },
      { status: 404, headers: corsHeaders }
    );
  }

  const markPortalOnline = (detail: string) => {
    const identity = resolvePortalIdentityFromDb(db, {
      portalUserId: target.id,
      email: target.email,
      companyId: target.company_id,
      fullName: target.full_name,
      role: target.role,
    });
    if (identity) {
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
        transport: "PORTAL_MFA",
        currentPath: body.current_path ? String(body.current_path) : "/portal",
        logEvent: "ONLINE",
        logDetail: detail,
      });
    }
  };

  if (!target.mfa_enabled || !target.mfa_secret || !target.mfa_enrolled_at) {
    markPortalOnline("Verifikasi sesi login Portal (tanpa MFA)");
    return NextResponse.json(
      { ok: true, mfaRequired: false, verified: true },
      { status: 200, headers: corsHeaders }
    );
  }

  if (verifyTotpCode(target.mfa_secret, code, 1)) {
    markPortalOnline("Login Portal berhasil via Google Authenticator (TOTP)");
    return NextResponse.json(
      { ok: true, mfaRequired: true, verified: true, method: "totp" },
      { status: 200, headers: corsHeaders }
    );
  }

  const backupCheck = consumeBackupCode(target.mfa_backup_hashes, code);
  if (backupCheck.matched) {
    await mutateDb((draft) => {
      const pu = draft.portal_users.find((u) => u.id === target.id);
      if (pu) {
        pu.mfa_backup_hashes = backupCheck.remaining;
        pu.updated_at = new Date().toISOString();
        pu.version += 1;
        appendAudit(
          draft,
          { id: pu.id, full_name: pu.full_name },
          "UPDATE",
          "portal_users",
          pu.id,
          null,
          { note: "Login Portal menggunakan kode cadangan MFA sekali pakai" }
        );
      }
    });
    markPortalOnline("Login Portal berhasil via Kode Cadangan MFA");
    return NextResponse.json(
      { ok: true, mfaRequired: true, verified: true, method: "backup_code" },
      { status: 200, headers: corsHeaders }
    );
  }

  return NextResponse.json(
    {
      error:
        "Kode Google Authenticator atau kode cadangan Portal tidak valid.",
    },
    { status: 401, headers: corsHeaders }
  );
}
