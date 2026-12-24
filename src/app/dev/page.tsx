"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  Eye,
  EyeOff,
  GitBranch,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Radio,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { UserManagementPanel } from "@/components/users/UserManagementPanel";
import { formatDateTimeWib } from "@/lib/date-wib";
import {
  PortalSyncEntity,
  PortalSyncLog,
  PortalSyncMode,
} from "@/lib/types";

interface DevConfigView {
  enabled: boolean;
  mode: PortalSyncMode;
  portal_base_url: string;
  portal_webhook_url: string;
  shared_sync_secret: string;
  cors_allowed_origins: string[];
  supabase_url: string;
  supabase_anon_key_masked: string;
  has_supabase_anon_key: boolean;
  supabase_service_role_key_masked: string;
  has_supabase_service_role_key: boolean;
  realtime_channel: string;
  sync_entities: PortalSyncEntity[];
  heartbeat_interval_ms: number;
  retry_max_attempts: number;
  updated_at: string;
  updated_by: string | null;
}

interface BridgeStats {
  internalClients: number;
  portalClients: number;
  lastSync: {
    at: string | null;
    status: "OK" | "FAILED" | null;
    http_status: number | null;
    latency_ms: number | null;
    error: string | null;
  };
}

interface BridgeCheckResult {
  target: string;
  ok: boolean;
  http_status: number | null;
  latency_ms: number;
  message: string;
}

interface AvailableEntity {
  id: PortalSyncEntity;
  label: string;
}

interface UserTelemetryStats {
  internalTotal: number;
  internalActive: number;
  internalMfaEnrolled: number;
  portalTotal: number;
  portalActive: number;
  portalParents: number;
  portalSubsidiaries: number;
  portalMfaEnrolled: number;
  pendingInvitations: number;
  parentCompanies: number;
  subsidiaryCompanies: number;
}

type OnlineAccountType = "internal" | "portal";
type PresenceTransport =
  | "SSE"
  | "SESSION"
  | "PORTAL_HEARTBEAT"
  | "PORTAL_WEBHOOK"
  | "PORTAL_MFA";

interface OnlineAccountView {
  key: string;
  accountType: OnlineAccountType;
  userId: string;
  fullName: string;
  email: string;
  role: string;
  companyId: string | null;
  companyName: string | null;
  parentCompanyId: string | null;
  parentCompanyName: string | null;
  transport: PresenceTransport;
  currentPath: string | null;
  activeConnections: number;
  connectedAt: string;
  lastSeenAt: string;
  disconnectedAt: string | null;
  isOnline: boolean;
}

interface PresenceLogEntry {
  id: string;
  at: string;
  event: "ONLINE" | "AKTIVITAS" | "OFFLINE";
  accountType: OnlineAccountType;
  userId: string;
  fullName: string;
  email: string;
  role: string;
  companyName: string | null;
  parentCompanyName: string | null;
  transport: PresenceTransport;
  detail: string;
}

interface PresenceSnapshot {
  serverTime: string;
  summary: {
    totalOnline: number;
    internalOnline: number;
    portalOnline: number;
    portalParentOnline: number;
    portalSubsidiaryOnline: number;
    trackedCount: number;
  };
  accounts: OnlineAccountView[];
  logs: PresenceLogEntry[];
}

type SnippetTab = "env" | "sse" | "webhook" | "mfa" | "presence";

export default function DeveloperConsolePage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [usingDefaultKey, setUsingDefaultKey] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [devAccount, setDevAccount] = useState<{
    email: string;
    full_name: string;
    role: string;
  } | null>(null);

  const [devEmailInput, setDevEmailInput] = useState("");
  const [accessKey, setAccessKey] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [config, setConfig] = useState<DevConfigView | null>(null);
  const [databaseEngine, setDatabaseEngine] = useState<
    "mysql" | "supabase" | "local_json" | null
  >(null);
  const [stats, setStats] = useState<BridgeStats | null>(null);
  const [userStats, setUserStats] = useState<UserTelemetryStats | null>(null);
  const [logs, setLogs] = useState<PortalSyncLog[]>([]);
  const [entities, setEntities] = useState<AvailableEntity[]>([]);
  const [checkResults, setCheckResults] = useState<BridgeCheckResult[] | null>(
    null
  );

  // Form editable states
  const [enabled, setEnabled] = useState(true);
  const [mode, setMode] = useState<PortalSyncMode>("webhook_sse");
  const [portalBaseUrl, setPortalBaseUrl] = useState("");
  const [portalWebhookUrl, setPortalWebhookUrl] = useState("");
  const [corsOriginsText, setCorsOriginsText] = useState("");
  const [sharedSecret, setSharedSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [supabaseUrl, setSupabaseUrl] = useState("");
  const [supabaseAnonInput, setSupabaseAnonInput] = useState("");
  const [supabaseServiceInput, setSupabaseServiceInput] = useState("");
  const [realtimeChannel, setRealtimeChannel] = useState("bki_portal_realtime");
  const [syncEntities, setSyncEntities] = useState<PortalSyncEntity[]>([]);
  const [heartbeatMs, setHeartbeatMs] = useState(15000);
  const [retryMax, setRetryMax] = useState(3);

  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [snippetTab, setSnippetTab] = useState<SnippetTab>("env");
  const [devTab, setDevTab] = useState<"bridge" | "internal" | "portal" | "online">("bridge");
  const [presence, setPresence] = useState<PresenceSnapshot | null>(null);
  const [presenceStreamStatus, setPresenceStreamStatus] = useState<
    "connecting" | "live" | "error"
  >("connecting");
  const [presenceFilter, setPresenceFilter] = useState<
    "all" | "internal" | "portal_parent" | "portal_subsidiary"
  >("all");
  const [presenceSearch, setPresenceSearch] = useState("");
  const [showOfflineTracked, setShowOfflineTracked] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab");
      if (t === "portal" || t === "users") {
        setDevTab("portal");
      } else if (t === "internal") {
        setDevTab("internal");
      } else if (t === "online") {
        setDevTab("online");
      }
    }
  }, []);

  const applyConfigToForm = useCallback((cfg: DevConfigView) => {
    setConfig(cfg);
    setEnabled(cfg.enabled);
    setMode(cfg.mode);
    setPortalBaseUrl(cfg.portal_base_url);
    setPortalWebhookUrl(cfg.portal_webhook_url);
    setCorsOriginsText(cfg.cors_allowed_origins.join("\n"));
    setSharedSecret(cfg.shared_sync_secret);
    setSupabaseUrl(cfg.supabase_url);
    setSupabaseAnonInput("");
    setSupabaseServiceInput("");
    setRealtimeChannel(cfg.realtime_channel);
    setSyncEntities(cfg.sync_entities);
    setHeartbeatMs(cfg.heartbeat_interval_ms);
    setRetryMax(cfg.retry_max_attempts);
  }, []);

  const loadBridgeState = useCallback(async () => {
    setLoadingData(true);
    try {
      const res = await fetch("/api/dev/portal-bridge", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) throw new Error("Gagal memuat konfigurasi bridge.");
      const json = await res.json();
      applyConfigToForm(json.config);
      setDatabaseEngine(json.databaseEngine ?? null);
      setStats(json.stats);
      setUserStats(json.userStats ?? null);
      setLogs(json.logs ?? []);
      setEntities(json.availableEntities ?? []);
      setUsingDefaultKey(Boolean(json.usingDefaultKey));
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memuat data dev.",
      });
    } finally {
      setLoadingData(false);
    }
  }, [applyConfigToForm]);

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch("/api/dev/auth", { cache: "no-store" });
        const json = await res.json();
        setAuthenticated(Boolean(json.authenticated));
        setUsingDefaultKey(Boolean(json.usingDefaultKey));
        setDemoEnabled(Boolean(json.demoEnabled));
        if (json.devAccount) setDevAccount(json.devAccount);
      } finally {
        setAuthChecked(true);
      }
    }
    void checkAuth();
  }, []);

  useEffect(() => {
    if (authenticated) {
      void loadBridgeState();
    }
  }, [authenticated, loadBridgeState]);

  const refreshPresenceOnce = useCallback(async () => {
    try {
      const res = await fetch("/api/dev/online-accounts", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as PresenceSnapshot;
        setPresence(json);
      }
    } catch {
      // Abaikan jika gagal sesaat
    }
  }, []);

  useEffect(() => {
    if (!authenticated) {
      setPresence(null);
      return;
    }

    setPresenceStreamStatus("connecting");
    const es = new EventSource("/api/dev/online-accounts?stream=1");

    const onPresence = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as PresenceSnapshot;
        setPresence(data);
        setPresenceStreamStatus("live");
      } catch {
        // Abaikan payload malformed
      }
    };

    es.addEventListener("presence", onPresence as EventListener);
    es.onopen = () => setPresenceStreamStatus("live");
    es.onerror = () => setPresenceStreamStatus("connecting");

    return () => {
      es.removeEventListener("presence", onPresence as EventListener);
      es.close();
    };
  }, [authenticated]);

  async function handleClearPresenceLogs() {
    const res = await fetch("/api/dev/online-accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear_logs" }),
    });
    if (res.ok) {
      const json = (await res.json()) as { snapshot?: PresenceSnapshot };
      if (json.snapshot) setPresence(json.snapshot);
    }
  }

  const filteredOnlineAccounts = useMemo(() => {
    const list = presence?.accounts ?? [];
    const q = presenceSearch.trim().toLowerCase();
    return list.filter((acc) => {
      if (!showOfflineTracked && !acc.isOnline) return false;
      if (presenceFilter === "internal" && acc.accountType !== "internal") {
        return false;
      }
      if (
        presenceFilter === "portal_parent" &&
        (acc.accountType !== "portal" || Boolean(acc.parentCompanyName))
      ) {
        return false;
      }
      if (
        presenceFilter === "portal_subsidiary" &&
        (acc.accountType !== "portal" || !acc.parentCompanyName)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        acc.fullName.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.role.toLowerCase().includes(q) ||
        (acc.companyName || "").toLowerCase().includes(q) ||
        (acc.parentCompanyName || "").toLowerCase().includes(q)
      );
    });
  }, [presence, presenceFilter, presenceSearch, showOfflineTracked]);

  const filteredPresenceLogs = useMemo(() => {
    const list = presence?.logs ?? [];
    const q = presenceSearch.trim().toLowerCase();
    return list.filter((entry) => {
      if (presenceFilter === "internal" && entry.accountType !== "internal") {
        return false;
      }
      if (
        presenceFilter === "portal_parent" &&
        (entry.accountType !== "portal" || Boolean(entry.parentCompanyName))
      ) {
        return false;
      }
      if (
        presenceFilter === "portal_subsidiary" &&
        (entry.accountType !== "portal" || !entry.parentCompanyName)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        entry.fullName.toLowerCase().includes(q) ||
        entry.email.toLowerCase().includes(q) ||
        entry.detail.toLowerCase().includes(q) ||
        (entry.companyName || "").toLowerCase().includes(q) ||
        (entry.parentCompanyName || "").toLowerCase().includes(q)
      );
    });
  }, [presence, presenceFilter, presenceSearch]);

  async function handleDevLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch("/api/dev/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          email: devEmailInput || undefined,
          accessKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || "Kunci developer tidak valid.");
        return;
      }
      setAccessKey("");
      setAuthenticated(true);
      setUsingDefaultKey(Boolean(json.usingDefaultKey));
      setDemoEnabled(Boolean(json.demoEnabled));
      if (json.devAccount) setDevAccount(json.devAccount);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDevDemoLogin() {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch("/api/dev/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "demo_login" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || "Gagal masuk akun demo Developer.");
        return;
      }
      setAuthenticated(true);
      setUsingDefaultKey(Boolean(json.usingDefaultKey));
      setDemoEnabled(Boolean(json.demoEnabled));
      if (json.user) {
        setDevAccount({
          email: json.user.email,
          full_name: json.user.full_name,
          role: json.user.role,
        });
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDevLogout() {
    await fetch("/api/dev/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setAuthenticated(false);
    setConfig(null);
    setLogs([]);
    setCheckResults(null);
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/dev/portal-bridge", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          mode,
          portal_base_url: portalBaseUrl,
          portal_webhook_url: portalWebhookUrl,
          cors_allowed_origins: corsOriginsText,
          shared_sync_secret: sharedSecret,
          supabase_url: supabaseUrl,
          supabase_anon_key: supabaseAnonInput,
          supabase_service_role_key: supabaseServiceInput,
          realtime_channel: realtimeChannel,
          sync_entities: syncEntities,
          heartbeat_interval_ms: heartbeatMs,
          retry_max_attempts: retryMax,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: json.error || "Gagal menyimpan konfigurasi.",
        });
        return;
      }
      applyConfigToForm(json.config);
      setLogs(json.logs ?? []);
      setNotice({
        type: "success",
        text: "Konfigurasi koneksi realtime Portal ↔ Database berhasil disimpan.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerateSecret() {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/dev/portal-bridge", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate_secret: true }),
      });
      const json = await res.json();
      if (res.ok) {
        applyConfigToForm(json.config);
        setShowSecret(true);
        setNotice({
          type: "info",
          text: "Shared Sync Secret baru dibuat. Pastikan memperbarui env di Web Portal.",
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/dev/portal-bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_connection" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: json.error || "Test koneksi gagal." });
        return;
      }
      setCheckResults(json.results ?? []);
      setLogs(json.logs ?? []);
      setStats(json.stats ?? null);
    } finally {
      setTesting(false);
    }
  }

  async function handleBroadcastSync() {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/dev/portal-bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "broadcast_sync", entity: "system" }),
      });
      const json = await res.json();
      if (res.ok) {
        setLogs(json.logs ?? []);
        setStats(json.stats ?? null);
        setNotice({
          type: "success",
          text: "Sinyal SYNC realtime dikirim ke stream SSE & webhook portal.",
        });
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleClearLogs() {
    const res = await fetch("/api/dev/portal-bridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear_logs" }),
    });
    if (res.ok) {
      setLogs([]);
    }
  }

  function toggleEntity(id: PortalSyncEntity) {
    setSyncEntities((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function copyText(id: string, text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  const snippets = useMemo(() => {
    const secretVal = sharedSecret || "<SHARED_SYNC_SECRET>";
    const envSnippet = `# Tempel di .env.local pada project Web Portal Customer
BKI_DATABASE_API_URL="${origin}"
BKI_SYNC_SECRET="${secretVal}"
NEXT_PUBLIC_BKI_SYNC_STREAM_URL="${origin}/api/portal-sync/events"
${
  mode !== "webhook_sse"
    ? `NEXT_PUBLIC_SUPABASE_URL="${supabaseUrl || "https://xxx.supabase.co"}"
NEXT_PUBLIC_SUPABASE_ANON_KEY="<SUPABASE_ANON_KEY>"
BKI_REALTIME_CHANNEL="${realtimeChannel}"`
    : ""
}`.trim();

    const sseSnippet = `// Jalankan di Client/Hook Web Portal untuk pembaruan data realtime
const streamUrl = \`\${process.env.NEXT_PUBLIC_BKI_SYNC_STREAM_URL}?secret=\${encodeURIComponent(syncToken)}\`;
const es = new EventSource(streamUrl);

es.onmessage = (event) => {
  const payload = JSON.parse(event.data);
  // payload: { id, entity, action, entityId, summary, at }
  if (payload.entity && payload.entity !== "system") {
    mutatePortalData(); // Ambil snapshot terbaru dari /api/portal-sync/snapshot
  }
};`;

    const webhookSnippet = `// app/api/sync/webhook/route.ts di project Web Portal Customer
import crypto from "node:crypto";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const sig = req.headers.get("x-bki-signature") || "";
  const expected = "sha256=" + crypto
    .createHmac("sha256", process.env.BKI_SYNC_SECRET!)
    .update(rawBody)
    .digest("hex");

  if (sig !== expected) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const event = JSON.parse(rawBody);
  // entity bisa berupa certificates, orders, submissions, companies, portal_users
  return NextResponse.json({ ok: true, received: event.event_id });
}`;

    const mfaSnippet = `// Verifikasi Google Authenticator & Scope Induk-Anak di Web Portal
// 1) Ambil snapshot user portal (tanpa mfa_secret):
//    GET \${BKI_DATABASE_API_URL}/api/portal-sync/snapshot?company_id=<ID>&include_subsidiaries=true
//    portal_users menyertakan: parent_company_id, access_scope, controlled_by_parent,
//    mfa_enabled, mfa_enrolled_at

// 2) Jika portal_user.mfa_enabled && portal_user.mfa_enrolled_at,
//    verifikasi kode 6 digit TOTP (atau backup code) ke CRM:
const res = await fetch(\`\${process.env.BKI_DATABASE_API_URL}/api/portal-sync/verify-mfa\`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-bki-sync-secret": process.env.BKI_SYNC_SECRET!,
  },
  body: JSON.stringify({ portal_user_id: user.id, code: otpCode }),
});
const mfaCheck = await res.json(); // { ok: true, verified: true, method: "totp" | "backup_code" }`;

    const presenceSnippet = `// Kirim status Online/Heartbeat/Logout akun Portal Perusahaan (Pusat & Anak) ke Dev Console CRM
async function reportPortalPresence(
  action: "login" | "heartbeat" | "logout",
  portalUser: { id: string; email: string; company_id: string; full_name?: string; role?: string },
  currentPath = "/portal"
) {
  await fetch(\`\${process.env.BKI_DATABASE_API_URL}/api/portal-sync/presence\`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-bki-sync-secret": process.env.BKI_SYNC_SECRET!,
    },
    body: JSON.stringify({
      action,
      portal_user_id: portalUser.id,
      email: portalUser.email,
      company_id: portalUser.company_id,
      full_name: portalUser.full_name,
      role: portalUser.role,
      current_path: currentPath,
    }),
  });
}
// Disarankan memanggil action: "heartbeat" setiap 30 detik saat user portal aktif.`;

    return {
      env: envSnippet,
      sse: sseSnippet,
      webhook: webhookSnippet,
      mfa: mfaSnippet,
      presence: presenceSnippet,
    };
  }, [origin, sharedSecret, mode, supabaseUrl, realtimeChannel]);

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A2540] text-sm text-white/80">
        Memeriksa sesi Developer…
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06182B] px-4 py-12">
        <div className="w-full max-w-md rounded-[var(--radius-lg)] border border-white/15 bg-[#0A2540] p-7 text-white shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#18A3C9]/20 text-[#38BDF8]">
              <Terminal className="h-5 w-5" />
            </div>
            <div>
              <span className="inline-block rounded bg-[#18A3C9]/20 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                Developer Only
              </span>
              <h1 className="mt-1 text-lg font-semibold">
                CertTrack Developer Console
              </h1>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-white/75">
            Halaman ini terisolasi dari akun staf internal dan hanya dapat
            diakses oleh Developer untuk mengatur jembatan sinkronisasi
            realtime antara <strong>Web Portal</strong> dan{" "}
            <strong>Web Database</strong>.
          </p>

          <form onSubmit={handleDevLogin} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-white/85">
                Email Developer (Opsional)
              </label>
              <input
                type="email"
                value={devEmailInput}
                onChange={(e) => setDevEmailInput(e.target.value)}
                placeholder={devAccount?.email || "dev@bki-komersil.id"}
                className="mt-1.5 h-10 w-full rounded-[var(--radius-md)] border border-white/20 bg-[#06182B] px-3 font-mono text-sm text-white placeholder:text-white/35 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-white/85">
                Developer Access Key / Password
              </label>
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45" />
                <input
                  type="password"
                  required
                  autoFocus
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  placeholder="Masukkan DEV_ACCESS_KEY…"
                  className="h-10 w-full rounded-[var(--radius-md)] border border-white/20 bg-[#06182B] pl-9 pr-3 font-mono text-sm text-white placeholder:text-white/35 focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
            </div>

            {usingDefaultKey && (
              <div className="flex items-start gap-2 rounded-md border border-[#FBBF24]/30 bg-[#FBBF24]/10 p-3 text-[11px] text-[#FDE68A]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Variabel env <code className="font-mono">DEV_ACCESS_KEY</code>{" "}
                  belum disetel di server; mode lokal menggunakan kunci default
                  dari <code className="font-mono">.env.example</code>.
                </span>
              </div>
            )}

            {authError && (
              <div className="rounded-md border border-[#F87171]/40 bg-[#B42318]/30 px-3 py-2 text-xs text-[#FECACA]">
                {authError}
              </div>
            )}

            <Button
              type="submit"
              loading={authBusy}
              className="w-full justify-center bg-[#0B4A9E] hover:bg-[#155CC0]"
            >
              <Lock className="h-4 w-4" />
              Buka Developer Console
            </Button>
          </form>

          {demoEnabled && (
            <div className="mt-4 rounded-[var(--radius-md)] border border-[#18A3C9]/35 bg-[#06182B]/70 p-3.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                  Akun Demo Khusus Developer
                </p>
                <p className="mt-0.5 font-mono text-xs text-white/90">
                  {devAccount?.email || "dev@bki-komersil.id"}
                </p>
                <p className="text-[11px] text-white/60">
                  Terpisah dari demo RBAC staf. Memberi akses penuh ke{" "}
                  <code className="font-mono">/dev</code> &amp; seluruh fitur CRM.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                loading={authBusy}
                onClick={handleDevDemoLogin}
                className="mt-3 w-full justify-center border-[#18A3C9]/50 bg-[#18A3C9]/15 text-[#7DD3FC] hover:bg-[#18A3C9]/25 hover:text-white"
              >
                <Terminal className="h-4 w-4" />
                Masuk sebagai Demo Developer
              </Button>
            </div>
          )}

          <div className="mt-5 border-t border-white/10 pt-4 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-white/65 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Aplikasi Internal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)]">
      {/* Header khusus Developer */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0A2540] px-4 py-3 text-white shadow-sm sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#18A3C9]/20 text-[#38BDF8]">
              <Terminal className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold tracking-wider text-[#38BDF8]">
                  DEV CONSOLE
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    enabled
                      ? "bg-[#0F7B3F]/30 text-[#6EE7B7]"
                      : "bg-white/10 text-white/70"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      enabled ? "bg-[#34D399]" : "bg-white/50"
                    }`}
                  />
                  {enabled ? "Bridge Aktif" : "Bridge Nonaktif"}
                </span>
                {databaseEngine && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] font-medium text-white/90">
                    <Database className="h-3 w-3 text-[#38BDF8]" />
                    {databaseEngine === "mysql"
                      ? "Hostinger MySQL"
                      : databaseEngine === "supabase"
                        ? "Supabase PostgreSQL"
                        : "Lokal JSON"}
                  </span>
                )}
              </div>
              <p className="text-xs text-white/75">
                Pengaturan Koneksi Realtime Web Portal ↔ Web Database ·{" "}
                <span className="font-mono text-[#7DD3FC]">
                  {devAccount?.email || "dev@bki-komersil.id"} (Akses Khusus)
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void loadBridgeState()}
              loading={loadingData}
              className="border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
            <Link
              href="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border border-white/20 px-3 text-xs font-medium text-white/85 hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              App Internal
            </Link>
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={handleDevLogout}
            >
              <LogOut className="h-3.5 w-3.5" />
              Kunci Dev
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {notice && (
          <div
            className={`flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-xs font-medium ${
              notice.type === "success"
                ? "border-[#0F7B3F]/30 bg-[#E7F6EC] text-[#0F7B3F]"
                : notice.type === "error"
                ? "border-[#B42318]/30 bg-[#FDE8E7] text-[#B42318]"
                : "border-[#0B4A9E]/30 bg-[#E3EEFB] text-[#0B4A9E]"
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="underline cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Navigasi Tab Dev Console */}
        <div className="flex border-b border-[var(--gray-200)] gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setDevTab("bridge")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
              devTab === "bridge"
                ? "border-[#0B4A9E] text-[#0B4A9E]"
                : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
            }`}
          >
            <Radio className="h-4 w-4" />
            Bridge Realtime Portal
          </button>
          <button
            type="button"
            onClick={() => setDevTab("internal")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
              devTab === "internal"
                ? "border-[#0B4A9E] text-[#0B4A9E]"
                : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
            }`}
          >
            <Users className="h-4 w-4" />
            User Internal BKI
            {userStats && (
              <span className="rounded-full bg-[#E3EEFB] px-2 py-0.5 text-[11px] font-semibold text-[#0B4A9E] tabular-nums">
                {userStats.internalTotal}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDevTab("portal")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
              devTab === "portal"
                ? "border-[#0B4A9E] text-[#0B4A9E]"
                : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
            }`}
          >
            <Globe className="h-4 w-4" />
            User Portal (Pusat &amp; Anak Perusahaan)
            {userStats && (
              <span className="rounded-full bg-[#E3EEFB] px-2 py-0.5 text-[11px] font-semibold text-[#0B4A9E] tabular-nums">
                {userStats.portalTotal}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDevTab("online")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
              devTab === "online"
                ? "border-[#0F7B3F] text-[#0F7B3F]"
                : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                presenceStreamStatus === "live"
                  ? "bg-[#12B76A] animate-pulse"
                  : "bg-[#F79009]"
              }`}
            />
            <Activity className="h-4 w-4" />
            Akun Online Realtime
            <span className="rounded-full bg-[#E7F6EC] px-2 py-0.5 text-[11px] font-semibold text-[#0F7B3F] tabular-nums">
              {presence?.summary.totalOnline ?? 0}
            </span>
          </button>
        </div>

        {devTab === "online" ? (
          <div className="space-y-5">
            {/* Bar Status Stream & Kartu Ringkasan Online */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white px-5 py-3.5 shadow-[var(--shadow-sm)]">
              <div className="flex items-center gap-2.5 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${
                    presenceStreamStatus === "live"
                      ? "bg-[#E7F6EC] text-[#0F7B3F]"
                      : "bg-[#FEF3C7] text-[#B45309]"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      presenceStreamStatus === "live"
                        ? "bg-[#12B76A] animate-pulse"
                        : "bg-[#D97706]"
                    }`}
                  />
                  {presenceStreamStatus === "live"
                    ? "STREAM SSE REALTIME AKTIF"
                    : "Menyambungkan Stream..."}
                </span>
                <span className="text-[var(--gray-500)]">
                  Pembaruan server:{" "}
                  <strong className="font-mono text-[var(--gray-800)] tabular-nums">
                    {presence?.serverTime
                      ? formatDateTimeWib(presence.serverTime)
                      : "-"}
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={refreshPresenceOnce}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Snapshot
                </Button>
                {(presence?.logs.length ?? 0) > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleClearPresenceLogs}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Bersihkan Log
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                  <span>Total Akun Online</span>
                  <Wifi className="h-4 w-4 text-[#0F7B3F]" />
                </div>
                <p className="mt-1.5 text-2xl font-bold text-[#0F7B3F] tabular-nums">
                  {presence?.summary.totalOnline ?? 0}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--gray-500)] tabular-nums">
                  {presence?.summary.trackedCount ?? 0} akun tercatat pada sesi server ini
                </p>
              </div>

              <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                  <span>Internal BKI Online</span>
                  <Users className="h-4 w-4 text-[#0B4A9E]" />
                </div>
                <p className="mt-1.5 text-2xl font-bold text-[#0B4A9E] tabular-nums">
                  {presence?.summary.internalOnline ?? 0}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--gray-500)]">
                  Admin, AO, Operasional &amp; Developer via SSE/Session
                </p>
              </div>

              <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                  <span>Portal Perusahaan Pusat</span>
                  <Building2 className="h-4 w-4 text-[#6B21A8]" />
                </div>
                <p className="mt-1.5 text-2xl font-bold text-[#6B21A8] tabular-nums">
                  {presence?.summary.portalParentOnline ?? 0}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--gray-500)]">
                  Akun Induk / Mandiri online di Web Portal
                </p>
              </div>

              <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                  <span>Portal Anak Perusahaan</span>
                  <GitBranch className="h-4 w-4 text-[#0891B2]" />
                </div>
                <p className="mt-1.5 text-2xl font-bold text-[#0891B2] tabular-nums">
                  {presence?.summary.portalSubsidiaryOnline ?? 0}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--gray-500)]">
                  Akun cabang/anak perusahaan terkontrol di Web Portal
                </p>
              </div>
            </div>

            {/* Filter & Pencarian */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", "Semua Akun"],
                    ["internal", "Internal BKI"],
                    ["portal_parent", "Portal Pusat (Induk)"],
                    ["portal_subsidiary", "Portal Anak Perusahaan"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPresenceFilter(k)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      presenceFilter === k
                        ? "bg-[#0B4A9E] text-white"
                        : "bg-[var(--gray-100)] text-[var(--gray-700)] hover:bg-[var(--gray-200)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--gray-700)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showOfflineTracked}
                    onChange={(e) => setShowOfflineTracked(e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--gray-300)]"
                  />
                  Tampilkan yang baru offline
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--gray-400)]" />
                  <input
                    type="text"
                    value={presenceSearch}
                    onChange={(e) => setPresenceSearch(e.target.value)}
                    placeholder="Cari nama, email, PT..."
                    className="h-8.5 w-56 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white pl-8 pr-3 text-xs focus:border-[#0B4A9E] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Tabel Daftar Akun Online / Sesi Aktif */}
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
              <div className="border-b border-[var(--gray-200)] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                  Daftar Akun Online Realtime ({filteredOnlineAccounts.length})
                </h2>
                <p className="text-xs text-[var(--gray-500)]">
                  Memantau akun staf Internal BKI serta akun Portal Perusahaan
                  Pusat &amp; Anak Perusahaan secara realtime. Grace period
                  sesi tanpa SSE adalah 90 detik.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-[var(--gray-200)] bg-[var(--gray-50)] font-semibold uppercase text-[var(--gray-500)]">
                    <tr>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Sumber / Perusahaan</th>
                      <th className="px-4 py-2.5">Pengguna</th>
                      <th className="px-4 py-2.5">Peran</th>
                      <th className="px-4 py-2.5">Transpor &amp; Halaman</th>
                      <th className="px-4 py-2.5">Terakhir Terpantau (WIB)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--gray-200)]">
                    {filteredOnlineAccounts.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-8 text-center text-[var(--gray-500)]"
                        >
                          Belum ada akun yang cocok dengan filter saat ini.
                        </td>
                      </tr>
                    ) : (
                      filteredOnlineAccounts.map((acc) => (
                        <tr key={acc.key} className="hover:bg-[var(--gray-50)]">
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            {acc.isOnline ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F6EC] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#0F7B3F]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#12B76A]" />
                                ONLINE
                                {acc.activeConnections > 1 && (
                                  <span className="ml-0.5 text-[10px]">
                                    ({acc.activeConnections} tab)
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--gray-100)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--gray-600)]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[var(--gray-400)]" />
                                OFFLINE
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            {acc.accountType === "internal" ? (
                              <div>
                                <span className="inline-flex items-center gap-1 rounded bg-[#E3EEFB] px-2 py-0.5 text-[11px] font-semibold text-[#0B4A9E]">
                                  Internal BKI
                                </span>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                                      acc.parentCompanyName
                                        ? "bg-[#E0F2FE] text-[#0369A1]"
                                        : "bg-[#F3E8FF] text-[#6B21A8]"
                                    }`}
                                  >
                                    {acc.parentCompanyName
                                      ? "Portal Anak Perusahaan"
                                      : "Portal Pusat / Mandiri"}
                                  </span>
                                  <span className="font-medium text-[var(--gray-900)]">
                                    {acc.companyName || "Perusahaan Portal"}
                                  </span>
                                </div>
                                {acc.parentCompanyName && (
                                  <p className="text-[11px] text-[var(--gray-500)]">
                                    Induk: {acc.parentCompanyName}
                                  </p>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-semibold text-[var(--gray-900)]">
                              {acc.fullName}
                            </p>
                            <p className="font-mono text-[11px] text-[var(--gray-500)]">
                              {acc.email}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--gray-700)] whitespace-nowrap">
                            {acc.role}
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-mono text-[11px] font-semibold text-[var(--gray-800)]">
                              {acc.transport}
                            </p>
                            {acc.currentPath && (
                              <p className="font-mono text-[11px] text-[var(--gray-500)]">
                                {acc.currentPath}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                            <p className="text-[var(--gray-900)]">
                              {formatDateTimeWib(acc.lastSeenAt)}
                            </p>
                            <p className="text-[10px] text-[var(--gray-500)]">
                              {acc.isOnline
                                ? `Mulai: ${formatDateTimeWib(acc.connectedAt)}`
                                : acc.disconnectedAt
                                  ? `Putus: ${formatDateTimeWib(acc.disconnectedAt)}`
                                  : ""}
                            </p>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tabel Log Realtime Online / Offline / Aktivitas Akun */}
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
              <div className="border-b border-[var(--gray-200)] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                  Log Riwayat Online &amp; Aktivitas Akun Realtime ({filteredPresenceLogs.length})
                </h2>
                <p className="text-xs text-[var(--gray-500)]">
                  Mencatat login, koneksi SSE, verifikasi MFA, heartbeat portal,
                  pengiriman webhook, hingga logout/putus koneksi secara langsung.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-[var(--gray-200)] bg-[var(--gray-50)] font-semibold uppercase text-[var(--gray-500)]">
                    <tr>
                      <th className="px-4 py-2.5">Waktu (WIB)</th>
                      <th className="px-4 py-2.5">Event</th>
                      <th className="px-4 py-2.5">Sumber / Perusahaan</th>
                      <th className="px-4 py-2.5">Akun</th>
                      <th className="px-4 py-2.5">Transpor</th>
                      <th className="px-4 py-2.5">Detail Aktivitas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--gray-200)]">
                    {filteredPresenceLogs.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-8 text-center text-[var(--gray-500)]"
                        >
                          Belum ada log event online/offline akun tercatat pada sesi ini.
                        </td>
                      </tr>
                    ) : (
                      filteredPresenceLogs.map((entry) => (
                        <tr key={entry.id} className="hover:bg-[var(--gray-50)]">
                          <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                            {formatDateTimeWib(entry.at)}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                                entry.event === "ONLINE"
                                  ? "bg-[#E7F6EC] text-[#0F7B3F]"
                                  : entry.event === "AKTIVITAS"
                                    ? "bg-[#E3EEFB] text-[#0B4A9E]"
                                    : "bg-[#FDE8E7] text-[#B42318]"
                              }`}
                            >
                              {entry.event}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            {entry.accountType === "internal" ? (
                              <span className="font-medium text-[#0B4A9E]">
                                Internal BKI
                              </span>
                            ) : (
                              <div>
                                <span className="font-medium text-[var(--gray-900)]">
                                  {entry.parentCompanyName
                                    ? `Portal Anak · ${entry.companyName || "-"}`
                                    : `Portal Pusat · ${entry.companyName || "-"}`}
                                </span>
                                {entry.parentCompanyName && (
                                  <p className="text-[11px] text-[var(--gray-500)]">
                                    Induk: {entry.parentCompanyName}
                                  </p>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-[var(--gray-900)]">
                              {entry.fullName}{" "}
                              <span className="font-mono text-[10px] text-[var(--gray-500)]">
                                ({entry.role})
                              </span>
                            </p>
                            <p className="font-mono text-[11px] text-[var(--gray-500)]">
                              {entry.email}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap">
                            {entry.transport}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--gray-700)]">
                            {entry.detail}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : devTab === "internal" ? (
          <div className="space-y-5">
            {userStats && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                  <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                    <span>User Internal BKI</span>
                    <Users className="h-4 w-4 text-[#0B4A9E]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)] tabular-nums">
                    {userStats.internalActive} / {userStats.internalTotal} Aktif
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--gray-500)]">
                    Kelola peran RBAC, reset password, dan status aktif akun staf BKI
                  </p>
                </div>

                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                  <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                    <span>Google Authenticator Staf</span>
                    <Smartphone className="h-4 w-4 text-[#0F7B3F]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)] tabular-nums">
                    {userStats.internalMfaEnrolled} Terhubung TOTP
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--gray-500)]">
                    Setup QR Code &amp; reset Google Authenticator tersedia per akun
                  </p>
                </div>
              </div>
            )}

            <UserManagementPanel
              mode="internal"
              onNotify={(type, text) => setNotice({ type, text })}
              onMutated={loadBridgeState}
            />
          </div>
        ) : devTab === "portal" ? (
          <div className="space-y-5">
            {userStats && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                  <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                    <span>User Portal Customer</span>
                    <Globe className="h-4 w-4 text-[#18A3C9]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)] tabular-nums">
                    {userStats.portalActive} / {userStats.portalTotal} Aktif
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--gray-500)] tabular-nums">
                    {userStats.pendingInvitations} undangan menunggu
                  </p>
                </div>

                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                  <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                    <span>Akun Pusat (Induk)</span>
                    <ShieldCheck className="h-4 w-4 text-[#6B21A8]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)] tabular-nums">
                    {userStats.portalParents} Akun Pusat
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--gray-500)] tabular-nums">
                    Dari {userStats.parentCompanies} perusahaan induk/mandiri
                  </p>
                </div>

                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                  <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                    <span>Akun Anak Perusahaan</span>
                    <GitBranch className="h-4 w-4 text-[#0B4A9E]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)] tabular-nums">
                    {userStats.portalSubsidiaries} Akun Anak
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--gray-500)] tabular-nums">
                    Dari {userStats.subsidiaryCompanies} anak perusahaan terkontrol
                  </p>
                </div>

                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
                  <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
                    <span>Google Authenticator Portal</span>
                    <Smartphone className="h-4 w-4 text-[#0F7B3F]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)] tabular-nums">
                    {userStats.portalMfaEnrolled} Terhubung TOTP
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--gray-500)]">
                    Setup QR Code &amp; reset MFA portal tersedia
                  </p>
                </div>
              </div>
            )}

            <UserManagementPanel
              mode="portal"
              onNotify={(type, text) => setNotice({ type, text })}
              onMutated={loadBridgeState}
            />
          </div>
        ) : (
          <>
            {/* Ringkasan Cepat Akses User, Induk-Anak & MFA */}
            {userStats && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[#0B4A9E]/20 bg-[#F4F8FD] px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--gray-800)]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B4A9E]">
                    <ShieldCheck className="h-4 w-4" />
                    Kontrol User &amp; Google Authenticator:
                  </span>
                  <span className="tabular-nums">
                    Internal: <strong>{userStats.internalTotal}</strong> ({userStats.internalMfaEnrolled} MFA TOTP)
                  </span>
                  <span className="tabular-nums">
                    Portal Pusat &amp; Anak: <strong>{userStats.portalTotal}</strong> ({userStats.portalParents} pusat/induk, {userStats.portalSubsidiaries} anak terkontrol, {userStats.portalMfaEnrolled} MFA TOTP)
                  </span>
                  {!syncEntities.includes("portal_users") && (
                    <button
                      type="button"
                      onClick={() => toggleEntity("portal_users")}
                      className="rounded bg-[#FEF3C7] px-2 py-0.5 font-medium text-[#B45309] hover:underline cursor-pointer"
                    >
                      + Centang sinkronisasi portal_users
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setDevTab("internal")}
                  >
                    <Users className="h-3.5 w-3.5" />
                    User Internal →
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setDevTab("portal")}
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    User Portal (Pusat &amp; Anak) →
                  </Button>
                </div>
              </div>
            )}

            {/* Kartu Ringkasan Telemetri */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
              <span>Status Jembatan</span>
              {enabled ? (
                <Wifi className="h-4 w-4 text-[#0F7B3F]" />
              ) : (
                <WifiOff className="h-4 w-4 text-[var(--gray-400)]" />
              )}
            </div>
            <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)]">
              {enabled ? "Realtime Aktif" : "Nonaktif"}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-[var(--gray-500)]">
              Mode: {mode}
            </p>
          </div>

          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
              <span>Klien SSE Terhubung</span>
              <Radio className="h-4 w-4 text-[#0B4A9E]" />
            </div>
            <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)] tabular-nums">
              {stats?.portalClients ?? 0} Portal · {stats?.internalClients ?? 0}{" "}
              Internal
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--gray-500)]">
              Stream SSE aktif saat ini
            </p>
          </div>

          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
              <span>Webhook Terakhir</span>
              <Activity className="h-4 w-4 text-[#18A3C9]" />
            </div>
            <p
              className={`mt-1.5 text-lg font-semibold tabular-nums ${
                stats?.lastSync.status === "FAILED"
                  ? "text-[#B42318]"
                  : stats?.lastSync.status === "OK"
                    ? "text-[#0F7B3F]"
                    : "text-[var(--gray-900)]"
              }`}
            >
              {stats?.lastSync.status
                ? `${stats.lastSync.status}${
                    stats.lastSync.latency_ms !== null
                      ? ` (${stats.lastSync.latency_ms} ms)`
                      : ""
                  }`
                : "Belum ada"}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-[var(--gray-500)]">
              {stats?.lastSync.at
                ? formatDateTimeWib(stats.lastSync.at)
                : "Menunggu mutasi / ping pertama"}
            </p>
            {stats?.lastSync.status === "FAILED" && stats.lastSync.error && (
              <p
                className="mt-1 line-clamp-2 text-[11px] font-medium text-[#B42318]"
                title={stats.lastSync.error}
              >
                {stats.lastSync.error}
              </p>
            )}
          </div>

          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between text-xs text-[var(--gray-500)]">
              <span>Entitas Tersinkron</span>
              <Database className="h-4 w-4 text-[#0B4A9E]" />
            </div>
            <p className="mt-1.5 text-lg font-semibold text-[var(--gray-900)] tabular-nums">
              {syncEntities.length} / {entities.length || 9} Tabel
            </p>
            <p className="mt-0.5 truncate text-[11px] text-[var(--gray-500)]">
              Diperbarui:{" "}
              {config?.updated_at ? formatDateTimeWib(config.updated_at) : "-"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Kolom Kiri: Form Konfigurasi Bridge */}
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-7 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-6 shadow-[var(--shadow-sm)] space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gray-200)] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--gray-900)]">
                  Konfigurasi Koneksi Realtime
                </h2>
                <p className="text-xs text-[var(--gray-500)]">
                  Atur jalur sinkronisasi dua arah antara Web Database & Web
                  Portal Customer.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-full border border-[var(--gray-300)] px-3 py-1.5 text-xs font-medium text-[var(--gray-800)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--gray-300)]"
                />
                Aktifkan Bridge
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Mode Transport Realtime
                </label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as PortalSyncMode)}
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                >
                  <option value="webhook_sse">
                    Webhook + SSE Bridge (Langsung via API Database)
                  </option>
                  <option value="supabase_realtime">
                    Supabase Realtime (Postgres CDC & Channel)
                  </option>
                  <option value="hybrid">
                    Hybrid (Webhook + SSE + Supabase Realtime)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  URL Dasar Web Portal
                </label>
                <input
                  type="url"
                  value={portalBaseUrl}
                  onChange={(e) => setPortalBaseUrl(e.target.value)}
                  placeholder="https://portal.bkikomersil-ptk.id"
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Endpoint Webhook Web Portal
                </label>
                <input
                  type="url"
                  value={portalWebhookUrl}
                  onChange={(e) => setPortalWebhookUrl(e.target.value)}
                  placeholder="https://portal.bkikomersil-ptk.id/api/sync/webhook"
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-[var(--gray-700)]">
                    Shared Sync Secret (HMAC-SHA256 & Bearer Auth)
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenerateSecret}
                    className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    Generate Secret Baru
                  </button>
                </div>
                <div className="mt-1 flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showSecret ? "text" : "password"}
                      value={sharedSecret}
                      onChange={(e) => setSharedSecret(e.target.value)}
                      minLength={8}
                      className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] pl-3 pr-9 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((s) => !s)}
                      aria-label="Tampilkan atau sembunyikan secret"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--gray-500)] hover:text-[var(--gray-900)] cursor-pointer"
                    >
                      {showSecret ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => copyText("secret", sharedSecret)}
                  >
                    {copiedId === "secret" ? (
                      <Check className="h-4 w-4 text-[#0F7B3F]" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    Salin
                  </Button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  CORS Allowed Origins (satu per baris atau pisah koma)
                </label>
                <textarea
                  rows={2}
                  value={corsOriginsText}
                  onChange={(e) => setCorsOriginsText(e.target.value)}
                  placeholder={"https://portal.bkikomersil-ptk.id\nhttp://localhost:3001"}
                  className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-2.5 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  SSE Heartbeat Interval (ms)
                </label>
                <input
                  type="number"
                  min={5000}
                  max={120000}
                  step={1000}
                  value={heartbeatMs}
                  onChange={(e) => setHeartbeatMs(Number(e.target.value))}
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Retry Pengiriman Webhook (Maks)
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={retryMax}
                  onChange={(e) => setRetryMax(Number(e.target.value))}
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
                />
              </div>

              {mode !== "webhook_sse" && (
                <div className="sm:col-span-2 space-y-3 rounded-[var(--radius-md)] border border-[#0B4A9E]/25 bg-[#F2F7FD] p-4">
                  <p className="text-xs font-semibold text-[#0B4A9E]">
                    Konfigurasi Supabase Realtime
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-[var(--gray-700)]">
                        Supabase URL
                      </label>
                      <input
                        type="url"
                        value={supabaseUrl}
                        onChange={(e) => setSupabaseUrl(e.target.value)}
                        placeholder="https://xxxx.supabase.co"
                        className="mt-1 h-9 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--gray-700)]">
                        Realtime Channel Name
                      </label>
                      <input
                        type="text"
                        value={realtimeChannel}
                        onChange={(e) => setRealtimeChannel(e.target.value)}
                        className="mt-1 h-9 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--gray-700)]">
                        Supabase Anon Key{" "}
                        {config?.has_supabase_anon_key && (
                          <span className="font-mono text-[10px] text-[#0F7B3F]">
                            ({config.supabase_anon_key_masked})
                          </span>
                        )}
                      </label>
                      <input
                        type="password"
                        value={supabaseAnonInput}
                        onChange={(e) => setSupabaseAnonInput(e.target.value)}
                        placeholder={
                          config?.has_supabase_anon_key
                            ? "Kosongkan untuk pertahankan"
                            : "eyJ..."
                        }
                        className="mt-1 h-9 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--gray-700)]">
                        Service Role Key{" "}
                        {config?.has_supabase_service_role_key && (
                          <span className="font-mono text-[10px] text-[#0F7B3F]">
                            ({config.supabase_service_role_key_masked})
                          </span>
                        )}
                      </label>
                      <input
                        type="password"
                        value={supabaseServiceInput}
                        onChange={(e) => setSupabaseServiceInput(e.target.value)}
                        placeholder={
                          config?.has_supabase_service_role_key
                            ? "Kosongkan untuk pertahankan"
                            : "eyJ..."
                        }
                        className="mt-1 h-9 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--gray-700)] mb-2">
                  Entitas yang Disinkronkan Secara Realtime
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {entities.map((ent) => (
                    <label
                      key={ent.id}
                      className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--gray-200)] px-3 py-2 text-xs text-[var(--gray-800)] hover:bg-[var(--gray-50)] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={syncEntities.includes(ent.id)}
                        onChange={() => toggleEntity(ent.id)}
                        className="h-4 w-4 rounded border-[var(--gray-300)]"
                      />
                      <span>{ent.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-[var(--gray-200)] pt-4">
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" />
                Simpan Konfigurasi Bridge
              </Button>
            </div>
          </form>

          {/* Kolom Kanan: Diagnostik, Endpoints & Cuplikan Integrasi */}
          <div className="lg:col-span-5 space-y-6">
            {/* Diagnostik & Uji Koneksi */}
            <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--gray-900)]">
                  Diagnostik & Uji Realtime
                </h2>
                <p className="text-xs text-[var(--gray-500)]">
                  Uji jangkauan ke Web Portal, handshake HMAC webhook, dan
                  broadcast event SSE.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={handleTestConnection}
                  loading={testing}
                >
                  <Activity className="h-4 w-4" />
                  Test Koneksi Portal
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleBroadcastSync}
                  loading={syncing}
                >
                  <Send className="h-4 w-4" />
                  Broadcast Full Sync
                </Button>
              </div>

              {checkResults && (
                <div className="space-y-2 pt-1">
                  {checkResults.map((r, i) => (
                    <div
                      key={i}
                      className={`flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3 text-xs ${
                        r.ok
                          ? "border-[#0F7B3F]/25 bg-[#E7F6EC] text-[#0F7B3F]"
                          : "border-[#B42318]/25 bg-[#FDE8E7] text-[#B42318]"
                      }`}
                    >
                      {r.ok ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate">{r.target}</p>
                        <p className="mt-0.5">
                          {r.message} ·{" "}
                          <span className="font-mono tabular-nums">
                            {r.latency_ms} ms
                          </span>
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-3 text-[11px] space-y-1.5">
                <p className="font-semibold text-[var(--gray-800)]">
                  Endpoint Bridge Sisi Web Database:
                </p>
                <p className="font-mono text-[var(--gray-700)] break-all">
                  SSE Stream: GET {origin}/api/portal-sync/events
                </p>
                <p className="font-mono text-[var(--gray-700)] break-all">
                  Snapshot: GET {origin}/api/portal-sync/snapshot
                </p>
                <p className="font-mono text-[var(--gray-700)] break-all">
                  Verifikasi MFA Portal: POST {origin}/api/portal-sync/verify-mfa
                </p>
                <p className="font-mono text-[var(--gray-700)] break-all">
                  Dokumen: GET {origin}/api/portal-sync/documents/[id]
                </p>
                <p className="font-mono text-[var(--gray-700)] break-all">
                  Login Portal: POST {origin}/api/portal-sync/authenticate
                </p>
                <p className="font-mono text-[var(--gray-700)] break-all">
                  Online Presence: POST {origin}/api/portal-sync/presence
                </p>
                <p className="font-mono text-[var(--gray-700)] break-all">
                  Webhook Masuk: POST {origin}/api/portal-sync/webhook
                </p>
                <p className="text-[10px] text-[var(--gray-500)] pt-0.5">
                  Snapshot &amp; event mencakup <code className="font-mono">companies</code> (induk &amp; anak),{" "}
                  <code className="font-mono">portal_users</code> (scope kontrol &amp; MFA status),{" "}
                  <code className="font-mono">submissions</code>, <code className="font-mono">orders</code>, dan{" "}
                  <code className="font-mono">certificates</code>.
                </p>
              </div>
            </div>

            {/* Cuplikan Kode Integrasi Web Portal */}
            <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-[var(--primary)]" />
                  <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                    Integrasi di Repo Web Portal
                  </h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => copyText("snippet", snippets[snippetTab])}
                >
                  {copiedId === "snippet" ? (
                    <Check className="h-3.5 w-3.5 text-[#0F7B3F]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Salin Kode
                </Button>
              </div>

              <div className="flex gap-1 border-b border-[var(--gray-200)] text-xs overflow-x-auto">
                {(
                  [
                    ["env", ".env.local"],
                    ["sse", "SSE Client"],
                    ["webhook", "Webhook Route"],
                    ["mfa", "MFA & Induk-Anak"],
                    ["presence", "Online Presence"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSnippetTab(k)}
                    className={`border-b-2 px-3 py-2 font-medium whitespace-nowrap cursor-pointer ${
                      snippetTab === k
                        ? "border-[var(--primary)] text-[var(--primary)]"
                        : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <pre className="max-h-64 overflow-auto rounded-[var(--radius-md)] bg-[#06182B] p-3 font-mono text-[11px] leading-relaxed text-[#E2E8F0]">
                {snippets[snippetTab]}
              </pre>
            </div>
          </div>
        </div>

        {/* Log Sinkronisasi Realtime */}
        <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gray-200)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                Log Aktivitas Bridge Realtime ({logs.length})
              </h2>
              <p className="text-xs text-[var(--gray-500)]">
                Menampilkan 50 aktivitas pengiriman webhook, koneksi SSE, dan
                snapshot terbaru.
              </p>
            </div>
            {logs.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleClearLogs}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Bersihkan Log
              </Button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--gray-200)] bg-[var(--gray-50)] font-semibold uppercase text-[var(--gray-500)]">
                <tr>
                  <th className="px-4 py-2.5">Waktu (WIB)</th>
                  <th className="px-4 py-2.5">Arah</th>
                  <th className="px-4 py-2.5">Transpor</th>
                  <th className="px-4 py-2.5">Entitas / Aksi</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Latensi</th>
                  <th className="px-4 py-2.5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gray-200)]">
                {logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-[var(--gray-500)]"
                    >
                      Belum ada aktivitas sync tercatat pada sesi server ini.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[var(--gray-50)]">
                      <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                        {formatDateTimeWib(log.at)}
                      </td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                        {log.direction}
                      </td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                        {log.transport}
                      </td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                        {log.entity} · {log.action}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                            log.status === "OK"
                              ? "bg-[#E7F6EC] text-[#0F7B3F]"
                              : log.status === "FAILED"
                              ? "bg-[#FDE8E7] text-[#B42318]"
                              : "bg-[var(--gray-100)] text-[var(--gray-700)]"
                          }`}
                        >
                          {log.status}
                          {log.http_status ? ` (${log.http_status})` : ""}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {log.latency_ms !== null ? `${log.latency_ms} ms` : "-"}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--gray-700)]">
                        {log.message}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
          </>
        )}
      </main>
    </div>
  );
}
