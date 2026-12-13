"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Download,
  FileCheck2,
  FileText,
  Inbox,
  Plus,
  ReceiptText,
  Upload,
  XCircle,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import {
  OrderStatusBadge,
  PoStatusBadge,
  SubmissionStatusBadge,
} from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDateId, formatDateTimeWib } from "@/lib/date-wib";
import { hasPermission } from "@/lib/rbac";
import { Order, OrderStatus, PoStatus, Submission } from "@/lib/types";

const ORDER_STATUSES: OrderStatus[] = [
  "DITERIMA",
  "PENJADWALAN",
  "PEMERIKSAAN",
  "PENERBITAN",
  "SELESAI",
  "DIBATALKAN",
];

const PO_STATUSES: { value: PoStatus; label: string }[] = [
  { value: "MENUNGGU_PO", label: "Menunggu PO" },
  { value: "PO_DIKIRIM", label: "PO Dikirim (Menunggu Verifikasi)" },
  { value: "PO_TERVERIFIKASI", label: "PO Terverifikasi" },
  { value: "PO_DITOLAK", label: "PO Ditolak" },
  { value: "TANPA_PO", label: "Tanpa PO" },
];

export default function OrderPage() {
  const { data, refresh, notifyToast } = useAppData();
  const [tab, setTab] = useState<"submissions" | "orders">("submissions");

  // Modal Tinjau Permintaan
  const [reviewSub, setReviewSub] = useState<Submission | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewPoNumber, setReviewPoNumber] = useState("");
  const [reviewWithoutPo, setReviewWithoutPo] = useState(false);
  const [busy, setBusy] = useState(false);

  // Modal Catat Permintaan Manual
  const [newSubOpen, setNewSubOpen] = useState(false);
  const [newSubForm, setNewSubForm] = useState({
    company_id: "",
    certificate_type_id: "",
    type: "BARU" as "BARU" | "PERPANJANGAN",
    renewal_of_certificate_id: "",
    object_description: "",
    location: "",
    preferred_date: "",
    po_number: "",
    po_date: "",
    auto_accept: true,
    po_verified: false,
    without_po: false,
  });

  // Modal Kelola PO
  const [poOrder, setPoOrder] = useState<Order | null>(null);
  const [poForm, setPoForm] = useState({
    po_status: "PO_TERVERIFIKASI" as PoStatus,
    po_number: "",
    po_date: "",
    po_amount: "",
    po_notes: "",
    advance_to_scheduling: true,
  });
  const [poFile, setPoFile] = useState<File | null>(null);

  // Modal Kelola Order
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
  const canWriteDoc = hasPermission(data.currentUser.role, "document:write");
  const canWriteCert = hasPermission(data.currentUser.role, "certificate:write");
  const surveyors = data.staff_profiles.filter(
    (s) => s.status === "aktif" && s.role === "surveyor"
  );

  function openNewSubModal() {
    setNewSubForm({
      company_id: data!.companies.find((c) => c.status === "aktif")?.id || "",
      certificate_type_id: data!.certificate_types[0]?.id || "",
      type: "BARU",
      renewal_of_certificate_id: "",
      object_description: "",
      location: "",
      preferred_date: "",
      po_number: "",
      po_date: "",
      auto_accept: true,
      po_verified: false,
      without_po: false,
    });
    setNewSubOpen(true);
  }

  async function submitNewSub(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newSubForm),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal mencatat permintaan.");
        return;
      }
      notifyToast(
        "success",
        json.order
          ? `Permintaan ${json.submission.number} & Order ${json.order.number} dicatat.`
          : `Permintaan ${json.submission.number} berhasil dicatat.`
      );
      setNewSubOpen(false);
      if (json.order) setTab("orders");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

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
          po_number: reviewPoNumber || undefined,
          without_po: reviewWithoutPo,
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
      setReviewPoNumber("");
      setReviewWithoutPo(false);
      if (status === "DITERIMA") setTab("orders");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  function openPoModal(ord: Order) {
    setPoOrder(ord);
    setPoFile(null);
    setPoForm({
      po_status:
        ord.po_status && ord.po_status !== "MENUNGGU_PO"
          ? ord.po_status
          : ord.po_number
          ? "PO_TERVERIFIKASI"
          : "PO_TERVERIFIKASI",
      po_number: ord.po_number ?? "",
      po_date: ord.po_date ?? "",
      po_amount: ord.po_amount ?? "",
      po_notes: ord.po_notes ?? "",
      advance_to_scheduling: ord.status === "DITERIMA",
    });
  }

  async function savePo(e: React.FormEvent) {
    e.preventDefault();
    if (!poOrder) return;
    setBusy(true);
    try {
      // 1. Jika ada berkas PO diunggah, kirim dulu ke /api/documents
      if (poFile && canWriteDoc) {
        const fd = new FormData();
        fd.append("file", poFile);
        fd.append("order_id", poOrder.id);
        fd.append("category", "PO");
        fd.append("visible_in_portal", "true");
        const upRes = await fetch("/api/documents", {
          method: "POST",
          body: fd,
        });
        const upJson = await upRes.json();
        if (!upRes.ok) {
          notifyToast("error", upJson.error || "Gagal mengunggah dokumen PO.");
          return;
        }
      }

      // 2. Simpan metadata & status verifikasi PO
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "po",
          id: poOrder.id,
          ...poForm,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan PO.");
        return;
      }
      notifyToast(
        "success",
        `PO untuk Order ${poOrder.number} diperbarui & disinkronkan ke Portal.`
      );
      setPoOrder(null);
      setPoFile(null);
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
      notifyToast(
        "success",
        `Order ${editOrder.number} diperbarui & disinkronkan ke Portal.`
      );
      setEditOrder(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const pendingSubs = data.submissions.filter((s) => s.status === "DIKIRIM");
  const pendingPoCount = data.orders.filter(
    (o) =>
      o.status !== "SELESAI" &&
      o.status !== "DIBATALKAN" &&
      (!o.po_status || o.po_status === "MENUNGGU_PO" || o.po_status === "PO_DIKIRIM")
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
            Alur Permintaan, PO &amp; Order Sertifikat
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Kelola pengajuan dari Portal Customer, verifikasi Purchase Order (PO),
            inspeksi hingga penerbitan sertifikat secara realtime.
          </p>
        </div>

        {(canReview || canWriteOrder) && (
          <Button onClick={openNewSubModal}>
            <Plus className="h-4 w-4" />
            Catat Permintaan / PO
          </Button>
        )}
      </div>

      {/* Ringkasan Jalur Alur */}
      <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-3.5 text-xs sm:grid-cols-5">
        {[
          { step: "1. Permintaan", desc: "Pengajuan Portal / Manual" },
          { step: "2. PO Customer", desc: "Nomor & Dokumen PO" },
          { step: "3. Pemeriksaan", desc: "Jadwal & Surveyor" },
          { step: "4. Penerbitan", desc: "Draft & Finalisasi" },
          { step: "5. Sertifikat", desc: "Terbit & Sinkron Portal" },
        ].map((item, idx) => (
          <div
            key={item.step}
            className="flex items-center gap-2 rounded-md bg-[var(--gray-50)] px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#0B4A9E] truncate">{item.step}</p>
              <p className="text-[11px] text-[var(--gray-500)] truncate">
                {item.desc}
              </p>
            </div>
            {idx < 4 && (
              <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--gray-400)] sm:block" />
            )}
          </div>
        ))}
      </div>

      {/* Tab */}
      <div className="flex border-b border-[var(--gray-200)] gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab("submissions")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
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
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer ${
            tab === "orders"
              ? "border-[var(--primary)] text-[var(--primary)]"
              : "border-transparent text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          Order &amp; PO ({data.orders.length})
          {pendingPoCount > 0 && (
            <span className="rounded-full bg-[#E3EEFB] px-2 py-0.5 text-xs font-semibold text-[#0B4A9E]">
              {pendingPoCount} PO
            </span>
          )}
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
            const subDocs = data.certificate_documents.filter(
              (d) => d.submission_id === sub.id
            );
            const linkedOrder = data.orders.find(
              (o) => o.submission_id === sub.id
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
                      {sub.po_number && (
                        <span className="inline-flex items-center gap-1 rounded bg-[#E3EEFB] px-2 py-0.5 font-mono text-xs font-medium text-[#0B4A9E]">
                          <ReceiptText className="h-3 w-3" />
                          PO: {sub.po_number}
                        </span>
                      )}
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
                    {subDocs.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {subDocs.map((doc) => (
                          <a
                            key={doc.id}
                            href={`/api/documents/${doc.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-[var(--gray-200)] bg-[var(--gray-50)] px-2 py-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
                          >
                            <Download className="h-3 w-3" />
                            {doc.category === "PO" ? "[PO] " : ""}
                            {doc.file_name}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {linkedOrder && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setTab("orders")}
                      >
                        Lihat Order {linkedOrder.number}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {canReview &&
                      (sub.status === "DIKIRIM" || sub.status === "DITINJAU") && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setReviewSub(sub);
                            setReviewNote(sub.review_note || "");
                            setReviewPoNumber(sub.po_number || "");
                            setReviewWithoutPo(false);
                          }}
                        >
                          Tinjau Pengajuan
                        </Button>
                      )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order & PO Layanan */}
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
            const orderDocs = data.certificate_documents.filter(
              (d) =>
                d.order_id === ord.id ||
                (sub && d.submission_id === sub.id)
            );
            const poVerified =
              ord.po_status === "PO_TERVERIFIKASI" ||
              ord.po_status === "TANPA_PO";
            const issuedCert = ord.resulting_certificate_id
              ? data.certificates.find(
                  (c) => c.id === ord.resulting_certificate_id
                )
              : null;

            const stepStates = [
              { label: "Permintaan", done: true },
              { label: "PO", done: poVerified },
              {
                label: "Inspeksi",
                done:
                  ord.status === "PEMERIKSAAN" ||
                  ord.status === "PENERBITAN" ||
                  ord.status === "SELESAI",
              },
              {
                label: "Penerbitan",
                done: ord.status === "PENERBITAN" || ord.status === "SELESAI",
              },
              {
                label: "Sertifikat",
                done:
                  ord.status === "SELESAI" &&
                  Boolean(ord.resulting_certificate_id),
              },
            ];

            return (
              <div
                key={ord.id}
                className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-[var(--gray-900)]">
                        {ord.number}
                      </span>
                      <OrderStatusBadge status={ord.status} />
                      <PoStatusBadge status={ord.po_status} />
                      {sub && (
                        <span className="font-mono text-xs text-[var(--gray-500)]">
                          ← {sub.number}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-[var(--gray-900)]">
                      {co?.name} · {cType?.name}
                    </p>
                    <p className="text-xs text-[var(--gray-500)] tabular-nums">
                      Surveyor: {surv?.full_name || "Belum ditugaskan"} · Jadwal
                      inspeksi: {formatDateId(ord.scheduled_at)}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--gray-700)]">
                      <span className="inline-flex items-center gap-1">
                        <ReceiptText className="h-3.5 w-3.5 text-[#0B4A9E]" />
                        No. PO:{" "}
                        <strong className="font-mono">
                          {ord.po_number || "Belum ada"}
                        </strong>
                      </span>
                      {ord.po_date && (
                        <span className="tabular-nums">
                          Tgl PO: {formatDateId(ord.po_date)}
                        </span>
                      )}
                      {ord.po_amount && (
                        <span className="tabular-nums">
                          Nilai: {ord.po_amount}
                        </span>
                      )}
                    </div>
                    {orderDocs.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {orderDocs.map((doc) => (
                          <a
                            key={doc.id}
                            href={`/api/documents/${doc.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-[var(--gray-200)] bg-[var(--gray-50)] px-2 py-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
                          >
                            <FileText className="h-3 w-3" />
                            {doc.category === "PO" ? "[PO] " : ""}
                            {doc.file_name}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canWriteOrder && ord.status !== "DIBATALKAN" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openPoModal(ord)}
                      >
                        <ReceiptText className="h-3.5 w-3.5" />
                        Kelola PO
                      </Button>
                    )}

                    {issuedCert ? (
                      <Link href={`/sertifikat/${issuedCert.id}`}>
                        <Button size="sm" variant="secondary">
                          <FileCheck2 className="h-3.5 w-3.5 text-[#0F7B3F]" />
                          {issuedCert.certificate_number}
                        </Button>
                      </Link>
                    ) : (
                      ord.status !== "SELESAI" &&
                      ord.status !== "DIBATALKAN" &&
                      canWriteCert && (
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
                      )
                    )}

                    {canWriteOrder && (
                      <Button size="sm" onClick={() => openOrderModal(ord)}>
                        Kelola Order
                      </Button>
                    )}
                  </div>
                </div>

                {/* Progress Stepper 5 Tahap */}
                <div className="grid grid-cols-5 gap-1.5 rounded-md bg-[var(--gray-50)] p-2 text-[11px]">
                  {stepStates.map((st, idx) => (
                    <div
                      key={st.label}
                      className={`flex items-center justify-center gap-1 rounded px-2 py-1 font-medium ${
                        st.done
                          ? "bg-[#E7F6EC] text-[#0F7B3F]"
                          : "bg-white text-[var(--gray-500)]"
                      }`}
                    >
                      <span>{idx + 1}.</span>
                      <span className="truncate">{st.label}</span>
                    </div>
                  ))}
                </div>

                {hist.length > 0 && (
                  <div className="border-t border-[var(--gray-100)] pt-3 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--gray-500)]">
                      Riwayat Progres (Sinkron ke Portal Customer)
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

      {/* Modal Catat Permintaan / PO Manual */}
      <Modal
        open={newSubOpen}
        onClose={() => setNewSubOpen(false)}
        title="Catat Permintaan & PO Layanan"
        subtitle="Gunakan untuk mencatat permintaan dari customer (email/WA/lisan) agar langsung terhubung dengan jalur PO, Order, dan Portal Customer."
        size="md"
      >
        <form onSubmit={submitNewSub} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Perusahaan <span className="text-[var(--danger)]">*</span>
              </label>
              <select
                required
                value={newSubForm.company_id}
                onChange={(e) =>
                  setNewSubForm({ ...newSubForm, company_id: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                {data.companies
                  .filter((c) => c.status === "aktif")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Jenis Sertifikasi <span className="text-[var(--danger)]">*</span>
              </label>
              <select
                required
                value={newSubForm.certificate_type_id}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    certificate_type_id: e.target.value,
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                {data.certificate_types
                  .filter((t) => t.is_active)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} — {t.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Jenis Permintaan
              </label>
              <select
                value={newSubForm.type}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    type: e.target.value as "BARU" | "PERPANJANGAN",
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                <option value="BARU">Sertifikasi Baru</option>
                <option value="PERPANJANGAN">Perpanjangan Sertifikat</option>
              </select>
            </div>

            {newSubForm.type === "PERPANJANGAN" && (
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Sertifikat yang Diperpanjang
                </label>
                <select
                  value={newSubForm.renewal_of_certificate_id}
                  onChange={(e) =>
                    setNewSubForm({
                      ...newSubForm,
                      renewal_of_certificate_id: e.target.value,
                    })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                >
                  <option value="">-- Pilih Sertifikat --</option>
                  {data.certificates
                    .filter((c) => c.company_id === newSubForm.company_id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.certificate_number}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Objek / Instalasi / Alat
              </label>
              <input
                type="text"
                value={newSubForm.object_description}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    object_description: e.target.value,
                  })
                }
                placeholder="Misal: Boiler Pabrik Unit 2"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Nomor PO (Opsional)
              </label>
              <input
                type="text"
                value={newSubForm.po_number}
                onChange={(e) =>
                  setNewSubForm({ ...newSubForm, po_number: e.target.value })
                }
                placeholder="Misal: PO-2026-088"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Tanggal PO (Opsional)
              </label>
              <input
                type="date"
                value={newSubForm.po_date}
                onChange={(e) =>
                  setNewSubForm({ ...newSubForm, po_date: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-[var(--gray-200)] bg-[var(--gray-50)] p-3 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={newSubForm.auto_accept}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    auto_accept: e.target.checked,
                  })
                }
              />
              <span>Langsung terima permintaan &amp; buat Order Layanan</span>
            </label>
            {newSubForm.auto_accept && newSubForm.po_number && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newSubForm.po_verified}
                  onChange={(e) =>
                    setNewSubForm({
                      ...newSubForm,
                      po_verified: e.target.checked,
                    })
                  }
                />
                <span>Tandai PO sudah terverifikasi (siap Penjadwalan)</span>
              </label>
            )}
            {newSubForm.auto_accept && !newSubForm.po_number && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newSubForm.without_po}
                  onChange={(e) =>
                    setNewSubForm({
                      ...newSubForm,
                      without_po: e.target.checked,
                    })
                  }
                />
                <span>Proses tanpa PO (langsung siap Penjadwalan)</span>
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setNewSubOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" loading={busy}>
              Simpan Permintaan
            </Button>
          </div>
        </form>
      </Modal>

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
                Nomor PO (jika sudah tersedia saat pengajuan)
              </label>
              <input
                type="text"
                value={reviewPoNumber}
                onChange={(e) => setReviewPoNumber(e.target.value)}
                placeholder="Kosongkan jika customer akan kirim PO setelah diterima"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm font-mono"
              />
            </div>
            {!reviewPoNumber && (
              <label className="flex items-center gap-2 text-xs text-[var(--gray-700)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={reviewWithoutPo}
                  onChange={(e) => setReviewWithoutPo(e.target.checked)}
                />
                <span>Layanan diproses tanpa PO (tidak menunggu unggah PO)</span>
              </label>
            )}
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
                <CheckCircle2 className="h-3.5 w-3.5" /> Terima &amp; Buat Order
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Kelola & Verifikasi PO */}
      <Modal
        open={Boolean(poOrder)}
        onClose={() => setPoOrder(null)}
        title={`Kelola PO · ${poOrder?.number || ""}`}
        subtitle="Catat nomor PO, unggah dokumen PO (tampil di Portal Customer), dan verifikasi agar order siap dijadwalkan."
        size="sm"
      >
        {poOrder && (
          <form onSubmit={savePo} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Status PO
              </label>
              <select
                value={poForm.po_status}
                onChange={(e) =>
                  setPoForm({
                    ...poForm,
                    po_status: e.target.value as PoStatus,
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                {PO_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Nomor PO{" "}
                  {poForm.po_status === "PO_TERVERIFIKASI" && (
                    <span className="text-[var(--danger)]">*</span>
                  )}
                </label>
                <input
                  type="text"
                  required={poForm.po_status === "PO_TERVERIFIKASI"}
                  value={poForm.po_number}
                  onChange={(e) =>
                    setPoForm({ ...poForm, po_number: e.target.value })
                  }
                  placeholder="PO-2026-..."
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Tanggal PO
                </label>
                <input
                  type="date"
                  value={poForm.po_date}
                  onChange={(e) =>
                    setPoForm({ ...poForm, po_date: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Nilai / Referensi Kontrak (Opsional)
              </label>
              <input
                type="text"
                value={poForm.po_amount}
                onChange={(e) =>
                  setPoForm({ ...poForm, po_amount: e.target.value })
                }
                placeholder="Misal: Rp 15.000.000"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>

            {canWriteDoc && (
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Unggah Dokumen PO (PDF / JPG / PNG)
                </label>
                <label className="mt-1 flex items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--gray-300)] bg-[var(--gray-50)] px-3 py-2.5 text-xs text-[var(--gray-700)] cursor-pointer hover:border-[var(--primary)]">
                  <Upload className="h-4 w-4 text-[var(--primary)]" />
                  <span className="truncate">
                    {poFile ? poFile.name : "Pilih berkas PO untuk diunggah…"}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => setPoFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Catatan PO (Tampil di Portal Customer)
              </label>
              <textarea
                rows={2}
                value={poForm.po_notes}
                onChange={(e) =>
                  setPoForm({ ...poForm, po_notes: e.target.value })
                }
                placeholder="Catatan verifikasi atau alasan jika ditolak…"
                className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-2.5 text-sm"
              />
            </div>

            {poOrder.status === "DITERIMA" &&
              (poForm.po_status === "PO_TERVERIFIKASI" ||
                poForm.po_status === "TANPA_PO") && (
                <label className="flex items-center gap-2 text-xs text-[var(--gray-700)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={poForm.advance_to_scheduling}
                    onChange={(e) =>
                      setPoForm({
                        ...poForm,
                        advance_to_scheduling: e.target.checked,
                      })
                    }
                  />
                  <span>Otomatis lanjutkan Order ke tahap Penjadwalan</span>
                </label>
              )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPoOrder(null)}
              >
                Batal
              </Button>
              <Button type="submit" loading={busy}>
                Simpan PO
              </Button>
            </div>
          </form>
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
                  Sertifikat Hasil{" "}
                  <span className="text-[var(--danger)]">*</span>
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
