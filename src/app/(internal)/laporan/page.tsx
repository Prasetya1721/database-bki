"use client";

import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { Download, Printer } from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { Logo } from "@/components/brand/Logo";
import { CertStatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  addDays,
  diffDays,
  formatDateId,
  formatDateTimeWib,
  formatNumberId,
  todayWibStr,
} from "@/lib/date-wib";

export default function LaporanPage() {
  const { data } = useAppData();
  const today = todayWibStr();

  const [fromDate, setFromDate] = useState(addDays(today, -30));
  const [toDate, setToDate] = useState(addDays(today, 90));

  const dueCerts = useMemo(() => {
    if (!data) return [];
    return data.certificates
      .filter(
        (c) =>
          c.status !== "DIPERPANJANG" &&
          c.status !== "DICABUT" &&
          c.valid_until >= fromDate &&
          c.valid_until <= toDate
      )
      .sort((a, b) => a.valid_until.localeCompare(b.valid_until));
  }, [data, fromDate, toDate]);

  const reminderRecap = useMemo(() => {
    const rems = data?.reminders ?? [];
    const sent = rems.filter((r) => r.status === "TERKIRIM").length;
    const queued = rems.filter((r) => r.status === "ANTRI").length;
    const failed = rems.filter((r) => r.status === "GAGAL").length;
    const cancelled = rems.filter((r) => r.status === "DIBATALKAN").length;
    const totalAttempted = sent + failed;
    const rate =
      totalAttempted > 0 ? Math.round((sent / totalAttempted) * 100) : 100;
    return { sent, queued, failed, cancelled, rate };
  }, [data]);

  const aoRecap = useMemo(() => {
    if (!data) return [];
    const aos = data.staff_profiles.filter(
      (s) =>
        s.role === "marketing" ||
        s.role === "super_admin" ||
        s.role === "admin_data"
    );
    return aos
      .map((ao) => {
        const managed = data.certificates.filter(
          (c) => c.account_officer_id === ao.id
        );
        const renewed = managed.filter(
          (c) => c.status === "DIPERPANJANG" || c.renewed_from_id !== null
        ).length;
        const inProgress = managed.filter(
          (c) => c.status === "DALAM_PERPANJANGAN"
        ).length;
        const expired = managed.filter(
          (c) => c.status === "KEDALUWARSA"
        ).length;
        return {
          ao,
          total: managed.length,
          renewed,
          inProgress,
          expired,
        };
      })
      .filter((x) => x.total > 0);
  }, [data]);

  if (!data) return null;

  function exportReportExcel() {
    const wb = XLSX.utils.book_new();

    const ws1 = XLSX.utils.json_to_sheet(
      dueCerts.map((c) => {
        const co = data!.companies.find((x) => x.id === c.company_id);
        const t = data!.certificate_types.find(
          (x) => x.id === c.certificate_type_id
        );
        return {
          "Nomor Sertifikat": c.certificate_number,
          Perusahaan: co?.name ?? "-",
          Jenis: t?.name ?? "-",
          "Jatuh Tempo": formatDateId(c.valid_until),
          "Sisa Hari": diffDays(c.valid_until, today),
          Status: c.status,
        };
      })
    );
    XLSX.utils.book_append_sheet(wb, ws1, "Jatuh Tempo");

    const ws2 = XLSX.utils.json_to_sheet(
      aoRecap.map((row) => ({
        "Account Officer": row.ao.full_name,
        "Total Sertifikat": row.total,
        "Dalam Perpanjangan": row.inProgress,
        "Diperpanjang": row.renewed,
        Kedaluwarsa: row.expired,
      }))
    );
    XLSX.utils.book_append_sheet(wb, ws2, "Rekap Per AO");

    XLSX.writeFile(wb, `Laporan-CertTrack-BKI-Komersil-${today}.xlsx`);
  }

  return (
    <div className="space-y-6">
      {/* Header layar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
            Laporan & Rekapitulasi
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Daftar jatuh tempo per periode, efektivitas pengiriman reminder, dan kinerja perpanjangan per Account Officer
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" onClick={exportReportExcel}>
            <Download className="h-4 w-4" />
            Ekspor Excel
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Cetak / Simpan PDF
          </Button>
        </div>
      </div>

      {/* Kop Laporan Resmi untuk Print/PDF sesuai desain.md 9.2 */}
      <div className="hidden print-only border-b-2 border-[#0A2540] pb-4 mb-4">
        <div className="flex items-center justify-between">
          <Logo brand="bki" variant="color" height={34} />
          <div className="text-right text-xs text-[#475467]">
            <p className="font-semibold text-[#0A2540]">
              Laporan Operasional CertTrack · BKI Komersil Pontianak
            </p>
            <p>
              Periode: {formatDateId(fromDate)} s.d. {formatDateId(toDate)}
            </p>
            <p>Dicetak: {formatDateTimeWib(new Date().toISOString())}</p>
          </div>
        </div>
      </div>

      {/* Filter Periode */}
      <div className="no-print flex flex-wrap items-end gap-4 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
        <div>
          <label className="block text-xs font-medium text-[var(--gray-700)]">
            Jatuh Tempo Dari
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="mt-1 h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--gray-700)]">
            Sampai Tanggal
          </label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="mt-1 h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
          />
        </div>
      </div>

      {/* Rekap Reminder */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
          <p className="text-xs text-[var(--gray-500)]">Reminder Terkirim</p>
          <p className="mt-1 text-2xl font-bold text-[#0F7B3F] tabular-nums">
            {formatNumberId(reminderRecap.sent)}
          </p>
        </div>
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
          <p className="text-xs text-[var(--gray-500)]">Dalam Antrean</p>
          <p className="mt-1 text-2xl font-bold text-[#9A5B00] tabular-nums">
            {formatNumberId(reminderRecap.queued)}
          </p>
        </div>
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
          <p className="text-xs text-[var(--gray-500)]">Gagal Kirim</p>
          <p className="mt-1 text-2xl font-bold text-[#B42318] tabular-nums">
            {formatNumberId(reminderRecap.failed)}
          </p>
        </div>
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
          <p className="text-xs text-[var(--gray-500)]">Tingkat Keberhasilan</p>
          <p className="mt-1 text-2xl font-bold text-[var(--primary)] tabular-nums">
            {reminderRecap.rate}%
          </p>
        </div>
      </div>

      {/* Tabel 1: Jatuh Tempo per Periode */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white overflow-hidden shadow-[var(--shadow-sm)]">
        <div className="border-b border-[var(--gray-200)] px-5 py-4">
          <h2 className="text-base font-semibold text-[var(--gray-900)]">
            Daftar Sertifikat Jatuh Tempo ({formatDateId(fromDate)} –{" "}
            {formatDateId(toDate)})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] font-semibold uppercase text-[var(--gray-500)]">
              <tr>
                <th className="px-4 py-3">Nomor Sertifikat</th>
                <th className="px-4 py-3">Perusahaan</th>
                <th className="px-4 py-3">Jenis Sertifikasi</th>
                <th className="px-4 py-3">Jatuh Tempo</th>
                <th className="px-4 py-3 text-right">Sisa Hari</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gray-200)]">
              {dueCerts.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-[var(--gray-500)]"
                  >
                    Tidak ada sertifikat jatuh tempo pada rentang tanggal ini.
                  </td>
                </tr>
              ) : (
                dueCerts.map((c) => {
                  const co = data.companies.find((x) => x.id === c.company_id);
                  const t = data.certificate_types.find(
                    (x) => x.id === c.certificate_type_id
                  );
                  const left = diffDays(c.valid_until, today);
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-semibold tabular-nums">
                        {c.certificate_number}
                      </td>
                      <td className="px-4 py-2.5">{co?.name}</td>
                      <td className="px-4 py-2.5">{t?.name}</td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {formatDateId(c.valid_until)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                        {left < 0
                          ? `-${Math.abs(left)} hr`
                          : `${left} hr`}
                      </td>
                      <td className="px-4 py-2.5">
                        <CertStatusBadge status={c.status} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabel 2: Rekap Perpanjangan per AO */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white overflow-hidden shadow-[var(--shadow-sm)]">
        <div className="border-b border-[var(--gray-200)] px-5 py-4">
          <h2 className="text-base font-semibold text-[var(--gray-900)]">
            Rekapitulasi per Account Officer
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] font-semibold uppercase text-[var(--gray-500)]">
              <tr>
                <th className="px-4 py-3">Account Officer</th>
                <th className="px-4 py-3 text-right">Total Kelolaan</th>
                <th className="px-4 py-3 text-right">Dalam Perpanjangan</th>
                <th className="px-4 py-3 text-right">Sudah Diperpanjang</th>
                <th className="px-4 py-3 text-right">Kedaluwarsa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gray-200)]">
              {aoRecap.map((row) => (
                <tr key={row.ao.id}>
                  <td className="px-4 py-3 font-medium text-[var(--gray-900)]">
                    {row.ao.full_name}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {row.total}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#0B4A9E] font-medium">
                    {row.inProgress}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#0F7B3F] font-medium">
                    {row.renewed}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#B42318] font-medium">
                    {row.expired}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Footer Print resmi sesuai desain.md 9.2 */}
      <div className="hidden print-only border-t border-[var(--gray-300)] pt-4 mt-8">
        <div className="flex items-center justify-between text-[11px] text-[#475467]">
          <div className="flex items-center gap-4">
            <Logo brand="idsurvey" variant="color" height={20} />
            <Logo brand="danantara" variant="color" height={20} />
          </div>
          <p>
            PT Biro Klasifikasi Indonesia (Persero) · Cabang Komersil Pontianak
          </p>
        </div>
      </div>
    </div>
  );
}
