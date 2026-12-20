import { NextResponse } from "next/server";
import { mutateDb, readDb } from "@/lib/server/db";
import {
  buildPortalCorsHeaders,
  ensureDevPortalConfig,
  verifyPortalAuth,
} from "@/lib/server/portal-bridge";
import {
  disconnectOnlineAccount,
  resolvePortalIdentityFromDb,
  touchOnlineAccount,
} from "@/lib/server/presence";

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
      { error: "Unauthorized portal presence request." },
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

  const rawAction = String(body.action ?? "heartbeat")
    .trim()
    .toLowerCase();
  const action =
    rawAction === "login" || rawAction === "logout" ? rawAction : "heartbeat";

  const portalUserId = body.portal_user_id
    ? String(body.portal_user_id).trim()
    : body.user_id
      ? String(body.user_id).trim()
      : null;
  const email = body.email ? String(body.email).trim() : null;
  const companyId = body.company_id ? String(body.company_id).trim() : null;
  const fullName = body.full_name ? String(body.full_name).trim() : null;
  const role = body.role ? String(body.role).trim() : null;
  const currentPath = body.current_path
    ? String(body.current_path).trim()
    : body.path
      ? String(body.path).trim()
      : undefined;
  const detail = body.detail ? String(body.detail).trim() : undefined;

  const identity = resolvePortalIdentityFromDb(db, {
    portalUserId,
    email,
    companyId,
    fullName,
    role,
  });

  if (!identity) {
    return NextResponse.json(
      {
        error:
          "Identitas akun portal wajib menyertakan portal_user_id, email, atau company_id.",
      },
      { status: 400, headers: corsHeaders }
    );
  }

  if (action === "logout") {
    disconnectOnlineAccount({
      accountType: "portal",
      userId: identity.userId,
      forceOffline: true,
      reason: detail || "Logout dari Portal Perusahaan",
    });
  } else {
    if (action === "login") {
      const hasPortalUser = db.portal_users.some(
        (u) =>
          u.id === identity.userId ||
          (identity.email !== "—" &&
            u.email.toLowerCase() === identity.email.toLowerCase())
      );
      if (hasPortalUser) {
        await mutateDb((draft) => {
          const pu = draft.portal_users.find(
            (u) =>
              u.id === identity.userId ||
              (identity.email !== "—" &&
                u.email.toLowerCase() === identity.email.toLowerCase())
          );
          if (pu) {
            pu.last_login_at = new Date().toISOString();
          }
        });
      }
    }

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
      currentPath,
      logEvent:
        action === "login"
          ? "ONLINE"
          : detail
            ? "AKTIVITAS"
            : undefined,
      logDetail:
        detail ||
        (action === "login" ? "Login ke Portal Perusahaan" : undefined),
    });
  }

  return NextResponse.json(
    {
      ok: true,
      action,
      tracked: {
        userId: identity.userId,
        fullName: identity.fullName,
        email: identity.email,
        companyId: identity.companyId,
        companyName: identity.companyName,
        parentCompanyId: identity.parentCompanyId,
        parentCompanyName: identity.parentCompanyName,
        isSubsidiary: Boolean(identity.parentCompanyId),
      },
      serverTime: new Date().toISOString(),
    },
    { status: 200, headers: corsHeaders }
  );
}
