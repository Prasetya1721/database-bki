import crypto from "node:crypto";
import { CertTrackDatabase } from "../types";

export type OnlineAccountType = "internal" | "portal";
export type PresenceTransport =
  | "SSE"
  | "SESSION"
  | "PORTAL_HEARTBEAT"
  | "PORTAL_WEBHOOK"
  | "PORTAL_MFA";

export interface OnlineAccountRecord {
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
}

export interface OnlineAccountView extends OnlineAccountRecord {
  isOnline: boolean;
}

export interface PresenceLogEntry {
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

export interface PresenceSnapshot {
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

type PresenceListener = (snapshot: PresenceSnapshot) => void;

const ONLINE_GRACE_MS = 90_000; // 90 detik (toleransi polling 30 detik & reconnect)
const STALE_RETENTION_MS = 12 * 60 * 60 * 1000; // Simpan riwayat offline 12 jam
const MAX_PRESENCE_LOGS = 120;

const globalPresence = globalThis as unknown as {
  __certtrackOnlineAccounts?: Map<string, OnlineAccountRecord>;
  __certtrackPresenceLogs?: PresenceLogEntry[];
  __certtrackPresenceListeners?: Set<PresenceListener>;
};

if (!globalPresence.__certtrackOnlineAccounts) {
  globalPresence.__certtrackOnlineAccounts = new Map();
}
if (!globalPresence.__certtrackPresenceLogs) {
  globalPresence.__certtrackPresenceLogs = [];
}
if (!globalPresence.__certtrackPresenceListeners) {
  globalPresence.__certtrackPresenceListeners = new Set();
}

function isAccountCurrentlyOnline(
  rec: OnlineAccountRecord,
  nowMs = Date.now()
): boolean {
  if (rec.activeConnections > 0) return true;
  if (rec.disconnectedAt && rec.disconnectedAt >= rec.lastSeenAt) {
    return false;
  }
  const seenMs = Date.parse(rec.lastSeenAt);
  return Number.isFinite(seenMs) && nowMs - seenMs <= ONLINE_GRACE_MS;
}

function pruneStaleAccounts(nowMs = Date.now()) {
  const map = globalPresence.__certtrackOnlineAccounts!;
  for (const [k, rec] of map.entries()) {
    if (rec.activeConnections <= 0) {
      const seenMs = Date.parse(rec.lastSeenAt);
      if (Number.isFinite(seenMs) && nowMs - seenMs > STALE_RETENTION_MS) {
        map.delete(k);
      }
    }
  }
}

export function getPresenceSnapshot(): PresenceSnapshot {
  const nowMs = Date.now();
  pruneStaleAccounts(nowMs);

  const accounts: OnlineAccountView[] = Array.from(
    globalPresence.__certtrackOnlineAccounts!.values()
  )
    .map((rec) => ({
      ...rec,
      isOnline: isAccountCurrentlyOnline(rec, nowMs),
    }))
    .sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return b.lastSeenAt.localeCompare(a.lastSeenAt);
    });

  const onlineList = accounts.filter((a) => a.isOnline);
  const internalOnline = onlineList.filter(
    (a) => a.accountType === "internal"
  ).length;
  const portalOnlineList = onlineList.filter((a) => a.accountType === "portal");
  const portalSubsidiaryOnline = portalOnlineList.filter((a) =>
    Boolean(a.parentCompanyId)
  ).length;
  const portalParentOnline = portalOnlineList.length - portalSubsidiaryOnline;

  return {
    serverTime: new Date(nowMs).toISOString(),
    summary: {
      totalOnline: onlineList.length,
      internalOnline,
      portalOnline: portalOnlineList.length,
      portalParentOnline,
      portalSubsidiaryOnline,
      trackedCount: accounts.length,
    },
    accounts,
    logs: globalPresence.__certtrackPresenceLogs ?? [],
  };
}

function notifyPresenceListeners() {
  const listeners = globalPresence.__certtrackPresenceListeners!;
  if (listeners.size === 0) return;
  const snapshot = getPresenceSnapshot();
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // Abaikan listener stream yang sudah tertutup
    }
  }
}

function appendPresenceLog(entry: Omit<PresenceLogEntry, "id" | "at">) {
  const logs = globalPresence.__certtrackPresenceLogs!;
  logs.unshift({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    ...entry,
  });
  if (logs.length > MAX_PRESENCE_LOGS) {
    logs.length = MAX_PRESENCE_LOGS;
  }
}

export interface UpsertPresenceInput {
  accountType: OnlineAccountType;
  userId: string;
  fullName: string;
  email: string;
  role: string;
  companyId?: string | null;
  companyName?: string | null;
  parentCompanyId?: string | null;
  parentCompanyName?: string | null;
  transport: PresenceTransport;
  currentPath?: string | null;
  connectionDelta?: number;
  logEvent?: "ONLINE" | "AKTIVITAS";
  logDetail?: string;
}

export function touchOnlineAccount(input: UpsertPresenceInput): void {
  const nowIso = new Date().toISOString();
  const key = `${input.accountType}:${input.userId}`;
  const map = globalPresence.__certtrackOnlineAccounts!;
  const existing = map.get(key);
  const wasOnline = existing ? isAccountCurrentlyOnline(existing) : false;

  const delta = input.connectionDelta ?? 0;
  const nextConnections = Math.max(0, (existing?.activeConnections ?? 0) + delta);

  const next: OnlineAccountRecord = {
    key,
    accountType: input.accountType,
    userId: input.userId,
    fullName: input.fullName,
    email: input.email,
    role: input.role,
    companyId: input.companyId ?? existing?.companyId ?? null,
    companyName: input.companyName ?? existing?.companyName ?? null,
    parentCompanyId: input.parentCompanyId ?? existing?.parentCompanyId ?? null,
    parentCompanyName:
      input.parentCompanyName ?? existing?.parentCompanyName ?? null,
    transport: input.transport,
    currentPath:
      input.currentPath !== undefined
        ? input.currentPath
        : existing?.currentPath ?? null,
    activeConnections: nextConnections,
    connectedAt: wasOnline && existing ? existing.connectedAt : nowIso,
    lastSeenAt: nowIso,
    disconnectedAt: null,
  };

  map.set(key, next);

  const shouldLogOnline = !wasOnline || input.logEvent === "ONLINE";
  if (shouldLogOnline) {
    appendPresenceLog({
      event: !wasOnline ? "ONLINE" : input.logEvent ?? "AKTIVITAS",
      accountType: next.accountType,
      userId: next.userId,
      fullName: next.fullName,
      email: next.email,
      role: next.role,
      companyName: next.companyName,
      parentCompanyName: next.parentCompanyName,
      transport: next.transport,
      detail:
        input.logDetail ||
        (!wasOnline
          ? `Akun aktif online (${next.transport})`
          : `Aktivitas terbaru (${next.transport})`),
    });
  } else if (input.logEvent === "AKTIVITAS" && input.logDetail) {
    appendPresenceLog({
      event: "AKTIVITAS",
      accountType: next.accountType,
      userId: next.userId,
      fullName: next.fullName,
      email: next.email,
      role: next.role,
      companyName: next.companyName,
      parentCompanyName: next.parentCompanyName,
      transport: next.transport,
      detail: input.logDetail,
    });
  }

  notifyPresenceListeners();
}

export function disconnectOnlineAccount(params: {
  accountType: OnlineAccountType;
  userId: string;
  connectionDelta?: number;
  forceOffline?: boolean;
  reason?: string;
}): void {
  const key = `${params.accountType}:${params.userId}`;
  const map = globalPresence.__certtrackOnlineAccounts!;
  const existing = map.get(key);
  if (!existing) return;

  const nowIso = new Date().toISOString();
  const nextConnections = params.forceOffline
    ? 0
    : Math.max(0, existing.activeConnections + (params.connectionDelta ?? -1));

  existing.activeConnections = nextConnections;
  if (params.forceOffline || nextConnections === 0) {
    existing.disconnectedAt = nowIso;
    appendPresenceLog({
      event: "OFFLINE",
      accountType: existing.accountType,
      userId: existing.userId,
      fullName: existing.fullName,
      email: existing.email,
      role: existing.role,
      companyName: existing.companyName,
      parentCompanyName: existing.parentCompanyName,
      transport: existing.transport,
      detail:
        params.reason ||
        (params.forceOffline ? "Logout dari sistem" : "Koneksi stream ditutup"),
    });
  } else {
    existing.lastSeenAt = nowIso;
  }

  map.set(key, existing);
  notifyPresenceListeners();
}

export function subscribePresence(listener: PresenceListener): () => void {
  globalPresence.__certtrackPresenceListeners!.add(listener);
  return () => {
    globalPresence.__certtrackPresenceListeners!.delete(listener);
  };
}

export function clearPresenceLogs(): void {
  globalPresence.__certtrackPresenceLogs = [];
  notifyPresenceListeners();
}

export function resolvePortalIdentityFromDb(
  db: CertTrackDatabase,
  params: {
    portalUserId?: string | null;
    email?: string | null;
    companyId?: string | null;
    fullName?: string | null;
    role?: string | null;
  }
) {
  const pid = params.portalUserId?.trim() || "";
  const emailNorm = params.email?.trim().toLowerCase() || "";
  const portalUser = db.portal_users.find(
    (u) =>
      (pid && u.id === pid) ||
      (emailNorm && u.email.toLowerCase() === emailNorm)
  );

  const companyId = portalUser?.company_id || params.companyId?.trim() || null;
  const company = companyId
    ? db.companies.find((c) => !c.deleted_at && c.id === companyId)
    : undefined;

  const parentCompanyId =
    portalUser?.parent_company_id ?? company?.parent_company_id ?? null;
  const parentCompany = parentCompanyId
    ? db.companies.find((c) => !c.deleted_at && c.id === parentCompanyId)
    : undefined;

  const resolvedUserId =
    portalUser?.id ||
    pid ||
    (emailNorm ? `email:${emailNorm}` : companyId ? `co:${companyId}` : "");

  if (!resolvedUserId) return null;

  return {
    userId: resolvedUserId,
    fullName:
      portalUser?.full_name ||
      params.fullName?.trim() ||
      company?.pic_name ||
      company?.name ||
      emailNorm ||
      "Akun Portal",
    email: portalUser?.email || emailNorm || company?.pic_email || "—",
    role: portalUser?.role || params.role?.trim() || "company_staff",
    companyId,
    companyName: company?.name ?? null,
    parentCompanyId,
    parentCompanyName: parentCompany?.name ?? null,
  };
}
