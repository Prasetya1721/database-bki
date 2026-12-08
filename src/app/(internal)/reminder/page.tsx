"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  FileCode2,
  Layers,
  MailCheck,
  Play,
  Plus,
  Send,
  Sliders,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { Logo } from "@/components/brand/Logo";
import { ReminderStatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDateTimeWib } from "@/lib/date-wib";
import { hasPermission } from "@/lib/rbac";
import {
  CertificateType,
  ReminderChannel,
  ReminderPhase,
  ReminderProfile,
  ReminderStatus,
  ReminderTemplate,
} from "@/lib/types";

type ReminderTab = "log" | "templates" | "profiles" | "types";

const TEMPLATE_VARS = [
  "{nama_perusahaan}",
  "{jenis_sertifikat}",
  "{nomor_sertifikat}",
  "{tanggal_jatuh_tempo}",
  "{sisa_hari}",
  "{nama_pic}",
  "{link_portal}",
  "{kontak_ao}",
];

export default function ReminderPage() {
  const { data, refresh, notifyToast } = useAppData();
  const [tab, setTab] = useState<ReminderTab>("log");

  // Log filters
  const [statusFilter, setStatusFilter] = useState<"all" | ReminderStatus>("all");
  const [channelFilter, setChannelFilter] = useState<"all" | ReminderChannel>("all");
  const [dispatching, setDispatching] = useState(false);

  // Template preview / edit
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [tplForm, setTplForm] = useState({
    id: "",
    channel: "EMAIL" as ReminderChannel,
    phase: "SEBELUM" as ReminderPhase,
    subject: "",
    body: "",
  });
  const [testEmail, setTestEmail] = useState("");
  const [savingMaster, setSavingMaster] = useState(false);

  // Modal Profile
  const [profileModal, setProfileModal] = useState(false);
  const [profileForm, setProfileForm] = useState({
    id: "",
    name: "",
    offsetsText: "-90,-60,-30,-14,-7,-1,1,7",
    channels: ["EMAIL", "INAPP"] as ReminderChannel[],
  });

  // Modal Certificate Type
  const [typeModal, setTypeModal] = useState(false);
  const [typeForm, setTypeForm] = useState({
    id: "",
    code: "",
    name: "",
    category: "K3",
    description: "",
    default_validity_months: 12,
    expiring_threshold_days: 90,
    has_periodic_inspection: true,
    inspection_interval_months: 12,
    reminder_profile_id: "",
    is_active: true,
  });

  const filteredLogs = useMemo(() => {
    return (data?.reminders ?? [])
      .filter((r) => {
        if (statusFilter !== "all" && r.status !== statusFilter) return false;
        if (channelFilter !== "all" && r.channel !== channelFilter) return false;
        return true;
      })
      .sort((a, b) =>
        (b.sent_at || b.scheduled_at).localeCompare(a.sent_at || a.scheduled_at)
      );
  }, [data, statusFilter, channelFilter]);

  const activeTemplate: ReminderTemplate | null = useMemo(() => {
    if (!data) return null;
    return (
      data.reminder_templates.find((t) => t.id === selectedTemplateId) ??
      data.reminder_templates[0] ??
      null
    );
  }, [data, selectedTemplateId]);

  if (!data) return null;
  const isSuperAdmin = hasPermission(data.currentUser.role, "master:write");
  const canDispatch = hasPermission(
    data.currentUser.role,
    "reminder:send_manual"
  );

  function loadTemplateToForm(t: ReminderTemplate) {
    setSelectedTemplateId(t.id);
    setTplForm({
      id: t.id,
      channel: t.channel,
      phase: t.phase,
      subject: t.subject ?? "",
      body: t.body,
    });
    setTestEmail(data!.currentUser.email);
  }

  const currentTplSubject =
    tplForm.id === activeTemplate?.id
      ? tplForm.subject
      : activeTemplate?.subject ?? "";
  const currentTplBody =
    tplForm.id === activeTemplate?.id
      ? tplForm.body
      : activeTemplate?.body ?? "";
  const currentTplChannel =
    tplForm.id === activeTemplate?.id
      ? tplForm.channel
      : activeTemplate?.channel ?? "EMAIL";

  function renderPreview(text: string) {
    const vars: Record<string, string> = {
      nama_perusahaan: "PT Sawit Khatulistiwa Nusantara",
      jenis_sertifikat: "Sertifikasi K3 Umum & Lingkungan Kerja",
      nomor_sertifikat: "BKI-PTK/K3/2026/0014",
      tanggal_jatuh_tempo: "27 Des 2026",
      sisa_hari: "20",
      nama_pic: "Agus Setiawan",
      link_portal: `${data!.app_settings.portal_base_url}/sertifikat/demo`,
      kontak_ao: `${data!.currentUser.full_name} (${data!.currentUser.phone || data!.currentUser.email})`,
    };
    return text.replace(/\{([a-z0-9_]+)\}/gi, (m, k) => vars[k] ?? m);
  }

  async function runDispatch() {
    setDispatching(true);
    try {
      const res = await fetch("/api/reminders/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ignoreSendWindow: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menjalankan dispatcher.");
        return;
      }
      notifyToast(
        "success",
        `Siklus selesai: ${json.sent} terkirim, ${json.failed} gagal.`
      );
      await refresh();
    } finally {
      setDispatching(false);
    }
  }

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingMaster(true);
    try {
      const res = await fetch("/api/master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "reminder_template",
          id: tplForm.id || activeTemplate?.id,
          channel: currentTplChannel,
          phase:
            tplForm.id === activeTemplate?.id
              ? tplForm.phase
              : activeTemplate?.phase,
          subject: currentTplSubject,
          body: currentTplBody,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan template.");
        return;
      }
      notifyToast("success", "Template pesan reminder berhasil diperbarui.");
      await refresh();
    } finally {
      setSavingMaster(false);
    }
  }

  async function sendTestTemplate() {
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "template_test_send",
        recipient: testEmail || data!.currentUser.email,
        subject: currentTplSubject,
        body: currentTplBody,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      notifyToast("success", json.message);
    }
  }

  function openEditProfile(p?: ReminderProfile) {
    if (p) {
      setProfileForm({
        id: p.id,
        name: p.name,
        offsetsText: p.offsets_days.join(","),
        channels: p.channels,
      });
    } else {
      setProfileForm({
        id: "",
        name: "",
        offsetsText: "-90,-60,-30,-14,-7,-1,1,7",
        channels: ["EMAIL", "INAPP"],
      });
    }
    setProfileModal(true);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingMaster(true);
    try {
      const offsets_days = profileForm.offsetsText
        .split(",")
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !Number.isNaN(n));
      const res = await fetch("/api/master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "reminder_profile",
          id: profileForm.id || undefined,
          name: profileForm.name,
          offsets_days,
          channels: profileForm.channels,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan profil reminder.");
        return;
      }
      notifyToast("success", "Profil reminder disimpan & jadwal diperbarui.");
      setProfileModal(false);
      await refresh();
    } finally {
      setSavingMaster(false);
    }
  }

  function openEditType(t?: CertificateType) {
    if (t) {
      setTypeForm({
        id: t.id,
        code: t.code,
        name: t.name,
        category: t.category ?? "Lainnya",
        description: t.description ?? "",
        default_validity_months: t.default_validity_months ?? 12,
        expiring_threshold_days: t.expiring_threshold_days,
        has_periodic_inspection: t.has_periodic_inspection,
        inspection_interval_months: t.inspection_interval_months ?? 12,
        reminder_profile_id: t.reminder_profile_id ?? "",
        is_active: t.is_active,
      });
    } else {
      setTypeForm({
        id: "",
        code: "",
        name: "",
        category: "K3",
        description: "",
        default_validity_months: 12,
        expiring_threshold_days: 90,
        has_periodic_inspection: true,
        inspection_interval_months: 12,
        reminder_profile_id: data!.reminder_profiles[0]?.id ?? "",
        is_active: true,
      });
    }
    setTypeModal(true);
  }

  async function saveCertType(e: React.FormEvent) {
    e.preventDefault();
    setSavingMaster(true);
    try {
      const res = await fetch("/api/master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "certificate_type",
          ...typeForm,
          id: typeForm.id || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan jenis sertifikasi.");
        return;
      }
      notifyToast("success", "Master jenis sertifikasi berhasil disimpan.");
      setTypeModal(false);
      await refresh();
    } finally {
      setSavingMaster(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
            Mesin Reminder & Master Sertifikasi
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Log pengiriman, template pesan, profil jadwal H-90 s.d. H+7, serta master jenis sertifikasi komersil
          </p>
        </div>
        {canDispatch && (
          <Button
            loading={dispatching}
            loadingText="Menjalankan…"
            onClick={runDispatch}
          >
            <Play className="h-4 w-4" />
            Jalankan Scheduler Reminder
          </Button>
        )}
      </div>

      {/* Tab navigasi */}
      <div className="flex border-b border-[var(--gray-200)] gap-2 overflow-x-auto">
        {(
          [
            ["log", "Log Reminder", MailCheck],
            ["templates", "Template Pesan", FileCode2],
            ["profiles", "Profil Reminder", Sliders],
            ["types", "Master Jenis Sertifikasi", Layers],
          ] as [ReminderTab, string, React.ComponentType<{ className?: string }>][]
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              if (key === "templates" && activeTemplate) {
                loadTemplateToForm(activeTemplate);
              }
            }}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
              tab === key
                ? "border-[var(--primary)] text-[var(--primary)]"
                : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Log Reminder */}
      {tab === "log" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | ReminderStatus)
              }
              className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              <option value="all">Semua Status</option>
              <option value="TERKIRIM">Terkirim</option>
              <option value="ANTRI">Menunggu (Antri)</option>
              <option value="GAGAL">Gagal</option>
              <option value="DIBATALKAN">Dibatalkan</option>
            </select>

            <select
              value={channelFilter}
              onChange={(e) =>
                setChannelFilter(e.target.value as "all" | ReminderChannel)
              }
              className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              <option value="all">Semua Kanal</option>
              <option value="EMAIL">Email</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="INAPP">Notifikasi Portal</option>
            </select>

            <span className="text-xs text-[var(--gray-500)] ml-auto tabular-nums">
              {filteredLogs.length} entri reminder
            </span>
          </div>

          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] font-semibold uppercase text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">Sertifikat & Perusahaan</th>
                    <th className="px-4 py-3">Tahap</th>
                    <th className="px-4 py-3">Kanal</th>
                    <th className="px-4 py-3">Waktu (WIB)</th>
                    <th className="px-4 py-3">Penerima</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)]">
                  {filteredLogs.map((r) => {
                    const cert = data.certificates.find(
                      (c) => c.id === r.certificate_id
                    );
                    const co = data.companies.find(
                      (c) => c.id === r.company_id
                    );
                    return (
                      <tr key={r.id} className="hover:bg-[var(--brand-blue-50)]">
                        <td className="px-4 py-3">
                          {cert ? (
                            <Link
                              href={`/sertifikat/${cert.id}`}
                              className="font-semibold text-[var(--primary)] hover:underline tabular-nums"
                            >
                              {cert.certificate_number}
                            </Link>
                          ) : (
                            "—"
                          )}
                          <p className="text-[var(--gray-500)]">{co?.name}</p>
                        </td>
                        <td className="px-4 py-3 font-medium tabular-nums">
                          {r.is_manual
                            ? "Manual"
                            : r.offset_days !== null
                            ? `H${
                                r.offset_days >= 0
                                  ? `+${r.offset_days}`
                                  : r.offset_days
                              }`
                            : "—"}
                        </td>
                        <td className="px-4 py-3">{r.channel}</td>
                        <td className="px-4 py-3 tabular-nums">
                          {formatDateTimeWib(r.sent_at || r.scheduled_at)}
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="truncate">
                            {r.recipient || co?.pic_email || "—"}
                          </p>
                          {r.last_error && (
                            <p className="text-[11px] text-[#B42318]">
                              {r.last_error} (percobaan {r.attempts}/3)
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <ReminderStatusBadge status={r.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Template Pesan + Live Preview Email 600px (desain.md 9.1) */}
      {tab === "templates" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-4">
              <div className="flex flex-wrap gap-2">
                {data.reminder_templates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => loadTemplateToForm(t)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      activeTemplate?.id === t.id
                        ? "border-[var(--primary)] bg-[var(--brand-blue-50)] text-[var(--primary)]"
                        : "border-[var(--gray-300)] bg-white text-[var(--gray-700)]"
                    }`}
                  >
                    {t.channel} · {t.phase}
                  </button>
                ))}
              </div>

              <form onSubmit={saveTemplate} className="space-y-3">
                {currentTplChannel === "EMAIL" && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Subjek Email
                    </label>
                    <input
                      type="text"
                      disabled={!isSuperAdmin}
                      value={currentTplSubject}
                      onChange={(e) =>
                        setTplForm({ ...tplForm, subject: e.target.value })
                      }
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[var(--gray-700)]">
                    Isi Pesan
                  </label>
                  <textarea
                    rows={7}
                    disabled={!isSuperAdmin}
                    value={currentTplBody}
                    onChange={(e) =>
                      setTplForm({ ...tplForm, body: e.target.value })
                    }
                    className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-3 text-sm disabled:bg-[var(--gray-100)]"
                  />
                </div>

                <div>
                  <p className="text-[11px] font-medium text-[var(--gray-500)] mb-1.5">
                    Variabel tersedia (klik untuk menyalin/menyisipkan):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {TEMPLATE_VARS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!isSuperAdmin}
                        onClick={() =>
                          setTplForm({
                            ...tplForm,
                            body: `${currentTplBody} ${v}`,
                          })
                        }
                        className="rounded bg-[var(--gray-100)] px-2 py-0.5 font-mono text-[11px] text-[var(--gray-700)] hover:bg-[var(--brand-blue-100)] cursor-pointer disabled:cursor-default"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                {isSuperAdmin && (
                  <Button type="submit" loading={savingMaster}>
                    Simpan Template
                  </Button>
                )}
              </form>

              <div className="border-t border-[var(--gray-200)] pt-4 flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  value={testEmail || data.currentUser.email}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="Email tujuan tes"
                  className="h-9 flex-1 rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-xs"
                />
                <Button size="sm" variant="secondary" onClick={sendTestTemplate}>
                  <Send className="h-3.5 w-3.5" />
                  Tes Kirim ke Email Sendiri
                </Button>
              </div>
            </div>
          </div>

          {/* Pratinjau Email 600px sesuai desain.md 9.1 */}
          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-[var(--gray-100)] p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
              Pratinjau Live ({currentTplChannel})
            </p>
            <div className="mx-auto max-w-[600px] overflow-hidden rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
              <div className="flex items-center justify-between border-b border-[var(--gray-200)] bg-white px-6 py-4">
                <Logo brand="bki" variant="color" height={28} />
                <span className="text-xs font-medium text-[var(--gray-500)]">
                  Komersil · Pontianak
                </span>
              </div>
              <div className="p-6 space-y-4">
                {currentTplChannel === "EMAIL" && (
                  <h3 className="text-lg font-semibold text-[var(--gray-900)]">
                    {renderPreview(currentTplSubject)}
                  </h3>
                )}
                <div className="rounded-md border border-[var(--brand-blue-100)] bg-[var(--brand-blue-50)] p-3.5 text-xs space-y-1">
                  <p className="font-semibold text-[var(--brand-blue-700)]">
                    Sertifikasi K3 Umum & Lingkungan Kerja
                  </p>
                  <p className="text-[var(--gray-700)] tabular-nums">
                    Nomor: BKI-PTK/K3/2026/0014 · Berlaku s.d. 27 Des 2026 (20 hari lagi)
                  </p>
                </div>
                <p className="whitespace-pre-line text-sm leading-6 text-[var(--gray-700)]">
                  {renderPreview(currentTplBody)}
                </p>
                <div>
                  <span className="inline-block rounded-[var(--radius-md)] bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white">
                    Buka Portal Customer
                  </span>
                </div>
              </div>
              <div className="border-t border-[var(--gray-200)] bg-[var(--gray-50)] px-6 py-4 space-y-2">
                <div className="flex items-center gap-4">
                  <Logo brand="idsurvey" variant="color" height={20} />
                  <Logo brand="danantara" variant="color" height={20} />
                </div>
                <p className="text-[11px] text-[var(--gray-500)]">
                  PT Biro Klasifikasi Indonesia (Persero) · Cabang Komersil Pontianak · Kelola preferensi notifikasi di Portal Customer.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Profil Reminder */}
      {tab === "profiles" && (
        <div className="space-y-4">
          {isSuperAdmin && (
            <div className="flex justify-end">
              <Button onClick={() => openEditProfile()}>
                <Plus className="h-4 w-4" />
                Tambah Profil Reminder
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.reminder_profiles.map((p) => (
              <div
                key={p.id}
                className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--gray-900)]">
                      {p.name}
                    </h3>
                    <p className="text-xs text-[var(--gray-500)]">
                      Kanal: {p.channels.join(", ")}
                    </p>
                  </div>
                  {isSuperAdmin && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openEditProfile(p)}
                    >
                      Ubah
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {p.offsets_days.map((off) => (
                    <span
                      key={off}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${
                        off < 0
                          ? "bg-[#E3EEFB] text-[#0B4A9E]"
                          : "bg-[#FDE8E7] text-[#B42318]"
                      }`}
                    >
                      H{off >= 0 ? `+${off}` : off}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Master Jenis Sertifikasi */}
      {tab === "types" && (
        <div className="space-y-4">
          {isSuperAdmin && (
            <div className="flex justify-end">
              <Button onClick={() => openEditType()}>
                <Plus className="h-4 w-4" />
                Tambah Jenis Sertifikasi
              </Button>
            </div>
          )}

          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Jenis Sertifikasi</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3 text-right">Masa Berlaku</th>
                    <th className="px-4 py-3 text-right">Ambang JT</th>
                    <th className="px-4 py-3">Profil Reminder</th>
                    <th className="px-4 py-3">Status</th>
                    {isSuperAdmin && <th className="px-4 py-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)]">
                  {data.certificate_types.map((t) => {
                    const prof = data.reminder_profiles.find(
                      (p) => p.id === t.reminder_profile_id
                    );
                    return (
                      <tr key={t.id} className="hover:bg-[var(--brand-blue-50)]">
                        <td className="px-4 py-3 font-mono text-xs font-semibold">
                          {t.code}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--gray-900)]">
                            {t.name}
                          </p>
                          <p className="text-xs text-[var(--gray-500)]">
                            {t.has_periodic_inspection
                              ? `Inspeksi berkala tiap ${t.inspection_interval_months ?? 12} bulan`
                              : "Tanpa inspeksi berkala"}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">{t.category}</td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          {t.default_validity_months} bln
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          {t.expiring_threshold_days} hr
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {prof?.name || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                              t.is_active
                                ? "bg-[#E7F6EC] text-[#0F7B3F]"
                                : "bg-[#EEF0F3] text-[#475467]"
                            }`}
                          >
                            {t.is_active ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                        {isSuperAdmin && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openEditType(t)}
                              className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                            >
                              Ubah
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Profil Reminder */}
      <Modal
        open={profileModal}
        onClose={() => setProfileModal(false)}
        title={profileForm.id ? "Ubah Profil Reminder" : "Tambah Profil Reminder"}
        size="sm"
      >
        <form onSubmit={saveProfile} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Nama Profil <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              type="text"
              required
              value={profileForm.name}
              onChange={(e) =>
                setProfileForm({ ...profileForm, name: e.target.value })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Jadwal Hari (negatif = sebelum, positif = sesudah jatuh tempo)
            </label>
            <input
              type="text"
              required
              value={profileForm.offsetsText}
              onChange={(e) =>
                setProfileForm({ ...profileForm, offsetsText: e.target.value })
              }
              placeholder="-90,-60,-30,-14,-7,-1,1,7"
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)] mb-1.5">
              Kanal Aktif
            </label>
            <div className="flex gap-4 text-xs">
              {(["EMAIL", "INAPP", "WHATSAPP"] as ReminderChannel[]).map(
                (ch) => (
                  <label key={ch} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={profileForm.channels.includes(ch)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...profileForm.channels, ch]
                          : profileForm.channels.filter((x) => x !== ch);
                        setProfileForm({ ...profileForm, channels: next });
                      }}
                    />
                    {ch}
                  </label>
                )
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setProfileModal(false)}
            >
              Batal
            </Button>
            <Button type="submit" loading={savingMaster}>
              Simpan Profil
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Master Jenis Sertifikasi */}
      <Modal
        open={typeModal}
        onClose={() => setTypeModal(false)}
        title={
          typeForm.id
            ? "Ubah Jenis Sertifikasi"
            : "Tambah Jenis Sertifikasi Komersil"
        }
        size="md"
      >
        <form onSubmit={saveCertType} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Kode <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                type="text"
                required
                value={typeForm.code}
                onChange={(e) =>
                  setTypeForm({ ...typeForm, code: e.target.value })
                }
                placeholder="Mis. K3, PETIR, BEJANA"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Kategori
              </label>
              <input
                type="text"
                value={typeForm.category}
                onChange={(e) =>
                  setTypeForm({ ...typeForm, category: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Nama Jenis Sertifikasi{" "}
                <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                type="text"
                required
                value={typeForm.name}
                onChange={(e) =>
                  setTypeForm({ ...typeForm, name: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Masa Berlaku Default (Bulan)
              </label>
              <input
                type="number"
                min={1}
                value={typeForm.default_validity_months}
                onChange={(e) =>
                  setTypeForm({
                    ...typeForm,
                    default_validity_months: Number(e.target.value),
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Ambang Akan Jatuh Tempo (Hari)
              </label>
              <input
                type="number"
                min={1}
                value={typeForm.expiring_threshold_days}
                onChange={(e) =>
                  setTypeForm({
                    ...typeForm,
                    expiring_threshold_days: Number(e.target.value),
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Profil Reminder Default
              </label>
              <select
                value={typeForm.reminder_profile_id}
                onChange={(e) =>
                  setTypeForm({
                    ...typeForm,
                    reminder_profile_id: e.target.value,
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                {data.reminder_profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={typeForm.has_periodic_inspection}
                onChange={(e) =>
                  setTypeForm({
                    ...typeForm,
                    has_periodic_inspection: e.target.checked,
                  })
                }
              />
              Ada inspeksi berkala
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={typeForm.is_active}
                onChange={(e) =>
                  setTypeForm({ ...typeForm, is_active: e.target.checked })
                }
              />
              Jenis aktif digunakan
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTypeModal(false)}
            >
              Batal
            </Button>
            <Button type="submit" loading={savingMaster}>
              Simpan Jenis
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
