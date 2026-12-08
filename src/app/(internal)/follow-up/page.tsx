"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, MessageSquarePlus, Plus } from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import {
  CertStatusBadge,
  FOLLOWUP_LABELS,
  FollowupStageBadge,
} from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  diffDays,
  formatDateId,
  formatDateTimeWib,
  todayWibStr,
} from "@/lib/date-wib";
import { hasPermission } from "@/lib/rbac";
import { FollowupStage } from "@/lib/types";

const STAGES: FollowupStage[] = [
  "BELUM_DIHUBUNGI",
  "SUDAH_DIHUBUNGI",
  "MENUNGGU_DOKUMEN",
  "PENAWARAN",
  "SETUJU",
  "DIJADWALKAN",
  "SELESAI",
  "BATAL",
];

export default function FollowupPage() {
  const { data, refresh, notifyToast } = useAppData();
  const [stageFilter, setStageFilter] = useState<"all" | FollowupStage>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    certificate_id: "",
    stage: "SUDAH_DIHUBUNGI" as FollowupStage,
    next_action_at: "",
    note: "",
  });

  const today = todayWibStr();

  // Gabungkan sertifikat yang mendekati jatuh tempo / kedaluwarsa dengan status follow-up aktifnya
  const items = useMemo(() => {
    if (!data) return [];
    const targetCerts = data.certificates.filter(
      (c) =>
        c.status === "AKAN_JATUH_TEMPO" ||
        c.status === "KEDALUWARSA" ||
        c.status === "DALAM_PERPANJANGAN"
    );

    return targetCerts
      .map((cert) => {
        const fu = data.followups.find(
          (f) =>
            f.certificate_id === cert.id &&
            f.stage !== "SELESAI" &&
            f.stage !== "BATAL"
        );
        const stage: FollowupStage = fu?.stage ?? "BELUM_DIHUBUNGI";
        const logs = fu
          ? data.followup_logs.filter((l) => l.followup_id === fu.id)
          : [];
        return { cert, fu, stage, logs };
      })
      .filter((item) =>
        stageFilter === "all" ? true : item.stage === stageFilter
      )
      .sort((a, b) => a.cert.valid_until.localeCompare(b.cert.valid_until));
  }, [data, stageFilter]);

  if (!data) return null;
  const canEdit = hasPermission(data.currentUser.role, "followup:write");

  function openUpdateModal(certId: string, currentStage: FollowupStage) {
    setForm({
      certificate_id: certId,
      stage: currentStage === "BELUM_DIHUBUNGI" ? "SUDAH_DIHUBUNGI" : currentStage,
      next_action_at: "",
      note: "",
    });
    setModalOpen(true);
  }

  async function submitUpdate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/followups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert",
          certificate_id: form.certificate_id,
          stage: form.stage,
          next_action_at: form.next_action_at
            ? `${form.next_action_at}T09:00:00+07:00`
            : null,
          note: form.note,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal memperbarui follow-up.");
        return;
      }
      notifyToast("success", "Status follow-up diperbarui.");
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
            Papan Follow-up Perpanjangan
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Pipeline tindak lanjut sertifikat akan jatuh tempo & kedaluwarsa. Tahap{" "}
            <strong>Setuju / Dijadwalkan</strong> otomatis mengubah status menjadi{" "}
            <em>Dalam Perpanjangan</em>.
          </p>
        </div>
      </div>

      {/* Ringkasan tahapan */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setStageFilter("all")}
          className={`rounded-full px-3 py-1.5 text-xs font-medium border cursor-pointer ${
            stageFilter === "all"
              ? "border-[var(--primary)] bg-[var(--brand-blue-50)] text-[var(--primary)]"
              : "border-[var(--gray-200)] bg-white text-[var(--gray-700)]"
          }`}
        >
          Semua ({items.length})
        </button>
        {STAGES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStageFilter(st)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium border cursor-pointer ${
              stageFilter === st
                ? "border-[var(--primary)] bg-[var(--brand-blue-50)] text-[var(--primary)]"
                : "border-[var(--gray-200)] bg-white text-[var(--gray-700)]"
            }`}
          >
            {FOLLOWUP_LABELS[st]}
          </button>
        ))}
      </div>

      {/* Daftar Pipeline */}
      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-10 text-center text-sm text-[var(--gray-500)]">
            Tidak ada sertifikat pada tahap ini.
          </div>
        ) : (
          items.map(({ cert, fu, stage, logs }) => {
            const co = data.companies.find((c) => c.id === cert.company_id);
            const cType = data.certificate_types.find(
              (t) => t.id === cert.certificate_type_id
            );
            const owner = data.staff_profiles.find(
              (s) => s.id === (fu?.owner_id || cert.account_officer_id)
            );
            const daysLeft = diffDays(cert.valid_until, today);

            return (
              <div
                key={cert.id}
                className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/sertifikat/${cert.id}`}
                        className="text-base font-semibold text-[var(--primary)] hover:underline tabular-nums"
                      >
                        {cert.certificate_number}
                      </Link>
                      <CertStatusBadge status={cert.status} />
                      <FollowupStageBadge stage={stage} />
                    </div>
                    <p className="text-sm font-medium text-[var(--gray-900)]">
                      {co?.name} ·{" "}
                      <span className="font-normal text-[var(--gray-600)]">
                        {cType?.name}
                      </span>
                    </p>
                    <p className="text-xs text-[var(--gray-500)] tabular-nums">
                      Jatuh tempo: {formatDateId(cert.valid_until)} (
                      {daysLeft < 0
                        ? `lewat ${Math.abs(daysLeft)} hari`
                        : `${daysLeft} hari lagi`}
                      ) · AO: {owner?.full_name || "—"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {fu?.next_action_at && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--gray-100)] px-2.5 py-1 text-xs text-[var(--gray-700)] tabular-nums">
                        <Calendar className="h-3.5 w-3.5" />
                        Tindak lanjut: {formatDateId(fu.next_action_at)}
                      </span>
                    )}
                    {canEdit && (
                      <Button
                        size="sm"
                        onClick={() => openUpdateModal(cert.id, stage)}
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        Update Tahap
                      </Button>
                    )}
                  </div>
                </div>

                {logs.length > 0 && (
                  <div className="mt-3 border-t border-[var(--gray-100)] pt-3 space-y-1.5">
                    {logs.slice(0, 2).map((l) => {
                      const author = data.staff_profiles.find(
                        (s) => s.id === l.created_by
                      );
                      return (
                        <p
                          key={l.id}
                          className="text-xs text-[var(--gray-700)]"
                        >
                          <span className="font-medium text-[var(--gray-900)]">
                            {author?.full_name.split(" ")[0] || "Staf"}:
                          </span>{" "}
                          {l.note}{" "}
                          <span className="text-[var(--gray-500)]">
                            ({formatDateTimeWib(l.created_at)})
                          </span>
                        </p>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Modal Update Tahap Follow-up */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Perbarui Tahap Follow-up"
        size="sm"
      >
        <form onSubmit={submitUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Tahap Pipeline
            </label>
            <select
              value={form.stage}
              onChange={(e) =>
                setForm({ ...form, stage: e.target.value as FollowupStage })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              {STAGES.map((st) => (
                <option key={st} value={st}>
                  {FOLLOWUP_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Tanggal Tindak Lanjut Berikutnya
            </label>
            <input
              type="date"
              value={form.next_action_at}
              onChange={(e) =>
                setForm({ ...form, next_action_at: e.target.value })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Catatan Kontak
            </label>
            <textarea
              rows={3}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Ringkasan hasil komunikasi dengan PIC perusahaan…"
              className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              <Plus className="h-4 w-4" />
              Simpan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
