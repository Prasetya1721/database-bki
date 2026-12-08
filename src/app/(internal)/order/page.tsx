"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Inbox,
  XCircle,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import {
  OrderStatusBadge,
  SubmissionStatusBadge,
} from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDateId, formatDateTimeWib } from "@/lib/date-wib";
import { hasPermission } from "@/lib/rbac";
import { Order, OrderStatus, Submission } from "@/lib/types";

const ORDER_STATUSES: OrderStatus[] = [
  "DITERIMA",
  "PENJADWALAN",
  "PEMERIKSAAN",
  "PENERBITAN",
  "SELESAI",
  "DIBATALKAN",
];

export default function OrderPage() {
  const { data, refresh, notifyToast } = useAppData();
  const [tab, setTab] = useState<"submissions" | "orders">("submissions");

  const [reviewSub, setReviewSub] = useState<Submission | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [busy, setBusy] = useState(false);

  const [editOrder, setEditOrder] = useState<Order | null>(null);
  const [orderForm, setOrderForm] = useState({
    status: "PENJADWALAN" as OrderStatus,
    assigned_surveyor_id: "",
    scheduled_at: "",
    resulting_certificate_id: "",
    note: "",
  });

  if (!data) return null;
  const canReview = hasPermission(data.currentUser.role, "submission:review");
  const canWriteOrder = hasPermission(data.currentUser.role, "order:write");
  const surveyors = data.staff_profiles.filter(
    (s) => s.status === "aktif" && s.role === "surveyor"
  );

  async function processSubmission(
    sub: Submission,
    status: "DITERIMA" | "PERLU_PERBAIKAN" | "DITOLAK"
  ) {
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "submission",
          id: sub.id,
          status,
          review_note: reviewNote,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal memproses pengajuan.");
        return;
      }
      notifyToast(
        "success",
        status === "DITERIMA"
          ? `Pengajuan diterima & Order ${json.order?.number || ""} dibuat.`
          : `Status pengajuan diubah menjadi ${status.replace(/_/g, " ")}.`
      );
      setReviewSub(null);
      setReviewNote("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  function openOrderModal(ord: Order) {
    setEditOrder(ord);
    setOrderForm({
      status: ord.status,
      assigned_surveyor_id: ord.assigned_surveyor_id ?? "",
      scheduled_at: ord.scheduled_at ? ord.scheduled_at.slice(0, 10) : "",
      resulting_certificate_id: ord.resulting_certificate_id ?? "",
      note: "",
    });
  }

  async function saveOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!editOrder) return;
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "order",
          id: editOrder.id,
          status: orderForm.status,
          assigned_surveyor_id: orderForm.assigned_surveyor_id || null,
          scheduled_at: orderForm.scheduled_at
            ? `${orderForm.scheduled_at}T09:00:00+07:00`
            : null,
          resulting_certificate_id:
            orderForm.resulting_certificate_id || null,
          note: orderForm.note,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal memperbarui order.");
        return;
      }
      notifyToast("success", `Order ${editOrder.number} diperbarui.`);
      setEditOrder(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const pendingSubs = data.submissions.filter((s) => s.status === "DIKIRIM");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
          Permintaan Masuk & Order Layanan
        </h1>
        <p className="mt-1 text-sm text-[var(--gray-500)]">
          Tinjau pengajuan dari Portal Customer dan kelola progres order inspeksi hingga penerbitan sertifikat.
        </p>
      </div>

      {/* Tab */}
      <div className="flex border-b border-[var(--gray-200)] gap-2">
        <button
          type="button"
          onClick={() => setTab("submissions")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium cursor-pointer ${
            tab === "submissions"
              ? "border-[var(--primary)] text-[var(--primary)]"
              : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          }`}
        >
          <Inbox className="h-4 w-4" />
          Permintaan Masuk ({data.submissions.length})
          {pendingSubs.length > 0 && (
            <span className="rounded-full bg-[#FFF4DB] px-2 py-0.5 text-xs font-semibold text-[#9A5B00]">
              {pendingSubs.length} baru
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("orders")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium cursor-pointer ${
            tab === "orders"
              ? "border-[var(--primary)] text-[var(--primary)]"
              : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          Order Layanan ({data.orders.length})
        </button>
      </div>

      {/* Permintaan Masuk */}
      {tab === "submissions" && (
        <div className="space-y-3">
          {data.submissions.map((sub) => {
            const co = data.companies.find((c) => c.id === sub.company_id);
            const cType = data.certificate_types.find(
              (t) => t.id === sub.certificate_type_id
            );
            return (
              <div
                key={sub.id}
                className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-[var(--gray-900)]">
                        {sub.number}
                      </span>
                      <SubmissionStatusBadge status={sub.status} />
                      <span className="rounded bg-[var(--gray-100)] px-2 py-0.5 text-xs font-medium text-[var(--gray-700)]">
                        {sub.type === "PERPANJANGAN"
                          ? "Perpanjangan"
                          : "Pengajuan Baru"}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-[var(--gray-900)]">
                      {co?.name} · {cType?.name}
                    </p>
                    <p className="text-xs text-[var(--gray-600)]">
                      Objek: {sub.object_description || "—"} · Lokasi:{" "}
                      {sub.location || "—"}
                    </p>
                    <p className="text-xs text-[var(--gray-500)] tabular-nums">
                      Dikirim oleh {sub.submitted_by_name || "PIC"} pada{" "}
                      {formatDateTimeWib(sub.submitted_at)} · Target tanggal:{" "}
                      {formatDateId(sub.preferred_date)}
                    </p>
                    {sub.review_note && (
                      <p className="text-xs text-[var(--primary)]">
                        Catatan tinjauan: {sub.review_note}
                      </p>
                    )}
                  </div>

                  {canReview &&
                    (sub.status === "DIKIRIM" || sub.status === "DITINJAU") && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setReviewSub(sub);
                          setReviewNote(sub.review_note || "");
                        }}
                      >
                        Tinjau Pengajuan
                      </Button>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order Layanan */}
      {tab === "orders" && (
        <div className="space-y-4">
          {data.orders.map((ord) => {
            const co = data.companies.find((c) => c.id === ord.company_id);
            const cType = data.certificate_types.find(
              (t) => t.id === ord.certificate_type_id
            );
            const surv = data.staff_profiles.find(
              (s) => s.id === ord.assigned_surveyor_id
            );
            const sub = data.submissions.find(
              (s) => s.id === ord.submission_id
            );
            const hist = data.order_status_history.filter(
              (h) => h.order_id === ord.id
            );

            return (
              <div
                key={ord.id}
                className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-[var(--gray-900)]">
                        {ord.number}
                      </span>
                      <OrderStatusBadge status={ord.status} />
                    </div>
                    <p className="text-sm font-medium text-[var(--gray-900)]">
                      {co?.name} · {cType?.name}
                    </p>
                    <p className="text-xs text-[var(--gray-500)] tabular-nums">
                      Surveyor: {surv?.full_name || "Belum ditugaskan"} · Jadwal
                      inspeksi: {formatDateId(ord.scheduled_at)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {ord.status !== "SELESAI" &&
                      hasPermission(
                        data.currentUser.role,
                        "certificate:write"
                      ) && (
                        <Link
                          href={`/sertifikat/baru?companyId=${ord.company_id}&orderId=${ord.id}${
                            sub?.renewal_of_certificate_id
                              ? `&renewFrom=${sub.renewal_of_certificate_id}`
                              : ""
                          }`}
                        >
                          <Button size="sm" variant="secondary">
                            Terbitkan Sertifikat
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      )}
                    {canWriteOrder && (
                      <Button size="sm" onClick={() => openOrderModal(ord)}>
                        Kelola Order
                      </Button>
                    )}
                  </div>
                </div>

                {hist.length > 0 && (
                  <div className="border-t border-[var(--gray-100)] pt-3 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--gray-500)]">
                      Riwayat Progres (Sinkron ke Portal)
                    </p>
                    {hist.map((h) => (
                      <p
                        key={h.id}
                        className="text-xs text-[var(--gray-700)] tabular-nums"
                      >
                        <span className="font-medium text-[var(--gray-900)]">
                          {h.to_status}
                        </span>{" "}
                        · {formatDateTimeWib(h.changed_at)}
                        {h.note ? ` — ${h.note}` : ""}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tinjau Submission */}
      <Modal
        open={Boolean(reviewSub)}
        onClose={() => setReviewSub(null)}
        title={`Tinjau Pengajuan ${reviewSub?.number || ""}`}
        size="sm"
      >
        {reviewSub && (
          <div className="space-y-4">
            <div className="rounded-md bg-[var(--gray-50)] p-3 text-xs space-y-1">
              <p>
                <strong>Objek:</strong> {reviewSub.object_description || "—"}
              </p>
              <p>
                <strong>Kontak Lapangan:</strong>{" "}
                {reviewSub.field_contact_name} ({reviewSub.field_contact_phone})
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Catatan untuk Customer
              </label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Catatan kelengkapan dokumen atau jadwal…"
                className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-3 text-sm"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="danger"
                size="sm"
                loading={busy}
                onClick={() => processSubmission(reviewSub, "DITOLAK")}
              >
                <XCircle className="h-3.5 w-3.5" /> Tolak
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => processSubmission(reviewSub, "PERLU_PERBAIKAN")}
              >
                Minta Perbaikan
              </Button>
              <Button
                size="sm"
                loading={busy}
                onClick={() => processSubmission(reviewSub, "DITERIMA")}
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Terima & Buat Order
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Kelola Order */}
      <Modal
        open={Boolean(editOrder)}
        onClose={() => setEditOrder(null)}
        title={`Kelola Order ${editOrder?.number || ""}`}
        size="sm"
      >
        {editOrder && (
          <form onSubmit={saveOrder} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Status Order
              </label>
              <select
                value={orderForm.status}
                onChange={(e) =>
                  setOrderForm({
                    ...orderForm,
                    status: e.target.value as OrderStatus,
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                {ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Surveyor / Inspektur
              </label>
              <select
                value={orderForm.assigned_surveyor_id}
                onChange={(e) =>
                  setOrderForm({
                    ...orderForm,
                    assigned_surveyor_id: e.target.value,
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                <option value="">-- Pilih Surveyor --</option>
                {surveyors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Tanggal Jadwal Pemeriksaan
              </label>
              <input
                type="date"
                value={orderForm.scheduled_at}
                onChange={(e) =>
                  setOrderForm({ ...orderForm, scheduled_at: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>

            {orderForm.status === "SELESAI" && (
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Sertifikat Hasil <span className="text-[var(--danger)]">*</span>
                </label>
                <select
                  required
                  value={orderForm.resulting_certificate_id}
                  onChange={(e) =>
                    setOrderForm({
                      ...orderForm,
                      resulting_certificate_id: e.target.value,
                    })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                >
                  <option value="">-- Pilih Sertifikat Terbit --</option>
                  {data.certificates
                    .filter((c) => c.company_id === editOrder.company_id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.certificate_number}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Catatan Progres (Tampil di Portal)
              </label>
              <input
                type="text"
                value={orderForm.note}
                onChange={(e) =>
                  setOrderForm({ ...orderForm, note: e.target.value })
                }
                placeholder="Contoh: Tim surveyor dijadwalkan tiba pukul 09.00 WIB"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditOrder(null)}
              >
                Batal
              </Button>
              <Button type="submit" loading={busy}>
                Simpan Perubahan
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
