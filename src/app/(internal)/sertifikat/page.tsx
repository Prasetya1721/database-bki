"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileUp,
  Mail,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { CertStatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CertificateNumberBuilder } from "@/components/certificates/CertificateNumberBuilder";
import { InspectorSelectInput } from "@/components/certificates/InspectorSelectInput";
import { RegisterNoInput } from "@/components/certificates/RegisterNoInput";
import {
  formatPkcNumber,
  getPkcTypeDefaults,
  parsePkcNumberParts,
  resolveLatestRegisterNo,
} from "@/lib/certificate-numbering";
import {
  getChildCompanies,
  getCompanyScopeIds,
  getParentCompany,
} from "@/lib/company-hierarchy";
import { diffDays, formatDateId, todayWibStr } from "@/lib/date-wib";
import { hasPermission } from "@/lib/rbac";
import { Certificate, CertStatus } from "@/lib/types";

function CertificatesRegistryInner() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status") || "all";

  const { data, refresh, notifyToast, highlightedIds } = useAppData();

  const [search, setSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [includeSubCompanies, setIncludeSubCompanies] = useState(true);
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [aoFilter, setAoFilter] = useState("all");
  const [dueRange, setDueRange] = useState<"all" | "30" | "90" | "expired">(
    "all"
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sendingBulk, setSendingBulk] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // State modal edit
  const [editingCert, setEditingCert] = useState<Certificate | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    company_id: "",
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

  // State modal hapus
  const [deletingCert, setDeletingCert] = useState<Certificate | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);

  const today = todayWibStr();

  const aoList = useMemo(
    () =>
      (data?.staff_profiles ?? []).filter(
        (s) =>
          s.status === "aktif" &&
          (s.role === "marketing" ||
            s.role === "super_admin" ||
            s.role === "admin_data")
      ),
    [data]
  );

  const selectedHasChildren = useMemo(() => {
    if (!data || companyFilter === "all") return false;
    return getChildCompanies(data.companies, companyFilter).length > 0;
  }, [data, companyFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const companies = data?.companies ?? [];
    const companyScope =
      companyFilter !== "all"
        ? includeSubCompanies
          ? getCompanyScopeIds(companies, companyFilter)
          : new Set([companyFilter])
        : null;

    return (data?.certificates ?? []).filter((c) => {
      if (companyScope && !companyScope.has(c.company_id)) {
        return false;
      }
      if (typeFilter !== "all" && c.certificate_type_id !== typeFilter) {
        return false;
      }
      if (statusFilter !== "all" && c.status !== statusFilter) {
        return false;
      }
      if (aoFilter !== "all" && c.account_officer_id !== aoFilter) {
        return false;
      }
      const left = diffDays(c.valid_until, today);
      if (dueRange === "30" && (left < 0 || left > 30)) return false;
      if (dueRange === "90" && (left < 0 || left > 90)) return false;
      if (dueRange === "expired" && left >= 0) return false;

      if (q) {
        const co = data?.companies.find((x) => x.id === c.company_id);
        const hay = `${c.certificate_number} ${c.object_description ?? ""} ${
          c.location ?? ""
        } ${co?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    data,
    search,
    companyFilter,
    includeSubCompanies,
    typeFilter,
    statusFilter,
    aoFilter,
    dueRange,
    today,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = useMemo(
    () =>
      filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE
      ),
    [filtered, currentPage]
  );

  useEffect(() => {
    setPage(1);
  }, [search, companyFilter, typeFilter, statusFilter, aoFilter, dueRange]);

  if (!data) return null;

  const canWrite = hasPermission(data.currentUser.role, "certificate:write");
  const canDelete = hasPermission(data.currentUser.role, "certificate:delete");
  const canRemind = hasPermission(
    data.currentUser.role,
    "reminder:send_manual"
  );

  function openEdit(cert: Certificate) {
    setEditingCert(cert);
    setEditError(null);
    const fallbackReg = resolveLatestRegisterNo(
      data!.certificates,
      cert.company_id
    );
    setEditForm({
      company_id: cert.company_id,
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
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCert) return;
    setEditError(null);
    if (!editForm.valid_until || editForm.valid_until <= editForm.issue_date) {
      setEditError("Tanggal expired harus setelah tanggal terbit.");
      return;
    }

    setEditSaving(true);
    try {
      const res = await fetch(`/api/certificates/${editingCert.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editForm, version: editingCert.version }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEditError(json.error || "Gagal menyimpan perubahan sertifikat.");
        notifyToast("error", json.error || "Gagal menyimpan perubahan sertifikat.");
        return;
      }
      notifyToast("success", "Data sertifikat berhasil diperbarui.");
      setEditingCert(null);
      await refresh();
    } finally {
      setEditSaving(false);
    }
  }

  function openDelete(cert: Certificate) {
    setDeletingCert(cert);
    setDeleteReason("");
  }

  async function submitDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!deletingCert) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/certificates/${deletingCert.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: deleteReason }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menghapus sertifikat.");
        return;
      }
      setSelectedIds((prev) => {
        if (!prev.has(deletingCert.id)) return prev;
        const next = new Set(prev);
        next.delete(deletingCert.id);
        return next;
      });
      notifyToast("info", "Sertifikat berhasil dihapus.");
      setDeletingCert(null);
      setDeleteReason("");
      await refresh();
    } finally {
      setDeleting(false);
    }
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    if (
      filtered.length > 0 &&
      filtered.every((c) => selectedIds.has(c.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((c) => c.id)));
    }
  }

  async function handleBulkReminder() {
    if (selectedIds.size === 0) return;
    setSendingBulk(true);
    try {
      const res = await fetch("/api/certificates/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_reminder",
          certificate_ids: Array.from(selectedIds),
          channel: "EMAIL",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal mengirim reminder massal.");
        return;
      }
      notifyToast(
        "success",
        `Reminder massal diproses: ${json.sent} terkirim, ${json.failed} gagal.`
      );
      setSelectedIds(new Set());
      await refresh();
    } finally {
      setSendingBulk(false);
    }
  }

  function exportExcel() {
    const rows = filtered.map((c, idx) => {
      const co = data!.companies.find((x) => x.id === c.company_id);
      const t = data!.certificate_types.find(
        (x) => x.id === c.certificate_type_id
      );
      return {
        "No.": c.register_no || String(idx + 1),
        "Code Reg Perusahaan": co?.code ?? "-",
        "Nama Perusahaan": co?.name ?? "-",
        "Nomor Produksi": c.certificate_number,
        "Nama Objek": c.object_description || t?.name || "-",
        "Tanggal Terbit": formatDateId(c.issue_date),
        "Tanggal Expired": formatDateId(c.valid_until),
        "Sisa Hari": diffDays(c.valid_until, today),
        Keterangan: c.keterangan || c.status,
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Registri Sertifikat");
    XLSX.writeFile(wb, `Registri-Sertifikat-BKI-Komersil-${today}.xlsx`);
  }

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
            Registri Sertifikat
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Seluruh sertifikat jasa komersil BKI Cabang Pontianak (status dihitung otomatis WIB)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={exportExcel}>
            <Download className="h-4 w-4" />
            Ekspor Excel
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Cetak / PDF
          </Button>
          {canWrite && (
            <>
              <Link href="/sertifikat/import">
                <Button variant="secondary">
                  <FileUp className="h-4 w-4" />
                  Import Excel
                </Button>
              </Link>
              <Link href="/sertifikat/baru">
                <Button>
                  <Plus className="h-4 w-4" />
                  + Sertifikat
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Header cetak resmi sesuai desain.md 9.2 */}
      <div className="hidden print-only mb-4 border-b-2 border-[#0A2540] pb-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-base font-bold text-[#0A2540]">
              BKI KOMERSIL · CABANG PONTIANAK
            </p>
            <p className="text-xs text-[#475467]">
              Laporan Daftar Registri Sertifikat · Dicetak {formatDateId(today)} (WIB)
            </p>
          </div>
          <p className="text-xs text-[#475467]">
            Total: {filtered.length} sertifikat
          </p>
        </div>
      </div>

      {/* Toolbar Filter */}
      <div className="no-print space-y-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-500)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor sertifikat, perusahaan, objek…"
              className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
          >
            <option value="all">Semua Perusahaan</option>
            {data.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
          >
            <option value="all">Semua Jenis</option>
            {data.certificate_types
              .filter(
                (t) =>
                  t.is_active ||
                  data.certificates.some((c) => c.certificate_type_id === t.id)
              )
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} — {t.name}
                </option>
              ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
          >
            <option value="all">Semua Status</option>
            {(
              [
                ["AKTIF", "Aktif"],
                ["AKAN_JATUH_TEMPO", "Akan Jatuh Tempo"],
                ["KEDALUWARSA", "Kedaluwarsa"],
                ["DALAM_PERPANJANGAN", "Dalam Perpanjangan"],
                ["DIPERPANJANG", "Diperpanjang"],
                ["DICABUT", "Dicabut"],
              ] as [CertStatus, string][]
            ).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={dueRange}
            onChange={(e) =>
              setDueRange(e.target.value as "all" | "30" | "90" | "expired")
            }
            className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
          >
            <option value="all">Semua Jatuh Tempo</option>
            <option value="30">≤ 30 hari lagi</option>
            <option value="90">≤ 90 hari lagi</option>
            <option value="expired">Sudah kedaluwarsa</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3 text-xs text-[var(--gray-500)]">
            <span>
              Menampilkan{" "}
              <strong className="text-[var(--gray-900)] tabular-nums">
                {filtered.length}
              </strong>{" "}
              sertifikat
            </span>
            <select
              value={aoFilter}
              onChange={(e) => setAoFilter(e.target.value)}
              className="h-8 rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-2 text-xs"
            >
              <option value="all">Semua AO</option>
              {aoList.map((ao) => (
                <option key={ao.id} value={ao.id}>
                  AO: {ao.full_name}
                </option>
              ))}
            </select>
            {selectedHasChildren && (
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B4A9E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSubCompanies}
                  onChange={(e) => setIncludeSubCompanies(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[var(--gray-300)]"
                />
                Sertakan sub-perusahaan
              </label>
            )}
          </div>

          {canRemind && selectedIds.size > 0 && (
            <Button
              size="sm"
              loading={sendingBulk}
              loadingText="Mengirim…"
              onClick={handleBulkReminder}
            >
              <Mail className="h-3.5 w-3.5" />
              Kirim Reminder ({selectedIds.size} terpilih)
            </Button>
          )}
        </div>
      </div>

      {/* Tabel Data Desktop */}
      <div className="hidden md:block overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
              <tr>
                <th className="no-print w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua baris"
                    checked={
                      filtered.length > 0 &&
                      filtered.every((c) => selectedIds.has(c.id))
                    }
                    onChange={toggleAllVisible}
                    className="h-4 w-4 rounded border-[var(--gray-300)]"
                  />
                </th>
                <th className="px-4 py-3">No.</th>
                <th className="px-4 py-3">Code Reg Perusahaan</th>
                <th className="px-4 py-3">Nama Perusahaan</th>
                <th className="px-4 py-3">Nomor Produksi</th>
                <th className="px-4 py-3">Nama Objek</th>
                <th className="px-4 py-3">Tanggal Terbit</th>
                <th className="px-4 py-3">Tanggal Expired</th>
                <th className="px-4 py-3 text-right">Sisa Hari</th>
                <th className="px-4 py-3">Keterangan</th>
                <th className="no-print px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gray-200)] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-14 text-center text-sm text-[var(--gray-500)]"
                  >
                    <FileSpreadsheet className="mx-auto mb-2 h-8 w-8 text-[var(--gray-300)]" />
                    Belum ada sertifikat yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                paginated.map((cert, idx) => {
                  const co = data.companies.find(
                    (c) => c.id === cert.company_id
                  );
                  const cType = data.certificate_types.find(
                    (t) => t.id === cert.certificate_type_id
                  );
                  const left = diffDays(cert.valid_until, today);
                  const isClosed =
                    cert.status === "DIPERPANJANG" || cert.status === "DICABUT";

                  return (
                    <tr
                      key={cert.id}
                      className={`h-12 hover:bg-[var(--brand-blue-50)] ${
                        highlightedIds.has(cert.id) ? "realtime-row-highlight" : ""
                      }`}
                    >
                      <td className="no-print px-4 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${cert.certificate_number}`}
                          checked={selectedIds.has(cert.id)}
                          onChange={() => toggleOne(cert.id)}
                          className="h-4 w-4 rounded border-[var(--gray-300)]"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-[var(--gray-700)] tabular-nums whitespace-nowrap">
                        {cert.register_no || idx + 1}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-[var(--gray-700)] tabular-nums whitespace-nowrap">
                        {co?.code ?? "-"}
                      </td>
                      <td className="px-4 py-2.5 max-w-[240px]">
                        {(() => {
                          const parentCo = co
                            ? getParentCompany(data.companies, co)
                            : null;
                          return (
                            <>
                              <Link
                                href={`/perusahaan/${cert.company_id}`}
                                className="block font-medium text-[var(--gray-900)] hover:text-[var(--primary)] truncate"
                              >
                                {co?.name || "—"}
                              </Link>
                              {parentCo && (
                                <span className="block text-[11px] text-[var(--gray-500)] truncate">
                                  Sub dari {parentCo.name}
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-2.5 font-semibold tabular-nums whitespace-nowrap">
                        <Link
                          href={`/sertifikat/${cert.id}`}
                          className="text-[var(--primary)] hover:underline"
                        >
                          {cert.certificate_number}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-[var(--gray-800)]">
                        {cert.object_description || cType?.name || "—"}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-[var(--gray-900)] tabular-nums whitespace-nowrap">
                        {formatDateId(cert.issue_date)}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-[var(--gray-900)] tabular-nums whitespace-nowrap">
                        {formatDateId(cert.valid_until)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right text-xs font-semibold tabular-nums whitespace-nowrap ${
                          isClosed
                            ? "text-[var(--gray-500)]"
                            : left < 0
                            ? "text-[#B42318]"
                            : left <= 90
                            ? "text-[#9A5B00]"
                            : "text-[#0F7B3F]"
                        }`}
                      >
                        {isClosed ? "—" : left}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {cert.keterangan ? (
                          <span className="inline-flex items-center rounded px-2.5 py-0.5 text-xs font-semibold bg-[#D92D20] text-white">
                            {cert.keterangan}
                          </span>
                        ) : (
                          <CertStatusBadge status={cert.status} />
                        )}
                      </td>
                      <td className="no-print px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Link
                            href={`/sertifikat/${cert.id}`}
                            className="text-xs font-medium text-[var(--primary)] hover:underline"
                          >
                            Detail
                          </Link>
                          {canWrite && cert.status !== "DICABUT" && (
                            <button
                              type="button"
                              onClick={() => openEdit(cert)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gray-700)] hover:text-[var(--primary)] hover:underline cursor-pointer"
                              title={`Edit ${cert.certificate_number}`}
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => openDelete(cert)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                              title={`Hapus ${cert.certificate_number}`}
                            >
                              <Trash2 className="h-3 w-3" />
                              Hapus
                            </button>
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

      {/* Kartu Ponsel */}
      <div className="space-y-3 md:hidden">
        {paginated.length === 0 ? (
          <p className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-8 text-center text-sm text-[var(--gray-500)]">
            Belum ada sertifikat di halaman ini.
          </p>
        ) : (
          paginated.map((cert) => {
          const co = data.companies.find((c) => c.id === cert.company_id);
          const left = diffDays(cert.valid_until, today);
          return (
            <div
              key={cert.id}
              className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]"
            >
              <div className="flex items-start justify-between gap-2">
                <Link
                  href={`/sertifikat/${cert.id}`}
                  className="font-semibold text-[var(--primary)] tabular-nums hover:underline"
                >
                  {cert.certificate_number}
                </Link>
                <CertStatusBadge status={cert.status} />
              </div>
              <p className="mt-1 text-sm font-medium text-[var(--gray-900)]">
                {co?.name}
              </p>
              <div className="mt-2 flex items-center justify-between text-xs text-[var(--gray-500)] tabular-nums">
                <span>Berlaku s.d. {formatDateId(cert.valid_until)}</span>
                <span className="font-semibold">
                  {left < 0 ? `Lewat ${Math.abs(left)} hr` : `${left} hr lagi`}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-end gap-3 border-t border-[var(--gray-100)] pt-2.5">
                <Link
                  href={`/sertifikat/${cert.id}`}
                  className="text-xs font-medium text-[var(--primary)] hover:underline"
                >
                  Detail
                </Link>
                {canWrite && cert.status !== "DICABUT" && (
                  <button
                    type="button"
                    onClick={() => openEdit(cert)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gray-700)] hover:text-[var(--primary)] cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => openDelete(cert)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Hapus
                  </button>
                )}
              </div>
            </div>
          );
          })
        )}
      </div>

      {/* Paginasi */}
      <div className="flex items-center justify-between gap-3 text-xs text-[var(--gray-500)]">
        <span>
          Halaman <strong className="text-[var(--gray-900)]">{currentPage}</strong> dari{" "}
          <strong className="text-[var(--gray-900)]">{totalPages}</strong>
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={currentPage === 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Sebelumnya
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={currentPage === totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Berikutnya
          </Button>
        </div>
      </div>

      {/* Modal Edit Sertifikat */}
      <Modal
        open={Boolean(editingCert)}
        onClose={() => setEditingCert(null)}
        title="Edit Sertifikat"
        subtitle={
          editingCert
            ? `Perbarui data sertifikat ${editingCert.certificate_number} (Versi #${editingCert.version}).`
            : undefined
        }
        size="lg"
      >
        <form onSubmit={submitEdit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Perusahaan <span className="text-[var(--danger)]">*</span>
              </label>
              <select
                required
                value={editForm.company_id}
                onChange={(e) =>
                  setEditForm({ ...editForm, company_id: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                {data.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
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
                value={editForm.certificate_type_id}
                onChange={(e) => {
                  const nextTypeId = e.target.value;
                  const t = data.certificate_types.find(
                    (x) => x.id === nextTypeId
                  );
                  const pkcParts = parsePkcNumberParts(
                    editForm.certificate_number
                  );
                  const defaults = getPkcTypeDefaults(t?.code);
                  setEditForm({
                    ...editForm,
                    certificate_type_id: nextTypeId,
                    certificate_number: pkcParts
                      ? formatPkcNumber({
                          ...pkcParts,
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
                    (t) => t.is_active || t.id === editForm.certificate_type_id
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
                key={editingCert?.id ?? "edit-cert"}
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
                  )?.code
                }
                issueDate={editForm.issue_date}
                existingDbNumbers={data.certificates
                  .filter((c) => c.id !== editingCert?.id)
                  .map((c) => c.certificate_number)}
                masterCatalog={data.master_catalog}
              />
            </div>

            <RegisterNoInput
              value={editForm.register_no}
              onChange={(nextVal) =>
                setEditForm({ ...editForm, register_no: nextVal })
              }
              latestRegisterNo={resolveLatestRegisterNo(
                data.certificates,
                editForm.company_id
              )}
            />

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Account Officer
              </label>
              <select
                value={editForm.account_officer_id}
                onChange={(e) =>
                  setEditForm({ ...editForm, account_officer_id: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                <option value="">-- Sesuai Perusahaan --</option>
                {aoList.map((ao) => (
                  <option key={ao.id} value={ao.id}>
                    {ao.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <InspectorSelectInput
                value={editForm.inspector_name}
                onChange={(nextVal) =>
                  setEditForm({ ...editForm, inspector_name: nextVal })
                }
                inspectors={data.master_catalog?.inspectors ?? []}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Objek / Instalasi / Alat
              </label>
              <input
                type="text"
                value={editForm.object_description}
                onChange={(e) =>
                  setEditForm({ ...editForm, object_description: e.target.value })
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
                  setEditForm({ ...editForm, location: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Tanggal Terbit <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                type="date"
                required
                value={editForm.issue_date}
                onChange={(e) =>
                  setEditForm({ ...editForm, issue_date: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Tanggal Expired <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                type="date"
                required
                value={editForm.valid_until}
                onChange={(e) =>
                  setEditForm({ ...editForm, valid_until: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Inspeksi Berkala Berikutnya (Opsional)
              </label>
              <input
                type="date"
                value={editForm.next_inspection_date}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    next_inspection_date: e.target.value,
                  })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
              />
            </div>
          </div>

          {editError && (
            <p className="rounded-[var(--radius-md)] border border-[#B42318]/25 bg-[#FDE8E7] px-3 py-2 text-xs font-medium text-[#B42318]">
              {editError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--gray-200)] pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditingCert(null)}
            >
              Batal
            </Button>
            <Button type="submit" loading={editSaving}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Hapus Sertifikat */}
      <Modal
        open={Boolean(deletingCert)}
        onClose={() => setDeletingCert(null)}
        title="Hapus Sertifikat"
        subtitle={
          deletingCert
            ? `Sertifikat ${deletingCert.certificate_number} akan diarsipkan (soft delete) dan sisa reminder terjadwal akan dibatalkan.`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={submitDelete} className="space-y-4">
          <div className="flex items-start gap-2 rounded-md bg-[#FDE8E7] p-3 text-xs text-[#B42318]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Data yang dihapus tetap tercatat pada Audit Log dan tidak tampil di registri aktif.
            </span>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Alasan Penghapusan <span className="text-[var(--danger)]">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Misal: Duplikasi entri atau salah input sertifikat."
              className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeletingCert(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="danger" loading={deleting}>
              <Trash2 className="h-4 w-4" />
              Hapus Sertifikat
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function CertificatesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Memuat registri…</div>}>
      <CertificatesRegistryInner />
    </Suspense>
  );
}
