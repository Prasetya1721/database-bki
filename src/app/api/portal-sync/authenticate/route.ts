import { NextResponse } from "next/server";
import { getCompanyScopeIds } from "@/lib/company-hierarchy";
import { mutateDb, readDb } from "@/lib/server/db";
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
import { hashPassword } from "@/lib/server/seed";
import { sanitizePortalUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: Request) {
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  return new Response(null, {
    status: 204,
    headers: buildPortalCorsHeaders(cfg, req.headers.get("origin")),
  });
}

/**
 * Endpoint autentikasi akun Portal Customer via Bridge API (alternatif jika
 * Portal Customer belum terhubung langsung ke 1 database MySQL bersama).
 */
export async function POST(req: Request) {
  const started = Date.now();
  const rawBody = await req.text();
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  const corsHeaders = buildPortalCorsHeaders(cfg, req.headers.get("origin"));

  if (!verifyPortalAuth(cfg, req, rawBody)) {
    return NextResponse.json(
      { error: "Unauthorized portal auth request." },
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

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const isDemoSwitch = Boolean(body.demo);

  if (!email || (!password && !isDemoSwitch)) {
    return NextResponse.json(
      { error: "Email dan kata sandi wajib diisi." },
      { status: 400, headers: corsHeaders }
    );
  }

  const portalUser = db.portal_users.find(
    (u) => u.email.toLowerCase() === email
  );
  if (!portalUser || portalUser.status !== "aktif") {
    return NextResponse.json(
      { error: "Akun Portal tidak ditemukan atau belum diaktifkan." },
      { status: 401, headers: corsHeaders }
    );
  }

  if (!isDemoSwitch) {
    const expectedHash = portalUser.password_hash || hashPassword("bki12345");
    if (hashPassword(password) !== expectedHash) {
      return NextResponse.json(
        { error: "Email atau kata sandi Portal salah." },
        { status: 401, headers: corsHeaders }
      );
    }
  }

  const activeCompanies = db.companies.filter((c) => !c.deleted_at);
  const company = activeCompanies.find((c) => c.id === portalUser.company_id);
  if (!company || company.status !== "aktif") {
    return NextResponse.json(
      { error: "Perusahaan pemilik akun tidak aktif." },
      { status: 403, headers: corsHeaders }
    );
  }

  const parentCompanyId =
    portalUser.parent_company_id ?? company.parent_company_id ?? null;
  const parentCompany = parentCompanyId
    ? activeCompanies.find((c) => c.id === parentCompanyId) ?? null
    : null;
  const accessScope =
    portalUser.access_scope ??
    (parentCompanyId ? "perusahaan_saja" : "induk_dan_anak");

  const accessibleCompanyIds = Array.from(
    accessScope === "induk_dan_anak"
      ? getCompanyScopeIds(activeCompanies, company.id)
      : new Set([company.id])
  );

  const mfaRequired = Boolean(
    portalUser.mfa_enabled &&
      portalUser.mfa_secret &&
      portalUser.mfa_enrolled_at
  );

  if (!mfaRequired) {
    await mutateDb((draft) => {
      const pu = draft.portal_users.find((u) => u.id === portalUser.id);
      if (pu) pu.last_login_at = new Date().toISOString();
    });

    const identity = resolvePortalIdentityFromDb(db, {
      portalUserId: portalUser.id,
      email: portalUser.email,
      companyId: portalUser.company_id,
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
        transport: "PORTAL_HEARTBEAT",
        currentPath: "/portal",
        logEvent: "ONLINE",
        logDetail: "Login ke Portal Perusahaan",
      });
    }
  }

  recordPortalSyncLog({
    direction: "PORTAL_TO_DB",
    transport: "SNAPSHOT",
    entity: "portal_users",
    action: "SYNC",
    status: "OK",
    http_status: 200,
    latency_ms: Date.now() - started,
    message: `Login Portal diverifikasi untuk ${portalUser.email}`,
  });

  const safeUser = {
    ...sanitizePortalUser(portalUser),
    parent_company_id: parentCompanyId,
    access_scope: accessScope,
    controlled_by_parent:
      portalUser.controlled_by_parent ?? Boolean(parentCompanyId),
  };

  return NextResponse.json(
    {
      ok: true,
      mfaRequired,
      user: safeUser,
      company,
      parentCompany,
      accessibleCompanyIds,
    },
    { status: 200, headers: corsHeaders }
  );
}
