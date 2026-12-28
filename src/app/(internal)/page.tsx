"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ClockAlert,
  FilePlus2,
  FileWarning,
  Inbox,
  MailCheck,
  OctagonAlert,
  Play,
  ReceiptText,
  RefreshCw,
  Table2,
  Wrench,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import {
  CertStatusBadge,
  FollowupStageBadge,
  OrderStatusBadge,
  PoStatusBadge,
  SubmissionStatusBadge,
} from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  diffDays,
  formatDateId,
  formatMonthYearId,
  formatNumberId,
  todayWibStr,
} from "@/lib/date-wib";
import { hasPermission } from "@/lib/rbac";

export default function DashboardPage() {
  const router = useRouter();
  const { data, refresh, notifyToast, realtimeState } = useAppData();
  const [chartAsTable, setChartAsTable] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [companyFilter, setCompanyFilter] = useState<
    "all" | "expired" | "due30" | "renewal_order"
  >("all");
  const [expandedCompanyIds, setExpandedCompanyIds] = useState<string[]>([]);

  const today = todayWibStr();

  const toggleCompanyExpand = (companyId: string) => {
    setExpandedCompanyIds((prev) =>
      prev.includes(companyId)
        ? prev.filter((id) => id !== companyId)
        : [...prev, companyId]
    );
  };

  const kpi = useMemo(() => {
    const certs = data?.certificates ?? [];
    const weekAgoMs = Date.now() - 7 * 86400000;
    const addedThisWeek = (status: string) =>
      certs.filter(
        (c) => c.status === status && new Date(c.created_at).getTime() >= weekAgoMs
      ).length;

    return {
      aktif: certs.filter((c) => c.status === "AKTIF").length,
      akanJatuhTempo: certs.filter((c) => c.status === "AKAN_JATUH_TEMPO").length,
      kedaluwarsa: certs.filter((c) => c.status === "KEDALUWARSA").length,
      dalamPerpanjangan: certs.filter((c) => c.status === "DALAM_PERPANJANGAN")
        .length,
      aktifWeek: addedThisWeek("AKTIF"),
      jatuhTempoWeek: addedThisWeek("AKAN_JATUH_TEMPO"),
    };
  }, [data]);

  // Rekap per perusahaan: sertifikat kedaluwarsa, akan jatuh tempo, perpanjangan, & keperluan admin
  const companyAttentionGroups = useMemo(() => {
    if (!data) return [];

    const companyMap = new Map(data.companies.map((c) => [c.id, c]));
    const typeMap = new Map(data.certificate_types.map((t) => [t.id, t]));
    const staffMap = new Map(data.staff_profiles.map((s) => [s.id, s]));

    return data.companies
      .filter((co) => co.status === "aktif")
      .map((co) => {
        const parentCompany = co.parent_company_id
          ? companyMap.get(co.parent_company_id) ?? null
          : null;
        const ao = co.account_officer_id
          ? staffMap.get(co.account_officer_id) ?? null
          : null;
        const noPic =
          !co.pic_email &&
          !co.pic_whatsapp &&
          !co.backup_pic_email &&
          !co.backup_pic_whatsapp;

        const companyCerts = data.certificates
          .filter(
            (c) =>
              c.company_id === co.id &&
              c.status !== "DIPERPANJANG" &&
              c.status !== "DICABUT"
          )
          .map((cert) => {
            const cType = typeMap.get(cert.certificate_type_id) ?? null;
            const daysLeft = diffDays(cert.valid_until, today);
            const isInRenewal =
              cert.status === "DALAM_PERPANJANGAN" || cert.renewal_in_progress;
            const isExpired =
              cert.status === "KEDALUWARSA" ||
              (cert.status !== "DALAM_PERPANJANGAN" && daysLeft < 0);
            const isExpiring30 =
              !isExpired &&
              cert.status !== "DALAM_PERPANJANGAN" &&
              (cert.status === "AKAN_JATUH_TEMPO" || cert.status === "AKTIF") &&
              daysLeft <= 30;
            const isExpiring90 =
              !isExpired &&
              cert.status !== "DALAM_PERPANJANGAN" &&
              (cert.status === "AKAN_JATUH_TEMPO" || daysLeft <= 90);
            const inspectionDaysLeft = cert.next_inspection_date
              ? diffDays(cert.next_inspection_date, today)
              : null;
            const isInspectionDue =
              inspectionDaysLeft !== null && inspectionDaysLeft <= 30;

            const followup =
              data.followups.find((f) => f.certificate_id === cert.id) ?? null;
            const hasActiveFollowup = Boolean(
              followup &&
                followup.stage !== "BELUM_DIHUBUNGI" &&
                followup.stage !== "BATAL" &&
                followup.stage !== "SELESAI"
            );

            const linkedSub =
              data.submissions.find(
                (s) =>
                  s.renewal_of_certificate_id === cert.id &&
                  s.status !== "DITOLAK"
              ) ?? null;
            const linkedOrder = linkedSub
              ? data.orders.find(
                  (o) =>
                    o.submission_id === linkedSub.id && o.status !== "DIBATALKAN"
                ) ?? null
              : null;

            const docCount = data.certificate_documents.filter(
              (d) => d.certificate_id === cert.id
            ).length;
            const requiredDocs = (cType?.required_documents ?? [])
              .filter((r) => r.required)
              .map((r) => r.label);

            const needsAttention =
              isExpired || isExpiring90 || isInRenewal || isInspectionDue;

            return {
              cert,
              cType,
              daysLeft,
              isExpired,
              isExpiring30,
              isExpiring90,
              isInRenewal,
              inspectionDaysLeft,
              isInspectionDue,
              followup,
              hasActiveFollowup,
              linkedSub,
              linkedOrder,
              docCount,
              requiredDocs,
              needsAttention,
            };
          })
          .filter((item) => item.needsAttention)
          .sort((a, b) => a.cert.valid_until.localeCompare(b.cert.valid_until));

        const expiredCount = companyCerts.filter((x) => x.isExpired).length;
        const expiring30Count = companyCerts.filter(
          (x) => x.isExpiring30
        ).length;
        const expiring90Count = companyCerts.filter(
          (x) => x.isExpiring90
        ).length;
        const inRenewalCount = companyCerts.filter((x) => x.isInRenewal).length;
        const inspectionDueCount = companyCerts.filter(
          (x) => x.isInspectionDue
        ).length;
        const noFollowupCount = companyCerts.filter(
          (x) => (x.isExpired || x.isExpiring30) && !x.hasActiveFollowup
        ).length;
        const missingDocCertCount = companyCerts.filter(
          (x) => x.docCount === 0
        ).length;

        const pendingSubmissions = data.submissions.filter(
          (s) =>
            s.company_id === co.id &&
            (s.status === "DIKIRIM" ||
              s.status === "DITINJAU" ||
              s.status === "PERLU_PERBAIKAN")
        );
        const pendingPoOrders = data.orders.filter(
          (o) =>
            o.company_id === co.id &&
            o.status !== "SELESAI" &&
            o.status !== "DIBATALKAN" &&
            (!o.po_status ||
              o.po_status === "MENUNGGU_PO" ||
              o.po_status === "PO_DIKIRIM" ||
              o.po_status === "PO_DITOLAK")
        );
        const activeOrders = data.orders.filter(
          (o) =>
            o.company_id === co.id &&
            o.status !== "SELESAI" &&
            o.status !== "DIBATALKAN"
        );
        const failedReminders = data.reminders.filter(
          (r) => r.company_id === co.id && r.status === "GAGAL"
        ).length;

        const mostUrgent = companyCerts[0] ?? null;

        return {
          company: co,
          parentCompany,
          ao,
          noPic,
          certs: companyCerts,
          expiredCount,
          expiring30Count,
          expiring90Count,
          inRenewalCount,
          inspectionDueCount,
          noFollowupCount,
          missingDocCertCount,
          pendingSubmissions,
          pendingPoOrders,
          activeOrders,
          failedReminders,
          mostUrgent,
        };
      })
      .filter(
        (g) =>
          g.certs.length > 0 ||
          g.pendingSubmissions.length > 0 ||
          g.pendingPoOrders.length > 0 ||
          g.activeOrders.length > 0
      )
      .sort((a, b) => {
        if ((a.expiredCount > 0) !== (b.expiredCount > 0)) {
          return a.expiredCount > 0 ? -1 : 1;
        }
        if (a.expiredCount !== b.expiredCount) {
          return b.expiredCount - a.expiredCount;
        }
        if (a.expiring30Count !== b.expiring30Count) {
          return b.expiring30Count - a.expiring30Count;
        }
        const aDate = a.mostUrgent?.cert.valid_until ?? "9999-12-31";
        const bDate = b.mostUrgent?.cert.valid_until ?? "9999-12-31";
        return aDate.localeCompare(bDate);
      });
  }, [data, today]);

  const filteredCompanyAttention = useMemo(() => {
    if (companyFilter === "expired") {
      return companyAttentionGroups.filter((g) => g.expiredCount > 0);
    }
    if (companyFilter === "due30") {
      return companyAttentionGroups.filter((g) => g.expiring30Count > 0);
    }
    if (companyFilter === "renewal_order") {
      return companyAttentionGroups.filter(
        (g) =>
          g.inRenewalCount > 0 ||
          g.pendingSubmissions.length > 0 ||
          g.pendingPoOrders.length > 0 ||
          g.activeOrders.length > 0
      );
    }
    return companyAttentionGroups;
  }, [companyAttentionGroups, companyFilter]);

  const companyAttentionSummary = useMemo(() => {
    return {
      totalCompanies: companyAttentionGroups.length,
      companiesExpired: companyAttentionGroups.filter((g) => g.expiredCount > 0)
        .length,
      companiesDue30: companyAttentionGroups.filter(
        (g) => g.expiring30Count > 0
      ).length,
      companiesRenewalOrOrder: companyAttentionGroups.filter(
        (g) =>
          g.inRenewalCount > 0 ||
          g.pendingSubmissions.length > 0 ||
          g.pendingPoOrders.length > 0 ||
          g.activeOrders.length > 0
      ).length,
      totalExpiredCerts: companyAttentionGroups.reduce(
        (acc, g) => acc + g.expiredCount,
        0
      ),
      totalDue90Certs: companyAttentionGroups.reduce(
        (acc, g) => acc + g.expiring90Count,
        0
      ),
    };
  }, [companyAttentionGroups]);

  // Perusahaan tanpa kontak PIC email maupun WhatsApp
  const companiesWithoutPicContact = useMemo(() => {
    if (!data) return [];
    return data.companies.filter(
      (co) =>
        co.status === "aktif" &&
        !co.pic_email &&
        !co.pic_whatsapp &&
        !co.backup_pic_email &&
        !co.backup_pic_whatsapp
    );
  }, [data]);

  // Grafik jatuh tempo 12 bulan ke depan
  const monthlyExpiry = useMemo(() => {
    const months: { key: string; label: string; total: number }[] = [];
    const [yStr, mStr] = today.split("-");
    let y = parseInt(yStr, 10);
    let m = parseInt(mStr, 10);
    for (let i = 0; i < 12; i++) {
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      months.push({ key: ym, label: formatMonthYearId(ym), total: 0 });
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
    for (const cert of data?.certificates ?? []) {
      if (cert.status !== "AKTIF" && cert.status !== "AKAN_JATUH_TEMPO") continue;
      const ym = cert.valid_until.slice(0, 7);
      const slot = months.find((item) => item.key === ym);
      if (slot) slot.total++;
    }
    return months;
  }, [data, today]);

  const maxMonthly = Math.max(1, ...monthlyExpiry.map((m) => m.total));

  // Distribusi per jenis sertifikasi (hanya tampilkan jenis yang memiliki sertifikat aktif)
  const byCertType = useMemo(() => {
    if (!data) return [];
    return data.certificate_types
      .map((t) => ({
        id: t.id,
        name: t.name,
        code: t.code,
        count: data.certificates.filter(
          (c) =>
            c.certificate_type_id === t.id &&
            c.status !== "DIPERPANJANG" &&
            c.status !== "DICABUT"
        ).length,
      }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [data]);

  // Status reminder hari ini
  const reminderStats = useMemo(() => {
    const rems = data?.reminders ?? [];
    const sentToday = rems.filter(
      (r) =>
        r.status === "TERKIRIM" &&
        r.sent_at &&
        r.sent_at.slice(0, 10) === today
    ).length;
    const totalSent = rems.filter((r) => r.status === "TERKIRIM").length;
    const queued = rems.filter((r) => r.status === "ANTRI").length;
    const failed = rems.filter((r) => r.status === "GAGAL").length;
    return { sentToday, totalSent, queued, failed };
  }, [data, today]);

  async function handleRunDispatch() {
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
        `Scheduler selesai: ${json.sent} reminder terkirim, ${json.failed} gagal, ${json.statusChanged} status diperbarui.`
      );
      await refresh();
    } finally {
      setDispatching(false);
    }
  }

  if (!data) return null;
  const canWriteCert = hasPermission(data.currentUser.role, "certificate:write");
  const canManageOrder =
    hasPermission(data.currentUser.role, "submission:review") ||
    hasPermission(data.currentUser.role, "order:write");
  const canDispatch = hasPermission(
    data.currentUser.role,
    "reminder:send_manual"
  );

  const pipelineStats = {
    pendingSubmissions: data.submissions.filter(
      (s) => s.status === "DIKIRIM" || s.status === "DITINJAU"
    ).length,
    pendingPo: data.orders.filter(
      (o) =>
        o.status !== "SELESAI" &&
        o.status !== "DIBATALKAN" &&
        (!o.po_status ||
          o.po_status === "MENUNGGU_PO" ||
          o.po_status === "PO_DIKIRIM" ||
          o.po_status === "PO_DITOLAK")
    ).length,
    readyOrders: data.orders.filter(
      (o) =>
        o.status !== "SELESAI" &&
        o.status !== "DIBATALKAN" &&
        (o.po_status === "PO_TERVERIFIKASI" || o.po_status === "TANPA_PO")
    ).length,
  };

  return (
    <div className="space-y-6">
      {/* Header halaman */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
            Dashboard Operasional Sertifikat
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Ringkasan sertifikat jasa komersil BKI Cabang Pontianak ·{" "}
            <span className="tabular-nums">{formatDateId(today)}</span> (WIB)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canDispatch && (
            <Button
              variant="secondary"
              loading={dispatching}
              loadingText="Memproses…"
              onClick={handleRunDispatch}
            >
              <Play className="h-4 w-4" />
              Jalankan Reminder Sekarang
            </Button>
          )}
          {canManageOrder && (
            <Link href="/order?tab=submissions&new=1">
              <Button variant="secondary">
                <ReceiptText className="h-4 w-4" />
                Catat Permintaan
              </Button>
            </Link>
          )}
          {canWriteCert && (
            <Link href="/sertifikat/baru">
              <Button>
                <FilePlus2 className="h-4 w-4" />
                Tambah Sertifikat
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Peringatan perusahaan tanpa kontak PIC */}
      {companiesWithoutPicContact.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[#9A5B00]/30 bg-[#FFF4DB] px-4 py-3 text-sm text-[#9A5B00]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4.5 w-4.5 shrink-0" />
            <span>
              <strong>{companiesWithoutPicContact.length} perusahaan</strong>{" "}
              tidak memiliki email atau WhatsApp PIC (
              {companiesWithoutPicContact.map((c) => c.name).join(", ")}) —{" "}
              <strong>Tidak dapat menerima reminder</strong>.
            </span>
          </div>
          <Link
            href="/perusahaan"
            className="text-xs font-semibold underline hover:no-underline"
          >
            Lengkapi kontak PIC
          </Link>
        </div>
      )}

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => router.push("/sertifikat?status=AKTIF")}
          className="text-left rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] transition-colors hover:border-[#0F7B3F]/40 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
              Sertifikat Aktif
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E7F6EC] text-[#0F7B3F]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-[32px] leading-[36px] font-bold text-[var(--gray-900)] tabular-nums">
            {formatNumberId(kpi.aktif)}
          </p>
          <p className="mt-1.5 text-xs text-[#0F7B3F] font-medium">
            +{kpi.aktifWeek} minggu ini · Klik untuk filter
          </p>
        </button>

        <button
          type="button"
          onClick={() => router.push("/sertifikat?status=AKAN_JATUH_TEMPO")}
          className="text-left rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] transition-colors hover:border-[#9A5B00]/40 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
              Akan Jatuh Tempo (≤ 90 hr)
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFF4DB] text-[#9A5B00]">
              <ClockAlert className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-[32px] leading-[36px] font-bold text-[var(--gray-900)] tabular-nums">
            {formatNumberId(kpi.akanJatuhTempo)}
          </p>
          <p className="mt-1.5 text-xs text-[#9A5B00] font-medium">
            +{kpi.jatuhTempoWeek} masuk rentang minggu ini
          </p>
        </button>

        <button
          type="button"
          onClick={() => router.push("/sertifikat?status=KEDALUWARSA")}
          className="text-left rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] transition-colors hover:border-[#B42318]/40 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
              Kedaluwarsa
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FDE8E7] text-[#B42318]">
              <OctagonAlert className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-[32px] leading-[36px] font-bold text-[#B42318] tabular-nums">
            {formatNumberId(kpi.kedaluwarsa)}
          </p>
          <p className="mt-1.5 text-xs text-[#B42318] font-medium">
            Segera tindak lanjuti perpanjangan
          </p>
        </button>

        <button
          type="button"
          onClick={() => router.push("/sertifikat?status=DALAM_PERPANJANGAN")}
          className="text-left rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] transition-colors hover:border-[#0B4A9E]/40 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
              Dalam Perpanjangan
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E3EEFB] text-[#0B4A9E]">
              <RefreshCw className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-[32px] leading-[36px] font-bold text-[#0B4A9E] tabular-nums">
            {formatNumberId(kpi.dalamPerpanjangan)}
          </p>
          <p className="mt-1.5 text-xs text-[var(--gray-500)] font-medium">
            Proses penawaran / inspeksi ulang
          </p>
        </button>
      </div>

      {/* Akses Cepat Permintaan, PO & Order */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Link
          href="/order?tab=submissions"
          className="flex items-center justify-between rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white px-4 py-3.5 shadow-[var(--shadow-sm)] transition-colors hover:border-[#0B4A9E]/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FFF4DB] text-[#9A5B00]">
              <Inbox className="h-4.5 w-4.5" />
            </span>
            <div>
              <p className="text-xs font-semibold text-[var(--gray-900)]">
                Permintaan Masuk
              </p>
              <p className="text-[11px] text-[var(--gray-500)]">
                Pengajuan Portal &amp; Manual
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-[#9A5B00] tabular-nums">
              {pipelineStats.pendingSubmissions}
            </span>
            <ArrowRight className="h-4 w-4 text-[var(--gray-400)]" />
          </div>
        </Link>

        <Link
          href="/order?tab=po"
          className="flex items-center justify-between rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white px-4 py-3.5 shadow-[var(--shadow-sm)] transition-colors hover:border-[#0B4A9E]/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E3EEFB] text-[#0B4A9E]">
              <ReceiptText className="h-4.5 w-4.5" />
            </span>
            <div>
              <p className="text-xs font-semibold text-[var(--gray-900)]">
                PO Customer
              </p>
              <p className="text-[11px] text-[var(--gray-500)]">
                Menunggu / Perlu Verifikasi PO
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-[#0B4A9E] tabular-nums">
              {pipelineStats.pendingPo}
            </span>
            <ArrowRight className="h-4 w-4 text-[var(--gray-400)]" />
          </div>
        </Link>

        <Link
          href="/order?tab=orders"
          className="flex items-center justify-between rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white px-4 py-3.5 shadow-[var(--shadow-sm)] transition-colors hover:border-[#0F7B3F]/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E7F6EC] text-[#0F7B3F]">
              <CheckCircle2 className="h-4.5 w-4.5" />
            </span>
            <div>
              <p className="text-xs font-semibold text-[var(--gray-900)]">
                Order Siap Proses / Terbit
              </p>
              <p className="text-[11px] text-[var(--gray-500)]">
                Inspeksi hingga Terbit Sertifikat
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-[#0F7B3F] tabular-nums">
              {pipelineStats.readyOrders}
            </span>
            <ArrowRight className="h-4 w-4 text-[var(--gray-400)]" />
          </div>
        </Link>
      </div>

      {/* Baris tengah: Rekap Jatuh Tempo & Keperluan Admin Per Perusahaan + Widget Status Reminder */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
          <div className="border-b border-[var(--gray-200)] px-5 py-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--gray-900)]">
                  Perusahaan Jatuh Tempo &amp; Perlu Tindakan Admin
                </h2>
                <p className="text-xs text-[var(--gray-500)]">
                  Dikelompokkan per perusahaan · Klik perusahaan untuk cek daftar
                  sertifikat kedaluwarsa/akan jatuh tempo, status perpanjangan,
                  inspeksi berkala, dan keperluan tindak lanjut.
                </p>
              </div>
              <Link
                href="/follow-up"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline shrink-0"
              >
                Buka papan follow-up
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Filter ringkas per status perusahaan */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  [
                    "all",
                    `Semua Perusahaan (${companyAttentionSummary.totalCompanies})`,
                  ],
                  [
                    "expired",
                    `Sudah Kedaluwarsa (${companyAttentionSummary.companiesExpired} PT · ${companyAttentionSummary.totalExpiredCerts} sertifikat)`,
                  ],
                  [
                    "due30",
                    `Jatuh Tempo ≤ 30 Hr (${companyAttentionSummary.companiesDue30} PT)`,
                  ],
                  [
                    "renewal_order",
                    `Perpanjangan & PO/Order (${companyAttentionSummary.companiesRenewalOrOrder} PT)`,
                  ],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCompanyFilter(key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    companyFilter === key
                      ? "bg-[#0B4A9E] text-white"
                      : "bg-[var(--gray-100)] text-[var(--gray-700)] hover:bg-[var(--gray-200)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[var(--gray-200)]">
            {filteredCompanyAttention.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-[var(--gray-500)]">
                Tidak ada perusahaan yang memerlukan tindakan pada filter ini.
              </div>
            ) : (
              filteredCompanyAttention.map((group) => {
                const { company, parentCompany, ao } = group;
                const isExpanded = expandedCompanyIds.includes(company.id);

                return (
                  <div key={company.id} className="bg-white">
                    {/* Baris Ringkasan Perusahaan (klik untuk expand) */}
                    <button
                      type="button"
                      onClick={() => toggleCompanyExpand(company.id)}
                      className={`flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition-colors cursor-pointer ${
                        isExpanded
                          ? "bg-[#F2F7FD]"
                          : "hover:bg-[var(--brand-blue-50)]"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                            group.expiredCount > 0
                              ? "border-[#B42318]/25 bg-[#FDE8E7] text-[#B42318]"
                              : "border-[#0B4A9E]/20 bg-[#E3EEFB] text-[#0B4A9E]"
                          }`}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--gray-900)]">
                              {company.name}
                            </span>
                            {parentCompany && (
                              <span className="inline-flex items-center gap-1 rounded bg-[#E0F2FE] px-2 py-0.5 text-[11px] font-medium text-[#0369A1]">
                                <Building2 className="h-3 w-3" />
                                Anak dari {parentCompany.name}
                              </span>
                            )}
                            {group.noPic && (
                              <span className="rounded bg-[#FDE8E7] px-2 py-0.5 text-[11px] font-medium text-[#B42318]">
                                Tidak dapat menerima reminder (PIC kosong)
                              </span>
                            )}
                          </div>

                          {/* Hitungan Jumlah Sertifikat & Keperluan Per Perusahaan */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {group.expiredCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#B42318]/25 bg-[#FDE8E7] px-2.5 py-0.5 text-[11px] font-semibold text-[#B42318] tabular-nums">
                                <OctagonAlert className="h-3 w-3" />
                                {group.expiredCount} Kedaluwarsa
                              </span>
                            )}
                            {group.expiring90Count > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#9A5B00]/25 bg-[#FFF4DB] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A5B00] tabular-nums">
                                <ClockAlert className="h-3 w-3" />
                                {group.expiring90Count} Akan Jatuh Tempo
                                {group.expiring30Count > 0
                                  ? ` (${group.expiring30Count} ≤30 hr)`
                                  : ""}
                              </span>
                            )}
                            {group.inRenewalCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#0B4A9E]/20 bg-[#E3EEFB] px-2.5 py-0.5 text-[11px] font-semibold text-[#0B4A9E] tabular-nums">
                                <RefreshCw className="h-3 w-3" />
                                {group.inRenewalCount} Dalam Perpanjangan
                              </span>
                            )}
                            {group.inspectionDueCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[11px] font-medium text-[#3730A3] tabular-nums">
                                <Wrench className="h-3 w-3" />
                                {group.inspectionDueCount} Inspeksi Berkala
                              </span>
                            )}
                            {group.noFollowupCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gray-100)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--gray-700)] tabular-nums">
                                {group.noFollowupCount} Belum follow-up
                              </span>
                            )}
                            {group.pendingSubmissions.length > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-medium text-[#92400E] tabular-nums">
                                {group.pendingSubmissions.length} Permintaan
                                menunggu
                              </span>
                            )}
                            {group.pendingPoOrders.length > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#E3EEFB] px-2.5 py-0.5 text-[11px] font-medium text-[#0B4A9E] tabular-nums">
                                {group.pendingPoOrders.length} PO perlu proses
                              </span>
                            )}
                          </div>

                          <p className="text-[11px] text-[var(--gray-500)]">
                            {company.code ? `${company.code} · ` : ""}
                            PIC: {company.pic_name || "-"} · AO:{" "}
                            {ao?.full_name || "Belum ditentukan"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 pl-10 sm:pl-0">
                        <div className="text-right">
                          <p className="text-xs font-bold text-[var(--gray-900)] tabular-nums">
                            {group.certs.length} Sertifikat
                          </p>
                          {group.mostUrgent ? (
                            <p
                              className={`text-[11px] font-semibold tabular-nums ${
                                group.mostUrgent.daysLeft < 0
                                  ? "text-[#B42318]"
                                  : "text-[#9A5B00]"
                              }`}
                            >
                              {group.mostUrgent.daysLeft < 0
                                ? `Terlewat ${Math.abs(group.mostUrgent.daysLeft)} hr`
                                : `${group.mostUrgent.daysLeft} hr lagi`}{" "}
                              · {formatDateId(group.mostUrgent.cert.valid_until)}
                            </p>
                          ) : (
                            <p className="text-[11px] text-[#0B4A9E] font-medium">
                              Order / Permintaan aktif
                            </p>
                          )}
                        </div>
                        <span className="rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--gray-700)]">
                          {isExpanded ? "Tutup" : "Cek Detail"}
                        </span>
                      </div>
                    </button>

                    {/* Panel Expand: Checklist Keperluan Admin & Daftar Sertifikat Perusahaan */}
                    {isExpanded && (
                      <div className="border-t border-[var(--gray-200)] bg-[var(--gray-50)] px-5 py-4 space-y-4">
                        {/* Box Ringkasan Keperluan Admin Perusahaan */}
                        <div className="rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-white p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gray-900)]">
                              <ClipboardList className="h-4 w-4 text-[#0B4A9E]" />
                              <span>
                                Keperluan Admin yang Perlu Diperhatikan (
                                {company.name})
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link href={`/perusahaan/${company.id}`}>
                                <Button size="sm" variant="secondary">
                                  Profil Perusahaan
                                </Button>
                              </Link>
                              {canManageOrder && (
                                <Link
                                  href={`/order?tab=submissions&new=1&companyId=${company.id}`}
                                >
                                  <Button size="sm">
                                    + Buat Permintaan Perpanjangan
                                  </Button>
                                </Link>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
                            <div className="rounded-[var(--radius-sm)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-2.5">
                              <p className="font-semibold text-[var(--gray-700)]">
                                Kontak Reminder PIC
                              </p>
                              {group.noPic ? (
                                <p className="mt-1 text-[#B42318] font-medium">
                                  Email &amp; WA PIC kosong —{" "}
                                  <Link
                                    href={`/perusahaan/${company.id}`}
                                    className="underline"
                                  >
                                    Lengkapi segera
                                  </Link>
                                </p>
                              ) : (
                                <p className="mt-1 text-[var(--gray-600)] break-all">
                                  {company.pic_email || "-"} ·{" "}
                                  {company.pic_whatsapp || "-"}
                                </p>
                              )}
                              {group.failedReminders > 0 && (
                                <p className="mt-1 text-[11px] font-medium text-[#B42318]">
                                  {group.failedReminders} reminder gagal kirim ·{" "}
                                  <Link href="/reminder" className="underline">
                                    Cek Log
                                  </Link>
                                </p>
                              )}
                            </div>

                            <div className="rounded-[var(--radius-sm)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-2.5">
                              <p className="font-semibold text-[var(--gray-700)]">
                                Follow-up &amp; Dokumen
                              </p>
                              <p className="mt-1 text-[var(--gray-600)] tabular-nums">
                                {group.noFollowupCount > 0 ? (
                                  <span className="font-medium text-[#9A5B00]">
                                    {group.noFollowupCount} sertifikat belum
                                    follow-up
                                  </span>
                                ) : (
                                  <span className="text-[#0F7B3F] font-medium">
                                    Semua sudah punya follow-up
                                  </span>
                                )}
                              </p>
                              <p className="mt-1 text-[11px] text-[var(--gray-500)] tabular-nums">
                                {group.missingDocCertCount > 0
                                  ? `${group.missingDocCertCount} sertifikat belum ada file arsip`
                                  : "Semua file sertifikat tersedia"}
                                {" · "}
                                <Link
                                  href="/follow-up"
                                  className="text-[#0B4A9E] underline"
                                >
                                  Papan Follow-up
                                </Link>
                              </p>
                            </div>

                            <div className="rounded-[var(--radius-sm)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-2.5">
                              <p className="font-semibold text-[var(--gray-700)]">
                                Permintaan, PO &amp; Order Aktif
                              </p>
                              <p className="mt-1 text-[var(--gray-600)] tabular-nums">
                                {group.pendingSubmissions.length} permintaan ·{" "}
                                {group.pendingPoOrders.length} menunggu PO ·{" "}
                                {group.activeOrders.length} order aktif
                              </p>
                              <p className="mt-1 text-[11px]">
                                <Link
                                  href="/order"
                                  className="font-medium text-[#0B4A9E] underline"
                                >
                                  Buka Modul Permintaan &amp; Order →
                                </Link>
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Daftar Permintaan / PO Tertunda Perusahaan Ini (jika ada) */}
                        {(group.pendingSubmissions.length > 0 ||
                          group.pendingPoOrders.length > 0) && (
                          <div className="rounded-[var(--radius-md)] border border-[#9A5B00]/25 bg-[#FFFBEB] p-3 space-y-2">
                            <p className="text-xs font-semibold text-[#9A5B00]">
                              Permintaan &amp; PO Perusahaan yang Menunggu Tindak
                              Lanjut Admin:
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {group.pendingSubmissions.map((sub) => (
                                <Link
                                  key={sub.id}
                                  href="/order?tab=submissions"
                                  className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--gray-200)] bg-white px-2.5 py-1.5 text-xs hover:border-[#0B4A9E]"
                                >
                                  <span className="font-mono font-semibold text-[var(--gray-900)]">
                                    {sub.number}
                                  </span>
                                  <SubmissionStatusBadge status={sub.status} />
                                </Link>
                              ))}
                              {group.pendingPoOrders.map((ord) => (
                                <Link
                                  key={ord.id}
                                  href="/order?tab=po"
                                  className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--gray-200)] bg-white px-2.5 py-1.5 text-xs hover:border-[#0B4A9E]"
                                >
                                  <span className="font-mono font-semibold text-[var(--gray-900)]">
                                    {ord.number}
                                  </span>
                                  <PoStatusBadge status={ord.po_status} />
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Daftar Sertifikat Perusahaan Ini */}
                        {group.certs.length === 0 ? (
                          <div className="rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-white px-4 py-4 text-xs text-[var(--gray-500)]">
                            Tidak ada sertifikat kedaluwarsa/akan jatuh tempo pada
                            perusahaan ini (perlu tinjau Permintaan/PO di atas).
                          </div>
                        ) : (
                          <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-white divide-y divide-[var(--gray-100)]">
                            {group.certs.map((item) => {
                              const {
                                cert,
                                cType,
                                daysLeft,
                                inspectionDaysLeft,
                                isInspectionDue,
                                followup,
                                hasActiveFollowup,
                                linkedSub,
                                linkedOrder,
                                docCount,
                                requiredDocs,
                              } = item;

                              return (
                                <div
                                  key={cert.id}
                                  className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 hover:bg-[var(--gray-50)]"
                                >
                                  <div className="min-w-0 flex-1 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Link
                                        href={`/sertifikat/${cert.id}`}
                                        className="text-sm font-semibold text-[var(--gray-900)] hover:text-[var(--primary)] tabular-nums"
                                      >
                                        {cert.certificate_number}
                                      </Link>
                                      <CertStatusBadge status={cert.status} />
                                      {followup ? (
                                        <FollowupStageBadge
                                          stage={followup.stage}
                                        />
                                      ) : (
                                        <span className="rounded-full bg-[#FFF4DB] px-2 py-0.5 text-[11px] font-medium text-[#9A5B00]">
                                          Belum ada follow-up
                                        </span>
                                      )}
                                      {linkedOrder && (
                                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--gray-700)]">
                                          <span className="font-mono font-medium">
                                            {linkedOrder.number}
                                          </span>
                                          <OrderStatusBadge
                                            status={linkedOrder.status}
                                          />
                                        </span>
                                      )}
                                      {!linkedOrder && linkedSub && (
                                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--gray-700)]">
                                          <span className="font-mono font-medium">
                                            {linkedSub.number}
                                          </span>
                                          <SubmissionStatusBadge
                                            status={linkedSub.status}
                                          />
                                        </span>
                                      )}
                                    </div>

                                    <p className="text-xs text-[var(--gray-700)]">
                                      {cType?.name || "Jenis tidak diketahui"}
                                      {cert.object_description
                                        ? ` · ${cert.object_description}`
                                        : ""}
                                      {cert.location ? ` (${cert.location})` : ""}
                                    </p>

                                    {/* Catatan Keperluan Per Sertifikat */}
                                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--gray-600)]">
                                      <span
                                        className={`inline-flex items-center gap-1 ${
                                          docCount === 0
                                            ? "font-medium text-[#B42318]"
                                            : "text-[var(--gray-600)]"
                                        }`}
                                      >
                                        {docCount === 0 && (
                                          <FileWarning className="h-3 w-3" />
                                        )}
                                        Arsip dokumen: {docCount} file
                                      </span>
                                      {isInspectionDue &&
                                        cert.next_inspection_date && (
                                          <span className="rounded bg-[#EEF2FF] px-2 py-0.5 font-medium text-[#3730A3] tabular-nums">
                                            Inspeksi berkala:{" "}
                                            {formatDateId(
                                              cert.next_inspection_date
                                            )}{" "}
                                            (
                                            {inspectionDaysLeft !== null &&
                                            inspectionDaysLeft < 0
                                              ? `lewat ${Math.abs(inspectionDaysLeft)} hr`
                                              : `${inspectionDaysLeft} hr lagi`}
                                            )
                                          </span>
                                        )}
                                      {!hasActiveFollowup &&
                                        !linkedSub &&
                                        requiredDocs.length > 0 && (
                                          <span className="text-[var(--gray-500)]">
                                            Syarat perpanjangan:{" "}
                                            {requiredDocs.join(", ")}
                                          </span>
                                        )}
                                      {cert.reminder_paused_until && (
                                        <span className="rounded bg-[var(--gray-100)] px-2 py-0.5 text-[var(--gray-600)]">
                                          Reminder dijeda s.d.{" "}
                                          {formatDateId(
                                            cert.reminder_paused_until
                                          )}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-3">
                                    <div className="text-right">
                                      <p
                                        className={`text-xs font-semibold tabular-nums ${
                                          daysLeft < 0
                                            ? "text-[#B42318]"
                                            : daysLeft <= 30
                                              ? "text-[#9A5B00]"
                                              : "text-[var(--gray-700)]"
                                        }`}
                                      >
                                        {daysLeft < 0
                                          ? `Lewat ${Math.abs(daysLeft)} hari`
                                          : `${daysLeft} hari lagi`}
                                      </p>
                                      <p className="text-[11px] text-[var(--gray-500)] tabular-nums">
                                        {formatDateId(cert.valid_until)}
                                      </p>
                                    </div>
                                    <Link href={`/sertifikat/${cert.id}`}>
                                      <Button size="sm" variant="secondary">
                                        Detail
                                      </Button>
                                    </Link>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Widget Status Reminder & Realtime */}
        <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--gray-900)]">
                Status Mesin Reminder
              </h2>
              <MailCheck className="h-5 w-5 text-[var(--brand-blue-500)]" />
            </div>
            <p className="mt-0.5 text-xs text-[var(--gray-500)]">
              Jadwal otomatis harian pukul 07.00 WIB
            </p>

            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between rounded-[var(--radius-md)] bg-[#E7F6EC] px-3.5 py-2.5">
                <span className="text-xs font-medium text-[#0F7B3F]">
                  Terkirim hari ini
                </span>
                <span className="text-base font-bold text-[#0F7B3F] tabular-nums">
                  {reminderStats.sentToday}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-[var(--radius-md)] bg-[#FFF4DB] px-3.5 py-2.5">
                <span className="text-xs font-medium text-[#9A5B00]">
                  Menunggu jadwal (Antri)
                </span>
                <span className="text-base font-bold text-[#9A5B00] tabular-nums">
                  {reminderStats.queued}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-[var(--radius-md)] bg-[#FDE8E7] px-3.5 py-2.5">
                <span className="text-xs font-medium text-[#B42318]">
                  Gagal kirim (≥ 3x coba)
                </span>
                <span className="text-base font-bold text-[#B42318] tabular-nums">
                  {reminderStats.failed}
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-[var(--gray-200)] pt-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--gray-500)]">Sinkronisasi Portal</span>
              <span className="font-medium text-[var(--gray-900)]">
                {realtimeState === "connected"
                  ? "Terhubung (Live)"
                  : realtimeState === "reconnecting"
                  ? "Menyambung ulang…"
                  : "Terputus"}
              </span>
            </div>
            <Link href="/reminder" className="block">
              <Button variant="secondary" size="sm" className="w-full">
                Lihat Log Reminder ({reminderStats.totalSent} terkirim)
              </Button>
            </Link>
          </div>
        </section>
      </div>

      {/* Grafik Jatuh Tempo 12 Bulan & Jenis Sertifikasi */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--gray-900)]">
                Proyeksi Jatuh Tempo 12 Bulan ke Depan
              </h2>
              <p className="text-xs text-[var(--gray-500)]">
                Jumlah sertifikat aktif & akan jatuh tempo berdasarkan bulan berakhir
              </p>
            </div>
            <button
              type="button"
              onClick={() => setChartAsTable(!chartAsTable)}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--gray-300)] px-2.5 py-1.5 text-xs font-medium text-[var(--gray-700)] hover:bg-[var(--gray-50)] cursor-pointer"
            >
              {chartAsTable ? (
                <>
                  <BarChart2 className="h-3.5 w-3.5" /> Tampilkan Grafik
                </>
              ) : (
                <>
                  <Table2 className="h-3.5 w-3.5" /> Tabel Alternatif
                </>
              )}
            </button>
          </div>

          {chartAsTable ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--gray-50)] text-[var(--gray-500)] uppercase">
                  <tr>
                    <th className="px-3 py-2">Bulan</th>
                    <th className="px-3 py-2 text-right">Jumlah Sertifikat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-100)]">
                  {monthlyExpiry.map((m) => (
                    <tr key={m.key}>
                      <td className="px-3 py-2 font-medium">{m.label}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {m.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex h-52 items-end gap-2 pt-6">
              {monthlyExpiry.map((m) => {
                const heightPct = Math.round((m.total / maxMonthly) * 100);
                return (
                  <div
                    key={m.key}
                    className="flex flex-1 flex-col items-center gap-1.5 h-full justify-end"
                  >
                    <span className="text-xs font-semibold text-[var(--gray-700)] tabular-nums">
                      {m.total > 0 ? m.total : ""}
                    </span>
                    <div className="w-full flex items-end justify-center flex-1">
                      <div
                        style={{
                          height: `${m.total > 0 ? Math.max(heightPct, 10) : 4}%`,
                        }}
                        className={`w-full max-w-[34px] rounded-t-[4px] transition-all ${
                          m.total > 0
                            ? "bg-[var(--brand-blue-500)] hover:bg-[var(--brand-blue-700)]"
                            : "bg-[var(--gray-200)]"
                        }`}
                        title={`${m.label}: ${m.total} sertifikat`}
                      />
                    </div>
                    <span className="text-[10px] text-[var(--gray-500)] -rotate-30 sm:rotate-0 truncate max-w-full">
                      {m.label.slice(0, 3)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Per Jenis Sertifikasi */}
        <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)]">
          <h2 className="text-base font-semibold text-[var(--gray-900)]">
            Sertifikat per Jenis Layanan
          </h2>
          <p className="text-xs text-[var(--gray-500)]">
            Distribusi sertifikat aktif & berjalan saat ini
          </p>

          <div className="mt-4 space-y-3.5">
            {byCertType.length === 0 ? (
              <p className="text-xs text-[var(--gray-500)] py-4 text-center">
                Belum ada sertifikat aktif tercatat.
              </p>
            ) : (
              byCertType.map((item) => {
                const totalActive = Math.max(
                  1,
                  byCertType.reduce((acc, x) => acc + x.count, 0)
                );
                const pct = Math.round((item.count / totalActive) * 100);
                return (
                  <div key={item.id}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--gray-700)] truncate pr-2">
                        {item.code} — {item.name}
                      </span>
                      <span className="font-semibold text-[var(--gray-900)] tabular-nums shrink-0">
                        {item.count}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--gray-100)]">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full rounded-full bg-[var(--brand-cyan-500)]"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
