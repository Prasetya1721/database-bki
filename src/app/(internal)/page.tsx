"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClockAlert,
  FilePlus2,
  Inbox,
  MailCheck,
  OctagonAlert,
  Play,
  ReceiptText,
  RefreshCw,
  Table2,
  BarChart2,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { CertStatusBadge } from "@/components/ui/Badge";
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

  const today = todayWibStr();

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

  // Daftar "Perlu Tindakan Minggu Ini": jatuh tempo <= 30 hari & belum ada follow-up aktif
  const needAttention = useMemo(() => {
    if (!data) return [];
    return data.certificates
      .filter((c) => {
        if (c.status !== "AKAN_JATUH_TEMPO" && c.status !== "KEDALUWARSA") {
          return false;
        }
        const daysLeft = diffDays(c.valid_until, today);
        if (daysLeft > 30) return false;
        const openFu = data.followups.find(
          (f) =>
            f.certificate_id === c.id &&
            f.stage !== "BELUM_DIHUBUNGI" &&
            f.stage !== "BATAL"
        );
        return !openFu;
      })
      .sort((a, b) => a.valid_until.localeCompare(b.valid_until));
  }, [data, today]);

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

  // Distribusi per jenis sertifikasi
  const byCertType = useMemo(() => {
    if (!data) return [];
    return data.certificate_types
      .filter((t) => t.is_active)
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

      {/* Baris tengah: Perlu Tindakan Minggu Ini + Widget Status Reminder */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
          <div className="flex items-center justify-between border-b border-[var(--gray-200)] px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--gray-900)]">
                Perlu Tindakan Minggu Ini
              </h2>
              <p className="text-xs text-[var(--gray-500)]">
                Sertifikat jatuh tempo ≤ 30 hari yang belum memiliki follow-up aktif
              </p>
            </div>
            <Link
              href="/follow-up"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              Buka papan follow-up
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-[var(--gray-100)]">
            {needAttention.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-[var(--gray-500)]">
                Semua sertifikat jatuh tempo ≤ 30 hari sudah memiliki tindak lanjut aktif.
              </div>
            ) : (
              needAttention.map((cert) => {
                const company = data.companies.find(
                  (c) => c.id === cert.company_id
                );
                const cType = data.certificate_types.find(
                  (t) => t.id === cert.certificate_type_id
                );
                const daysLeft = diffDays(cert.valid_until, today);
                const noPic =
                  !company?.pic_email &&
                  !company?.pic_whatsapp &&
                  !company?.backup_pic_email;

                return (
                  <div
                    key={cert.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--brand-blue-50)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/sertifikat/${cert.id}`}
                          className="text-sm font-semibold text-[var(--gray-900)] hover:text-[var(--primary)] tabular-nums"
                        >
                          {cert.certificate_number}
                        </Link>
                        <CertStatusBadge status={cert.status} />
                        {noPic && (
                          <span className="rounded bg-[#FDE8E7] px-2 py-0.5 text-[11px] font-medium text-[#B42318]">
                            Tidak dapat menerima reminder
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--gray-700)] truncate">
                        {company?.name} · {cType?.name}
                      </p>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p
                          className={`text-xs font-semibold tabular-nums ${
                            daysLeft < 0 ? "text-[#B42318]" : "text-[#9A5B00]"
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
            {byCertType.map((item) => {
              const totalActive = Math.max(
                1,
                byCertType.reduce((acc, x) => acc + x.count, 0)
              );
              const pct = Math.round((item.count / totalActive) * 100);
              return (
                <div key={item.id}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--gray-700)] truncate pr-2">
                      {item.name}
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
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
