import { NextResponse } from "next/server";
import { getDeveloperSession, isUsingDefaultDevKey } from "@/lib/server/dev-auth";
import { appendAudit, getActiveDatabaseEngine, mutateDb, readDb } from "@/lib/server/db";
import { broadcastRealtime, getRealtimeStats } from "@/lib/server/events";
import {
  ALL_SYNC_ENTITIES,
  clearPortalSyncLogs,
  dispatchPortalWebhookIfEnabled,
  ensureDevPortalConfig,
  generateSyncSecret,
  getLastSyncTelemetry,
  getPortalSyncLogs,
  recordPortalSyncLog,
  sanitizeDevConfigForClient,
  testPortalBridgeConnection,
} from "@/lib/server/portal-bridge";
import { PortalSyncEntity, PortalSyncMode } from "@/lib/types";

export const dynamic = "force-dynamic";

async function requireDev() {
  const session = await getDeveloperSession();
  if (!session) {
    return NextResponse.json(
      { error: "Akses ditolak. Endpoint ini khusus Developer." },
      { status: 401 }
    );
  }
  return null;
}

export async function GET() {
  const denied = await requireDev();
  if (denied) return denied;

  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  const activeCompanies = db.companies.filter((c) => !c.deleted_at);
  const companyMap = new Map(activeCompanies.map((c) => [c.id, c]));

  let portalParents = 0;
  let portalSubsidiaries = 0;
  for (const pu of db.portal_users) {
    const co = companyMap.get(pu.company_id);
    const parentId = pu.parent_company_id ?? co?.parent_company_id ?? null;
    if (parentId) portalSubsidiaries += 1;
    else portalParents += 1;
  }

  return NextResponse.json({
    config: sanitizeDevConfigForClient(cfg),
    databaseEngine: getActiveDatabaseEngine(),
    stats: {
      ...getRealtimeStats(),
      lastSync: getLastSyncTelemetry(),
    },
    userStats: {
      internalTotal: db.staff_profiles.length,
      internalActive: db.staff_profiles.filter((s) => s.status === "aktif").length,
      internalMfaEnrolled: db.staff_profiles.filter(
        (s) => Boolean(s.mfa_secret && s.mfa_enrolled_at)
      ).length,
      portalTotal: db.portal_users.length,
      portalActive: db.portal_users.filter((u) => u.status === "aktif").length,
      portalParents,
      portalSubsidiaries,
      portalMfaEnrolled: db.portal_users.filter(
        (u) => Boolean(u.mfa_secret && u.mfa_enrolled_at)
      ).length,
      pendingInvitations: db.portal_invitations.filter((i) => !i.accepted_at).length,
      parentCompanies: activeCompanies.filter((c) => !c.parent_company_id).length,
      subsidiaryCompanies: activeCompanies.filter((c) => Boolean(c.parent_company_id)).length,
    },
    logs: getPortalSyncLogs(),
    usingDefaultKey: isUsingDefaultDevKey(),
    availableEntities: ALL_SYNC_ENTITIES,
  });
}

export async function PATCH(req: Request) {
  const denied = await requireDev();
  if (denied) return denied;

  try {
    const body = await req.json();
    const updated = await mutateDb(
      (db) => {
        const current = ensureDevPortalConfig(db);
        const before = sanitizeDevConfigForClient(current);

        const nextMode = (["webhook_sse", "supabase_realtime", "hybrid"].includes(
          String(body.mode)
        )
          ? String(body.mode)
          : current.mode) as PortalSyncMode;

        const validEntitySet = new Set(ALL_SYNC_ENTITIES.map((e) => e.id));
        const nextEntities = Array.isArray(body.sync_entities)
          ? (body.sync_entities.filter((e: unknown) =>
              validEntitySet.has(e as PortalSyncEntity)
            ) as PortalSyncEntity[])
          : current.sync_entities;

        const nextOrigins = Array.isArray(body.cors_allowed_origins)
          ? body.cors_allowed_origins
              .map((s: unknown) => String(s).trim())
              .filter(Boolean)
          : typeof body.cors_allowed_origins === "string"
          ? body.cors_allowed_origins
              .split(/[\n,]/)
              .map((s: string) => s.trim())
              .filter(Boolean)
          : current.cors_allowed_origins;

        const nextPortalBase =
          body.portal_base_url !== undefined
            ? String(body.portal_base_url).trim().replace(/\/+$/, "")
            : current.portal_base_url;

        const nextSecret = body.regenerate_secret
          ? generateSyncSecret()
          : typeof body.shared_sync_secret === "string" &&
            body.shared_sync_secret.trim().length >= 8
          ? body.shared_sync_secret.trim()
          : current.shared_sync_secret;

        const heartbeat = Number(body.heartbeat_interval_ms);
        const retries = Number(body.retry_max_attempts);

        db.dev_portal_config = {
          enabled:
            body.enabled !== undefined ? Boolean(body.enabled) : current.enabled,
          mode: nextMode,
          portal_base_url: nextPortalBase,
          portal_webhook_url:
            body.portal_webhook_url !== undefined
              ? String(body.portal_webhook_url).trim()
              : current.portal_webhook_url,
          shared_sync_secret: nextSecret,
          cors_allowed_origins: nextOrigins,
          supabase_url:
            body.supabase_url !== undefined
              ? String(body.supabase_url).trim()
              : current.supabase_url,
          supabase_anon_key:
            typeof body.supabase_anon_key === "string" &&
            body.supabase_anon_key.trim() !== ""
              ? body.supabase_anon_key.trim()
              : current.supabase_anon_key,
          supabase_service_role_key:
            typeof body.supabase_service_role_key === "string" &&
            body.supabase_service_role_key.trim() !== ""
              ? body.supabase_service_role_key.trim()
              : current.supabase_service_role_key,
          realtime_channel:
            body.realtime_channel !== undefined
              ? String(body.realtime_channel).trim() || "bki_portal_realtime"
              : current.realtime_channel,
          sync_entities: nextEntities,
          heartbeat_interval_ms:
            Number.isFinite(heartbeat) && heartbeat >= 5000 && heartbeat <= 120000
              ? heartbeat
              : current.heartbeat_interval_ms,
          retry_max_attempts:
            Number.isFinite(retries) && retries >= 1 && retries <= 5
              ? retries
              : current.retry_max_attempts,
          updated_at: new Date().toISOString(),
          updated_by: "developer",
        };

        if (nextPortalBase) {
          db.app_settings.portal_base_url = nextPortalBase;
        }

        appendAudit(
          db,
          { id: null, full_name: "Developer Console" },
          "UPDATE",
          "dev_portal_config",
          null,
          before,
          sanitizeDevConfigForClient(db.dev_portal_config)
        );

        return sanitizeDevConfigForClient(db.dev_portal_config);
      },
      { entity: "system", action: "SYNC", summary: "Konfigurasi bridge realtime diperbarui" }
    );

    return NextResponse.json({
      config: updated,
      logs: getPortalSyncLogs(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan konfigurasi bridge.",
      },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  const denied = await requireDev();
  if (denied) return denied;

  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const db = await readDb();
    const cfg = ensureDevPortalConfig(db);

    if (action === "test_connection") {
      const results = await testPortalBridgeConnection(cfg);
      return NextResponse.json({
        results,
        logs: getPortalSyncLogs(),
        stats: {
          ...getRealtimeStats(),
          lastSync: getLastSyncTelemetry(),
        },
      });
    }

    if (action === "broadcast_sync") {
      const entity = String(body.entity || "system");
      const emitted = broadcastRealtime({
        entity,
        action: "SYNC",
        summary: "Full-sync realtime dipicu dari Developer Console",
      });
      recordPortalSyncLog({
        direction: "DB_TO_PORTAL",
        transport: "SSE",
        entity: emitted.entity,
        action: "SYNC",
        status: "OK",
        http_status: 200,
        latency_ms: 0,
        message: `Broadcast SSE ke ${getRealtimeStats().portalClients} klien portal & ${getRealtimeStats().internalClients} klien internal`,
      });
      await dispatchPortalWebhookIfEnabled(cfg, emitted);
      return NextResponse.json({
        ok: true,
        event: emitted,
        logs: getPortalSyncLogs(),
        stats: {
          ...getRealtimeStats(),
          lastSync: getLastSyncTelemetry(),
        },
      });
    }

    if (action === "clear_logs") {
      clearPortalSyncLogs();
      return NextResponse.json({ ok: true, logs: [] });
    }

    return NextResponse.json({ error: "Aksi dev tidak dikenali." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Aksi dev gagal." },
      { status: 400 }
    );
  }
}
