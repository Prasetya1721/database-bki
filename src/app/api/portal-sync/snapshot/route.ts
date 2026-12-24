import { NextResponse } from "next/server";
import { getCompanyScopeIds } from "@/lib/company-hierarchy";
import { readDb } from "@/lib/server/db";
import { sanitizePortalUser } from "@/lib/server/session";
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

export const dynamic = "force-dynamic";

export async function OPTIONS(req: Request) {
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  return new Response(null, {
    status: 204,
    headers: buildPortalCorsHeaders(cfg, req.headers.get("origin")),
  });
}

export async function GET(req: Request) {
  const started = Date.now();
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  const corsHeaders = buildPortalCorsHeaders(cfg, req.headers.get("origin"));

  if (!cfg.enabled) {
    return NextResponse.json(
      { error: "Bridge realtime portal sedang dinonaktifkan." },
      { status: 503, headers: corsHeaders }
    );
  }

  const url = new URL(req.url);
  if (!verifyPortalAuth(cfg, req, undefined, url.searchParams.get("secret"))) {
    return NextResponse.json(
      { error: "Unauthorized snapshot request." },
      { status: 401, headers: corsHeaders }
    );
  }

  const companyId = url.searchParams.get("company_id")?.trim() || null;
  const includeSubsidiaries =
    url.searchParams.get("include_subsidiaries") !== "false";
  const since = url.searchParams.get("since")?.trim() || null;
  const entities = new Set(cfg.sync_entities);

  const activeCompanies = db.companies.filter((c) => !c.deleted_at);
  const scopeIds = companyId
    ? includeSubsidiaries
      ? getCompanyScopeIds(activeCompanies, companyId)
      : new Set([companyId])
    : null;

  const filterByCompanyAndSince = <
    T extends { company_id?: string | null; updated_at?: string; created_at?: string }
  >(
    items: T[]
  ) =>
    items.filter((item) => {
      if (scopeIds && (!item.company_id || !scopeIds.has(item.company_id))) {
        return false;
      }
      if (since) {
        const ts = item.updated_at || item.created_at || "";
        if (ts && ts < since) return false;
      }
      return true;
    });

  const payload = {
    server_time: new Date().toISOString(),
    mode: cfg.mode,
    realtime_channel: cfg.realtime_channel,
    certificate_types: db.certificate_types.filter((t) => t.is_active),
    companies: entities.has("companies")
      ? activeCompanies.filter((c) => !scopeIds || scopeIds.has(c.id))
      : [],
    certificates: entities.has("certificates")
      ? filterByCompanyAndSince(db.certificates.filter((c) => !c.deleted_at))
      : [],
    certificate_documents: entities.has("certificate_documents")
      ? filterByCompanyAndSince(
          db.certificate_documents.filter((d) => !d.deleted_at && d.visible_in_portal)
        )
      : [],
    submissions: entities.has("submissions")
      ? filterByCompanyAndSince(db.submissions)
      : [],
    orders: entities.has("orders") ? filterByCompanyAndSince(db.orders) : [],
    order_status_history: (() => {
      if (!entities.has("order_status_history")) return [];
      const visibleOrderIds = new Set(
        filterByCompanyAndSince(db.orders).map((o) => o.id)
      );
      return db.order_status_history.filter(
        (h) => h.visible_in_portal && (!scopeIds || visibleOrderIds.has(h.order_id))
      );
    })(),
    notifications: entities.has("notifications")
      ? filterByCompanyAndSince(
          db.notifications.filter((n) => n.audience === "PORTAL")
        )
      : [],
    reminders: entities.has("reminders")
      ? db.reminders.filter((r) => r.channel === "INAPP")
      : [],
    portal_users: entities.has("portal_users")
      ? filterByCompanyAndSince(db.portal_users).map((pu) => {
          const safe = sanitizePortalUser(pu);
          const co = activeCompanies.find((c) => c.id === safe.company_id);
          const parentId =
            safe.parent_company_id ?? co?.parent_company_id ?? null;
          return {
            ...safe,
            parent_company_id: parentId,
            access_scope:
              safe.access_scope ??
              (parentId ? "perusahaan_saja" : "induk_dan_anak"),
            controlled_by_parent:
              safe.controlled_by_parent ?? Boolean(parentId),
          };
        })
      : [],
    portal_invitations: entities.has("portal_users")
      ? db.portal_invitations.filter(
          (inv) => !scopeIds || scopeIds.has(inv.company_id)
        )
      : [],
  };

  const portalUserParam =
    url.searchParams.get("portal_user_id") ||
    req.headers.get("x-bki-portal-user");
  const portalEmailParam =
    url.searchParams.get("email") || req.headers.get("x-bki-portal-email");
  if (portalUserParam || portalEmailParam) {
    const portalIdentity = resolvePortalIdentityFromDb(db, {
      portalUserId: portalUserParam,
      email: portalEmailParam,
      companyId,
    });
    if (portalIdentity) {
      touchOnlineAccount({
        accountType: "portal",
        userId: portalIdentity.userId,
        fullName: portalIdentity.fullName,
        email: portalIdentity.email,
        role: portalIdentity.role,
        companyId: portalIdentity.companyId,
        companyName: portalIdentity.companyName,
        parentCompanyId: portalIdentity.parentCompanyId,
        parentCompanyName: portalIdentity.parentCompanyName,
        transport: "PORTAL_HEARTBEAT",
        currentPath: url.searchParams.get("path") || "/portal",
      });
    }
  }

  recordPortalSyncLog({
    direction: "DB_TO_PORTAL",
    transport: "SNAPSHOT",
    entity: "system",
    action: "SYNC",
    status: "OK",
    http_status: 200,
    latency_ms: Date.now() - started,
    message: `Snapshot diambil${companyId ? ` untuk perusahaan ${companyId}` : " (semua entitas)"}`,
  });

  return NextResponse.json(payload, { headers: corsHeaders });
}
