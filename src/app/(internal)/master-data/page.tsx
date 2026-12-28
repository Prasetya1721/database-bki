"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  Briefcase,
  Database,
  FileCode2,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { createDefaultMasterCatalog } from "@/lib/master-catalog-defaults";
import { hasPermission } from "@/lib/rbac";

type MasterTab = "products" | "documents" | "codes" | "inspectors";

const FALLBACK_CATALOG = createDefaultMasterCatalog();

export default function MasterDataPage() {
  const { data, refresh, notifyToast } = useAppData();
  const [tab, setTab] = useState<MasterTab>("products");
  const [search, setSearch] = useState("");
  const [inspectorPage, setInspectorPage] = useState(1);
  const [saving, setSaving] = useState(false);

  // Modal Tambah/Edit
  const [modalKind, setModalKind] = useState<
    "product" | "document_code" | "competency_code" | "market_code" | "inspector" | null
  >(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState("");
  const [formActive, setFormActive] = useState(true);

  const catalog = data?.master_catalog ?? FALLBACK_CATALOG;
  const canEdit = data ? hasPermission(data.currentUser.role, "master:write") : false;

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.products;
    return catalog.products.filter(
      (p) =>
        p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
    );
  }, [catalog.products, search]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.document_codes;
    return catalog.document_codes.filter(
      (d) =>
        d.code.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        (d.category ?? "").toLowerCase().includes(q)
    );
  }, [catalog.document_codes, search]);

  const filteredComps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.competency_codes;
    return catalog.competency_codes.filter(
      (c) =>
        c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
    );
  }, [catalog.competency_codes, search]);

  const filteredMarkets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.market_codes;
    return catalog.market_codes.filter(
      (m) =>
        m.code.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
    );
  }, [catalog.market_codes, search]);

  const filteredInspectors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.inspectors;
    return catalog.inspectors.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        (i.code ?? "").toLowerCase().includes(q) ||
        (i.specialization ?? "").toLowerCase().includes(q)
    );
  }, [catalog.inspectors, search]);

  const INSP_PAGE_SIZE = 25;
  const totalInspPages = Math.max(
    1,
    Math.ceil(filteredInspectors.length / INSP_PAGE_SIZE)
  );
  const currentInspPage = Math.min(inspectorPage, totalInspPages);
  const paginatedInspectors = filteredInspectors.slice(
    (currentInspPage - 1) * INSP_PAGE_SIZE,
    currentInspPage * INSP_PAGE_SIZE
  );

  if (!data) return null;

  function openCreate(
    kind: "product" | "document_code" | "competency_code" | "market_code" | "inspector"
  ) {
    setModalKind(kind);
    setEditId(null);
    setFormCode("");
    setFormName("");
    setFormCategory("");
    setFormActive(true);
  }

  function openEdit(
    kind: "product" | "document_code" | "competency_code" | "market_code" | "inspector",
    item: {
      id: string;
      code?: string | null;
      name: string;
      category?: string | null;
      specialization?: string | null;
      is_active: boolean;
    }
  ) {
    setModalKind(kind);
    setEditId(item.id);
    setFormCode(item.code ?? "");
    setFormName(item.name);
    setFormCategory(item.category ?? item.specialization ?? "");
    setFormActive(item.is_active);
  }

  async function saveModal(e: React.FormEvent) {
    e.preventDefault();
    if (!modalKind) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        kind: modalKind,
        id: editId ?? undefined,
        name: formName.trim(),
        is_active: formActive,
      };
      if (modalKind === "inspector") {
        payload.code = formCode.trim() || undefined;
        payload.specialization = formCategory.trim() || null;
      } else if (modalKind === "document_code") {
        payload.code = formCode.trim();
        payload.category = formCategory.trim() || null;
      } else {
        payload.code = formCode.trim().toUpperCase();
      }

      const res = await fetch("/api/master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan master data.");
        return;
      }
      notifyToast("success", "Master data berhasil disimpan.");
      setModalKind(null);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function toggleItemActive(
    kind: "product" | "document_code" | "competency_code" | "market_code" | "inspector",
    item: {
      id: string;
      code?: string | null;
      name: string;
      category?: string | null;
      specialization?: string | null;
      is_active: boolean;
    }
  ) {
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        id: item.id,
        code: item.code ?? undefined,
        name: item.name,
        category: item.category ?? undefined,
        specialization: item.specialization ?? undefined,
        is_active: !item.is_active,
      }),
    });
    if (res.ok) {
      notifyToast(
        "info",
        `"${item.name}" diubah menjadi ${!item.is_active ? "Aktif" : "Nonaktif"}.`
      );
      await refresh();
    }
  }

  async function deleteItem(
    kind: "product" | "document_code" | "competency_code" | "market_code" | "inspector",
    id: string,
    label: string
  ) {
    if (!window.confirm(`Hapus "${label}" dari Master Data?`)) return;
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, action: "delete", id }),
    });
    const json = await res.json();
    if (!res.ok) {
      notifyToast("error", json.error || "Gagal menghapus data.");
      return;
    }
    notifyToast("success", `"${label}" dihapus dari Master Data.`);
    await refresh();
  }

  async function resetDefaults() {
    if (
      !window.confirm(
        "Pulihkan seluruh daftar Master Data bawaan BKI (E01-E55, Kode Dokumen, L01-L13, P1-P9, dan Inspektur)?"
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "reset_master_catalog" }),
      });
      if (res.ok) {
        notifyToast("success", "Master Data BKI berhasil dipulihkan ke bawaan.");
        await refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--gray-900)] flex items-center gap-2">
            <Database className="h-6 w-6 text-[#0B4A9E]" />
            Master Data Layanan &amp; Inspektur BKI
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Kelola katalog Produk Sertifikat (E01–E55), Kode Dokumen (01, 02-03, 03), Kompetensi (L01–L13), Pasar (P1–P9), dan Daftar Inspektur yang tersinkron langsung ke form sertifikat.
          </p>
        </div>

        {canEdit && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={saving}
            onClick={resetDefaults}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Data Bawaan
          </Button>
        )}
      </div>

      {!canEdit && (
        <div className="rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[var(--gray-50)] px-4 py-2.5 text-xs text-[var(--gray-600)]">
          Mode baca: hanya <strong>Super Admin</strong> dan <strong>Developer</strong> yang dapat menambah, mengubah, atau menghapus Master Data.
        </div>
      )}

      {/* Ringkasan Kartu */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
          <p className="text-xs text-[var(--gray-500)]">Produk Sertifikat (E)</p>
          <p className="mt-1 text-2xl font-bold text-[var(--gray-900)] tabular-nums">
            {catalog.products.length}
          </p>
        </div>
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
          <p className="text-xs text-[var(--gray-500)]">Kode Dokumen</p>
          <p className="mt-1 text-2xl font-bold text-[var(--gray-900)] tabular-nums">
            {catalog.document_codes.length}
          </p>
        </div>
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
          <p className="text-xs text-[var(--gray-500)]">Kompetensi (L) &amp; Pasar (P)</p>
          <p className="mt-1 text-2xl font-bold text-[var(--gray-900)] tabular-nums">
            {catalog.competency_codes.length} + {catalog.market_codes.length}
          </p>
        </div>
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
          <p className="text-xs text-[var(--gray-500)]">Data Inspektur</p>
          <p className="mt-1 text-2xl font-bold text-[var(--gray-900)] tabular-nums">
            {catalog.inspectors.length}
          </p>
        </div>
      </div>

      {/* Tab & Pencarian */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gray-200)] pb-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            {
              id: "products" as const,
              label: `Produk (${catalog.products.length})`,
              Icon: PackageCheck,
            },
            {
              id: "documents" as const,
              label: `Kode Dokumen (${catalog.document_codes.length})`,
              Icon: FileCode2,
            },
            {
              id: "codes" as const,
              label: `Kompetensi & Pasar (${catalog.competency_codes.length + catalog.market_codes.length})`,
              Icon: Award,
            },
            {
              id: "inspectors" as const,
              label: `Inspektur (${catalog.inspectors.length})`,
              Icon: UserCheck,
            },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setInspectorPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                tab === id
                  ? "bg-[#0B4A9E] text-white"
                  : "bg-white border border-[var(--gray-200)] text-[var(--gray-700)] hover:bg-[var(--gray-50)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-400)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setInspectorPage(1);
            }}
            placeholder="Cari kode atau nama…"
            className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      {/* TAB 1: PRODUK SERTIFIKAT (E01 - E55) */}
      {tab === "products" && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--gray-200)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                Daftar Produk Sertifikat / Produksi (E01–E55)
              </h2>
              <p className="text-xs text-[var(--gray-500)]">
                Menampilkan {filteredProducts.length} produk layanan sertifikasi.
              </p>
            </div>
            {canEdit && (
              <Button size="sm" onClick={() => openCreate("product")}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Produk
              </Button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                <tr>
                  <th className="w-24 px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Produk / Layanan</th>
                  <th className="w-28 px-4 py-3">Status</th>
                  {canEdit && <th className="w-32 px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gray-200)]">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[var(--brand-blue-50)]/50">
                    <td className="px-4 py-2.5 font-mono text-xs font-bold text-[#0B4A9E]">
                      {p.code}
                    </td>
                    <td className="px-4 py-2.5 text-xs sm:text-sm text-[var(--gray-900)]">
                      {p.name}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => void toggleItemActive("product", p)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          p.is_active
                            ? "bg-[#E7F6EC] text-[#0F7B3F]"
                            : "bg-[#EEF0F3] text-[#475467]"
                        } ${canEdit ? "cursor-pointer" : "cursor-default"}`}
                      >
                        {p.is_active ? "Aktif" : "Nonaktif"}
                      </button>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEdit("product", p)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gray-700)] hover:text-[#0B4A9E] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteItem("product", p.id, `${p.code} - ${p.name}`)
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: KODE DOKUMEN */}
      {tab === "documents" && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--gray-200)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                Master Kode Dokumen Layanan Jasa
              </h2>
              <p className="text-xs text-[var(--gray-500)]">
                Kode dokumen (01, 02-03, 03, dll.) tampil pada pilihan segmen nomor sertifikat.
              </p>
            </div>
            {canEdit && (
              <Button size="sm" onClick={() => openCreate("document_code")}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Kode Dokumen
              </Button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                <tr>
                  <th className="w-28 px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama / Keterangan Dokumen</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="w-28 px-4 py-3">Status</th>
                  {canEdit && <th className="w-32 px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gray-200)]">
                {filteredDocs.map((d) => (
                  <tr key={d.id} className="hover:bg-[var(--brand-blue-50)]/50">
                    <td className="px-4 py-2.5 font-mono text-xs font-bold text-[#0B4A9E]">
                      {d.code}
                    </td>
                    <td className="px-4 py-2.5 text-sm text-[var(--gray-900)]">
                      {d.name}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--gray-600)]">
                      {d.category || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => void toggleItemActive("document_code", d)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          d.is_active
                            ? "bg-[#E7F6EC] text-[#0F7B3F]"
                            : "bg-[#EEF0F3] text-[#475467]"
                        } ${canEdit ? "cursor-pointer" : "cursor-default"}`}
                      >
                        {d.is_active ? "Aktif" : "Nonaktif"}
                      </button>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEdit("document_code", d)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gray-700)] hover:text-[#0B4A9E] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteItem("document_code", d.id, `${d.code} - ${d.name}`)
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: KOMPETENSI (L01-L13) & PASAR (P1-P9) */}
      {tab === "codes" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Kompetensi */}
          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--gray-200)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#0B4A9E]" />
                <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                  Kompetensi (L01–L13)
                </h2>
              </div>
              {canEdit && (
                <Button size="sm" onClick={() => openCreate("competency_code")}>
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </Button>
              )}
            </div>
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                <tr>
                  <th className="w-20 px-4 py-2.5">Kode</th>
                  <th className="px-4 py-2.5">Kompetensi</th>
                  {canEdit && <th className="w-28 px-4 py-2.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gray-200)]">
                {filteredComps.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--brand-blue-50)]/50">
                    <td className="px-4 py-2 font-mono text-xs font-bold text-[#0B4A9E]">
                      {c.code}
                    </td>
                    <td className="px-4 py-2 text-xs sm:text-sm text-[var(--gray-900)]">
                      {c.name}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEdit("competency_code", c)}
                          className="text-xs font-medium text-[var(--gray-700)] hover:text-[#0B4A9E] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteItem("competency_code", c.id, `${c.code} - ${c.name}`)
                          }
                          className="text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pasar */}
          <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--gray-200)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-[#0B4A9E]" />
                <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                  Pasar (P1–P9)
                </h2>
              </div>
              {canEdit && (
                <Button size="sm" onClick={() => openCreate("market_code")}>
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </Button>
              )}
            </div>
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                <tr>
                  <th className="w-20 px-4 py-2.5">Kode</th>
                  <th className="px-4 py-2.5">Sektor Pasar</th>
                  {canEdit && <th className="w-28 px-4 py-2.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gray-200)]">
                {filteredMarkets.map((m) => (
                  <tr key={m.id} className="hover:bg-[var(--brand-blue-50)]/50">
                    <td className="px-4 py-2 font-mono text-xs font-bold text-[#0B4A9E]">
                      {m.code}
                    </td>
                    <td className="px-4 py-2 text-xs sm:text-sm text-[var(--gray-900)]">
                      {m.name}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEdit("market_code", m)}
                          className="text-xs font-medium text-[var(--gray-700)] hover:text-[#0B4A9E] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteItem("market_code", m.id, `${m.code} - ${m.name}`)
                          }
                          className="text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: DATA INSPEKTUR */}
      {tab === "inspectors" && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gray-200)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                Data Inspektur Pelaksana ({filteredInspectors.length})
              </h2>
              <p className="text-xs text-[var(--gray-500)]">
                Digunakan sebagai pilihan inspektur pelaksana pada form input &amp; edit sertifikat.
              </p>
            </div>
            {canEdit && (
              <Button size="sm" onClick={() => openCreate("inspector")}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Inspektur
              </Button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                <tr>
                  <th className="w-28 px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Inspektur</th>
                  <th className="px-4 py-3">Bidang / Keterangan</th>
                  <th className="w-28 px-4 py-3">Status</th>
                  {canEdit && <th className="w-32 px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gray-200)]">
                {paginatedInspectors.map((insp) => (
                  <tr key={insp.id} className="hover:bg-[var(--brand-blue-50)]/50">
                    <td className="px-4 py-2.5 font-mono text-xs text-[var(--gray-600)]">
                      {insp.code || "—"}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[var(--gray-900)]">
                      {insp.name}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--gray-600)]">
                      {insp.specialization || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => void toggleItemActive("inspector", insp)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          insp.is_active
                            ? "bg-[#E7F6EC] text-[#0F7B3F]"
                            : "bg-[#EEF0F3] text-[#475467]"
                        } ${canEdit ? "cursor-pointer" : "cursor-default"}`}
                      >
                        {insp.is_active ? "Aktif" : "Nonaktif"}
                      </button>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEdit("inspector", insp)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gray-700)] hover:text-[#0B4A9E] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteItem("inspector", insp.id, insp.name)
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalInspPages > 1 && (
            <div className="flex items-center justify-between border-t border-[var(--gray-200)] px-5 py-3 text-xs text-[var(--gray-500)]">
              <span>
                Halaman <strong>{currentInspPage}</strong> dari{" "}
                <strong>{totalInspPages}</strong>
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={currentInspPage === 1}
                  onClick={() => setInspectorPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={currentInspPage === totalInspPages}
                  onClick={() =>
                    setInspectorPage((p) => Math.min(totalInspPages, p + 1))
                  }
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Tambah / Edit Master Data */}
      <Modal
        open={Boolean(modalKind)}
        onClose={() => setModalKind(null)}
        title={
          editId
            ? "Edit Item Master Data"
            : modalKind === "product"
              ? "Tambah Produk Sertifikat"
              : modalKind === "document_code"
                ? "Tambah Kode Dokumen"
                : modalKind === "competency_code"
                  ? "Tambah Kode Kompetensi"
                  : modalKind === "market_code"
                    ? "Tambah Kode Pasar"
                    : "Tambah Data Inspektur"
        }
        size="sm"
      >
        <form onSubmit={saveModal} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              {modalKind === "inspector"
                ? "Kode Inspektur (Opsional)"
                : "Kode *"}{" "}
            </label>
            <input
              type="text"
              required={modalKind !== "inspector"}
              value={formCode}
              onChange={(e) => setFormCode(e.target.value)}
              placeholder={
                modalKind === "product"
                  ? "Misal: E56"
                  : modalKind === "document_code"
                    ? "Misal: 02-03"
                    : modalKind === "competency_code"
                      ? "Misal: L14"
                      : modalKind === "market_code"
                        ? "Misal: P10"
                        : "Otomatis jika dikosongkan"
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 font-mono text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              {modalKind === "inspector" ? "Nama Inspektur *" : "Nama / Uraian *"}
            </label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder={
                modalKind === "inspector"
                  ? "Misal: R. AGUS DODDY D, ST"
                  : "Masukkan nama layanan/dokumen…"
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>

          {(modalKind === "document_code" || modalKind === "inspector") && (
            <div>
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                {modalKind === "document_code"
                  ? "Kategori (Opsional)"
                  : "Bidang / Spesialisasi (Opsional)"}
              </label>
              <input
                type="text"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                placeholder={
                  modalKind === "document_code"
                    ? "Misal: Laporan & Sertifikat"
                    : "Misal: PAA / K3 / Migas"
                }
                className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
            </div>
          )}

          {editId && (
            <label className="flex items-center gap-2 text-xs text-[var(--gray-700)] cursor-pointer">
              <input
                type="checkbox"
                checked={formActive}
                onChange={(e) => setFormActive(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--gray-300)]"
              />
              Aktif (tampil pada pilihan form sertifikat)
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalKind(null)}
            >
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
