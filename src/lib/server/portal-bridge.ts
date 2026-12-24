import crypto from "node:crypto";
import {
  CertTrackDatabase,
  DevPortalConfig,
  PortalSyncEntity,
  PortalSyncLog,
  PortalSyncMode,
} from "../types";
import { RealtimeEvent } from "./events";

export const ALL_SYNC_ENTITIES: { id: PortalSyncEntity; label: string }[] = [
  { id: "certificates", label: "Sertifikat (certificates)" },
  { id: "certificate_documents", label: "Dokumen Sertifikat (certificate_documents)" },
  { id: "submissions", label: "Pengajuan Portal (submissions)" },
  { id: "orders", label: "Order Layanan (orders)" },
  { id: "order_status_history", label: "Riwayat Status Order (order_status_history)" },
  { id: "notifications", label: "Notifikasi Portal (notifications)" },
  { id: "reminders", label: "Reminder Terjadwal (reminders)" },
  { id: "companies", label: "Data Perusahaan (companies)" },
  { id: "portal_users", label: "Pengguna Portal Customer (portal_users)" },
];

export interface LastSyncTelemetry {
  at: string | null;
  status: "OK" | "FAILED" | null;
  http_status: number | null;
  latency_ms: number | null;
  error: string | null;
}

const globalBridge = globalThis as unknown as {
  __certtrackPortalSyncLogs?: PortalSyncLog[];
  __certtrackPortalLastSync?: LastSyncTelemetry;
};

if (!globalBridge.__certtrackPortalSyncLogs) {
  globalBridge.__certtrackPortalSyncLogs = [];
}

if (!globalBridge.__certtrackPortalLastSync) {
  globalBridge.__certtrackPortalLastSync = {
    at: null,
    status: null,
    http_status: null,
    latency_ms: null,
    error: null,
  };
}

export function generateSyncSecret(): string {
  return `bki_sync_${crypto.randomBytes(24).toString("hex")}`;
}

export function defaultDevPortalConfig(portalBaseUrl?: string): DevPortalConfig {
  const base =
    portalBaseUrl?.trim() ||
    process.env.NEXT_PUBLIC_PORTAL_URL ||
    "https://portal-komersil.vercel.app";
  const cleanBase = base.replace(/\/+$/, "");

  return {
    enabled: true,
    mode: "webhook_sse",
    portal_base_url: cleanBase,
    portal_webhook_url: cleanBase ? `${cleanBase}/api/sync/webhook` : "",
    shared_sync_secret:
      process.env.BKI_SYNC_SECRET?.trim() || generateSyncSecret(),
    cors_allowed_origins: Array.from(
      new Set([
        cleanBase,
        "https://portal-komersil.vercel.app",
        "https://portal.bkikomersil-ptk.id",
        "http://localhost:3001",
      ].filter(Boolean))
    ),
    supabase_url: process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    supabase_anon_key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
    supabase_service_role_key: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    realtime_channel: "bki_portal_realtime",
    sync_entities: ALL_SYNC_ENTITIES.map((e) => e.id),
    heartbeat_interval_ms: 15000,
    retry_max_attempts: 3,
    updated_at: new Date().toISOString(),
    updated_by: null,
  };
}

export function ensureDevPortalConfig(db: CertTrackDatabase): DevPortalConfig {
  const fallback = defaultDevPortalConfig(db.app_settings?.portal_base_url);
  if (!db.dev_portal_config) {
    db.dev_portal_config = fallback;
    return db.dev_portal_config;
  }

  const c = db.dev_portal_config;
  db.dev_portal_config = {
    enabled: typeof c.enabled === "boolean" ? c.enabled : fallback.enabled,
    mode: (c.mode as PortalSyncMode) || fallback.mode,
    portal_base_url: c.portal_base_url ?? fallback.portal_base_url,
    portal_webhook_url: c.portal_webhook_url ?? fallback.portal_webhook_url,
    shared_sync_secret: c.shared_sync_secret || fallback.shared_sync_secret,
    cors_allowed_origins: Array.isArray(c.cors_allowed_origins)
      ? c.cors_allowed_origins
      : fallback.cors_allowed_origins,
    supabase_url: c.supabase_url ?? fallback.supabase_url,
    supabase_anon_key: c.supabase_anon_key ?? fallback.supabase_anon_key,
    supabase_service_role_key:
      c.supabase_service_role_key ?? fallback.supabase_service_role_key,
    realtime_channel: c.realtime_channel || fallback.realtime_channel,
    sync_entities: Array.isArray(c.sync_entities)
      ? c.sync_entities
      : fallback.sync_entities,
    heartbeat_interval_ms:
      typeof c.heartbeat_interval_ms === "number" && c.heartbeat_interval_ms >= 5000
        ? c.heartbeat_interval_ms
        : fallback.heartbeat_interval_ms,
    retry_max_attempts:
      typeof c.retry_max_attempts === "number" && c.retry_max_attempts >= 1
        ? c.retry_max_attempts
        : fallback.retry_max_attempts,
    updated_at: c.updated_at || fallback.updated_at,
    updated_by: c.updated_by ?? null,
  };
  return db.dev_portal_config;
}

export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 10) return "••••••••";
  return `${value.slice(0, 6)}••••${value.slice(-4)}`;
}

export function sanitizeDevConfigForClient(cfg: DevPortalConfig) {
  return {
    enabled: cfg.enabled,
    mode: cfg.mode,
    portal_base_url: cfg.portal_base_url,
    portal_webhook_url: cfg.portal_webhook_url,
    shared_sync_secret: cfg.shared_sync_secret,
    cors_allowed_origins: cfg.cors_allowed_origins,
    supabase_url: cfg.supabase_url,
    supabase_anon_key_masked: maskSecret(cfg.supabase_anon_key),
    has_supabase_anon_key: Boolean(cfg.supabase_anon_key),
    supabase_service_role_key_masked: maskSecret(cfg.supabase_service_role_key),
    has_supabase_service_role_key: Boolean(cfg.supabase_service_role_key),
    realtime_channel: cfg.realtime_channel,
    sync_entities: cfg.sync_entities,
    heartbeat_interval_ms: cfg.heartbeat_interval_ms,
    retry_max_attempts: cfg.retry_max_attempts,
    updated_at: cfg.updated_at,
    updated_by: cfg.updated_by,
  };
}

export function recordPortalSyncLog(
  entry: Omit<PortalSyncLog, "id" | "at">
): PortalSyncLog {
  const full: PortalSyncLog = {
    ...entry,
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
  };
  globalBridge.__certtrackPortalSyncLogs!.unshift(full);
  if (globalBridge.__certtrackPortalSyncLogs!.length > 50) {
    globalBridge.__certtrackPortalSyncLogs!.length = 50;
  }
  if (entry.direction === "DB_TO_PORTAL" && entry.transport === "WEBHOOK") {
    globalBridge.__certtrackPortalLastSync = {
      at: full.at,
      status: entry.status === "OK" ? "OK" : "FAILED",
      http_status: entry.http_status,
      latency_ms: entry.latency_ms,
      error: entry.status === "OK" ? null : entry.message,
    };
  }
  return full;
}

export function getPortalSyncLogs(): PortalSyncLog[] {
  return globalBridge.__certtrackPortalSyncLogs ?? [];
}

export function clearPortalSyncLogs(): void {
  globalBridge.__certtrackPortalSyncLogs = [];
}

export function getLastSyncTelemetry(): LastSyncTelemetry {
  return (
    globalBridge.__certtrackPortalLastSync ?? {
      at: null,
      status: null,
      http_status: null,
      latency_ms: null,
      error: null,
    }
  );
}

export function signPortalPayload(secret: string, rawBody: string): string {
  const hmac = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  return `sha256=${hmac}`;
}

function safeEqualString(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function verifyPortalAuth(
  cfg: DevPortalConfig,
  req: Request,
  rawBody?: string,
  querySecret?: string | null
): boolean {
  const candidates = Array.from(
    new Set(
      [cfg.shared_sync_secret?.trim(), process.env.BKI_SYNC_SECRET?.trim()].filter(
        (v): v is string => Boolean(v)
      )
    )
  );
  if (candidates.length === 0) return false;

  const headerSecret = req.headers.get("x-bki-sync-secret")?.trim();
  const authHeader = req.headers.get("authorization")?.trim();
  const bearerToken = authHeader?.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const signature = req.headers.get("x-bki-signature")?.trim();
  const qSecret = querySecret?.trim() || "";

  for (const expected of candidates) {
    if (headerSecret && safeEqualString(headerSecret, expected)) return true;
    if (bearerToken && safeEqualString(bearerToken, expected)) return true;
    if (qSecret && safeEqualString(qSecret, expected)) return true;
    if (signature && rawBody !== undefined) {
      const expectedSig = signPortalPayload(expected, rawBody);
      if (safeEqualString(signature, expectedSig)) return true;
    }
  }

  return false;
}

export function buildPortalCorsHeaders(
  cfg: DevPortalConfig,
  requestOrigin: string | null
): Record<string, string> {
  const allowed = new Set(
    [
      cfg.portal_base_url ? safeOrigin(cfg.portal_base_url) : "",
      ...cfg.cors_allowed_origins.map((o) =>
        o === "*" ? "*" : safeOrigin(o)
      ),
    ].filter(Boolean)
  );

  let allowOrigin = "";
  if (allowed.has("*")) {
    allowOrigin = "*";
  } else if (requestOrigin && allowed.has(safeOrigin(requestOrigin))) {
    allowOrigin = requestOrigin;
  }

  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-BKI-Sync-Secret, X-BKI-Signature, X-BKI-Event-Id",
    Vary: "Origin",
  };

  if (allowOrigin) {
    headers["Access-Control-Allow-Origin"] = allowOrigin;
  }

  return headers;
}

function safeOrigin(urlOrOrigin: string): string {
  try {
    return new URL(urlOrOrigin.trim()).origin;
  } catch {
    return urlOrOrigin.trim().replace(/\/+$/, "");
  }
}

async function extractHttpErrorDetail(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    if (!raw) return res.statusText || "";
    try {
      const parsed = JSON.parse(raw) as { error?: string; message?: string };
      return parsed.error || parsed.message || raw.slice(0, 140);
    } catch {
      return raw.slice(0, 140);
    }
  } catch {
    return res.statusText || "";
  }
}

export async function dispatchPortalWebhookIfEnabled(
  cfg: DevPortalConfig,
  event: RealtimeEvent
): Promise<void> {
  if (!cfg.enabled) return;
  if (cfg.mode === "supabase_realtime") return;
  if (!cfg.portal_webhook_url?.trim()) return;

  const isSyncOrTracked =
    event.entity === "system" ||
    event.action === "SYNC" ||
    cfg.sync_entities.includes(event.entity as PortalSyncEntity);

  if (!isSyncOrTracked) return;

  const payload = JSON.stringify({
    event_id: event.id,
    entity: event.entity,
    action: event.action,
    entity_id: event.entityId ?? null,
    summary: event.summary ?? null,
    at: event.at,
    source: "certtrack-db",
  });

  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const maxAttempts = isServerless
    ? Math.min(2, Math.max(1, cfg.retry_max_attempts || 2))
    : Math.max(1, Math.min(5, cfg.retry_max_attempts || 3));
  let lastStatus: number | null = null;
  let lastError = "";
  const started = Date.now();

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(cfg.portal_webhook_url.trim(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-BKI-Event-Id": event.id,
          "X-BKI-Sync-Secret": cfg.shared_sync_secret,
          "X-BKI-Signature": signPortalPayload(cfg.shared_sync_secret, payload),
        },
        body: payload,
        signal: AbortSignal.timeout(isServerless ? 2500 : 5000),
      });
      lastStatus = res.status;
      if (res.ok) {
        recordPortalSyncLog({
          direction: "DB_TO_PORTAL",
          transport: "WEBHOOK",
          entity: event.entity,
          action: event.action,
          status: "OK",
          http_status: res.status,
          latency_ms: Date.now() - started,
          message: `Terkirim ke webhook portal (${attempt}/${maxAttempts})`,
        });
        return;
      }
      const detail = await extractHttpErrorDetail(res);
      lastError = `HTTP ${res.status}${detail ? ` (${detail})` : ""}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Koneksi gagal";
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }

  recordPortalSyncLog({
    direction: "DB_TO_PORTAL",
    transport: "WEBHOOK",
    entity: event.entity,
    action: event.action,
    status: "FAILED",
    http_status: lastStatus,
    latency_ms: Date.now() - started,
    message: `Gagal kirim setelah ${maxAttempts}x percobaan: ${lastError}`,
  });
}

export interface BridgeCheckResult {
  target: string;
  ok: boolean;
  http_status: number | null;
  latency_ms: number;
  message: string;
}

export async function testPortalBridgeConnection(
  cfg: DevPortalConfig
): Promise<BridgeCheckResult[]> {
  const results: BridgeCheckResult[] = [];

  // 1. Cek jangkauan Web Portal Base URL
  if (cfg.portal_base_url?.trim()) {
    const start = Date.now();
    try {
      const res = await fetch(cfg.portal_base_url.trim(), {
        method: "HEAD",
        signal: AbortSignal.timeout(5000),
      });
      const latency = Date.now() - start;
      const ok = res.status < 500;
      results.push({
        target: `Web Portal (${cfg.portal_base_url.trim()})`,
        ok,
        http_status: res.status,
        latency_ms: latency,
        message: ok
          ? `Terjangkau (HTTP ${res.status})`
          : `Server portal merespons HTTP ${res.status}`,
      });
    } catch (err) {
      results.push({
        target: `Web Portal (${cfg.portal_base_url.trim()})`,
        ok: false,
        http_status: null,
        latency_ms: Date.now() - start,
        message: err instanceof Error ? err.message : "Tidak dapat dijangkau",
      });
    }
  }

  // 2. Cek Webhook Endpoint Web Portal dengan ping bertanda tangan HMAC
  if (cfg.mode !== "supabase_realtime" && cfg.portal_webhook_url?.trim()) {
    const start = Date.now();
    const eventId = crypto.randomUUID();
    const pingBody = JSON.stringify({
      event_id: eventId,
      entity: "system",
      action: "SYNC",
      entity_id: null,
      summary: "Developer Console Connection Ping",
      at: new Date().toISOString(),
      source: "certtrack-db",
      ping: true,
    });
    try {
      const res = await fetch(cfg.portal_webhook_url.trim(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-BKI-Event-Id": eventId,
          "X-BKI-Sync-Secret": cfg.shared_sync_secret,
          "X-BKI-Signature": signPortalPayload(cfg.shared_sync_secret, pingBody),
        },
        body: pingBody,
        signal: AbortSignal.timeout(5000),
      });
      const latency = Date.now() - start;
      const ok = res.ok;
      const detail = ok ? "" : await extractHttpErrorDetail(res);
      const msg = ok
        ? `Webhook handshake sukses (HTTP ${res.status})`
        : `Webhook menolak/gagal (HTTP ${res.status})${detail ? `: ${detail}` : ""}`;
      results.push({
        target: `Webhook Portal (${cfg.portal_webhook_url.trim()})`,
        ok,
        http_status: res.status,
        latency_ms: latency,
        message: msg,
      });
      recordPortalSyncLog({
        direction: "TEST",
        transport: "WEBHOOK",
        entity: "system",
        action: "PING",
        status: ok ? "OK" : "FAILED",
        http_status: res.status,
        latency_ms: latency,
        message: msg,
      });
    } catch (err) {
      const latency = Date.now() - start;
      const msg = err instanceof Error ? err.message : "Timeout / gagal koneksi";
      results.push({
        target: `Webhook Portal (${cfg.portal_webhook_url.trim()})`,
        ok: false,
        http_status: null,
        latency_ms: latency,
        message: msg,
      });
      recordPortalSyncLog({
        direction: "TEST",
        transport: "WEBHOOK",
        entity: "system",
        action: "PING",
        status: "FAILED",
        http_status: null,
        latency_ms: latency,
        message: msg,
      });
    }
  }

  // 3. Cek Supabase Realtime / REST jika mode supabase_realtime atau hybrid
  if (cfg.mode !== "webhook_sse" && cfg.supabase_url?.trim()) {
    const start = Date.now();
    const restUrl = `${cfg.supabase_url.trim().replace(/\/+$/, "")}/rest/v1/`;
    try {
      const headers: Record<string, string> = {};
      if (cfg.supabase_anon_key?.trim()) {
        headers.apikey = cfg.supabase_anon_key.trim();
        headers.Authorization = `Bearer ${cfg.supabase_anon_key.trim()}`;
      }
      const res = await fetch(restUrl, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(5000),
      });
      const latency = Date.now() - start;
      const ok = res.status < 500;
      const msg = ok
        ? `Supabase endpoint aktif (HTTP ${res.status})`
        : `Supabase error (HTTP ${res.status})`;
      results.push({
        target: `Supabase (${cfg.supabase_url.trim()})`,
        ok,
        http_status: res.status,
        latency_ms: latency,
        message: msg,
      });
      recordPortalSyncLog({
        direction: "TEST",
        transport: "SUPABASE",
        entity: "system",
        action: "HEALTH",
        status: ok ? "OK" : "FAILED",
        http_status: res.status,
        latency_ms: latency,
        message: msg,
      });
    } catch (err) {
      const latency = Date.now() - start;
      const msg = err instanceof Error ? err.message : "Gagal terhubung ke Supabase";
      results.push({
        target: `Supabase (${cfg.supabase_url.trim()})`,
        ok: false,
        http_status: null,
        latency_ms: latency,
        message: msg,
      });
      recordPortalSyncLog({
        direction: "TEST",
        transport: "SUPABASE",
        entity: "system",
        action: "HEALTH",
        status: "FAILED",
        http_status: null,
        latency_ms: latency,
        message: msg,
      });
    }
  }

  return results;
}
