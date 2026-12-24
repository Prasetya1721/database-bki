"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  GitBranch,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  getChildCompanies,
  getParentCompany,
  wouldCreateHierarchyCycle,
} from "@/lib/company-hierarchy";
import { hasPermission } from "@/lib/rbac";
import { Company } from "@/lib/types";

function CompaniesPageInner() {
  const searchParams = useSearchParams();
  const preParentId = searchParams.get("parentId");

  const { data, refresh, notifyToast, highlightedIds } = useAppData();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "aktif" | "nonaktif">("all");
  const [expandedParentIds, setExpandedParentIds] = useState<string[]>([]);
  const [aoFilter, setAoFilter] = useState<string>("all");

  const toggleExpandParent = (id: string) => {
    setExpandedParentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [saving, setSaving] = useState(false);
  const [handledPreParent, setHandledPreParent] = useState(false);

  const [deletingCompany, setDeletingCompany] = useState<Company | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    code: "",
    name: "",
    parent_company_id: "",
    npwp: "",
    address: "",
    city: "Pontianak",
    province: "Kalimantan Barat",
    industry: "",
    pic_name: "",
    pic_title: "",
    pic_email: "",
    pic_whatsapp: "",
    backup_pic_name: "",
    backup_pic_email: "",
    backup_pic_whatsapp: "",
    account_officer_id: "",
    status: "aktif" as "aktif" | "nonaktif",
  });

  const aoList = useMemo(
    () =>
      (data?.staff_profiles ?? []).filter(
        (s) =>
          s.status === "aktif" &&
          (s.role === "marketing" || s.role === "super_admin" || s.role === "admin_data")
      ),
    [data]
  );

  const hasActiveFilter = Boolean(
    search.trim() || statusFilter !== "all" || aoFilter !== "all"
  );

  const matchesSingleCompany = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (co: Company) => {
      if (statusFilter !== "all" && co.status !== statusFilter) return false;
      if (aoFilter !== "all" && co.account_officer_id !== aoFilter) return false;
      if (q) {
        const hay = `${co.name} ${co.code ?? ""} ${co.city ?? ""} ${co.pic_name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };
  }, [search, statusFilter, aoFilter]);

  // Daftar utama hanya menampilkan perusahaan induk / mandiri (yang belum terikat induk).
  // Anak perusahaan akan tampil saat perusahaan induknya diklik (atau otomatis jika pencarian/filter cocok ke anak).
  const parentEntries = useMemo(() => {
    const list = data?.companies ?? [];
    const byId = new Set(list.map((c) => c.id));
    const topLevels = list.filter(
      (co) => !co.parent_company_id || !byId.has(co.parent_company_id)
    );

    const collectTree = (
      parentId: string,
      depth: number,
      visited = new Set<string>()
    ): { company: Company; depth: number }[] => {
      const children = getChildCompanies(list, parentId);
      const out: { company: Company; depth: number }[] = [];
      for (const ch of children) {
        if (visited.has(ch.id)) continue;
        visited.add(ch.id);
        out.push({ company: ch, depth });
        out.push(...collectTree(ch.id, depth + 1, visited));
      }
      return out;
    };

    return topLevels
      .map((parent) => {
        const allDescendants = collectTree(
          parent.id,
          1,
          new Set([parent.id])
        );
        const selfMatches = matchesSingleCompany(parent);
        const matchedDescendants = allDescendants.filter((d) =>
          matchesSingleCompany(d.company)
        );
        const visibleDescendants = hasActiveFilter
          ? matchedDescendants.length > 0
            ? matchedDescendants
            : selfMatches
              ? allDescendants
              : []
          : allDescendants;

        return {
          parent,
          allDescendants,
          visibleDescendants,
          hasMatchedDescendant:
            hasActiveFilter && matchedDescendants.length > 0,
          shouldShow: selfMatches || matchedDescendants.length > 0,
        };
      })
      .filter((entry) => entry.shouldShow);
  }, [data, matchesSingleCompany, hasActiveFilter]);

  useEffect(() => {
    if (!data || !preParentId || handledPreParent) return;
    if (!hasPermission(data.currentUser.role, "company:write")) return;
    const parent = data.companies.find((c) => c.id === preParentId);
    if (parent) {
      setHandledPreParent(true);
      setEditing(null);
      setForm({
        code: "",
        name: "",
        parent_company_id: parent.id,
        npwp: "",
        address: parent.address ?? "",
        city: parent.city ?? "Pontianak",
        province: parent.province ?? "Kalimantan Barat",
        industry: parent.industry ?? "",
        pic_name: "",
        pic_title: "",
        pic_email: "",
        pic_whatsapp: "",
        backup_pic_name: "",
        backup_pic_email: "",
        backup_pic_whatsapp: "",
        account_officer_id: parent.account_officer_id ?? aoList[0]?.id ?? "",
        status: "aktif",
      });
      setModalOpen(true);
    }
  }, [data, preParentId, handledPreParent, aoList]);

  if (!data) return null;
  const canCreate = hasPermission(data.currentUser.role, "company:write");

  function openCreate(parentId = "") {
    const parent = parentId
      ? data!.companies.find((c) => c.id === parentId)
      : null;
    setEditing(null);
    setForm({
      code: "",
      name: "",
      parent_company_id: parentId,
      npwp: "",
      address: parent?.address ?? "",
      city: parent?.city ?? "Pontianak",
      province: parent?.province ?? "Kalimantan Barat",
      industry: parent?.industry ?? "",
      pic_name: "",
      pic_title: "",
      pic_email: "",
      pic_whatsapp: "",
      backup_pic_name: "",
      backup_pic_email: "",
      backup_pic_whatsapp: "",
      account_officer_id: parent?.account_officer_id ?? aoList[0]?.id ?? "",
      status: "aktif",
    });
    setModalOpen(true);
  }

  function openEdit(co: Company) {
    setEditing(co);
    setForm({
      code: co.code ?? "",
      name: co.name,
      parent_company_id: co.parent_company_id ?? "",
      npwp: co.npwp ?? "",
      address: co.address ?? "",
      city: co.city ?? "",
      province: co.province ?? "Kalimantan Barat",
      industry: co.industry ?? "",
      pic_name: co.pic_name ?? "",
      pic_title: co.pic_title ?? "",
      pic_email: co.pic_email ?? "",
      pic_whatsapp: co.pic_whatsapp ?? "",
      backup_pic_name: co.backup_pic_name ?? "",
      backup_pic_email: co.backup_pic_email ?? "",
      backup_pic_whatsapp: co.backup_pic_whatsapp ?? "",
      account_officer_id: co.account_officer_id ?? "",
      status: co.status,
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/companies/${editing.id}` : "/api/companies";
      const method = editing ? "PATCH" : "POST";
      const payload = editing ? { ...form, version: editing.version } : form;
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan perusahaan.");
        return;
      }
      notifyToast(
        "success",
        editing
          ? "Data perusahaan diperbarui."
          : "Perusahaan baru berhasil ditambahkan."
      );
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  const canEditCompany = (co: Company) => {
    if (canCreate) return true;
    return (
      hasPermission(data.currentUser.role, "company:pic_edit") &&
      co.account_officer_id === data.currentUser.id
    );
  };

  function openDelete(co: Company) {
    setDeletingCompany(co);
    setDeleteReason("");
  }

  async function submitDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!deletingCompany) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/companies/${deletingCompany.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: deleteReason }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menghapus perusahaan.");
        return;
      }
      notifyToast(
        "info",
        json.archivedCertificates > 0
          ? `Perusahaan dihapus & ${json.archivedCertificates} sertifikat terkait diarsipkan.`
          : "Perusahaan berhasil dihapus."
      );
      setDeletingCompany(null);
      setDeleteReason("");
      await refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
            Manajemen Perusahaan Customer
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Data pemilik sertifikat, kontak PIC, Account Officer, dan akses Portal Customer
          </p>
        </div>

        {canCreate && (
          <Button onClick={() => openCreate()}>
            <Plus className="h-4 w-4" />
            Tambah Perusahaan
          </Button>
        )}
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-500)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama perusahaan, kode, kota, atau PIC…"
            className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "all" | "aktif" | "nonaktif")
          }
          className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
        >
          <option value="all">Semua Status</option>
          <option value="aktif">Aktif</option>
          <option value="nonaktif">Nonaktif</option>
        </select>

        <select
          value={aoFilter}
          onChange={(e) => setAoFilter(e.target.value)}
          className="h-10 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
        >
          <option value="all">Semua Account Officer</option>
          {aoList.map((ao) => (
            <option key={ao.id} value={ao.id}>
              {ao.full_name}
            </option>
          ))}
        </select>

        {parentEntries.some((e) => e.allDescendants.length > 0) && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              const withChildrenIds = parentEntries
                .filter((e) => e.allDescendants.length > 0)
                .map((e) => e.parent.id);
              const allExpanded = withChildrenIds.every((id) =>
                expandedParentIds.includes(id)
              );
              setExpandedParentIds(allExpanded ? [] : withChildrenIds);
            }}
          >
            <GitBranch className="h-4 w-4" />
            {parentEntries
              .filter((e) => e.allDescendants.length > 0)
              .every((e) => expandedParentIds.includes(e.parent.id))
              ? "Tutup Semua Anak"
              : "Tampilkan Semua Anak"}
          </Button>
        )}
      </div>

      {/* Tabel desktop */}
      <div className="hidden md:block overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)]">
              <tr>
                <th className="px-4 py-3">Perusahaan Induk (Klik untuk Anak)</th>
                <th className="px-4 py-3">PIC Utama</th>
                <th className="px-4 py-3">Kontak Reminder</th>
                <th className="px-4 py-3">Account Officer</th>
                <th className="px-4 py-3 text-right">Sertifikat</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gray-200)] text-sm">
              {parentEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-sm text-[var(--gray-500)]"
                  >
                    Tidak ada perusahaan yang cocok dengan pencarian.
                  </td>
                </tr>
              ) : (
                parentEntries.map((entry) => {
                  const {
                    parent: co,
                    allDescendants,
                    visibleDescendants,
                    hasMatchedDescendant,
                  } = entry;
                  const isExpanded =
                    expandedParentIds.includes(co.id) || hasMatchedDescendant;

                  const renderCompanyCells = (
                    rowCo: Company,
                    depth: number
                  ) => {
                    const isParent = depth === 0;
                    const certCount = data.certificates.filter(
                      (c) =>
                        c.company_id === rowCo.id &&
                        c.status !== "DIPERPANJANG" &&
                        c.status !== "DICABUT"
                    ).length;
                    const descendantIds = isParent && allDescendants.length > 0
                      ? new Set(allDescendants.map((d) => d.company.id))
                      : null;
                    const subCertCount = descendantIds
                      ? data.certificates.filter(
                          (c) =>
                            descendantIds.has(c.company_id) &&
                            c.status !== "DIPERPANJANG" &&
                            c.status !== "DICABUT"
                        ).length
                      : 0;
                    const ao = data.staff_profiles.find(
                      (s) => s.id === rowCo.account_officer_id
                    );
                    const noContact =
                      !rowCo.pic_email &&
                      !rowCo.pic_whatsapp &&
                      !rowCo.backup_pic_email &&
                      !rowCo.backup_pic_whatsapp;
                    const immediateParent = !isParent
                      ? getParentCompany(data.companies, rowCo)
                      : null;

                    return (
                      <tr
                        key={rowCo.id}
                        onClick={
                          isParent
                            ? () => toggleExpandParent(rowCo.id)
                            : undefined
                        }
                        className={`${
                          isParent
                            ? `cursor-pointer ${
                                isExpanded
                                  ? "bg-[#F2F7FD]"
                                  : "hover:bg-[var(--brand-blue-50)]"
                              }`
                            : "bg-[#F8FAFC] hover:bg-[#EFF5FC]"
                        } ${
                          highlightedIds.has(rowCo.id)
                            ? "realtime-row-highlight"
                            : ""
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div
                            className="flex items-start gap-2"
                            style={{
                              paddingLeft:
                                depth > 0 ? `${depth * 20}px` : undefined,
                            }}
                          >
                            {isParent ? (
                              <span
                                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                  allDescendants.length > 0
                                    ? "border-[#0B4A9E]/30 bg-white text-[#0B4A9E]"
                                    : "border-[var(--gray-300)] bg-white text-[var(--gray-400)]"
                                }`}
                                title={
                                  allDescendants.length > 0
                                    ? "Klik untuk lihat anak perusahaan"
                                    : "Belum ada anak perusahaan"
                                }
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                              </span>
                            ) : (
                              <CornerDownRight className="mt-1 h-3.5 w-3.5 shrink-0 text-[#0B4A9E]" />
                            )}

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isParent ? (
                                  <span className="font-semibold text-[var(--gray-900)]">
                                    {rowCo.name}
                                  </span>
                                ) : (
                                  <Link
                                    href={`/perusahaan/${rowCo.id}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="font-semibold text-[var(--gray-900)] hover:text-[var(--primary)]"
                                  >
                                    {rowCo.name}
                                  </Link>
                                )}
                                {isParent && allDescendants.length > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E3EEFB] px-2 py-0.5 text-[10px] font-semibold text-[#0B4A9E]">
                                    <GitBranch className="h-3 w-3" />
                                    {allDescendants.length} Anak Perusahaan
                                  </span>
                                )}
                                {!isParent && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E0F2FE] px-2 py-0.5 text-[10px] font-medium text-[#0369A1]">
                                    Anak Perusahaan
                                    {depth > 1 && immediateParent
                                      ? ` · ${immediateParent.name}`
                                      : ""}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[var(--gray-500)]">
                                {rowCo.code || "—"} · {rowCo.city || "-"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--gray-900)]">
                            {rowCo.pic_name || "—"}
                          </p>
                          <p className="text-xs text-[var(--gray-500)]">
                            {rowCo.pic_title || "-"}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {noContact ? (
                            <span className="inline-flex items-center gap-1 rounded bg-[#FDE8E7] px-2 py-0.5 text-xs font-medium text-[#B42318]">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Tidak dapat menerima reminder
                            </span>
                          ) : (
                            <div className="space-y-0.5 text-xs text-[var(--gray-700)]">
                              {rowCo.pic_email && (
                                <p className="flex items-center gap-1.5">
                                  <Mail className="h-3.5 w-3.5 text-[var(--gray-500)]" />
                                  {rowCo.pic_email}
                                </p>
                              )}
                              {rowCo.pic_whatsapp && (
                                <p className="flex items-center gap-1.5 tabular-nums">
                                  <Phone className="h-3.5 w-3.5 text-[var(--gray-500)]" />
                                  {rowCo.pic_whatsapp}
                                </p>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--gray-700)]">
                          {ao?.full_name || "Belum ditentukan"}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          <span>{certCount}</span>
                          {subCertCount > 0 && (
                            <span className="block text-[11px] font-normal text-[#0B4A9E]">
                              +{subCertCount} anak ({certCount + subCertCount}{" "}
                              total)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              rowCo.status === "aktif"
                                ? "bg-[#E7F6EC] text-[#0F7B3F]"
                                : "bg-[#EEF0F3] text-[#475467]"
                            }`}
                          >
                            {rowCo.status === "aktif" ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                        <td
                          className="px-4 py-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-2.5">
                            <Link
                              href={`/perusahaan/${rowCo.id}`}
                              className="text-xs font-medium text-[var(--primary)] hover:underline"
                            >
                              Detail
                            </Link>
                            {canEditCompany(rowCo) && (
                              <button
                                type="button"
                                onClick={() => openEdit(rowCo)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gray-700)] hover:text-[var(--primary)] hover:underline cursor-pointer"
                                title={`Edit ${rowCo.name}`}
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                            )}
                            {canCreate && (
                              <button
                                type="button"
                                onClick={() => openDelete(rowCo)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                                title={`Hapus ${rowCo.name}`}
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  };

                  return (
                    <React.Fragment key={co.id}>
                      {renderCompanyCells(co, 0)}
                      {isExpanded && (
                        <>
                          {visibleDescendants.length === 0 ? (
                            <tr className="bg-[#F8FAFC]">
                              <td colSpan={7} className="px-4 py-3 pl-12 text-xs text-[var(--gray-500)]">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span>
                                    Belum ada anak perusahaan di bawah{" "}
                                    <strong className="text-[var(--gray-700)]">
                                      {co.name}
                                    </strong>
                                    .
                                  </span>
                                  <div className="flex items-center gap-3">
                                    <Link
                                      href={`/perusahaan/${co.id}`}
                                      className="font-medium text-[var(--primary)] hover:underline"
                                    >
                                      Lihat Detail Induk →
                                    </Link>
                                    {canCreate && (
                                      <button
                                        type="button"
                                        onClick={() => openCreate(co.id)}
                                        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[#0B4A9E]/30 bg-white px-2.5 py-1 font-medium text-[#0B4A9E] hover:bg-[#E3EEFB] cursor-pointer"
                                      >
                                        <Plus className="h-3 w-3" />
                                        Tambah Anak Perusahaan
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            <>
                              {visibleDescendants.map((desc) =>
                                renderCompanyCells(desc.company, desc.depth)
                              )}
                              {canCreate && (
                                <tr className="bg-[#F8FAFC]">
                                  <td colSpan={7} className="px-4 py-2 pl-12 text-xs">
                                    <button
                                      type="button"
                                      onClick={() => openCreate(co.id)}
                                      className="inline-flex items-center gap-1 font-medium text-[#0B4A9E] hover:underline cursor-pointer"
                                    >
                                      <Plus className="h-3 w-3" />
                                      Tambah Anak Perusahaan di bawah {co.name}
                                    </button>
                                  </td>
                                </tr>
                              )}
                            </>
                          )}
                        </>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Kartu bertumpuk ponsel */}
      <div className="space-y-3 md:hidden">
        {parentEntries.map((entry) => {
          const {
            parent: co,
            allDescendants,
            visibleDescendants,
            hasMatchedDescendant,
          } = entry;
          const isExpanded =
            expandedParentIds.includes(co.id) || hasMatchedDescendant;
          const certCount = data.certificates.filter(
            (c) =>
              c.company_id === co.id &&
              c.status !== "DIPERPANJANG" &&
              c.status !== "DICABUT"
          ).length;

          return (
            <div
              key={co.id}
              className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]"
            >
              <button
                type="button"
                onClick={() => toggleExpandParent(co.id)}
                className="flex w-full items-start justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-start gap-2">
                  {isExpanded ? (
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-[#0B4A9E]" />
                  ) : (
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gray-500)]" />
                  )}
                  <div>
                    <p className="font-semibold text-[var(--gray-900)]">
                      {co.name}
                    </p>
                    {allDescendants.length > 0 && (
                      <p className="mt-0.5 text-[11px] font-medium text-[#0B4A9E]">
                        Induk · {allDescendants.length} Anak Perusahaan (ketuk
                        untuk lihat)
                      </p>
                    )}
                  </div>
                </div>
                <span className="text-xs font-semibold text-[var(--gray-700)] tabular-nums shrink-0">
                  {certCount} sertifikat
                </span>
              </button>

              <p className="mt-1 pl-6 text-xs text-[var(--gray-500)]">
                PIC: {co.pic_name || "-"} · {co.pic_email || "Email kosong"}
              </p>

              {isExpanded && (
                <div className="mt-3 space-y-2 border-t border-[var(--gray-100)] pt-3 pl-4">
                  {visibleDescendants.length === 0 ? (
                    <p className="text-xs text-[var(--gray-500)]">
                      Belum ada anak perusahaan.
                    </p>
                  ) : (
                    visibleDescendants.map(({ company: child }) => {
                      const childCerts = data.certificates.filter(
                        (c) =>
                          c.company_id === child.id &&
                          c.status !== "DIPERPANJANG" &&
                          c.status !== "DICABUT"
                      ).length;
                      return (
                        <div
                          key={child.id}
                          className="rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[#F8FAFC] p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Link
                              href={`/perusahaan/${child.id}`}
                              className="font-semibold text-[var(--gray-900)] hover:text-[var(--primary)]"
                            >
                              {child.name}
                            </Link>
                            <span className="font-medium tabular-nums">
                              {childCerts} sertifikat
                            </span>
                          </div>
                          <p className="mt-0.5 text-[var(--gray-500)]">
                            {child.code || "—"} · PIC: {child.pic_name || "-"}
                          </p>
                          <div className="mt-2 flex justify-end gap-3">
                            <Link
                              href={`/perusahaan/${child.id}`}
                              className="font-medium text-[var(--primary)] hover:underline"
                            >
                              Detail
                            </Link>
                            {canEditCompany(child) && (
                              <button
                                type="button"
                                onClick={() => openEdit(child)}
                                className="font-medium text-[var(--gray-700)]"
                              >
                                Edit
                              </button>
                            )}
                            {canCreate && (
                              <button
                                type="button"
                                onClick={() => openDelete(child)}
                                className="font-medium text-[#B42318]"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  {canCreate && (
                    <button
                      type="button"
                      onClick={() => openCreate(co.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4A9E] hover:underline"
                    >
                      <Plus className="h-3 w-3" />
                      Tambah Anak Perusahaan
                    </button>
                  )}
                </div>
              )}

              <div className="mt-3 flex items-center justify-end gap-3 border-t border-[var(--gray-100)] pt-2.5">
                <Link
                  href={`/perusahaan/${co.id}`}
                  className="text-xs font-medium text-[var(--primary)] hover:underline"
                >
                  Detail
                </Link>
                {canEditCompany(co) && (
                  <button
                    type="button"
                    onClick={() => openEdit(co)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gray-700)] hover:text-[var(--primary)] cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                )}
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => openDelete(co)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Hapus
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Tambah / Edit Perusahaan */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Ubah Data Perusahaan" : "Tambah Perusahaan Baru"}
        subtitle={
          !canCreate && editing
            ? "Anda login sebagai Marketing — hanya kontak PIC yang dapat diubah."
            : "Lengkapi data legal perusahaan dan kontak PIC untuk pengiriman reminder."
        }
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Kode Customer
              </label>
              <input
                type="text"
                disabled={!canCreate}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="Otomatis jika dikosongkan"
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Nama Perusahaan <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                type="text"
                required
                disabled={!canCreate}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Perusahaan Induk (Opsional — isi jika ini Sub / Anak Perusahaan)
              </label>
              <select
                disabled={!canCreate}
                value={form.parent_company_id}
                onChange={(e) =>
                  setForm({ ...form, parent_company_id: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm disabled:bg-[var(--gray-100)]"
              >
                <option value="">
                  -- Tidak Ada (Perusahaan Induk / Mandiri) --
                </option>
                {data.companies
                  .filter(
                    (c) =>
                      !editing ||
                      !wouldCreateHierarchyCycle(data.companies, editing.id, c.id)
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code || "-"})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                NPWP
              </label>
              <input
                type="text"
                disabled={!canCreate}
                value={form.npwp}
                onChange={(e) => setForm({ ...form, npwp: e.target.value })}
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Bidang Usaha
              </label>
              <input
                type="text"
                disabled={!canCreate}
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Alamat
              </label>
              <input
                type="text"
                disabled={!canCreate}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Kota / Kabupaten
              </label>
              <input
                type="text"
                disabled={!canCreate}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm disabled:bg-[var(--gray-100)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Account Officer BKI
              </label>
              <select
                disabled={!canCreate}
                value={form.account_officer_id}
                onChange={(e) =>
                  setForm({ ...form, account_officer_id: e.target.value })
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm disabled:bg-[var(--gray-100)]"
              >
                <option value="">-- Pilih AO --</option>
                {aoList.map((ao) => (
                  <option key={ao.id} value={ao.id}>
                    {ao.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border-t border-[var(--gray-200)] pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--gray-500)] mb-3">
              Kontak PIC Utama & Cadangan
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Nama PIC
                </label>
                <input
                  type="text"
                  value={form.pic_name}
                  onChange={(e) =>
                    setForm({ ...form, pic_name: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Jabatan PIC
                </label>
                <input
                  type="text"
                  value={form.pic_title}
                  onChange={(e) =>
                    setForm({ ...form, pic_title: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Email PIC (untuk Reminder)
                </label>
                <input
                  type="email"
                  value={form.pic_email}
                  onChange={(e) =>
                    setForm({ ...form, pic_email: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  WhatsApp PIC
                </label>
                <input
                  type="text"
                  value={form.pic_whatsapp}
                  onChange={(e) =>
                    setForm({ ...form, pic_whatsapp: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Nama PIC Cadangan
                </label>
                <input
                  type="text"
                  value={form.backup_pic_name}
                  onChange={(e) =>
                    setForm({ ...form, backup_pic_name: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Email PIC Cadangan
                </label>
                <input
                  type="email"
                  value={form.backup_pic_email}
                  onChange={(e) =>
                    setForm({ ...form, backup_pic_email: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>
            </div>
          </div>

          {canCreate && (
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Status Perusahaan
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({
                    ...form,
                    status: e.target.value as "aktif" | "nonaktif",
                  })
                }
                className="mt-1 h-10 w-44 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
              >
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2.5 border-t border-[var(--gray-200)] pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Hapus Perusahaan */}
      <Modal
        open={Boolean(deletingCompany)}
        onClose={() => setDeletingCompany(null)}
        title="Hapus Perusahaan"
        subtitle={
          deletingCompany
            ? `Perusahaan ${deletingCompany.name} akan diarsipkan (soft delete) dan tercatat di Audit Log.`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={submitDelete} className="space-y-4">
          {(() => {
            const linkedCerts = deletingCompany
              ? data.certificates.filter(
                  (c) => c.company_id === deletingCompany.id
                ).length
              : 0;
            const childCount = deletingCompany
              ? getChildCompanies(data.companies, deletingCompany.id).length
              : 0;
            return (
              <div className="flex items-start gap-2 rounded-md bg-[#FDE8E7] p-3 text-xs text-[#B42318]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {linkedCerts > 0
                    ? `Perusahaan ini memiliki ${linkedCerts} sertifikat terdaftar. Menghapus perusahaan juga akan mengarsipkan seluruh sertifikat tersebut dan membatalkan reminder yang masih mengantri.`
                    : "Data perusahaan yang dihapus tetap tersimpan pada jejak Audit Log dan tidak ditampilkan di daftar aktif."}
                  {childCount > 0 &&
                    ` (${childCount} sub-perusahaan di bawahnya akan dilepas menjadi perusahaan mandiri dan sertifikatnya tetap dipertahankan.)`}
                </span>
              </div>
            );
          })()}

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Alasan Penghapusan <span className="text-[var(--danger)]">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Misal: Duplikasi data perusahaan atau customer sudah tidak aktif."
              className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] p-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeletingCompany(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="danger" loading={deleting}>
              <Trash2 className="h-4 w-4" />
              Hapus Perusahaan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function CompaniesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Memuat daftar perusahaan…</div>}>
      <CompaniesPageInner />
    </Suspense>
  );
}
