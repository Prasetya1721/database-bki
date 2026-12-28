"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import {
  AppSettings,
  AuditLog,
  Certificate,
  CertificateDocument,
  CertificateInternalNote,
  CertificateType,
  Company,
  Followup,
  FollowupLog,
  MasterCatalog,
  NotificationItem,
  Order,
  OrderStatusHistory,
  PortalInvitation,
  PortalUser,
  ReminderProfile,
  ReminderRecord,
  ReminderTemplate,
  StaffProfile,
  Submission,
} from "@/lib/types";

export type RealtimeState = "connected" | "reconnecting" | "offline";

export interface BootstrapData {
  currentUser: Omit<StaffProfile, "password_hash"> & { mfaVerified: boolean };
  staff_profiles: Omit<StaffProfile, "password_hash">[];
  companies: Company[];
  portal_users: PortalUser[];
  portal_invitations: PortalInvitation[];
  reminder_profiles: ReminderProfile[];
  reminder_templates: ReminderTemplate[];
  certificate_types: CertificateType[];
  certificates: Certificate[];
  certificate_internal_notes: CertificateInternalNote[];
  certificate_documents: CertificateDocument[];
  reminders: ReminderRecord[];
  followups: Followup[];
  followup_logs: FollowupLog[];
  submissions: Submission[];
  orders: Order[];
  order_status_history: OrderStatusHistory[];
  notifications: NotificationItem[];
  audit_logs: AuditLog[];
  app_settings: AppSettings;
  master_catalog?: MasterCatalog;
}

interface ToastMessage {
  id: string;
  type: "success" | "error" | "info";
  text: string;
}

interface AppContextValue {
  data: BootstrapData | null;
  loading: boolean;
  realtimeState: RealtimeState;
  highlightedIds: Set<string>;
  refresh: () => Promise<void>;
  notifyToast: (type: ToastMessage["type"], text: string) => void;
  reconnectRealtime: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useAppData() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useAppData harus dipakai di dalam AppProvider");
  return ctx;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [realtimeState, setRealtimeState] =
    useState<RealtimeState>("reconnecting");
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const eventSourceRef = useRef<EventSource | null>(null);

  const notifyToast = useCallback(
    (type: ToastMessage["type"], text: string) => {
      const id = Math.random().toString(36).slice(2);
      setToasts((prev) => [...prev, { id, type, text }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("Gagal memuat data");
      const json = (await res.json()) as BootstrapData;
      setData(json);
    } catch {
      notifyToast(
        "error",
        "Terjadi kendala memuat data. Coba muat ulang beberapa saat lagi."
      );
    } finally {
      setLoading(false);
    }
  }, [notifyToast, router]);

  const highlightEntity = useCallback((id?: string) => {
    if (!id) return;
    setHighlightedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 2000);
  }, []);

  const connectSse = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setRealtimeState("reconnecting");
    const es = new EventSource("/api/events");
    eventSourceRef.current = es;

    es.onopen = () => {
      setRealtimeState("connected");
    };

    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as {
          entity?: string;
          action?: string;
          entityId?: string;
          summary?: string;
        };
        if (parsed.entity && parsed.entity !== "system") {
          void refresh();
          if (parsed.entityId) highlightEntity(parsed.entityId);
        }
      } catch {
        // Abaikan event non-JSON
      }
    };

    es.onerror = () => {
      setRealtimeState("offline");
      es.close();
    };
  }, [highlightEntity, refresh]);

  useEffect(() => {
    void refresh();
    connectSse();

    // Fallback polling 30 detik sesuai PRD-1 bagian 6
    const fallbackTimer = setInterval(() => {
      void refresh();
    }, 30000);

    return () => {
      clearInterval(fallbackTimer);
      eventSourceRef.current?.close();
    };
  }, [connectSse, refresh]);

  const value = useMemo(
    () => ({
      data,
      loading,
      realtimeState,
      highlightedIds,
      refresh,
      notifyToast,
      reconnectRealtime: () => {
        void refresh();
        connectSse();
      },
    }),
    [data, loading, realtimeState, highlightedIds, refresh, notifyToast, connectSse]
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      {/* Toast container kanan atas dengan aria-live="polite" sesuai desain.md */}
      <div
        aria-live="polite"
        className="no-print fixed right-4 top-16 z-50 flex w-full max-w-sm flex-col gap-2 pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-[var(--radius-md)] border bg-white p-3.5 shadow-[var(--shadow-md)] ${
              t.type === "success"
                ? "border-[#0F7B3F]/30"
                : t.type === "error"
                ? "border-[#B42318]/30"
                : "border-[#0B4A9E]/30"
            }`}
          >
            {t.type === "success" && (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F7B3F]" />
            )}
            {t.type === "error" && (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B42318]" />
            )}
            {t.type === "info" && (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0B4A9E]" />
            )}
            <p className="flex-1 text-sm text-[var(--gray-900)]">{t.text}</p>
            <button
              type="button"
              onClick={() =>
                setToasts((prev) => prev.filter((item) => item.id !== t.id))
              }
              className="text-[var(--gray-500)] hover:text-[var(--gray-900)] cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
