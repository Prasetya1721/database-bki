"use client";

import React, { useState } from "react";
import {
  FileClock,
  Palette,
  Plus,
  Settings2,
  Shield,
  Users,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDateTimeWib } from "@/lib/date-wib";
import { ROLE_LABELS, hasPermission } from "@/lib/rbac";
import { StaffProfile, StaffRole } from "@/lib/types";

type SettingsTab = "users" | "audit" | "system";

export default function PengaturanPage() {
  const { data, refresh, notifyToast } = useAppData();
  const [tab, setTab] = useState<SettingsTab>("users");

  const [staffModal, setStaffModal] = useState(false);
  const [staffForm, setStaffForm] = useState({
    id: "",
    full_name: "",
    email: "",
    phone: "",
    role: "marketing" as StaffRole,
    status: "aktif" as "aktif" | "nonaktif",
    mfa_enabled: false,
  });
  const [saving, setSaving] = useState(false);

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

  function openStaffModal(s?: Omit<StaffProfile, "password_hash">) {
    if (s) {
      setStaffForm({
        id: s.id,
        full_name: s.full_name,
        email: s.email,
        phone: s.phone ?? "",
        role: s.role,
        status: s.status === "nonaktif" ? "nonaktif" : "aktif",
        mfa_enabled: s.mfa_enabled,
      });
    } else {
      setStaffForm({
        id: "",
        full_name: "",
        email: "",
        phone: "",
        role: "marketing",
        status: "aktif",
        mfa_enabled: false,
      });
    }
    setStaffModal(true);
  }

  async function saveStaff(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "staff",
          ...staffForm,
          id: staffForm.id || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan pengguna.");
        return;
      }
      notifyToast("success", "Data pengguna internal disimpan.");
      setStaffModal(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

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
          Manajemen hak akses internal (RBAC), jejak audit permanen, dan parameter sistem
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
          Pengguna Internal ({data.staff_profiles.length})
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

      {/* Tab Pengguna */}
      {tab === "users" && (
        <div className="space-y-4">
          {canManageStaff && (
            <div className="flex justify-end">
              <Button onClick={() => openStaffModal()}>
                <Plus className="h-4 w-4" />
                Tambah Staf Internal
              </Button>
            </div>
          )}

          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">Nama & Email</th>
                    <th className="px-4 py-3">Peran RBAC</th>
                    <th className="px-4 py-3">MFA</th>
                    <th className="px-4 py-3">Status</th>
                    {canManageStaff && (
                      <th className="px-4 py-3 text-right">Aksi</th>
                    )}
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
                      {canManageStaff && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openStaffModal(s)}
                            className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                          >
                            Ubah
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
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

      {/* Modal Tambah / Edit Staf */}
      <Modal
        open={staffModal}
        onClose={() => setStaffModal(false)}
        title={staffForm.id ? "Ubah Staf Internal" : "Tambah Staf Internal"}
        size="sm"
      >
        <form onSubmit={saveStaff} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Nama Lengkap <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              type="text"
              required
              value={staffForm.full_name}
              onChange={(e) =>
                setStaffForm({ ...staffForm, full_name: e.target.value })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>
          {!staffForm.id && (
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Email BKI <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                type="email"
                required
                value={staffForm.email}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, email: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Nomor Telepon / WhatsApp
            </label>
            <input
              type="text"
              value={staffForm.phone}
              onChange={(e) =>
                setStaffForm({ ...staffForm, phone: e.target.value })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Peran RBAC
            </label>
            <select
              value={staffForm.role}
              onChange={(e) =>
                setStaffForm({
                  ...staffForm,
                  role: e.target.value as StaffRole,
                })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              {(Object.keys(ROLE_LABELS) as StaffRole[])
                .filter((r) => r !== "developer")
                .map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={staffForm.mfa_enabled}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, mfa_enabled: e.target.checked })
                }
              />
              Wajib MFA saat login
            </label>
            <select
              value={staffForm.status}
              onChange={(e) =>
                setStaffForm({
                  ...staffForm,
                  status: e.target.value as "aktif" | "nonaktif",
                })
              }
              className="h-8 rounded border border-[var(--gray-300)] bg-white px-2"
            >
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStaffModal(false)}
            >
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
