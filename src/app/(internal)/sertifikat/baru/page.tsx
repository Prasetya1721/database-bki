"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, RefreshCw, Save } from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { Button } from "@/components/ui/Button";
import { getParentCompany } from "@/lib/company-hierarchy";
import { todayWibStr } from "@/lib/date-wib";
import { hasPermission } from "@/lib/rbac";

function addMonthsStr(dateStr: string, months: number): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().slice(0, 10);
}

function resolvePeriodYears(months?: number | null): number | "manual" {
  if (months && months % 12 === 0) {
    const years = months / 12;
    if (years >= 1 && years <= 5) return years;
  }
  return "manual";
}

function NewCertificateFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const renewFromId = searchParams.get("renewFrom");
  const preCompanyId = searchParams.get("companyId");
  const orderId = searchParams.get("orderId");

  const { data, refresh, notifyToast } = useAppData();

  const sourceCert = useMemo(
    () =>
      renewFromId
        ? data?.certificates.find((c) => c.id === renewFromId) ?? null
        : null,
    [data, renewFromId]
  );

  const sourceOrder = useMemo(
    () =>
      orderId ? data?.orders.find((o) => o.id === orderId) ?? null : null,
    [data, orderId]
  );

  const sourceSubmission = useMemo(
    () =>
      sourceOrder
        ? data?.submissions.find((s) => s.id === sourceOrder.submission_id) ??
          null
        : null,
    [data, sourceOrder]
  );

  const today = todayWibStr();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [periodYears, setPeriodYears] = useState<number | "manual">(1);
  const [reminderDays, setReminderDays] = useState(90);
  const [companyQuery, setCompanyQuery] = useState("");
  const [companyPage, setCompanyPage] = useState(1);
  const COMPANIES_PER_PAGE = 10;


  const [form, setForm] = useState({
    company_id: preCompanyId || "",
    certificate_type_id: "",
    certificate_number: "",
    object_description: "",
    location: "",
    issue_date: today,
    valid_until: addMonthsStr(today, 12),
    next_inspection_date: "",
    account_officer_id: "",
  });

  useEffect(() => {
    if (!data) return;
    if (sourceCert) {
      const cType = data.certificate_types.find(
        (t) => t.id === sourceCert.certificate_type_id
      );
      const months = cType?.default_validity_months ?? 12;
      setPeriodYears(resolvePeriodYears(months));
      setForm({
        company_id: sourceCert.company_id,
        certificate_type_id: sourceCert.certificate_type_id,
        certificate_number: "",
        object_description: sourceCert.object_description ?? "",
        location: sourceCert.location ?? "",
        issue_date: today,
        valid_until: addMonthsStr(today, months),
        next_inspection_date: cType?.has_periodic_inspection
          ? addMonthsStr(today, cType.inspection_interval_months ?? 12)
          : "",
        account_officer_id:
          sourceCert.account_officer_id ?? sourceOrder?.account_officer_id ?? "",
      });
    } else if (sourceOrder && !form.certificate_type_id) {
      const cType = data.certificate_types.find(
        (t) => t.id === sourceOrder.certificate_type_id
      );
      const months = cType?.default_validity_months ?? 12;
      setPeriodYears(resolvePeriodYears(months));
      setForm({
        company_id: sourceOrder.company_id,
        certificate_type_id: sourceOrder.certificate_type_id,
        certificate_number: "",
        object_description: sourceSubmission?.object_description ?? "",
        location: sourceSubmission?.location ?? "",
        issue_date: today,
        valid_until: addMonthsStr(today, months),
        next_inspection_date: cType?.has_periodic_inspection
          ? addMonthsStr(today, cType.inspection_interval_months ?? 12)
          : "",
        account_officer_id: sourceOrder.account_officer_id ?? "",
      });
    } else if (!form.certificate_type_id && data.certificate_types[0]) {
      const firstType = data.certificate_types[0];
      const months = firstType.default_validity_months ?? 12;
      setPeriodYears(resolvePeriodYears(months));
      setForm((prev) => ({
        ...prev,
        company_id: prev.company_id || data.companies[0]?.id || "",
        certificate_type_id: firstType.id,
        valid_until: addMonthsStr(prev.issue_date, months),
      }));
    }
  }, [data, sourceCert, sourceOrder, sourceSubmission, today, form.certificate_type_id]);

  if (!data) return null;
  if (!hasPermission(data.currentUser.role, "certificate:write")) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-8 text-center">
        <p className="text-sm text-[var(--danger)]">
          Peran Anda tidak memiliki akses untuk menambah sertifikat.
        </p>
        <Link href="/sertifikat" className="mt-3 inline-block text-sm underline">
          Kembali ke Registri Sertifikat
        </Link>
      </div>
    );
  }

  const aoList = data.staff_profiles.filter(
    (s) =>
      s.status === "aktif" &&
      (s.role === "marketing" ||
        s.role === "super_admin" ||
        s.role === "admin_data")
  );

  function handleTypeChange(typeId: string) {
    const t = data!.certificate_types.find((x) => x.id === typeId);
    const months = t?.default_validity_months ?? 12;
    setPeriodYears(resolvePeriodYears(months));
    setForm((prev) => ({
      ...prev,
      certificate_type_id: typeId,
      valid_until: addMonthsStr(prev.issue_date, months),
      next_inspection_date: t?.has_periodic_inspection
        ? addMonthsStr(prev.issue_date, t.inspection_interval_months ?? 12)
        : "",
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.valid_until || form.valid_until <= form.issue_date) {
      setError("Tanggal expired harus setelah tanggal terbit.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          renewed_from_id: sourceCert?.id ?? null,
          order_id: orderId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal menyimpan sertifikat.");
        return;
      }
      notifyToast(
        "success",
        sourceCert
          ? "Sertifikat perpanjangan diterbitkan & sertifikat lama otomatis diarsipkan."
          : "Sertifikat baru berhasil dicatat & jadwal reminder disiapkan."
      );
      await refresh();
      router.push(`/sertifikat/${json.certificate.id}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link
          href="/sertifikat"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--gray-500)] hover:text-[var(--gray-900)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Registri Sertifikat
        </Link>
        <h1 className="mt-1.5 text-2xl font-semibold text-[var(--gray-900)]">
          {sourceCert
            ? "Terbitkan Sertifikat Perpanjangan"
            : "Tambah Sertifikat Baru"}
        </h1>
        <p className="mt-1 text-sm text-[var(--gray-500)]">
          {sourceCert
            ? `Memperpanjang sertifikat ${sourceCert.certificate_number}. Sertifikat lama akan berstatus Diperpanjang dan sisa reminder-nya dihentikan otomatis.`
            : "Catat sertifikat jasa komersil baru. Status dan jadwal reminder akan dihitung otomatis."}
        </p>
      </div>

      {sourceOrder && (
        <div className="flex items-center gap-2.5 rounded-[var(--radius-lg)] border border-[#0F7B3F]/30 bg-[#E7F6EC] px-4 py-3 text-xs text-[#0F7B3F]">
          <Save className="h-4 w-4 shrink-0" />
          <span>
            Menerbitkan sertifikat hasil untuk Order{" "}
            <strong className="font-mono">{sourceOrder.number}</strong>
            {sourceOrder.po_number ? (
              <>
                {" "}
                · PO: <strong className="font-mono">{sourceOrder.po_number}</strong>
              </>
            ) : null}
            . Setelah disimpan, Order otomatis berstatus <strong>SELESAI</strong>{" "}
            dan disinkronkan ke Portal Customer.
          </span>
        </div>
      )}

      {sourceCert && (
        <div className="flex items-center gap-2.5 rounded-[var(--radius-lg)] border border-[#0B4A9E]/30 bg-[#E3EEFB] px-4 py-3 text-xs text-[#0B4A9E]">
          <RefreshCw className="h-4 w-4 shrink-0" />
          <span>
            Tertaut sebagai perpanjangan dari{" "}
            <strong className="font-mono">{sourceCert.certificate_number}</strong>
          </span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-6 shadow-[var(--shadow-sm)] space-y-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Perusahaan Pemilik Sertifikat{" "}
              <span className="text-[var(--danger)]">*</span>
            </label>
            <select
              required
              disabled={Boolean(sourceCert)}
              value={form.company_id}
              onChange={(e) => {
                const co = data.companies.find((x) => x.id === e.target.value);
                setForm({
                  ...form,
                  company_id: e.target.value,
                  account_officer_id:
                    co?.account_officer_id || form.account_officer_id,
                });
              }}
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm disabled:bg-[var(--gray-100)]"
            >
              <option value="">-- Pilih Perusahaan --</option>
              {data.companies
                .filter((c) => c.status === "aktif")
                .map((c) => {
                  const parentCo = getParentCompany(data.companies, c);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                      {parentCo ? ` — Sub dari ${parentCo.name}` : ""}
                    </option>
                  );
                })}
            </select>
            <input
              type="text"
              value={companyQuery}
              onChange={(e) => setCompanyQuery(e.target.value)}
              placeholder="Cari perusahaan manual..."
              className="mt-2 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
            {companyQuery && (
              <div className="mt-1 max-h-48 overflow-y-auto rounded border border-[var(--gray-200)] bg-white text-sm">
                {(() => {
                  const filtered = data.companies.filter((c) =>
                    c.name.toLowerCase().includes(companyQuery.toLowerCase())
                  );
                  const totalPages = Math.ceil(filtered.length / COMPANIES_PER_PAGE);
                  const paginated = filtered.slice(
                    (companyPage - 1) * COMPANIES_PER_PAGE,
                    companyPage * COMPANIES_PER_PAGE
                  );
                  return (
                    <>
                      {paginated.map((c) => {
                        const parentCo = getParentCompany(data.companies, c);
                        return (
                          <button
                            type="button"
                            key={c.id}
                            onClick={() => {
                              setForm({
                                ...form,
                                company_id: c.id,
                                account_officer_id: c.account_officer_id || form.account_officer_id,
                              });
                              setCompanyQuery("");
                              setCompanyPage(1);
                            }}
                            className="block w-full px-3 py-2 text-left hover:bg-[var(--gray-50)]"
                          >
                            {c.name} ({c.code})
                            {parentCo && (
                              <span className="ml-1.5 text-xs text-[var(--gray-500)]">
                                · Sub dari {parentCo.name}
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {totalPages > 1 && (
                        <div className="flex justify-between border-t px-3 py-1 text-xs text-[var(--gray-500)]">
                          <button
                            type="button"
                            disabled={companyPage === 1}
                            onClick={() => setCompanyPage((p) => Math.max(1, p - 1))}
                            className="disabled:opacity-30"
                          >
                            ← Prev
                          </button>
                          <span>
                            {companyPage}/{totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={companyPage === totalPages}
                            onClick={() => setCompanyPage((p) => Math.min(totalPages, p + 1))}
                            className="disabled:opacity-30"
                          >
                            Next →
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Jenis Sertifikasi{" "}
              <span className="text-[var(--danger)]">*</span>
            </label>
            <select
              required
              value={form.certificate_type_id}
              onChange={(e) => handleTypeChange(e.target.value)}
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
              Nomor Sertifikat <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              type="text"
              required
              value={form.certificate_number}
              onChange={(e) =>
                setForm({ ...form, certificate_number: e.target.value })
              }
              placeholder="Contoh: BKI-PTK/K3/2026/0250"
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Objek / Instalasi / Alat yang Disertifikasi
            </label>
            <input
              type="text"
              value={form.object_description}
              onChange={(e) =>
                setForm({ ...form, object_description: e.target.value })
              }
              placeholder="Misal: Instalasi Penyalur Petir Gedung Produksi & Tangki CPO"
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Lokasi Objek
            </label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="Misal: Kubu Raya, Kalimantan Barat"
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
              value={form.issue_date}
              onChange={(e) => {
                const nextIssueDate = e.target.value;
                setForm((prev) => ({
                  ...prev,
                  issue_date: nextIssueDate,
                  valid_until:
                    typeof periodYears === "number"
                      ? addMonthsStr(nextIssueDate, periodYears * 12)
                      : prev.valid_until,
                }));
              }}
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Periode Sertifikat (Tahun)
            </label>
            <select
              value={periodYears}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "manual") {
                  setPeriodYears("manual");
                  return;
                }
                const y = Number(val);
                setPeriodYears(y);
                setForm((prev) => ({
                  ...prev,
                  valid_until: addMonthsStr(prev.issue_date, y * 12),
                }));
              }}
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              {[1, 2, 3, 4, 5].map((y) => (
                <option key={y} value={y}>
                  {y} Tahun
                </option>
              ))}
              <option value="manual">Manual</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Tanggal Expired <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              type="date"
              required
              value={form.valid_until}
              onChange={(e) => {
                setPeriodYears("manual");
                setForm({ ...form, valid_until: e.target.value });
              }}
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Reminder (Hari Sebelum Jatuh Tempo)
            </label>
            <select
              value={reminderDays}
              onChange={(e) => setReminderDays(Number(e.target.value))}
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              {Array.from({ length: 10 }, (_, i) => 90 - i * 9).map((d) => (
                <option key={d} value={d}>
                  {d} hari
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Inspeksi Berkala Berikutnya (Opsional)
            </label>
            <input
              type="date"
              value={form.next_inspection_date}
              onChange={(e) =>
                setForm({ ...form, next_inspection_date: e.target.value })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Account Officer Penanggung Jawab
            </label>
            <select
              value={form.account_officer_id}
              onChange={(e) =>
                setForm({ ...form, account_officer_id: e.target.value })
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
        </div>

        {error && (
          <p className="rounded-[var(--radius-md)] border border-[#B42318]/25 bg-[#FDE8E7] px-3 py-2 text-xs font-medium text-[#B42318]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3 border-t border-[var(--gray-200)] pt-4">
          <Link href="/sertifikat">
            <Button type="button" variant="secondary">
              Batal
            </Button>
          </Link>
          <Button type="submit" loading={saving}>
            <Save className="h-4 w-4" />
            Simpan Sertifikat
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function NewCertificatePage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Memuat formulir…</div>}>
      <NewCertificateFormInner />
    </Suspense>
  );
}
