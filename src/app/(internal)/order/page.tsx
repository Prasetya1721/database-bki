"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  History,
  LayoutGrid,
  Plus,
  ReceiptText,
  Search,
  Table2,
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
import {
  Order,
  OrderStatus,
  PoStatus,
  Submission,
  SubmissionStatus,
} from "@/lib/types";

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

type ActiveTab = "submissions" | "po" | "orders";

function OrderPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const newParam = searchParams.get("new");
  const preCompanyId = searchParams.get("companyId");

  const { data, refresh, notifyToast } = useAppData();

  const [tab, setTab] = useState<ActiveTab>(
    tabParam === "po"
      ? "po"
      : tabParam === "orders"
      ? "orders"
      : "submissions"
  );
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [handledNewParam, setHandledNewParam] = useState(false);

  // Filter per tabel
  const [subSearch, setSubSearch] = useState("");
  const [subStatusFilter, setSubStatusFilter] = useState<
    "all" | SubmissionStatus
  >("all");

  const [poSearch, setPoSearch] = useState("");
  const [poStatusFilter, setPoStatusFilter] = useState<"all" | PoStatus>("all");

  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    "all" | OrderStatus
  >("all");

  // Modal Tinjau Permintaan
  const [reviewSub, setReviewSub] = useState<Submission | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [busy, setBusy] = useState(false);

  // Modal Catat Permintaan Layanan (khusus form Permintaan, terpisah dari form PO)
  const [newSubOpen, setNewSubOpen] = useState(false);
  const [newSubForm, setNewSubForm] = useState({
    company_id: "",
    certificate_type_id: "",
    type: "BARU" as "BARU" | "PERPANJANGAN",
    renewal_of_certificate_id: "",
    object_description: "",
    location: "",
    preferred_date: "",
    field_contact_name: "",
    field_contact_phone: "",
    auto_accept: true,
  });

  // Modal Input & Verifikasi PO Customer (khusus form PO)
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poLockedOrder, setPoLockedOrder] = useState(false);
  const [poForm, setPoForm] = useState({
    order_id: "",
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

  // Modal Riwayat Progres Order
  const [historyOrder, setHistoryOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (tabParam === "po") setTab("po");
    else if (tabParam === "orders") setTab("orders");
    else if (tabParam === "submissions") setTab("submissions");
  }, [tabParam]);

  useEffect(() => {
    if (!data || newParam !== "1" || handledNewParam) return;
    if (
      !hasPermission(data.currentUser.role, "submission:review") &&
      !hasPermission(data.currentUser.role, "order:write")
    ) {
      return;
    }
    setHandledNewParam(true);
    if (tabParam === "po") {
      const candidate =
        data.orders.find(
          (o) =>
            o.status !== "SELESAI" &&
            o.status !== "DIBATALKAN" &&
            (!o.po_status ||
              o.po_status === "MENUNGGU_PO" ||
              o.po_status === "PO_DIKIRIM" ||
              o.po_status === "PO_DITOLAK")
        ) ??
        data.orders.find(
          (o) => o.status !== "SELESAI" && o.status !== "DIBATALKAN"
        ) ??
        data.orders[0];
      if (candidate) {
        setPoLockedOrder(false);
        setPoFile(null);
        setPoForm({
          order_id: candidate.id,
          po_status:
            candidate.po_status && candidate.po_status !== "MENUNGGU_PO"
              ? candidate.po_status
              : "PO_TERVERIFIKASI",
          po_number: candidate.po_number ?? "",
          po_date: candidate.po_date ?? "",
          po_amount: candidate.po_amount ?? "",
          po_notes: candidate.po_notes ?? "",
          advance_to_scheduling: candidate.status === "DITERIMA",
        });
        setPoModalOpen(true);
      }
      return;
    }

    const defaultCo =
      data.companies.find((c) => c.id === preCompanyId) ??
      data.companies.find((c) => c.status === "aktif");
    setNewSubForm({
      company_id: defaultCo?.id || "",
      certificate_type_id:
        data.certificate_types.find((t) => t.is_active)?.id ||
        data.certificate_types[0]?.id ||
        "",
      type: "BARU",
      renewal_of_certificate_id: "",
      object_description: "",
      location: defaultCo?.city || "",
      preferred_date: "",
      field_contact_name: defaultCo?.pic_name || "",
      field_contact_phone: defaultCo?.pic_whatsapp || "",
      auto_accept: true,
    });
    setNewSubOpen(true);
  }, [data, newParam, tabParam, preCompanyId, handledNewParam]);

  const filteredSubmissions = useMemo(() => {
    if (!data) return [];
    const q = subSearch.trim().toLowerCase();
    return data.submissions.filter((sub) => {
      if (subStatusFilter !== "all" && sub.status !== subStatusFilter) {
        return false;
      }
      if (q) {
        const co = data.companies.find((c) => c.id === sub.company_id);
        const cType = data.certificate_types.find(
          (t) => t.id === sub.certificate_type_id
        );
        const hay = `${sub.number} ${co?.name ?? ""} ${cType?.name ?? ""} ${
          sub.object_description ?? ""
        } ${sub.po_number ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, subSearch, subStatusFilter]);

  const filteredPoOrders = useMemo(() => {
    if (!data) return [];
    const q = poSearch.trim().toLowerCase();
    return data.orders.filter((ord) => {
      const effectivePo: PoStatus = ord.po_status ?? "MENUNGGU_PO";
      if (poStatusFilter !== "all" && effectivePo !== poStatusFilter) {
        return false;
      }
      if (q) {
        const co = data.companies.find((c) => c.id === ord.company_id);
        const cType = data.certificate_types.find(
          (t) => t.id === ord.certificate_type_id
        );
        const hay = `${ord.number} ${ord.po_number ?? ""} ${co?.name ?? ""} ${
          cType?.name ?? ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, poSearch, poStatusFilter]);

  const filteredOrders = useMemo(() => {
    if (!data) return [];
    const q = orderSearch.trim().toLowerCase();
    return data.orders.filter((ord) => {
      if (orderStatusFilter !== "all" && ord.status !== orderStatusFilter) {
        return false;
      }
      if (q) {
        const co = data.companies.find((c) => c.id === ord.company_id);
        const cType = data.certificate_types.find(
          (t) => t.id === ord.certificate_type_id
        );
        const hay = `${ord.number} ${ord.po_number ?? ""} ${co?.name ?? ""} ${
          cType?.name ?? ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, orderSearch, orderStatusFilter]);

  if (!data) return null;
  const canReview = hasPermission(data.currentUser.role, "submission:review");
  const canWriteOrder = hasPermission(data.currentUser.role, "order:write");
  const canWriteDoc = hasPermission(data.currentUser.role, "document:write");
  const canWriteCert = hasPermission(data.currentUser.role, "certificate:write");
  const surveyors = data.staff_profiles.filter(
    (s) => s.status === "aktif" && s.role === "surveyor"
  );

  function openNewSubModal() {
    const defaultCo = data!.companies.find((c) => c.status === "aktif");
    setNewSubForm({
      company_id: defaultCo?.id || "",
      certificate_type_id:
        data!.certificate_types.find((t) => t.is_active)?.id ||
        data!.certificate_types[0]?.id ||
        "",
      type: "BARU",
      renewal_of_certificate_id: "",
      object_description: "",
      location: defaultCo?.city || "",
      preferred_date: "",
      field_contact_name: defaultCo?.pic_name || "",
      field_contact_phone: defaultCo?.pic_whatsapp || "",
      auto_accept: true,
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
          ? `Permintaan ${json.submission.number} diterima · Order ${json.order.number} siap diinputkan PO.`
          : `Permintaan ${json.submission.number} berhasil dicatat.`
      );
      setNewSubOpen(false);
      if (json.order) {
        setTab("po");
        router.push("/order?tab=po");
      }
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
          ? `Permintaan diterima · Order ${json.order?.number || ""} siap untuk tahap PO Customer.`
          : `Status permintaan diubah menjadi ${status.replace(/_/g, " ")}.`
      );
      setReviewSub(null);
      setReviewNote("");
      if (status === "DITERIMA") {
        setTab("po");
        router.push("/order?tab=po");
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  function applyPoOrderSelection(ord: Order) {
    setPoForm({
      order_id: ord.id,
      po_status:
        ord.po_status && ord.po_status !== "MENUNGGU_PO"
          ? ord.po_status
          : "PO_TERVERIFIKASI",
      po_number: ord.po_number ?? "",
      po_date: ord.po_date ?? "",
      po_amount: ord.po_amount ?? "",
      po_notes: ord.po_notes ?? "",
      advance_to_scheduling: ord.status === "DITERIMA",
    });
  }

  function openPoModal(ord: Order) {
    setPoLockedOrder(true);
    setPoFile(null);
    applyPoOrderSelection(ord);
    setPoModalOpen(true);
  }

  function openNewPoModal() {
    const candidate =
      data!.orders.find(
        (o) =>
          o.status !== "SELESAI" &&
          o.status !== "DIBATALKAN" &&
          (!o.po_status ||
            o.po_status === "MENUNGGU_PO" ||
            o.po_status === "PO_DIKIRIM" ||
            o.po_status === "PO_DITOLAK")
      ) ??
      data!.orders.find(
        (o) => o.status !== "SELESAI" && o.status !== "DIBATALKAN"
      ) ??
      data!.orders[0];

    setPoLockedOrder(false);
    setPoFile(null);
    if (candidate) {
      applyPoOrderSelection(candidate);
    } else {
      setPoForm({
        order_id: "",
        po_status: "PO_TERVERIFIKASI",
        po_number: "",
        po_date: "",
        po_amount: "",
        po_notes: "",
        advance_to_scheduling: true,
      });
    }
    setPoModalOpen(true);
  }

  async function savePo(e: React.FormEvent) {
    e.preventDefault();
    const targetOrder = data?.orders.find((o) => o.id === poForm.order_id);
    if (!targetOrder) {
      notifyToast("error", "Pilih Order terkait terlebih dahulu.");
      return;
    }
    setBusy(true);
    try {
      if (poFile && canWriteDoc) {
        const fd = new FormData();
        fd.append("file", poFile);
        fd.append("order_id", targetOrder.id);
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

      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "po",
          id: targetOrder.id,
          po_status: poForm.po_status,
          po_number: poForm.po_number,
          po_date: poForm.po_date,
          po_amount: poForm.po_amount,
          po_notes: poForm.po_notes,
          advance_to_scheduling: poForm.advance_to_scheduling,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan PO.");
        return;
      }
      const movedToOrders =
        (poForm.po_status === "PO_TERVERIFIKASI" ||
          poForm.po_status === "TANPA_PO") &&
        poForm.advance_to_scheduling;
      notifyToast(
        "success",
        movedToOrders
          ? `PO Order ${targetOrder.number} terverifikasi & dilanjutkan ke Order Layanan (Penjadwalan).`
          : `PO untuk Order ${targetOrder.number} diperbarui & disinkronkan ke Portal.`
      );
      setPoModalOpen(false);
      setPoFile(null);
      if (movedToOrders) {
        setTab("orders");
        router.push("/order?tab=orders");
      }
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
      (!o.po_status ||
        o.po_status === "MENUNGGU_PO" ||
        o.po_status === "PO_DIKIRIM")
  ).length;

  const pageHeading =
    tab === "po"
      ? {
          title: `PO Customer (${data.orders.length})`,
          subtitle:
            "Catat nomor PO, unggah dokumen PO, dan verifikasi Purchase Order dari Portal Customer sebelum penjadwalan inspeksi.",
        }
      : tab === "orders"
      ? {
          title: `Order Layanan (${data.orders.length})`,
          subtitle:
            "Kelola penugasan surveyor, jadwal inspeksi, progres penerbitan, hingga sertifikat terbit yang tersinkron ke Portal Customer.",
        }
      : {
          title: `Permintaan Masuk (${data.submissions.length})`,
          subtitle:
            "Tinjau pengajuan baru maupun perpanjangan dari Portal Customer dan catat permintaan manual sebelum diteruskan ke PO & Order.",
        };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
            {pageHeading.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            {pageHeading.subtitle}
          </p>
        </div>

        {tab === "submissions" && (canReview || canWriteOrder) && (
          <Button onClick={openNewSubModal}>
            <Plus className="h-4 w-4" />
            Catat Permintaan
          </Button>
        )}
        {tab === "po" && canWriteOrder && (
          <Button onClick={openNewPoModal}>
            <ReceiptText className="h-4 w-4" />
            Input PO Customer
          </Button>
        )}
        {tab === "orders" && (canReview || canWriteOrder) && (
          <Button
            variant="secondary"
            onClick={() => {
              setTab("submissions");
              router.push("/order?tab=submissions");
              openNewSubModal();
            }}
          >
            <Plus className="h-4 w-4" />
            Permintaan Baru
          </Button>
        )}
      </div>

      {/* Ringkasan Jalur Alur (selaras dengan menu Sidebar) */}
      <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-3.5 text-xs sm:grid-cols-5">
        {[
          {
            step: "1. Permintaan",
            desc: `${pendingSubs.length} baru masuk`,
            href: "/order?tab=submissions",
            active: tab === "submissions",
          },
          {
            step: "2. PO Customer",
            desc: `${pendingPoCount} perlu verifikasi`,
            href: "/order?tab=po",
            active: tab === "po",
          },
          {
            step: "3. Pemeriksaan",
            desc: "Jadwal & Surveyor",
            href: "/order?tab=orders",
            active: tab === "orders",
          },
          {
            step: "4. Penerbitan",
            desc: "Draft & Finalisasi",
            href: "/order?tab=orders",
            active: false,
          },
          {
            step: "5. Sertifikat",
            desc: "Terbit & Sinkron Portal",
            href: "/sertifikat",
            active: false,
          },
        ].map((item, idx) => (
          <Link
            key={item.step}
            href={item.href}
            className={`flex items-center gap-2 rounded-md border px-3 py-2 transition-colors ${
              item.active
                ? "border-[#0B4A9E]/35 bg-[#E3EEFB]"
                : "border-transparent bg-[var(--gray-50)] hover:bg-[var(--gray-100)]"
            }`}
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
          </Link>
        ))}
      </div>

      {/* TAB 1: PERMINTAAN MASUK (Versi Kartu Semula + Versi Tabel) */}
      {tab === "submissions" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-500)]" />
              <input
                type="search"
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="Cari nomor permintaan, perusahaan, objek, atau PO…"
                className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={subStatusFilter}
              onChange={(e) =>
                setSubStatusFilter(e.target.value as "all" | SubmissionStatus)
              }
              className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              <option value="all">Semua Status</option>
              <option value="DIKIRIM">Baru Masuk</option>
              <option value="DITINJAU">Ditinjau</option>
              <option value="PERLU_PERBAIKAN">Perlu Perbaikan</option>
              <option value="DITERIMA">Diterima</option>
              <option value="DITOLAK">Ditolak</option>
            </select>
            <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-[var(--gray-50)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Kartu
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Tabel
              </button>
            </div>
          </div>

          {viewMode === "cards" ? (
            <div className="space-y-3">
              {filteredSubmissions.length === 0 ? (
                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-10 text-center text-sm text-[var(--gray-500)]">
                  Tidak ada permintaan masuk yang sesuai dengan filter.
                </div>
              ) : (
                filteredSubmissions.map((sub) => {
                  const co = data.companies.find(
                    (c) => c.id === sub.company_id
                  );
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
                            {formatDateTimeWib(sub.submitted_at)} · Target
                            tanggal: {formatDateId(sub.preferred_date)}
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
                              onClick={() => router.push("/order?tab=po")}
                            >
                              Lihat PO / Order ({linkedOrder.number})
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canReview &&
                            (sub.status === "DIKIRIM" ||
                              sub.status === "DITINJAU") && (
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
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">No. Permintaan</th>
                    <th className="px-4 py-3">Perusahaan &amp; Layanan</th>
                    <th className="px-4 py-3">Objek &amp; Lokasi</th>
                    <th className="px-4 py-3">Pengirim &amp; Target</th>
                    <th className="px-4 py-3">PO / Lampiran</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)] text-sm">
                  {filteredSubmissions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-12 text-center text-sm text-[var(--gray-500)]"
                      >
                        Tidak ada permintaan masuk yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredSubmissions.map((sub) => {
                      const co = data.companies.find(
                        (c) => c.id === sub.company_id
                      );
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
                        <tr
                          key={sub.id}
                          className="align-top hover:bg-[var(--brand-blue-50)]"
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[var(--gray-900)]">
                              {sub.number}
                            </p>
                            <span className="mt-1 inline-block rounded bg-[var(--gray-100)] px-2 py-0.5 text-[11px] font-medium text-[var(--gray-700)]">
                              {sub.type === "PERPANJANGAN"
                                ? "Perpanjangan"
                                : "Baru"}
                            </span>
                          </td>
                          <td className="px-4 py-3 max-w-[220px]">
                            <Link
                              href={`/perusahaan/${sub.company_id}`}
                              className="font-semibold text-[var(--gray-900)] hover:text-[var(--primary)] block truncate"
                            >
                              {co?.name || "—"}
                            </Link>
                            <p className="text-xs text-[var(--gray-600)] truncate">
                              {cType?.name || "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3 max-w-[240px]">
                            <p className="text-xs font-medium text-[var(--gray-800)] line-clamp-2">
                              {sub.object_description || "—"}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--gray-500)] truncate">
                              {sub.location || "Lokasi belum diisi"}
                            </p>
                            {sub.review_note && (
                              <p className="mt-1 text-[11px] text-[var(--primary)] line-clamp-2">
                                Catatan: {sub.review_note}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap tabular-nums">
                            <p className="font-medium text-[var(--gray-900)]">
                              {sub.submitted_by_name || "PIC Portal"}
                            </p>
                            <p className="text-[11px] text-[var(--gray-500)]">
                              Masuk: {formatDateTimeWib(sub.submitted_at)}
                            </p>
                            <p className="text-[11px] text-[var(--gray-500)]">
                              Target: {formatDateId(sub.preferred_date)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {sub.po_number ? (
                              <span className="inline-flex items-center gap-1 rounded bg-[#E3EEFB] px-2 py-0.5 font-mono text-[11px] font-medium text-[#0B4A9E]">
                                <ReceiptText className="h-3 w-3" />
                                {sub.po_number}
                              </span>
                            ) : (
                              <span className="text-[11px] text-[var(--gray-400)]">
                                Belum ada PO
                              </span>
                            )}
                            {subDocs.length > 0 && (
                              <div className="mt-1.5 flex flex-col gap-1">
                                {subDocs.map((doc) => (
                                  <a
                                    key={doc.id}
                                    href={`/api/documents/${doc.id}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
                                  >
                                    <Download className="h-3 w-3 shrink-0" />
                                    <span className="max-w-[140px] truncate">
                                      {doc.file_name}
                                    </span>
                                  </a>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <SubmissionStatusBadge status={sub.status} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            {canReview &&
                              (sub.status === "DIKIRIM" ||
                                sub.status === "DITINJAU") && (
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    setReviewSub(sub);
                                    setReviewNote(sub.review_note || "");
                                  }}
                                >
                                  Tinjau
                                </Button>
                              )}
                            {linkedOrder && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => router.push("/order?tab=po")}
                              >
                                PO / Order
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>
      )}

      {/* TAB 2: PO CUSTOMER (Versi Kartu + Versi Tabel) */}
      {tab === "po" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-500)]" />
              <input
                type="search"
                value={poSearch}
                onChange={(e) => setPoSearch(e.target.value)}
                placeholder="Cari nomor PO, nomor order, perusahaan, atau layanan…"
                className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={poStatusFilter}
              onChange={(e) =>
                setPoStatusFilter(e.target.value as "all" | PoStatus)
              }
              className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              <option value="all">Semua Status PO</option>
              {PO_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-[var(--gray-50)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Kartu
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Tabel
              </button>
            </div>
          </div>

          {viewMode === "cards" ? (
            <div className="space-y-3">
              {filteredPoOrders.length === 0 ? (
                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-10 text-center text-sm text-[var(--gray-500)]">
                  Tidak ada data PO yang sesuai dengan filter.
                </div>
              ) : (
                filteredPoOrders.map((ord) => {
                  const co = data.companies.find((c) => c.id === ord.company_id);
                  const cType = data.certificate_types.find(
                    (t) => t.id === ord.certificate_type_id
                  );
                  const sub = data.submissions.find(
                    (s) => s.id === ord.submission_id
                  );
                  const poDocs = data.certificate_documents.filter(
                    (d) =>
                      d.category === "PO" &&
                      (d.order_id === ord.id ||
                        (sub && d.submission_id === sub.id))
                  );

                  return (
                    <div
                      key={ord.id}
                      className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-[var(--gray-900)]">
                              {ord.po_number ? `PO ${ord.po_number}` : "Belum Ada Nomor PO"}
                            </span>
                            <PoStatusBadge status={ord.po_status} />
                            <OrderStatusBadge status={ord.status} />
                          </div>
                          <p className="text-sm font-medium text-[var(--gray-900)]">
                            {co?.name} · {cType?.name}
                          </p>
                          <p className="text-xs text-[var(--gray-600)] tabular-nums">
                            Order: <strong className="font-mono">{ord.number}</strong>
                            {sub ? ` (← ${sub.number})` : ""}
                            {ord.po_date ? ` · Tgl PO: ${formatDateId(ord.po_date)}` : ""}
                            {ord.po_amount ? ` · Nilai: ${ord.po_amount}` : ""}
                          </p>
                          {ord.po_notes && (
                            <p className="text-xs text-[var(--primary)]">
                              Catatan PO: {ord.po_notes}
                            </p>
                          )}
                          {poDocs.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {poDocs.map((doc) => (
                                <a
                                  key={doc.id}
                                  href={`/api/documents/${doc.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded border border-[var(--gray-200)] bg-[var(--gray-50)] px-2 py-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
                                >
                                  <FileText className="h-3 w-3" />
                                  {doc.file_name}
                                </a>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {canWriteOrder && ord.status !== "DIBATALKAN" && (
                            <Button size="sm" onClick={() => openPoModal(ord)}>
                              <ReceiptText className="h-3.5 w-3.5" />
                              Kelola / Verifikasi PO
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">Order &amp; Permintaan</th>
                    <th className="px-4 py-3">Perusahaan &amp; Layanan</th>
                    <th className="px-4 py-3">Nomor PO</th>
                    <th className="px-4 py-3">Tanggal &amp; Nilai PO</th>
                    <th className="px-4 py-3">Dokumen PO</th>
                    <th className="px-4 py-3">Status PO</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)] text-sm">
                  {filteredPoOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-12 text-center text-sm text-[var(--gray-500)]"
                      >
                        Tidak ada data PO yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredPoOrders.map((ord) => {
                      const co = data.companies.find(
                        (c) => c.id === ord.company_id
                      );
                      const cType = data.certificate_types.find(
                        (t) => t.id === ord.certificate_type_id
                      );
                      const sub = data.submissions.find(
                        (s) => s.id === ord.submission_id
                      );
                      const poDocs = data.certificate_documents.filter(
                        (d) =>
                          d.category === "PO" &&
                          (d.order_id === ord.id ||
                            (sub && d.submission_id === sub.id))
                      );

                      return (
                        <tr
                          key={ord.id}
                          className="align-top hover:bg-[var(--brand-blue-50)]"
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[var(--gray-900)]">
                              {ord.number}
                            </p>
                            {sub && (
                              <p className="font-mono text-[11px] text-[var(--gray-500)]">
                                ← {sub.number}
                              </p>
                            )}
                            <div className="mt-1">
                              <OrderStatusBadge status={ord.status} />
                            </div>
                          </td>
                          <td className="px-4 py-3 max-w-[220px]">
                            <Link
                              href={`/perusahaan/${ord.company_id}`}
                              className="font-semibold text-[var(--gray-900)] hover:text-[var(--primary)] block truncate"
                            >
                              {co?.name || "—"}
                            </Link>
                            <p className="text-xs text-[var(--gray-600)] truncate">
                              {cType?.name || "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[var(--gray-900)]">
                              {ord.po_number || "—"}
                            </p>
                            {ord.po_notes && (
                              <p className="mt-0.5 max-w-[180px] text-[11px] text-[var(--gray-500)] truncate">
                                {ord.po_notes}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap tabular-nums">
                            <p className="text-[var(--gray-900)]">
                              {ord.po_date ? formatDateId(ord.po_date) : "—"}
                            </p>
                            <p className="text-[11px] text-[var(--gray-500)]">
                              {ord.po_amount || "Nilai belum diisi"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {poDocs.length === 0 ? (
                              <span className="text-[11px] text-[var(--gray-400)]">
                                Belum diunggah
                              </span>
                            ) : (
                              <div className="flex flex-col gap-1">
                                {poDocs.map((doc) => (
                                  <a
                                    key={doc.id}
                                    href={`/api/documents/${doc.id}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
                                  >
                                    <FileText className="h-3 w-3 shrink-0" />
                                    <span className="max-w-[150px] truncate">
                                      {doc.file_name}
                                    </span>
                                  </a>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <PoStatusBadge status={ord.po_status} />
                            {ord.po_verified_at && (
                              <p className="mt-1 text-[10px] text-[var(--gray-500)] tabular-nums">
                                {formatDateTimeWib(ord.po_verified_at)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            {canWriteOrder && ord.status !== "DIBATALKAN" && (
                              <Button
                                size="sm"
                                onClick={() => openPoModal(ord)}
                              >
                                <ReceiptText className="h-3.5 w-3.5" />
                                Kelola / Verifikasi PO
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>
      )}

      {/* TAB 3: ORDER LAYANAN (Versi Kartu Semula + Versi Tabel) */}
      {tab === "orders" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-500)]" />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Cari nomor order, nomor PO, perusahaan, atau layanan…"
                className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={orderStatusFilter}
              onChange={(e) =>
                setOrderStatusFilter(e.target.value as "all" | OrderStatus)
              }
              className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              <option value="all">Semua Status Order</option>
              {ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-[var(--gray-50)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Kartu
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Tabel
              </button>
            </div>
          </div>

          {viewMode === "cards" ? (
            <div className="space-y-4">
              {filteredOrders.length === 0 ? (
                <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-10 text-center text-sm text-[var(--gray-500)]">
                  Tidak ada order yang sesuai dengan filter.
                </div>
              ) : (
                filteredOrders.map((ord) => {
                  const co = data.companies.find(
                    (c) => c.id === ord.company_id
                  );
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
                      done:
                        ord.status === "PENERBITAN" || ord.status === "SELESAI",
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
                            Surveyor: {surv?.full_name || "Belum ditugaskan"} ·
                            Jadwal inspeksi: {formatDateId(ord.scheduled_at)}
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
                          {canWriteOrder &&
                            ord.status !== "DIBATALKAN" &&
                            ord.status !== "SELESAI" && (
                              <Button
                                size="sm"
                                variant={
                                  ord.po_status === "PO_TERVERIFIKASI" ||
                                  ord.po_status === "TANPA_PO"
                                    ? "secondary"
                                    : "primary"
                                }
                                onClick={() => openPoModal(ord)}
                              >
                                <ReceiptText className="h-3.5 w-3.5" />
                                {ord.po_status === "PO_TERVERIFIKASI" ||
                                ord.po_status === "TANPA_PO"
                                  ? "Lihat PO"
                                  : "Verifikasi PO"}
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
                })
              )}
            </div>
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">No. Order</th>
                    <th className="px-4 py-3">Perusahaan &amp; Layanan</th>
                    <th className="px-4 py-3">Surveyor &amp; Jadwal</th>
                    <th className="px-4 py-3">PO Customer</th>
                    <th className="px-4 py-3">Status Order</th>
                    <th className="px-4 py-3">Sertifikat Hasil</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)] text-sm">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-12 text-center text-sm text-[var(--gray-500)]"
                      >
                        Tidak ada order yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((ord) => {
                      const co = data.companies.find(
                        (c) => c.id === ord.company_id
                      );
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
                      const issuedCert = ord.resulting_certificate_id
                        ? data.certificates.find(
                            (c) => c.id === ord.resulting_certificate_id
                          )
                        : null;

                      return (
                        <tr
                          key={ord.id}
                          className="align-top hover:bg-[var(--brand-blue-50)]"
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[var(--gray-900)]">
                              {ord.number}
                            </p>
                            {sub && (
                              <p className="font-mono text-[11px] text-[var(--gray-500)]">
                                ← {sub.number}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 max-w-[220px]">
                            <Link
                              href={`/perusahaan/${ord.company_id}`}
                              className="font-semibold text-[var(--gray-900)] hover:text-[var(--primary)] block truncate"
                            >
                              {co?.name || "—"}
                            </Link>
                            <p className="text-xs text-[var(--gray-600)] truncate">
                              {cType?.name || "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap tabular-nums">
                            <p className="font-medium text-[var(--gray-900)]">
                              {surv?.full_name || "Belum ditugaskan"}
                            </p>
                            <p className="text-[11px] text-[var(--gray-500)]">
                              Jadwal:{" "}
                              {ord.scheduled_at
                                ? formatDateId(ord.scheduled_at)
                                : "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <PoStatusBadge status={ord.po_status} />
                            {ord.po_number && (
                              <p className="mt-1 font-mono text-[11px] text-[var(--gray-700)]">
                                {ord.po_number}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <OrderStatusBadge status={ord.status} />
                            {hist.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setHistoryOrder(ord)}
                                className="mt-1 flex items-center gap-1 text-[11px] text-[var(--primary)] hover:underline cursor-pointer"
                              >
                                <History className="h-3 w-3" />
                                Riwayat ({hist.length})
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            {issuedCert ? (
                              <Link
                                href={`/sertifikat/${issuedCert.id}`}
                                className="inline-flex items-center gap-1 font-mono font-semibold text-[#0F7B3F] hover:underline"
                              >
                                <FileCheck2 className="h-3.5 w-3.5" />
                                {issuedCert.certificate_number}
                              </Link>
                            ) : (
                              <span className="text-[11px] text-[var(--gray-400)]">
                                Belum terbit
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {canWriteOrder &&
                                ord.status !== "SELESAI" &&
                                ord.status !== "DIBATALKAN" &&
                                ord.po_status !== "PO_TERVERIFIKASI" &&
                                ord.po_status !== "TANPA_PO" && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => openPoModal(ord)}
                                  >
                                    Verifikasi PO
                                  </Button>
                                )}
                              {ord.status !== "SELESAI" &&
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
                                    </Button>
                                  </Link>
                                )}
                              {canWriteOrder && (
                                <Button
                                  size="sm"
                                  onClick={() => openOrderModal(ord)}
                                >
                                  Kelola
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>
      )}

      {/* Modal Catat Permintaan Layanan (Khusus Permintaan, terpisah dari Form PO) */}
      <Modal
        open={newSubOpen}
        onClose={() => setNewSubOpen(false)}
        title="Catat Permintaan Layanan"
        subtitle="Langkah 1: Catat permintaan sertifikasi baru atau perpanjangan dari customer. Input dan verifikasi PO dilakukan terpisah di menu PO Customer."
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
                onChange={(e) => {
                  const co = data.companies.find((c) => c.id === e.target.value);
                  setNewSubForm({
                    ...newSubForm,
                    company_id: e.target.value,
                    renewal_of_certificate_id: "",
                    location: co?.city || newSubForm.location,
                    field_contact_name:
                      co?.pic_name || newSubForm.field_contact_name,
                    field_contact_phone:
                      co?.pic_whatsapp || newSubForm.field_contact_phone,
                  });
                }}
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                <option value="">-- Pilih Perusahaan --</option>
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
                    renewal_of_certificate_id: "",
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                <option value="BARU">Sertifikasi Baru</option>
                <option value="PERPANJANGAN">Perpanjangan Sertifikat</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Target Tanggal Inspeksi
              </label>
              <input
                type="date"
                value={newSubForm.preferred_date}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    preferred_date: e.target.value,
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>

            {newSubForm.type === "PERPANJANGAN" && (
              <div className="sm:col-span-2">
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
                        {c.object_description ? ` · ${c.object_description}` : ""}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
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
                Lokasi Inspeksi
              </label>
              <input
                type="text"
                value={newSubForm.location}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    location: e.target.value,
                  })
                }
                placeholder="Misal: Pontianak / Kubu Raya"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Kontak Lapangan / PIC
              </label>
              <input
                type="text"
                value={newSubForm.field_contact_name}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    field_contact_name: e.target.value,
                  })
                }
                placeholder="Nama PIC lokasi"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                No. WhatsApp / Telepon Lapangan
              </label>
              <input
                type="text"
                value={newSubForm.field_contact_phone}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    field_contact_phone: e.target.value,
                  })
                }
                placeholder="0812…"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>
          </div>

          <div className="rounded-md border border-[#0B4A9E]/20 bg-[#F4F8FD] p-3 text-xs">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={newSubForm.auto_accept}
                onChange={(e) =>
                  setNewSubForm({
                    ...newSubForm,
                    auto_accept: e.target.checked,
                  })
                }
                className="mt-0.5"
              />
              <span>
                <strong className="text-[var(--gray-900)]">
                  Langsung terima permintaan &amp; teruskan ke PO Customer
                </strong>
                <span className="mt-0.5 block text-[11px] text-[var(--gray-600)]">
                  Order dibuat dengan status <em>Menunggu PO</em>, tersinkron ke Portal Customer, lalu diarahkan ke menu PO Customer.
                </span>
              </span>
            </label>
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

      {/* Modal Tinjau Submission (Khusus Permintaan, tanpa input PO) */}
      <Modal
        open={Boolean(reviewSub)}
        onClose={() => setReviewSub(null)}
        title={`Tinjau Pengajuan ${reviewSub?.number || ""}`}
        subtitle="Verifikasi kelengkapan permintaan dari Portal Customer sebelum diteruskan ke tahap PO Customer."
        size="sm"
      >
        {reviewSub && (
          <div className="space-y-4">
            <div className="rounded-md bg-[var(--gray-50)] p-3 text-xs space-y-1">
              <p>
                <strong>Perusahaan:</strong>{" "}
                {data.companies.find((c) => c.id === reviewSub.company_id)?.name}
              </p>
              <p>
                <strong>Objek:</strong> {reviewSub.object_description || "—"}
              </p>
              <p>
                <strong>Lokasi:</strong> {reviewSub.location || "—"}
              </p>
              <p>
                <strong>Kontak Lapangan:</strong>{" "}
                {reviewSub.field_contact_name || "—"} (
                {reviewSub.field_contact_phone || "—"})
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
                placeholder="Catatan kelengkapan dokumen atau konfirmasi pengajuan…"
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
                <CheckCircle2 className="h-3.5 w-3.5" /> Terima &amp; Teruskan ke PO
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Input & Verifikasi PO Customer (Khusus Form PO) */}
      <Modal
        open={poModalOpen}
        onClose={() => setPoModalOpen(false)}
        title={
          poLockedOrder
            ? `Kelola PO · ${
                data.orders.find((o) => o.id === poForm.order_id)?.number || ""
              }`
            : "Input PO Customer"
        }
        subtitle="Langkah 2: Pilih Order terkait, catat nomor & nilai PO, unggah dokumen PO (tampil di Portal Customer), dan verifikasi agar order siap dijadwalkan."
        size="sm"
      >
        {data.orders.length === 0 ? (
          <div className="space-y-4 text-sm text-[var(--gray-700)]">
            <p className="rounded-[var(--radius-md)] bg-[var(--gray-50)] p-3 text-xs">
              Belum ada Order aktif yang menunggu PO. Silakan catat atau terima Permintaan Masuk terlebih dahulu.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPoModalOpen(false)}
              >
                Tutup
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setPoModalOpen(false);
                  setTab("submissions");
                  router.push("/order?tab=submissions");
                  openNewSubModal();
                }}
              >
                Catat Permintaan
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={savePo} className="space-y-4">
            {!poLockedOrder ? (
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Order / Permintaan Terkait{" "}
                  <span className="text-[var(--danger)]">*</span>
                </label>
                <select
                  required
                  value={poForm.order_id}
                  onChange={(e) => {
                    const ord = data.orders.find((o) => o.id === e.target.value);
                    if (ord) applyPoOrderSelection(ord);
                  }}
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                >
                  <option value="">-- Pilih Order --</option>
                  {data.orders
                    .filter((o) => o.status !== "DIBATALKAN")
                    .map((o) => {
                      const co = data.companies.find(
                        (c) => c.id === o.company_id
                      );
                      const cType = data.certificate_types.find(
                        (t) => t.id === o.certificate_type_id
                      );
                      return (
                        <option key={o.id} value={o.id}>
                          {o.number} · {co?.name || "Perusahaan"} (
                          {cType?.code || "Sertifikasi"})
                        </option>
                      );
                    })}
                </select>
              </div>
            ) : (
              (() => {
                const selectedOrd = data.orders.find(
                  (o) => o.id === poForm.order_id
                );
                if (!selectedOrd) return null;
                const co = data.companies.find(
                  (c) => c.id === selectedOrd.company_id
                );
                const cType = data.certificate_types.find(
                  (t) => t.id === selectedOrd.certificate_type_id
                );
                return (
                  <div className="rounded-[var(--radius-md)] bg-[var(--gray-50)] p-3 text-xs text-[var(--gray-700)] space-y-0.5">
                    <p className="font-semibold text-[var(--gray-900)]">
                      {co?.name}
                    </p>
                    <p>
                      {cType?.name} · Order{" "}
                      <span className="font-mono font-medium">
                        {selectedOrd.number}
                      </span>
                    </p>
                  </div>
                );
              })()
            )}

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

            {(poForm.po_status === "PO_TERVERIFIKASI" ||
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
                <span>
                  Lanjutkan otomatis ke Order Layanan (Penjadwalan Surveyor)
                </span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPoModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" loading={busy}>
                Simpan &amp; Sinkronkan PO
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

      {/* Modal Riwayat Progres Order */}
      <Modal
        open={Boolean(historyOrder)}
        onClose={() => setHistoryOrder(null)}
        title={`Riwayat Progres · ${historyOrder?.number || ""}`}
        subtitle="Seluruh pembaruan progres ini tersinkron ke Portal Customer."
        size="sm"
      >
        {historyOrder && (
          <div className="space-y-2.5">
            {data.order_status_history
              .filter((h) => h.order_id === historyOrder.id)
              .map((h) => (
                <div
                  key={h.id}
                  className="rounded-md border border-[var(--gray-200)] bg-[var(--gray-50)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--gray-900)]">
                      {h.to_status}
                    </span>
                    <span className="text-[11px] text-[var(--gray-500)] tabular-nums">
                      {formatDateTimeWib(h.changed_at)}
                    </span>
                  </div>
                  {h.note && (
                    <p className="mt-1 text-[var(--gray-700)]">{h.note}</p>
                  )}
                </div>
              ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function OrderPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm">Memuat halaman Permintaan &amp; PO…</div>
      }
    >
      <OrderPageInner />
    </Suspense>
  );
}
