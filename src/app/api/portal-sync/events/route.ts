import { readDb } from "@/lib/server/db";
import { subscribePortalRealtime } from "@/lib/server/events";
import {
  buildPortalCorsHeaders,
  ensureDevPortalConfig,
  recordPortalSyncLog,
  verifyPortalAuth,
} from "@/lib/server/portal-bridge";
import { PortalSyncEntity } from "@/lib/types";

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
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  const corsHeaders = buildPortalCorsHeaders(cfg, req.headers.get("origin"));

  if (!cfg.enabled) {
    return new Response(
      JSON.stringify({ error: "Bridge realtime portal sedang dinonaktifkan." }),
      {
        status: 503,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }

  const url = new URL(req.url);
  const querySecret = url.searchParams.get("secret");
  if (!verifyPortalAuth(cfg, req, undefined, querySecret)) {
    return new Response(
      JSON.stringify({ error: "Unauthorized portal sync stream." }),
      {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }

  const encoder = new TextEncoder();
  const heartbeatMs = Math.max(5000, cfg.heartbeat_interval_ms || 15000);
  let cleanup: (() => void) | null = null;

  recordPortalSyncLog({
    direction: "DB_TO_PORTAL",
    transport: "SSE",
    entity: "system",
    action: "SYNC",
    status: "OK",
    http_status: 200,
    latency_ms: 0,
    message: "Web Portal terhubung ke stream SSE realtime",
  });

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            id: "portal-connected",
            entity: "system",
            action: "SYNC",
            summary: "Terhubung ke Web Database CertTrack",
            at: new Date().toISOString(),
          })}\n\n`
        )
      );

      const unsubscribe = subscribePortalRealtime((ev) => {
        const shouldSend =
          ev.entity === "system" ||
          ev.action === "SYNC" ||
          cfg.sync_entities.includes(ev.entity as PortalSyncEntity);

        if (!shouldSend) return;

        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(ev)}\n\n`)
          );
        } catch {
          // Stream tertutup
        }
      });

      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          clearInterval(keepalive);
        }
      }, heartbeatMs);

      cleanup = () => {
        clearInterval(keepalive);
        unsubscribe();
      };
    },
    cancel() {
      if (cleanup) cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      ...corsHeaders,
    },
  });
}
