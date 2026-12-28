"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BellOff,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Mail,
  MessageCircle,
  PauseCircle,
  RefreshCw,
  Send,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { CertStatusBadge, ReminderStatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  diffDays,
  formatDateId,
  formatDateTimeWib,
  formatRelativeWib,
  todayWibStr,
} from "@/lib/date-wib";
import { CertificateNumberBuilder } from "@/components/certificates/CertificateNumberBuilder";
import { InspectorSelectInput } from "@/components/certificates/InspectorSelectInput";
import { RegisterNoInput } from "@/components/certificates/RegisterNoInput";
import {
  formatPkcNumber,
  getPkcTypeDefaults,
  parsePkcNumberParts,
  resolveLatestRegisterNo,
} from "@/lib/certificate-numbering";
import { hasPermission } from "@/lib/rbac";
import { DocCategory, ReminderChannel } from "@/lib/types";

type DetailTab = "data" | "dokumen" | "timeline" | "reminder";

export default function CertificateDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data, refresh, notifyToast } = useAppData();

  const [tab, setTab] = useState<DetailTab>("data");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflictBanner, setConflictBanner] = useState(false);

  // Form edit
  const [editForm, setEditForm] = useState({
    certificate_type_id: "",
    register_no: "",
    inspector_name: "",
    certificate_number: "",
    object_description: "",
    location: "",
    issue_date: "",
    valid_until: "",
    next_inspection_date: "",
    account_officer_id: "",
  });

  // Catatan internal
  const [noteInput, setNoteInput] = useState("");
  const [addingNote, setAddingNote] = useState(false);

  // Upload dokumen
  const [docCategory, setDocCategory] = useState<DocCategory>("SERTIFIKAT");
  const [docVisiblePortal, setDocVisiblePortal] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Modal Snooze / Cabut / Reminder / Hapus
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [snoozeUntil, setSnoozeUntil] = useState("");
  const [snoozeReason, setSnoozeReason] = useState("");

  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState("");

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");

  const [manualRemChannel, setManualRemChannel] =
    useState<ReminderChannel>("EMAIL");
  const [actionBusy, setActionBusy] = useState(false);

  const cert = useMemo(
    () => data?.certificates.find((c) => c.id === params.id) ?? null,
    [data, params.id]
  );

  const today = todayWibStr();

  const company = useMemo(
    () =>
      cert
        ? data?.companies.find((c) => c.id === cert.company_id) ?? null
        : null,
    [data, cert]
  );

  const certType = useMemo(
    () =>
      cert
        ? data?.certificate_types.find(
            (t) => t.id === cert.certificate_type_id
          ) ?? null
        : null,
    [data, cert]
  );

  const ao = useMemo(() => {
    if (!cert || !data) return null;
    const aoId = cert.account_officer_id || company?.account_officer_id;
    return data.staff_profiles.find((s) => s.id === aoId) ?? null;
  }, [cert, company, data]);

  const docs = useMemo(
    () =>
      (data?.certificate_documents ?? []).filter(
        (d) => d.certificate_id === params.id
      ),
    [data, params.id]
  );

  const notes = useMemo(
    () =>
      (data?.certificate_internal_notes ?? []).filter(
        (n) => n.certificate_id === params.id
      ),
    [data, params.id]
  );

  const certReminders = useMemo(
    () =>
      (data?.reminders ?? [])
        .filter((r) => r.certificate_id === params.id)
        .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)),
    [data, params.id]
  );

  const timelineEntries = useMemo(() => {
    if (!cert || !data) return [];
    const items: {
      id: string;
      dotColor: string;
      title: string;
      detail: string;
      at: string;
    }[] = [
      {
        id: "issue",
        dotColor: "bg-[#0F7B3F]",
        title: "Sertifikat Terbit",
        detail: `Nomor ${cert.certificate_number} berlaku s.d. ${formatDateId(
          cert.valid_until
        )}`,
        at: `${cert.issue_date}T08:00:00+07:00`,
      },
    ];

    for (const r of certReminders) {
      if (r.status === "TERKIRIM" && r.sent_at) {
        items.push({
          id: `rem-${r.id}`,
          dotColor: "bg-[#2A7BDB]",
          title: `Reminder ${r.channel} terkirim ${
            r.offset_days !== null
              ? `(H${r.offset_days >= 0 ? `+${r.offset_days}` : r.offset_days})`
              : "(Manual)"
          }`,
          detail: `Penerima: ${r.recipient || "-"}`,
          at: r.sent_at,
        });
      }
    }

    const fuList = data.followups.filter((f) => f.certificate_id === cert.id);
    for (const f of fuList) {
      items.push({
        id: `fu-${f.id}`,
        dotColor: "bg-[#9A5B00]",
        title: `Follow-up tahap ${f.stage.replace(/_/g, " ")}`,
        detail: `Diperbarui oleh tim pemasaran`,
        at: f.updated_at,
      });
    }

    if (cert.superseded_by_id) {
      items.push({
        id: "superseded",
        dotColor: "bg-[#0A2540]",
        title: "Sertifikat Diperpanjang",
        detail: "Telah terbit sertifikat pengganti yang lebih baru.",
        at: cert.updated_at,
      });
    }

    if (cert.status === "KEDALUWARSA") {
      items.push({
        id: "expired",
        dotColor: "bg-[#B42318]",
        title: "Melewati Jatuh Tempo",
        detail: `Kedaluwarsa sejak ${formatDateId(cert.valid_until)}`,
        at: `${cert.valid_until}T23:59:00+07:00`,
      });
    }

    return items.sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()
    );
  }, [cert, certReminders, data]);

  if (!data) return null;
  if (!cert) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-8 text-center">
        <p className="text-sm text-[var(--gray-500)]">
          Sertifikat tidak ditemukan atau sudah dihapus.
        </p>
        <Link
          href="/sertifikat"
          className="mt-3 inline-block text-sm text-[var(--primary)] underline"
        >
          Kembali ke Registri Sertifikat
        </Link>
      </div>
    );
  }

  const daysLeft = diffDays(cert.valid_until, today);
  const canWriteCert = hasPermission(data.currentUser.role, "certificate:write");
  const canWriteDoc = hasPermission(data.currentUser.role, "document:write");
  const canRemind = hasPermission(
    data.currentUser.role,
    "reminder:send_manual"
  );
  const canDelete = hasPermission(data.currentUser.role, "certificate:delete");

  function startEdit() {
    if (!cert) return;
    const fallbackReg = resolveLatestRegisterNo(
      data!.certificates,
      cert.company_id
    );
    setEditForm({
      certificate_type_id: cert.certificate_type_id,
      register_no: cert.register_no?.trim() || fallbackReg,
      inspector_name: cert.inspector_name ?? "",
      certificate_number: cert.certificate_number,
      object_description: cert.object_description ?? "",
      location: cert.location ?? "",
      issue_date: cert.issue_date,
      valid_until: cert.valid_until,
      next_inspection_date: cert.next_inspection_date ?? "",
      account_officer_id: cert.account_officer_id ?? "",
    });
    setConflictBanner(false);
    setEditing(true);
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!cert) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/certificates/${cert.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editForm, version: cert.version }),
      });
      const json = await res.json();
      if (res.status === 409) {
        setConflictBanner(true);
        notifyToast("error", json.error);
        return;
      }
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan perubahan.");
        return;
      }
      notifyToast("success", "Data sertifikat berhasil diperbarui.");
      setEditing(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!cert || !noteInput.trim()) return;
    setAddingNote(true);
    try {
      const res = await fetch(`/api/certificates/${cert.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_note", note: noteInput }),
      });
      if (res.ok) {
        setNoteInput("");
        notifyToast("success", "Catatan internal ditambahkan.");
        await refresh();
      }
    } finally {
      setAddingNote(false);
    }
  }

  async function uploadFile(file: File) {
    if (!cert) return;
    if (file.size > 20 * 1024 * 1024) {
      notifyToast("error", "Ukuran file maksimal 20 MB.");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("certificate_id", cert.id);
      fd.append("category", docCategory);
      fd.append("visible_in_portal", String(docVisiblePortal));
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal mengunggah berkas.");
        return;
      }
      notifyToast("success", `Dokumen "${file.name}" berhasil diunggah.`);
      await refresh();
    } finally {
      setUploading(false);
    }
  }

  async function togglePortalVisibility(docId: string, nextVal: boolean) {
    const res = await fetch("/api/documents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: docId, visible_in_portal: nextVal }),
    });
    if (res.ok) {
      notifyToast(
        "info",
        nextVal
          ? "Dokumen kini terlihat di Portal Customer."
          : "Dokumen disembunyikan dari Portal Customer."
      );
      await refresh();
    }
  }

  async function sendManualReminder(channel: ReminderChannel) {
    if (!cert) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/certificates/${cert.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_manual_reminder", channel }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal mengirim reminder.");
        return;
      }
      if (json.reminder?.status === "TERKIRIM") {
        notifyToast(
          "success",
          `Reminder ${channel} terkirim ke ${json.reminder.recipient}.`
        );
      } else {
        notifyToast(
          "error",
          `Reminder gagal dikirim: ${json.reminder?.last_error || "Cek kontak PIC"}`
        );
      }
      await refresh();
    } finally {
      setActionBusy(false);
    }
  }

  async function submitSnooze(e: React.FormEvent) {
    e.preventDefault();
    if (!cert) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/certificates/${cert.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "snooze",
          until: snoozeUntil || null,
          reason: snoozeReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menjeda reminder.");
        return;
      }
      notifyToast("success", "Pengaturan jeda reminder diperbarui.");
      setSnoozeOpen(false);
      await refresh();
    } finally {
      setActionBusy(false);
    }
  }

  async function submitRevoke(e: React.FormEvent) {
    e.preventDefault();
    if (!cert) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/certificates/${cert.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke", reason: revokeReason }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal mencabut sertifikat.");
        return;
      }
      notifyToast("info", "Sertifikat dicabut dan sisa reminder dibatalkan.");
      setRevokeOpen(false);
      await refresh();
    } finally {
      setActionBusy(false);
    }
  }

  async function submitDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!cert) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/certificates/${cert.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: deleteReason }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menghapus sertifikat.");
        return;
      }
      notifyToast("info", "Sertifikat telah diarsipkan (soft delete).");
      await refresh();
      router.push("/sertifikat");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header detail */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/sertifikat"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Registri Sertifikat
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-[var(--gray-900)] tabular-nums">
              {cert.certificate_number}
            </h1>
            <CertStatusBadge status={cert.status} />
            {cert.status !== "DIPERPANJANG" && cert.status !== "DICABUT" && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                  daysLeft < 0
                    ? "bg-[#FDE8E7] text-[#B42318]"
                    : daysLeft <= 90
                    ? "bg-[#FFF4DB] text-[#9A5B00]"
                    : "bg-[#E7F6EC] text-[#0F7B3F]"
                }`}
              >
                {daysLeft < 0
                  ? `Kedaluwarsa ${Math.abs(daysLeft)} hari lalu`
                  : `${daysLeft} hari lagi`}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--gray-700)]">
            {certType?.name} ·{" "}
            <Link
              href={`/perusahaan/${cert.company_id}`}
              className="font-medium text-[var(--primary)] hover:underline"
            >
              {company?.name}
            </Link>
          </p>
        </div>
      </div>

      {/* Banner konflik edit optimistic locking */}
      {conflictBanner && (
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[#B42318]/30 bg-[#FDE8E7] px-4 py-3 text-xs font-medium text-[#B42318]">
          <span>
            Data sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru sebelum menyimpan.
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void refresh();
              setEditing(false);
              setConflictBanner(false);
            }}
          >
            Muat ulang
          </Button>
        </div>
      )}

      {/* Tautan perpanjangan */}
      {(cert.renewed_from_id || cert.superseded_by_id) && (
        <div className="flex flex-wrap items-center gap-4 rounded-[var(--radius-md)] border border-[var(--brand-blue-100)] bg-[var(--brand-blue-50)] px-4 py-2.5 text-xs text-[var(--brand-blue-700)]">
          {cert.renewed_from_id && (
            <span>
              Perpanjangan dari sertifikat sebelumnya:{" "}
              <Link
                href={`/sertifikat/${cert.renewed_from_id}`}
                className="font-semibold underline"
              >
                Lihat sertifikat lama
              </Link>
            </span>
          )}
          {cert.superseded_by_id && (
            <span>
              Telah digantikan oleh sertifikat baru:{" "}
              <Link
                href={`/sertifikat/${cert.superseded_by_id}`}
                className="font-semibold underline"
              >
                Lihat sertifikat pengganti
              </Link>
            </span>
          )}
        </div>
      )}

      {/* Layout 2 kolom: Tab Konten + Kartu AO / Aksi */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-5">
          {/* Tab Header */}
          <div className="flex border-b border-[var(--gray-200)] gap-1 overflow-x-auto">
            {(
              [
                ["data", "Data & Catatan"],
                ["dokumen", `Dokumen (${docs.length})`],
                ["timeline", "Timeline"],
                ["reminder", `Reminder (${certReminders.length})`],
              ] as [DetailTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  tab === key
                    ? "border-[var(--primary)] text-[var(--primary)]"
                    : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Tab 1: Data & Catatan Internal */}
          {tab === "data" && (
            <div className="space-y-5">
              <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)]">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-[var(--gray-900)]">
                    Informasi Sertifikat
                  </h2>
                  {canWriteCert && !editing && cert.status !== "DICABUT" && (
                    <Button size="sm" variant="secondary" onClick={startEdit}>
                      Ubah Data
                    </Button>
                  )}
                </div>

                {editing ? (
                  <form onSubmit={saveEdit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[var(--gray-700)]">
                          Jenis Sertifikasi{" "}
                          <span className="text-[var(--danger)]">*</span>
                        </label>
                        <select
                          required
                          value={editForm.certificate_type_id}
                          onChange={(e) => {
                            const nextTypeId = e.target.value;
                            const t = data.certificate_types.find(
                              (x) => x.id === nextTypeId
                            );
                            const pkc = parsePkcNumberParts(
                              editForm.certificate_number
                            );
                            const defaults = getPkcTypeDefaults(t?.code);
                            setEditForm({
                              ...editForm,
                              certificate_type_id: nextTypeId,
                              certificate_number: pkc
                                ? formatPkcNumber({
                                    ...pkc,
                                    eCode: defaults.eCode,
                                    lCode: defaults.lCode,
                                    pCode: defaults.pCode,
                                  })
                                : editForm.certificate_number,
                            });
                          }}
                          className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                        >
                          {data.certificate_types
                            .filter(
                              (t) =>
                                t.is_active ||
                                t.id === editForm.certificate_type_id
                            )
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.code} — {t.name}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <CertificateNumberBuilder
                          key={cert.id}
                          value={editForm.certificate_number}
                          onChange={(nextVal) => {
                            const pkc = parsePkcNumberParts(nextVal);
                            const matchedType = pkc?.eCode
                              ? data.certificate_types.find(
                                  (t) =>
                                    t.is_active &&
                                    t.code.toUpperCase() ===
                                      pkc.eCode.trim().toUpperCase()
                                )
                              : undefined;
                            setEditForm({
                              ...editForm,
                              certificate_number: nextVal,
                              ...(matchedType
                                ? { certificate_type_id: matchedType.id }
                                : {}),
                            });
                          }}
                          certificateTypeCode={
                            data.certificate_types.find(
                              (t) => t.id === editForm.certificate_type_id
                            )?.code ?? certType?.code
                          }
                          issueDate={editForm.issue_date}
                          existingDbNumbers={data.certificates
                            .filter((c) => c.id !== cert.id)
                            .map((c) => c.certificate_number)}
                          masterCatalog={data.master_catalog}
                        />
                      </div>
                      <RegisterNoInput
                        value={editForm.register_no}
                        onChange={(nextVal) =>
                          setEditForm({
                            ...editForm,
                            register_no: nextVal,
                          })
                        }
                        latestRegisterNo={resolveLatestRegisterNo(
                          data.certificates,
                          cert.company_id
                        )}
                      />
                      <div>
                        <label className="block text-xs font-medium text-[var(--gray-700)]">
                          Account Officer
                        </label>
                        <select
                          value={editForm.account_officer_id}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              account_officer_id: e.target.value,
                            })
                          }
                          className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                        >
                          <option value="">-- Pilih AO --</option>
                          {data.staff_profiles
                            .filter((s) => s.status === "aktif")
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.full_name}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <InspectorSelectInput
                          value={editForm.inspector_name}
                          onChange={(nextVal) =>
                            setEditForm({
                              ...editForm,
                              inspector_name: nextVal,
                            })
                          }
                          inspectors={data.master_catalog?.inspectors ?? []}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[var(--gray-700)]">
                          Objek yang Disertifikasi
                        </label>
                        <input
                          type="text"
                          value={editForm.object_description}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              object_description: e.target.value,
                            })
                          }
                          className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[var(--gray-700)]">
                          Lokasi Objek
                        </label>
                        <input
                          type="text"
                          value={editForm.location}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              location: e.target.value,
                            })
                          }
                          className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--gray-700)]">
                          Tanggal Terbit
                        </label>
                        <input
                          type="date"
                          required
                          value={editForm.issue_date}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              issue_date: e.target.value,
                            })
                          }
                          className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--gray-700)]">
                          Berlaku Sampai
                        </label>
                        <input
                          type="date"
                          required
                          value={editForm.valid_until}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              valid_until: e.target.value,
                            })
                          }
                          className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setEditing(false)}
                      >
                        Batal
                      </Button>
                      <Button type="submit" loading={saving}>
                        Simpan (Versi #{cert.version})
                      </Button>
                    </div>
                  </form>
                ) : (
                  <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
                    <div>
                      <dt className="text-xs text-[var(--gray-500)]">No.</dt>
                      <dd className="mt-0.5 font-medium text-[var(--gray-900)] tabular-nums">
                        {cert.register_no || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--gray-500)]">
                        Inspektur Pelaksana
                      </dt>
                      <dd className="mt-0.5 font-medium text-[var(--gray-900)]">
                        {cert.inspector_name || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--gray-500)]">
                        Objek / Instalasi / Alat
                      </dt>
                      <dd className="mt-0.5 font-medium text-[var(--gray-900)]">
                        {cert.object_description || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--gray-500)]">Lokasi</dt>
                      <dd className="mt-0.5 font-medium text-[var(--gray-900)]">
                        {cert.location || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--gray-500)]">
                        Tanggal Terbit
                      </dt>
                      <dd className="mt-0.5 font-medium text-[var(--gray-900)] tabular-nums">
                        {formatDateId(cert.issue_date)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--gray-500)]">
                        Berlaku Sampai
                      </dt>
                      <dd className="mt-0.5 font-semibold text-[var(--gray-900)] tabular-nums">
                        {formatDateId(cert.valid_until)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--gray-500)]">
                        Inspeksi Berkala Berikutnya
                      </dt>
                      <dd className="mt-0.5 font-medium text-[var(--gray-900)] tabular-nums">
                        {formatDateId(cert.next_inspection_date)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--gray-500)]">
                        Sumber Data & Versi
                      </dt>
                      <dd className="mt-0.5 text-xs font-medium text-[var(--gray-700)] tabular-nums">
                        {cert.source.toUpperCase()} · v{cert.version}
                      </dd>
                    </div>
                  </dl>
                )}

                {cert.reminder_paused_until && (
                  <div className="mt-4 flex items-start gap-2 rounded-md bg-[#FFF4DB] p-3 text-xs text-[#9A5B00]">
                    <PauseCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Reminder dijeda sampai{" "}
                        {formatDateId(cert.reminder_paused_until)}
                      </p>
                      <p>Alasan: {cert.pause_reason}</p>
                    </div>
                  </div>
                )}

                {cert.revoked_at && (
                  <div className="mt-4 flex items-start gap-2 rounded-md bg-[#FDE8E7] p-3 text-xs text-[#B42318]">
                    <Ban className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Sertifikat dicabut pada{" "}
                        {formatDateTimeWib(cert.revoked_at)}
                      </p>
                      <p>Alasan: {cert.revoked_reason}</p>
                    </div>
                  </div>
                )}
              </section>

              {/* Catatan Internal (staf saja, tidak tampil di portal) */}
              <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)]">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Lock className="h-4 w-4 text-[var(--gray-500)]" />
                    <h2 className="text-base font-semibold text-[var(--gray-900)]">
                      Catatan Internal Staf
                    </h2>
                  </div>
                  <span className="rounded bg-[var(--gray-100)] px-2 py-0.5 text-[11px] font-medium text-[var(--gray-700)]">
                    Tidak pernah tampil di Portal Customer
                  </span>
                </div>

                {(canWriteCert ||
                  hasPermission(data.currentUser.role, "followup:write")) && (
                  <form onSubmit={addNote} className="mb-4 flex gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Tulis catatan koordinasi internal…"
                      className="h-10 flex-1 rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                    />
                    <Button type="submit" loading={addingNote} size="md">
                      Tambah
                    </Button>
                  </form>
                )}

                <div className="space-y-2.5">
                  {notes.length === 0 ? (
                    <p className="text-xs text-[var(--gray-500)]">
                      Belum ada catatan internal.
                    </p>
                  ) : (
                    notes.map((n) => {
                      const author = data.staff_profiles.find(
                        (s) => s.id === n.created_by
                      );
                      return (
                        <div
                          key={n.id}
                          className="rounded-md border border-[var(--gray-200)] bg-[var(--gray-50)] p-3"
                        >
                          <p className="text-sm text-[var(--gray-900)]">
                            {n.note}
                          </p>
                          <p className="mt-1 text-[11px] text-[var(--gray-500)]">
                            {author?.full_name || "Staf"} ·{" "}
                            {formatDateTimeWib(n.created_at)}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>
          )}

          {/* Tab 2: Dokumen */}
          {tab === "dokumen" && (
            <div className="space-y-5">
              {canWriteDoc && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const f = e.dataTransfer.files[0];
                    if (f) void uploadFile(f);
                  }}
                  className={`rounded-[var(--radius-lg)] border-2 border-dashed p-5 transition-colors ${
                    dragActive
                      ? "border-[var(--primary)] bg-[var(--brand-blue-50)]"
                      : "border-[var(--gray-300)] bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                    <div className="flex items-center gap-2">
                      <UploadCloud className="h-5 w-5 text-[var(--primary)]" />
                      <div>
                        <p className="text-sm font-semibold text-[var(--gray-900)]">
                          Unggah Dokumen Sertifikat / Laporan
                        </p>
                        <p className="text-xs text-[var(--gray-500)]">
                          Format PDF, JPG, atau PNG · Maksimal 20 MB per berkas
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={docCategory}
                        onChange={(e) => {
                          const val = e.target.value as DocCategory;
                          setDocCategory(val);
                          setDocVisiblePortal(val === "SERTIFIKAT");
                        }}
                        className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-2.5 text-xs"
                      >
                        <option value="SERTIFIKAT">Sertifikat Final</option>
                        <option value="LAPORAN_PEMERIKSAAN">
                          Laporan Pemeriksaan
                        </option>
                        <option value="LAMPIRAN">Lampiran</option>
                        <option value="LAINNYA">Lainnya</option>
                      </select>

                      <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--gray-700)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={docVisiblePortal}
                          onChange={(e) =>
                            setDocVisiblePortal(e.target.checked)
                          }
                          className="h-4 w-4 rounded border-[var(--gray-300)]"
                        />
                        Tampilkan di Portal
                      </label>
                    </div>
                  </div>

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-md bg-[var(--gray-50)] py-6 text-center hover:bg-[var(--brand-blue-50)]">
                    <span className="text-xs font-medium text-[var(--primary)]">
                      {uploading
                        ? "Mengunggah berkas…"
                        : "Tarik berkas ke sini atau klik untuk memilih file"}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      disabled={uploading}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadFile(f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              )}

              <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white divide-y divide-[var(--gray-200)] shadow-[var(--shadow-sm)]">
                {docs.length === 0 ? (
                  <p className="p-8 text-center text-xs text-[var(--gray-500)]">
                    Belum ada dokumen terunggah untuk sertifikat ini.
                  </p>
                ) : (
                  docs.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText className="h-5 w-5 shrink-0 text-[var(--brand-blue-700)]" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--gray-900)] truncate">
                            {d.file_name}
                          </p>
                          <p className="text-xs text-[var(--gray-500)] tabular-nums">
                            {d.category.replace(/_/g, " ")} · v{d.version_no} ·{" "}
                            {(d.size_bytes / 1024 / 1024).toFixed(2)} MB ·{" "}
                            {formatDateTimeWib(d.created_at)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={!canWriteDoc}
                          onClick={() =>
                            togglePortalVisibility(d.id, !d.visible_in_portal)
                          }
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium cursor-pointer disabled:cursor-default ${
                            d.visible_in_portal
                              ? "bg-[#E7F6EC] text-[#0F7B3F]"
                              : "bg-[#EEF0F3] text-[#475467]"
                          }`}
                          title="Klik untuk mengubah visibilitas Portal Customer"
                        >
                          {d.visible_in_portal ? (
                            <>
                              <Eye className="h-3.5 w-3.5" /> Tampil di Portal
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" /> Internal Saja
                            </>
                          )}
                        </button>

                        <a
                          href={`/api/documents/${d.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--gray-300)] px-2.5 py-1 text-xs font-medium text-[var(--gray-700)] hover:bg-[var(--gray-50)]"
                        >
                          <Download className="h-3.5 w-3.5" /> Unduh
                        </a>
                      </div>
                    </div>
                  ))
                )}
              </section>
            </div>
          )}

          {/* Tab 3: Timeline (sesuai desain.md 7.5) */}
          {tab === "timeline" && (
            <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-6 shadow-[var(--shadow-sm)]">
              <div className="relative pl-6 space-y-6 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-[2px] before:bg-[var(--gray-200)]">
                {timelineEntries.map((item) => (
                  <div key={item.id} className="relative">
                    <span
                      className={`absolute -left-6 top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${item.dotColor}`}
                    />
                    <p className="text-sm font-semibold text-[var(--gray-900)]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--gray-700)]">
                      {item.detail}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--gray-500)] tabular-nums">
                      {formatRelativeWib(item.at)} · {formatDateTimeWib(item.at)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Tab 4: Reminder */}
          {tab === "reminder" && (
            <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white overflow-hidden shadow-[var(--shadow-sm)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gray-200)] px-5 py-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--gray-900)]">
                    Jadwal & Log Pengiriman Reminder
                  </h2>
                  <p className="text-xs text-[var(--gray-500)]">
                    Idempoten per kombinasi (sertifikat, offset hari, kanal)
                  </p>
                </div>
                {canRemind && (
                  <div className="flex items-center gap-2">
                    <select
                      value={manualRemChannel}
                      onChange={(e) =>
                        setManualRemChannel(e.target.value as ReminderChannel)
                      }
                      className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-2.5 text-xs"
                    >
                      <option value="EMAIL">Email</option>
                      <option value="WHATSAPP">WhatsApp</option>
                      <option value="INAPP">Notifikasi Portal</option>
                    </select>
                    <Button
                      size="sm"
                      loading={actionBusy}
                      onClick={() => sendManualReminder(manualRemChannel)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Kirim Manual
                    </Button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] font-semibold uppercase text-[var(--gray-500)]">
                    <tr>
                      <th className="px-4 py-3">Tahap</th>
                      <th className="px-4 py-3">Kanal</th>
                      <th className="px-4 py-3">Jadwal (WIB)</th>
                      <th className="px-4 py-3">Penerima</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--gray-200)]">
                    {certReminders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-8 text-center text-[var(--gray-500)]"
                        >
                          Belum ada jadwal reminder.
                        </td>
                      </tr>
                    ) : (
                      certReminders.map((r) => (
                        <tr key={r.id}>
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
                          <td className="px-4 py-3">
                            {r.recipient || company?.pic_email || "—"}
                            {r.last_error && (
                              <p className="text-[11px] text-[#B42318]">
                                {r.last_error}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <ReminderStatusBadge status={r.status} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        {/* Sidebar kanan: Account Officer & Aksi Cepat (sesuai desain.md 8.3) */}
        <aside className="space-y-4">
          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-3">
            <h2 className="text-sm font-semibold text-[var(--gray-900)]">
              Account Officer BKI
            </h2>
            {ao ? (
              <div className="space-y-1 text-xs">
                <p className="text-sm font-semibold text-[var(--gray-900)]">
                  {ao.full_name}
                </p>
                <p className="text-[var(--gray-600)]">{ao.email}</p>
                <p className="text-[var(--gray-600)] tabular-nums">
                  {ao.phone || "—"}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[var(--gray-500)]">
                Belum ditugaskan.
              </p>
            )}

            <div className="border-t border-[var(--gray-200)] pt-3 space-y-1 text-xs">
              <p className="font-medium text-[var(--gray-700)]">
                PIC Perusahaan
              </p>
              <p className="text-[var(--gray-900)]">
                {company?.pic_name || "—"}
              </p>
              <p className="text-[var(--gray-500)]">
                {company?.pic_email || "Email kosong"}
              </p>
            </div>
          </div>

          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-2.5">
            <h2 className="text-sm font-semibold text-[var(--gray-900)] mb-2">
              Aksi Sertifikat
            </h2>

            {canRemind && cert.status !== "DICABUT" && cert.status !== "DIPERPANJANG" && (
              <Button
                className="w-full justify-start"
                loading={actionBusy}
                onClick={() => sendManualReminder("EMAIL")}
              >
                <Mail className="h-4 w-4" />
                Kirim Reminder Email Sekarang
              </Button>
            )}

            {canRemind && cert.status !== "DICABUT" && cert.status !== "DIPERPANJANG" && (
              <Button
                className="w-full justify-start"
                loading={actionBusy}
                onClick={() => sendManualReminder("WHATSAPP")}
              >
                <MessageCircle className="h-4 w-4" />
                Kirim Reminder WhatsApp Sekarang
              </Button>
            )}

            {canWriteCert &&
              cert.status !== "DIPERPANJANG" &&
              cert.status !== "DICABUT" && (
                <Link
                  href={`/sertifikat/baru?renewFrom=${cert.id}`}
                  className="block"
                >
                  <Button variant="secondary" className="w-full justify-start">
                    <RefreshCw className="h-4 w-4" />
                    Terbitkan Perpanjangan
                  </Button>
                </Link>
              )}

            {(canRemind || canWriteCert) &&
              cert.status !== "DIPERPANJANG" &&
              cert.status !== "DICABUT" && (
                <Button
                  variant="secondary"
                  className="w-full justify-start"
                  onClick={() => {
                    setSnoozeUntil(cert.reminder_paused_until || "");
                    setSnoozeReason(cert.pause_reason || "");
                    setSnoozeOpen(true);
                  }}
                >
                  <BellOff className="h-4 w-4" />
                  {cert.reminder_paused_until
                    ? "Ubah Jeda Reminder"
                    : "Jeda Reminder (Snooze)"}
                </Button>
              )}

            {canWriteCert && cert.status !== "DICABUT" && (
              <Button
                variant="danger"
                className="w-full justify-start"
                onClick={() => setRevokeOpen(true)}
              >
                <Ban className="h-4 w-4" />
                Cabut Sertifikat
              </Button>
            )}

            {canDelete && (
              <Button
                variant="tertiary"
                className="w-full justify-start text-[#B42318]"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
                Hapus Lunak (Super Admin)
              </Button>
            )}
          </div>
        </aside>
      </div>

      {/* Modal Snooze */}
      <Modal
        open={snoozeOpen}
        onClose={() => setSnoozeOpen(false)}
        title="Jeda Pengiriman Reminder (Snooze)"
        subtitle="Isi tanggal batas jeda dan alasan wajib. Kosongkan tanggal untuk mengaktifkan reminder kembali."
        size="sm"
      >
        <form onSubmit={submitSnooze} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Jeda Sampai Tanggal
            </label>
            <input
              type="date"
              value={snoozeUntil}
              onChange={(e) => setSnoozeUntil(e.target.value)}
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Alasan Jeda {snoozeUntil && <span className="text-[var(--danger)]">*</span>}
            </label>
            <textarea
              rows={3}
              required={Boolean(snoozeUntil)}
              value={snoozeReason}
              onChange={(e) => setSnoozeReason(e.target.value)}
              placeholder="Contoh: Customer sudah mengonfirmasi jadwal inspeksi bulan depan."
              className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setSnoozeOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" loading={actionBusy}>
              <Clock className="h-4 w-4" />
              Simpan Jeda
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Cabut */}
      <Modal
        open={revokeOpen}
        onClose={() => setRevokeOpen(false)}
        title="Cabut Sertifikat"
        subtitle="Pencabutan bersifat permanen pada status sertifikat dan akan menghentikan seluruh reminder terjadwal."
        size="sm"
      >
        <form onSubmit={submitRevoke} className="space-y-4">
          <div className="flex items-start gap-2 rounded-md bg-[#FDE8E7] p-3 text-xs text-[#B42318]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Tindakan ini akan mengubah status menjadi <strong>Dicabut</strong> dan tercatat di Audit Log.
            </span>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Alasan Pencabutan <span className="text-[var(--danger)]">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="Tuliskan alasan resmi pencabutan sertifikat…"
              className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRevokeOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="danger" loading={actionBusy}>
              Konfirmasi Cabut
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Soft Delete Super Admin */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Hapus Lunak Sertifikat"
        subtitle="Data tidak dihapus permanen dan tetap tersimpan pada jejak audit."
        size="sm"
      >
        <form onSubmit={submitDelete} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Alasan Penghapusan <span className="text-[var(--danger)]">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Misal: Duplikasi entri saat migrasi awal."
              className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="danger" loading={actionBusy}>
              <CheckCircle2 className="h-4 w-4" />
              Hapus Lunak
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
