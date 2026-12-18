"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  FileClock,
  Globe,
  Palette,
  Settings2,
  Shield,
  Smartphone,
  Users,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { Button } from "@/components/ui/Button";
import { MfaModalTarget, MfaSetupModal } from "@/components/users/MfaSetupModal";
import { UserManagementPanel } from "@/components/users/UserManagementPanel";
import { formatDateTimeWib } from "@/lib/date-wib";
import { ROLE_LABELS, hasPermission } from "@/lib/rbac";

type SettingsTab = "users" | "portal_users" | "mfa" | "audit" | "system";

export default function PengaturanPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[var(--gray-500)]">
          Memuat pengaturan…
        </div>
      }
    >
      <PengaturanContent />
    </Suspense>
  );
}

function PengaturanContent() {
  const { data, refresh, notifyToast } = useAppData();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const createPortalParam = searchParams.get("createPortal");
  const parentIdParam = searchParams.get("parentId") || undefined;

  const [tab, setTab] = useState<SettingsTab>(() => {
    if (
      tabParam === "portal_users" ||
      tabParam === "mfa" ||
      tabParam === "audit" ||
      tabParam === "system" ||
      tabParam === "users"
    ) {
      return tabParam;
    }
    return "users";
  });

  useEffect(() => {
    if (
      tabParam === "portal_users" ||
      tabParam === "mfa" ||
      tabParam === "audit" ||
      tabParam === "system" ||
      tabParam === "users"
    ) {
      setTab(tabParam);
    }
  }, [tabParam]);

  const initialPortalCreateMode =
    createPortalParam === "batch"
      ? "batch"
      : createPortalParam === "subsidiary"
      ? "single_subsidiary"
      : createPortalParam === "parent"
      ? "single_parent"
      : undefined;
  const [saving, setSaving] = useState(false);
  const [selfMfaTarget, setSelfMfaTarget] = useState<MfaModalTarget | null>(
    null
  );

  const [sysForm, setSysForm] = useState({
    start: data?.app_settings.reminder_send_window.start ?? "07:00",
    end: data?.app_settings.reminder_send_window.end ?? "17:00",
    portal_base_url:
      data?.app_settings.portal_base_url ?? "https://portal.bkikomersil-ptk.id",
    default_ao_contact:
      data?.app_settings.default_ao_contact ??
      "BKI Komersil Pontianak (0561-734123)",
  });

  if (!data) return null;
  const canManageStaff = hasPermission(data.currentUser.role, "staff:write");
  const canReadAudit = hasPermission(data.currentUser.role, "audit:read");
  const canEditSettings = hasPermission(
    data.currentUser.role,
    "settings:write"
  );

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "app_settings", ...sysForm }),
      });
      if (res.ok) {
        notifyToast("success", "Pengaturan sistem diperbarui.");
        await refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
          Pengguna, Pengaturan & Audit Log
        </h1>
        <p className="mt-1 text-sm text-[var(--gray-500)]">
          Manajemen user internal (RBAC) dan user Portal Customer untuk Super Admin &amp; Developer, audit log, dan parameter sistem
        </p>
      </div>

      <div className="flex border-b border-[var(--gray-200)] gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab("users")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
            tab === "users"
              ? "border-[var(--primary)] text-[var(--primary)]"
              : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          }`}
        >
          <Users className="h-4 w-4" />
          User Internal ({data.staff_profiles.length})
        </button>

        {canManageStaff && (
          <button
            type="button"
            onClick={() => setTab("portal_users")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
              tab === "portal_users"
                ? "border-[var(--primary)] text-[var(--primary)]"
                : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
            }`}
          >
            <Globe className="h-4 w-4" />
            User Portal Customer ({data.portal_users.length})
          </button>
        )}

        <button
          type="button"
          onClick={() => setTab("mfa")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
            tab === "mfa"
              ? "border-[var(--primary)] text-[var(--primary)]"
              : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          }`}
        >
          <Smartphone className="h-4 w-4" />
          Google Authenticator
        </button>

        {canReadAudit && (
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
              tab === "audit"
                ? "border-[var(--primary)] text-[var(--primary)]"
                : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
            }`}
          >
            <FileClock className="h-4 w-4" />
            Audit Log ({data.audit_logs.length})
          </button>
        )}

        <button
          type="button"
          onClick={() => setTab("system")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
            tab === "system"
              ? "border-[var(--primary)] text-[var(--primary)]"
              : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          }`}
        >
          <Settings2 className="h-4 w-4" />
          Sistem & Kalibrasi Merek
        </button>
      </div>

      {/* Tab User Internal */}
      {tab === "users" &&
        (canManageStaff ? (
          <UserManagementPanel
            mode="internal"
            onNotify={notifyToast}
            onMutated={refresh}
          />
        ) : (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[var(--gray-50)] px-4 py-3 text-xs text-[var(--gray-600)]">
              Hanya <strong>Super Admin</strong> dan <strong>Developer</strong> yang dapat mengelola user internal dan Portal Customer.
            </div>
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                    <tr>
                      <th className="px-4 py-3">Nama &amp; Email</th>
                      <th className="px-4 py-3">Peran RBAC</th>
                      <th className="px-4 py-3">MFA</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--gray-200)]">
                    {data.staff_profiles.map((s) => (
                      <tr key={s.id} className="hover:bg-[var(--brand-blue-50)]">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--gray-900)]">
                            {s.full_name}
                          </p>
                          <p className="text-xs text-[var(--gray-500)]">
                            {s.email} · {s.phone || "-"}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-blue-50)] px-2.5 py-0.5 text-[var(--brand-blue-700)]">
                            <Shield className="h-3 w-3" />
                            {ROLE_LABELS[s.role]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {s.mfa_enabled ? "Aktif" : "Opsional"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                              s.status === "aktif"
                                ? "bg-[#E7F6EC] text-[#0F7B3F]"
                                : "bg-[#EEF0F3] text-[#475467]"
                            }`}
                          >
                            {s.status === "aktif" ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ))}

      {/* Tab User Portal Customer (Khusus Super Admin & Developer) */}
      {tab === "portal_users" && canManageStaff && (
        <UserManagementPanel
          mode="portal"
          initialPortalCreateMode={initialPortalCreateMode}
          initialParentCompanyId={parentIdParam}
          onNotify={notifyToast}
          onMutated={refresh}
        />
      )}

      {/* Tab Keamanan Pribadi: Google Authenticator */}
      {tab === "mfa" && (
        <div className="max-w-xl rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-6 shadow-[var(--shadow-sm)] space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E3EEFB] text-[#0B4A9E]">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--gray-900)]">
                Keamanan Akun &amp; Google Authenticator (TOTP)
              </h2>
              <p className="mt-1 text-xs text-[var(--gray-600)]">
                Hubungkan akun <strong>{data.currentUser.full_name}</strong> ({data.currentUser.email}) dengan aplikasi Google Authenticator / Authy / Microsoft Authenticator untuk kode 6 digit dinamis saat login.
              </p>
            </div>
          </div>

          {data.currentUser.role === "developer" ? (
            <div className="rounded-[var(--radius-md)] border border-[#0B4A9E]/25 bg-[#F4F8FD] p-3.5 text-xs text-[#0B4A9E]">
              Akun <strong>Developer</strong> menggunakan autentikasi terpisah via{" "}
              <code className="font-mono">DEV_ACCESS_KEY</code> di konsol{" "}
              <code className="font-mono">/dev</code>. Anda dapat mengatur Google Authenticator untuk seluruh user internal maupun portal di tab <strong>User Internal</strong> dan <strong>User Portal Customer</strong>.
            </div>
          ) : (
            <>
              <div
                className={`rounded-[var(--radius-md)] border p-3.5 text-xs ${
                  data.currentUser.mfa_enrolled_at
                    ? "border-[#0F7B3F]/25 bg-[#E7F6EC] text-[#0F7B3F]"
                    : "border-[var(--gray-200)] bg-[var(--gray-50)] text-[var(--gray-700)]"
                }`}
              >
                {data.currentUser.mfa_enrolled_at ? (
                  <p className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="h-4 w-4" />
                    Google Authenticator Aktif (Terhubung sejak{" "}
                    {formatDateTimeWib(data.currentUser.mfa_enrolled_at)})
                  </p>
                ) : (
                  <p>
                    <strong>Belum terhubung ke Google Authenticator.</strong>{" "}
                    Klik tombol di bawah untuk memindai QR Code dan mengaktifkan kode 6 digit TOTP asli.
                  </p>
                )}
              </div>

              <Button
                onClick={() =>
                  setSelfMfaTarget({
                    targetType: "internal",
                    targetId: data.currentUser.id,
                    fullName: data.currentUser.full_name,
                    email: data.currentUser.email,
                    mfaEnabled: data.currentUser.mfa_enabled,
                    mfaEnrolledAt: data.currentUser.mfa_enrolled_at,
                  })
                }
              >
                <Smartphone className="h-4 w-4" />
                {data.currentUser.mfa_enrolled_at
                  ? "Kelola / Reset Google Authenticator"
                  : "Hubungkan Google Authenticator"}
              </Button>
            </>
          )}
        </div>
      )}

      {/* Tab Audit Log (Super Admin) */}
      {tab === "audit" && canReadAudit && (
        <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
          <div className="border-b border-[var(--gray-200)] px-5 py-3 text-xs text-[var(--gray-500)]">
            Audit log bersifat permanen (append-only) dan hanya dapat diakses oleh Super Admin.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] font-semibold uppercase text-[var(--gray-500)]">
                <tr>
                  <th className="px-4 py-3">Waktu (WIB)</th>
                  <th className="px-4 py-3">Aktor</th>
                  <th className="px-4 py-3">Aksi</th>
                  <th className="px-4 py-3">Entitas</th>
                  <th className="px-4 py-3">Ringkasan Perubahan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gray-200)]">
                {data.audit_logs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      {formatDateTimeWib(log.at)}
                    </td>
                    <td className="px-4 py-3 font-medium">{log.actor_name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          log.action === "INSERT"
                            ? "bg-[#E7F6EC] text-[#0F7B3F]"
                            : log.action === "DELETE"
                            ? "bg-[#FDE8E7] text-[#B42318]"
                            : "bg-[#E3EEFB] text-[#0B4A9E]"
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">{log.entity}</td>
                    <td className="px-4 py-3 max-w-md">
                      <pre className="whitespace-pre-wrap break-all rounded bg-[var(--gray-50)] p-2 font-mono text-[11px] text-[var(--gray-700)]">
                        {JSON.stringify(
                          log.after ?? log.before ?? {},
                          null,
                          1
                        ).slice(0, 260)}
                      </pre>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab Sistem & Kalibrasi Desain */}
      {tab === "system" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={saveSettings}
            className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-4"
          >
            <h2 className="text-base font-semibold text-[var(--gray-900)]">
              Konfigurasi Pengiriman Reminder
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Jam Mulai Kirim (WIB)
                </label>
                <input
                  type="time"
                  disabled={!canEditSettings}
                  value={sysForm.start}
                  onChange={(e) =>
                    setSysForm({ ...sysForm, start: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Jam Selesai Kirim (WIB)
                </label>
                <input
                  type="time"
                  disabled={!canEditSettings}
                  value={sysForm.end}
                  onChange={(e) =>
                    setSysForm({ ...sysForm, end: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                URL Dasar Portal Customer
              </label>
              <input
                type="url"
                disabled={!canEditSettings}
                value={sysForm.portal_base_url}
                onChange={(e) =>
                  setSysForm({ ...sysForm, portal_base_url: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Kontak Default Cabang Pontianak
              </label>
              <input
                type="text"
                disabled={!canEditSettings}
                value={sysForm.default_ao_contact}
                onChange={(e) =>
                  setSysForm({
                    ...sysForm,
                    default_ao_contact: e.target.value,
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
              />
            </div>

            {canEditSettings && (
              <Button type="submit" loading={saving}>
                Simpan Konfigurasi
              </Button>
            )}
          </form>

          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-3">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[var(--primary)]" />
              <h2 className="text-base font-semibold text-[var(--gray-900)]">
                Kepatuhan Identitas Visual (desain.md)
              </h2>
            </div>
            <p className="text-xs leading-5 text-[var(--gray-600)]">
              Seluruh warna merek dan aset logo dikelola terpusat pada{" "}
              <code className="font-mono">src/styles/tokens.css</code> dan{" "}
              <code className="font-mono">public/brand/*.svg</code>. Untuk
              kalibrasi final sebelum produksi, ganti berkas SVG placeholder dengan
              aset resmi dari Corporate Communication BKI (crc@bki.co.id).
            </p>
            <div className="grid grid-cols-3 gap-2 pt-2 text-[11px]">
              <div className="rounded border border-[var(--gray-200)] p-2">
                <div className="h-6 rounded bg-[#0A2540]" />
                <p className="mt-1 font-mono font-medium">#0A2540</p>
                <p className="text-[var(--gray-500)]">Navy Chrome</p>
              </div>
              <div className="rounded border border-[var(--gray-200)] p-2">
                <div className="h-6 rounded bg-[#0B4A9E]" />
                <p className="mt-1 font-mono font-medium">#0B4A9E</p>
                <p className="text-[var(--gray-500)]">Primary Blue</p>
              </div>
              <div className="rounded border border-[var(--gray-200)] p-2">
                <div className="h-6 rounded bg-[#18A3C9]" />
                <p className="mt-1 font-mono font-medium">#18A3C9</p>
                <p className="text-[var(--gray-500)]">Cyan Grafik</p>
              </div>
            </div>
          </div>
        </div>
      )}

      <MfaSetupModal
        target={selfMfaTarget}
        onClose={() => setSelfMfaTarget(null)}
        onCompleted={refresh}
        onNotify={notifyToast}
      />
    </div>
  );
}
