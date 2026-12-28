"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CopyPlus,
  Layers,
  ListOrdered,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { CertificateNumberBuilder } from "@/components/certificates/CertificateNumberBuilder";
import { InspectorSelectInput } from "@/components/certificates/InspectorSelectInput";
import { RegisterNoInput } from "@/components/certificates/RegisterNoInput";
import { Button } from "@/components/ui/Button";
import {
  DEFAULT_CERT_NUMBER_TEMPLATE,
  buildDefaultPkcNumber,
  formatPkcNumber,
  getNextSequentialNumber,
  getPkcTypeDefaults,
  parseCertificateNumberPattern,
  parsePkcNumberParts,
  resolveLatestAvailableNumber,
  resolveLatestPkcSeq,
  resolveLatestRegisterNo,
} from "@/lib/certificate-numbering";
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

interface CertDraftItem {
  key: string;
  certificate_type_id: string;
  register_no: string;
  inspector_name: string;
  certificate_number: string;
  object_description: string;
  location: string;
  issue_date: string;
  period_years: number | "manual";
  valid_until: string;
  next_inspection_date: string;
  account_officer_id: string;
}

function makeItemKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
  const [initialized, setInitialized] = useState(false);

  const [companyId, setCompanyId] = useState(preCompanyId || "");
  const [reminderDays, setReminderDays] = useState(90);
  const [companyQuery, setCompanyQuery] = useState("");
  const [companyPage, setCompanyPage] = useState(1);
  const [batchAddCount, setBatchAddCount] = useState(3);
  const COMPANIES_PER_PAGE = 10;

  const [items, setItems] = useState<CertDraftItem[]>([
    {
      key: "initial-1",
      certificate_type_id: "",
      register_no: "",
      inspector_name: "",
      certificate_number: DEFAULT_CERT_NUMBER_TEMPLATE,
      object_description: "",
      location: "",
      issue_date: today,
      period_years: 1,
      valid_until: addMonthsStr(today, 12),
      next_inspection_date: "",
      account_officer_id: "",
    },
  ]);

  const existingDbNumbers = useMemo(
    () => (data?.certificates ?? []).map((c) => c.certificate_number),
    [data]
  );

  const latestRegisterNo = useMemo(
    () =>
      data
        ? resolveLatestRegisterNo(data.certificates, companyId || preCompanyId)
        : "",
    [data, companyId, preCompanyId]
  );

  useEffect(() => {
    if (!data || initialized) return;

    const latestFromTemplate = resolveLatestAvailableNumber(
      DEFAULT_CERT_NUMBER_TEMPLATE,
      existingDbNumbers
    ).nextNumber;

    if (sourceCert) {
      const cType = data.certificate_types.find(
        (t) => t.id === sourceCert.certificate_type_id
      );
      const months = cType?.default_validity_months ?? 12;
      const anchor =
        sourceCert.certificate_number || DEFAULT_CERT_NUMBER_TEMPLATE;
      const nextFromOld = resolveLatestAvailableNumber(
        anchor,
        existingDbNumbers
      ).nextNumber;
      const defaultReg =
        sourceCert.register_no?.trim() ||
        resolveLatestRegisterNo(data.certificates, sourceCert.company_id);

      setCompanyId(sourceCert.company_id);
      setItems([
        {
          key: makeItemKey(),
          certificate_type_id: sourceCert.certificate_type_id,
          register_no: defaultReg,
          inspector_name: sourceCert.inspector_name ?? "",
          certificate_number: nextFromOld || latestFromTemplate,
          object_description: sourceCert.object_description ?? "",
          location: sourceCert.location ?? "",
          issue_date: today,
          period_years: resolvePeriodYears(months),
          valid_until: addMonthsStr(today, months),
          next_inspection_date: cType?.has_periodic_inspection
            ? addMonthsStr(today, cType.inspection_interval_months ?? 12)
            : "",
          account_officer_id:
            sourceCert.account_officer_id ??
            sourceOrder?.account_officer_id ??
            "",
        },
      ]);
      setInitialized(true);
      return;
    }

    if (sourceOrder) {
      const cType = data.certificate_types.find(
        (t) => t.id === sourceOrder.certificate_type_id
      );
      const months = cType?.default_validity_months ?? 12;
      const defaultReg = resolveLatestRegisterNo(
        data.certificates,
        sourceOrder.company_id
      );
      const defaultOrderCertNo = buildDefaultPkcNumber({
        typeCode: cType?.code,
        issueDate: today,
        dbNumbers: existingDbNumbers,
      });
      setCompanyId(sourceOrder.company_id);
      setItems([
        {
          key: makeItemKey(),
          certificate_type_id: sourceOrder.certificate_type_id,
          register_no: defaultReg,
          inspector_name: "",
          certificate_number: defaultOrderCertNo || latestFromTemplate,
          object_description: sourceSubmission?.object_description ?? "",
          location: sourceSubmission?.location ?? "",
          issue_date: today,
          period_years: resolvePeriodYears(months),
          valid_until: addMonthsStr(today, months),
          next_inspection_date: cType?.has_periodic_inspection
            ? addMonthsStr(today, cType.inspection_interval_months ?? 12)
            : "",
          account_officer_id: sourceOrder.account_officer_id ?? "",
        },
      ]);
      setInitialized(true);
      return;
    }

    const activeTypes = data.certificate_types.filter((t) => t.is_active);
    const firstType = activeTypes[0] ?? data.certificate_types[0];
    if (firstType) {
      const months = firstType.default_validity_months ?? 12;
      const chosenCompany =
        preCompanyId ||
        companyId ||
        data.companies.find((c) => c.status === "aktif")?.id ||
        data.companies[0]?.id ||
        "";
      const co = data.companies.find((c) => c.id === chosenCompany);
      const defaultReg = resolveLatestRegisterNo(
        data.certificates,
        chosenCompany
      );
      const defaultNewCertNo = buildDefaultPkcNumber({
        typeCode: firstType.code,
        issueDate: today,
        dbNumbers: existingDbNumbers,
      });
      setCompanyId(chosenCompany);
      setItems([
        {
          key: makeItemKey(),
          certificate_type_id: firstType.id,
          register_no: defaultReg,
          inspector_name: "",
          certificate_number: defaultNewCertNo || latestFromTemplate,
          object_description: "",
          location: "",
          issue_date: today,
          period_years: resolvePeriodYears(months),
          valid_until: addMonthsStr(today, months),
          next_inspection_date: firstType.has_periodic_inspection
            ? addMonthsStr(today, firstType.inspection_interval_months ?? 12)
            : "",
          account_officer_id: co?.account_officer_id ?? "",
        },
      ]);
      setInitialized(true);
    }
  }, [
    data,
    initialized,
    existingDbNumbers,
    sourceCert,
    sourceOrder,
    sourceSubmission,
    preCompanyId,
    companyId,
    today,
  ]);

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

  function updateItem(index: number, patch: Partial<CertDraftItem>) {
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  }

  function handleCompanyChange(nextCompanyId: string) {
    const prevLatest = resolveLatestRegisterNo(data!.certificates, companyId);
    const nextLatest = resolveLatestRegisterNo(
      data!.certificates,
      nextCompanyId
    );
    setCompanyId(nextCompanyId);
    const co = data!.companies.find((x) => x.id === nextCompanyId);
    setItems((prev) =>
      prev.map((item) => {
        const regTrim = item.register_no.trim();
        const shouldAutoReg =
          nextLatest && (!regTrim || regTrim === prevLatest);
        return {
          ...item,
          register_no: shouldAutoReg ? nextLatest : item.register_no,
          account_officer_id:
            co?.account_officer_id && !item.account_officer_id
              ? co.account_officer_id
              : item.account_officer_id,
        };
      })
    );
  }

  function handleTypeChange(index: number, typeId: string) {
    const t = data!.certificate_types.find((x) => x.id === typeId);
    const months = t?.default_validity_months ?? 12;
    const typeDefaults = getPkcTypeDefaults(t?.code);
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const pkcParts = parsePkcNumberParts(item.certificate_number);
        const nextNumber = pkcParts
          ? formatPkcNumber({
              ...pkcParts,
              eCode: typeDefaults.eCode,
              lCode: typeDefaults.lCode,
              pCode: typeDefaults.pCode,
            })
          : item.certificate_number;
        return {
          ...item,
          certificate_type_id: typeId,
          certificate_number: nextNumber,
          period_years: resolvePeriodYears(months),
          valid_until: addMonthsStr(item.issue_date, months),
          next_inspection_date: t?.has_periodic_inspection
            ? addMonthsStr(item.issue_date, t.inspection_interval_months ?? 12)
            : "",
        };
      })
    );
  }

  function appendSequentialRows(countToAdd: number, sourceIndex?: number) {
    const qty = Math.max(1, Math.min(50, Math.floor(countToAdd || 1)));
    setItems((prev) => {
      const refItem =
        sourceIndex !== undefined
          ? prev[sourceIndex]
          : prev[prev.length - 1];
      if (!refItem) return prev;

      const occupied = [
        ...existingDbNumbers,
        ...prev.map((x) => x.certificate_number),
      ];
      const anchor =
        refItem.certificate_number.trim() ||
        prev[0]?.certificate_number.trim() ||
        DEFAULT_CERT_NUMBER_TEMPLATE;

      const nextRows: CertDraftItem[] = [];
      for (let i = 0; i < qty; i++) {
        const nextNum = getNextSequentialNumber(anchor, occupied);
        if (nextNum) {
          occupied.push(nextNum);
        }
        nextRows.push({
          key: makeItemKey(),
          certificate_type_id: refItem.certificate_type_id,
          register_no: refItem.register_no || latestRegisterNo,
          inspector_name: refItem.inspector_name,
          certificate_number: nextNum,
          object_description: refItem.object_description,
          location: refItem.location,
          issue_date: refItem.issue_date,
          period_years: refItem.period_years,
          valid_until: refItem.valid_until,
          next_inspection_date: refItem.next_inspection_date,
          account_officer_id: refItem.account_officer_id,
        });
      }
      return [...prev, ...nextRows];
    });
  }

  function removeRow(index: number) {
    setItems((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== index);
    });
  }

  function applyLatestTemplateToRow(index: number, rawTemplate?: string) {
    setItems((prev) => {
      const target = prev[index];
      if (!target) return prev;
      const otherFormNumbers = prev
        .filter((_, i) => i !== index)
        .map((x) => x.certificate_number);
      const base =
        rawTemplate ??
        (target.certificate_number.trim() || DEFAULT_CERT_NUMBER_TEMPLATE);
      const resolved = resolveLatestAvailableNumber(base, [
        ...existingDbNumbers,
        ...otherFormNumbers,
      ]);
      return prev.map((item, i) =>
        i === index ? { ...item, certificate_number: resolved.nextNumber } : item
      );
    });
  }

  function applyBkiTypePatternToFirst() {
    const first = items[0];
    if (!first) return;
    const cType = data!.certificate_types.find(
      (t) => t.id === first.certificate_type_id
    );
    const code = cType?.code || "E01";
    const year = (first.issue_date || today).slice(0, 4) || "2026";
    const seedTemplate = `BKI-PTK/${code}/${year}/0001`;
    const resolved = resolveLatestAvailableNumber(
      seedTemplate,
      existingDbNumbers
    );
    updateItem(0, { certificate_number: resolved.nextNumber });
  }

  function renumberAllFromFirst() {
    setItems((prev) => {
      if (prev.length === 0) return prev;
      const base =
        prev[0].certificate_number.trim() || DEFAULT_CERT_NUMBER_TEMPLATE;
      const firstResolved = resolveLatestAvailableNumber(
        base,
        existingDbNumbers
      );
      const occupied = [...existingDbNumbers, firstResolved.nextNumber];

      return prev.map((item, idx) => {
        if (idx === 0) {
          return { ...item, certificate_number: firstResolved.nextNumber };
        }
        const nextNum = getNextSequentialNumber(
          firstResolved.nextNumber,
          occupied
        );
        if (nextNum) occupied.push(nextNum);
        return { ...item, certificate_number: nextNum };
      });
    });
  }

  function syncSharedMetaToAllRows() {
    setItems((prev) => {
      if (prev.length <= 1) return prev;
      const first = prev[0];
      return prev.map((item, i) =>
        i === 0
          ? item
          : {
              ...item,
              certificate_type_id: first.certificate_type_id,
              register_no: first.register_no,
              inspector_name: first.inspector_name,
              location: first.location,
              issue_date: first.issue_date,
              period_years: first.period_years,
              valid_until: first.valid_until,
              next_inspection_date: first.next_inspection_date,
              account_officer_id: first.account_officer_id,
            }
      );
    });
    notifyToast(
      "info",
      "Jenis, tanggal, lokasi, dan Account Officer dari Sertifikat #1 disamakan ke seluruh baris."
    );
  }

  // Evaluasi status duplikasi & saran nomor terbaru per baris
  const rowDiagnostics = items.map((item, idx) => {
    const trimmed = item.certificate_number.trim();
    const trimmedLower = trimmed.toLowerCase();
    const parsed = parseCertificateNumberPattern(trimmed);
    const otherFormNumbers = items
      .filter((_, i) => i !== idx)
      .map((x) => x.certificate_number.trim().toLowerCase())
      .filter(Boolean);

    const existsInDb =
      Boolean(trimmed) &&
      data.certificates.some(
        (c) =>
          c.certificate_type_id === item.certificate_type_id &&
          c.certificate_number.trim().toLowerCase() === trimmedLower
      );
    const duplicateInForm =
      Boolean(trimmed) && otherFormNumbers.includes(trimmedLower);

    const latestPreview = trimmed
      ? resolveLatestAvailableNumber(trimmed, [
          ...existingDbNumbers,
          ...items
            .filter((_, i) => i !== idx)
            .map((x) => x.certificate_number),
        ])
      : null;

    return {
      parsed,
      existsInDb,
      duplicateInForm,
      latestPreview,
    };
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!companyId) {
      setError("Perusahaan pemilik sertifikat wajib dipilih.");
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.certificate_type_id || !it.certificate_number.trim()) {
        setError(
          `Sertifikat #${i + 1}: Jenis sertifikasi dan nomor sertifikat wajib diisi.`
        );
        return;
      }
      const pkcCheck = parsePkcNumberParts(it.certificate_number);
      if (
        pkcCheck &&
        (!pkcCheck.seq.trim() ||
          !pkcCheck.eCode.trim() ||
          !pkcCheck.lCode.trim() ||
          !pkcCheck.pCode.trim() ||
          !/^\d{4}$/.test(pkcCheck.year.trim()))
      ) {
        setError(
          `Sertifikat #${i + 1}: Lengkapi seluruh segmen nomor PKC (Urut, Kode E, Kode L, Kode P, dan Tahun 4 digit).`
        );
        return;
      }
      if (!it.issue_date || !it.valid_until || it.valid_until <= it.issue_date) {
        setError(
          `Sertifikat #${i + 1}: Tanggal expired harus setelah tanggal terbit.`
        );
        return;
      }
      if (rowDiagnostics[i]?.duplicateInForm) {
        setError(
          `Sertifikat #${i + 1}: Nomor "${it.certificate_number}" duplikat di dalam form.`
        );
        return;
      }
      if (rowDiagnostics[i]?.existsInDb) {
        setError(
          `Sertifikat #${i + 1}: Nomor "${it.certificate_number}" sudah terdaftar di database. Gunakan tombol "Pakai Nomor Terbaru".`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const payload =
        items.length === 1
          ? {
              company_id: companyId,
              certificate_type_id: items[0].certificate_type_id,
              register_no: items[0].register_no.trim() || latestRegisterNo || null,
              inspector_name: items[0].inspector_name.trim() || null,
              certificate_number: items[0].certificate_number.trim(),
              object_description: items[0].object_description,
              location: items[0].location,
              issue_date: items[0].issue_date,
              valid_until: items[0].valid_until,
              next_inspection_date: items[0].next_inspection_date,
              account_officer_id: items[0].account_officer_id,
              reminder_days: reminderDays,
              renewed_from_id: sourceCert?.id ?? null,
              order_id: orderId || null,
            }
          : {
              company_id: companyId,
              order_id: orderId || null,
              renewed_from_id: sourceCert?.id ?? null,
              reminder_days: reminderDays,
              items: items.map((it, idx) => ({
                certificate_type_id: it.certificate_type_id,
                register_no: it.register_no.trim() || latestRegisterNo || null,
                inspector_name: it.inspector_name.trim() || null,
                certificate_number: it.certificate_number.trim(),
                object_description: it.object_description,
                location: it.location,
                issue_date: it.issue_date,
                valid_until: it.valid_until,
                next_inspection_date: it.next_inspection_date,
                account_officer_id: it.account_officer_id,
                renewed_from_id: idx === 0 ? sourceCert?.id ?? null : null,
              })),
            };

      const res = await fetch("/api/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal menyimpan sertifikat.");
        return;
      }

      const savedCount = json.count ?? 1;
      notifyToast(
        "success",
        savedCount > 1
          ? `${savedCount} sertifikat berurutan berhasil dicatat & jadwal reminder disiapkan.`
          : sourceCert
            ? "Sertifikat perpanjangan diterbitkan & sertifikat lama otomatis diarsipkan."
            : "Sertifikat baru berhasil dicatat & jadwal reminder disiapkan."
      );
      await refresh();
      if (savedCount > 1) {
        router.push("/sertifikat");
      } else {
        router.push(`/sertifikat/${json.certificate.id}`);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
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
            : items.length > 1
              ? `Tambah Multi Sertifikat (${items.length} Sertifikat)`
              : "Tambah Sertifikat Baru"}
        </h1>
        <p className="mt-1 text-sm text-[var(--gray-500)]">
          {sourceCert
            ? `Memperpanjang sertifikat ${sourceCert.certificate_number}. Sertifikat lama akan berstatus Diperpanjang dan sisa reminder-nya dihentikan otomatis.`
            : "Catat satu atau beberapa sertifikat sekaligus. Penomoran urut (mis. 06372-03-PKC/1009/E06-L11/P8/2025) otomatis berlanjut ke nomor terbaru."}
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

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Bagian 1: Perusahaan & Pengaturan Umum */}
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-6 shadow-[var(--shadow-sm)] space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--gray-700)]">
                Perusahaan Pemilik Sertifikat{" "}
                <span className="text-[var(--danger)]">*</span>
              </label>
              <select
                required
                disabled={Boolean(sourceCert)}
                value={companyId}
                onChange={(e) => handleCompanyChange(e.target.value)}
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
                onChange={(e) => {
                  setCompanyQuery(e.target.value);
                  setCompanyPage(1);
                }}
                placeholder="Cari perusahaan manual..."
                className="mt-2 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
              />
              {companyQuery && (
                <div className="mt-1 max-h-48 overflow-y-auto rounded border border-[var(--gray-200)] bg-white text-sm">
                  {(() => {
                    const filtered = data.companies.filter((c) =>
                      c.name.toLowerCase().includes(companyQuery.toLowerCase())
                    );
                    const totalPages = Math.ceil(
                      filtered.length / COMPANIES_PER_PAGE
                    );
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
                                handleCompanyChange(c.id);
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
                              onClick={() =>
                                setCompanyPage((p) => Math.max(1, p - 1))
                              }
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
                              onClick={() =>
                                setCompanyPage((p) =>
                                  Math.min(totalPages, p + 1)
                                )
                              }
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

            <div className="flex items-end">
              <div className="w-full rounded-[var(--radius-md)] border border-[#0B4A9E]/20 bg-[#F2F7FD] px-3.5 py-2 text-xs text-[#0B4A9E]">
                <p className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Penomoran Otomatis Cerdas
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--gray-600)]">
                  Default menggunakan pola{" "}
                  <code className="font-mono font-semibold">
                    {DEFAULT_CERT_NUMBER_TEMPLATE}
                  </code>{" "}
                  dan otomatis melanjutkan ke nomor urut terbaru saat tambah baris.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bagian 2: Toolbar Multi Sertifikat */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white px-5 py-3.5 shadow-[var(--shadow-sm)]">
          <div className="flex items-center gap-2.5">
            <Layers className="h-4.5 w-4.5 text-[#0B4A9E]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--gray-900)]">
                Daftar Sertifikat ({items.length})
              </h2>
              <p className="text-[11px] text-[var(--gray-500)]">
                Klik tambah untuk mengisi beberapa sertifikat sekaligus dengan
                penomoran urut otomatis.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {items.length > 1 && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={syncSharedMetaToAllRows}
                  title="Samakan jenis, tanggal, lokasi & AO dari Sertifikat #1 ke semua baris"
                >
                  Samakan Tanggal &amp; Jenis
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={renumberAllFromFirst}
                  title="Urutkan ulang nomor sertifikat dari baris #1 melewati nomor yang sudah terdaftar"
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                  Urutkan Ulang Nomor
                </Button>
              </>
            )}

            <div className="inline-flex items-center rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-[var(--gray-50)] p-0.5">
              <input
                type="number"
                min={1}
                max={50}
                value={batchAddCount}
                onChange={(e) =>
                  setBatchAddCount(
                    Math.max(1, Math.min(50, Number(e.target.value) || 1))
                  )
                }
                aria-label="Jumlah sertifikat tambahan"
                className="h-7 w-12 bg-transparent px-1.5 text-center text-xs font-semibold tabular-nums focus:outline-none"
              />
              <button
                type="button"
                onClick={() => appendSequentialRows(batchAddCount)}
                className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] bg-white px-2.5 text-xs font-medium text-[var(--gray-800)] shadow-xs hover:bg-[var(--gray-100)] cursor-pointer"
              >
                <CopyPlus className="h-3.5 w-3.5" />
                Tambah {batchAddCount}
              </button>
            </div>

            <Button
              type="button"
              size="sm"
              onClick={() => appendSequentialRows(1)}
            >
              <Plus className="h-4 w-4" />
              Tambah Sertifikat
            </Button>
          </div>
        </div>

        {/* Bagian 3: Kartu Per Sertifikat */}
        <div className="space-y-4">
          {items.map((item, idx) => {
            const diag = rowDiagnostics[idx];
            return (
              <div
                key={item.key}
                className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-6 shadow-[var(--shadow-sm)] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gray-100)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#0B4A9E] px-2 text-xs font-semibold text-white tabular-nums">
                      #{idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-[var(--gray-900)] font-mono">
                      {item.certificate_number.trim() || "Nomor belum diisi"}
                    </span>
                    {diag.existsInDb ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FDE8E7] px-2.5 py-0.5 text-[11px] font-semibold text-[#B42318]">
                        <AlertTriangle className="h-3 w-3" />
                        Sudah terdaftar di database
                      </span>
                    ) : diag.duplicateInForm ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FDE8E7] px-2.5 py-0.5 text-[11px] font-semibold text-[#B42318]">
                        <AlertTriangle className="h-3 w-3" />
                        Duplikat di form ini
                      </span>
                    ) : item.certificate_number.trim() ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F6EC] px-2.5 py-0.5 text-[11px] font-medium text-[#0F7B3F]">
                        <CheckCircle2 className="h-3 w-3" />
                        Siap disimpan
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => appendSequentialRows(1, idx)}
                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--gray-300)] px-2.5 py-1 text-xs font-medium text-[var(--gray-700)] hover:bg-[var(--gray-50)] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Lanjutan
                    </button>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[#B42318]/25 px-2.5 py-1 text-xs font-medium text-[#B42318] hover:bg-[#FDE8E7] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Jenis Sertifikasi{" "}
                      <span className="text-[var(--danger)]">*</span>
                    </label>
                    <select
                      required
                      value={item.certificate_type_id}
                      onChange={(e) => handleTypeChange(idx, e.target.value)}
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                    >
                      {data.certificate_types
                        .filter(
                          (t) => t.is_active || t.id === item.certificate_type_id
                        )
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.code} — {t.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    {(() => {
                      const cType = data.certificate_types.find(
                        (t) => t.id === item.certificate_type_id
                      );
                      const pkcSeqInfo = parsePkcNumberParts(
                        item.certificate_number
                      )
                        ? resolveLatestPkcSeq(existingDbNumbers).dbMaxSeq
                        : null;
                      const suggestion =
                        (diag.existsInDb ||
                          diag.duplicateInForm ||
                          (diag.latestPreview?.nextNumber &&
                            diag.latestPreview.nextNumber !==
                              item.certificate_number.trim())) &&
                        diag.latestPreview?.nextNumber
                          ? diag.latestPreview.nextNumber
                          : null;

                      return (
                        <CertificateNumberBuilder
                          value={item.certificate_number}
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
                            updateItem(idx, {
                              certificate_number: nextVal,
                              ...(matchedType &&
                              matchedType.id !== item.certificate_type_id
                                ? { certificate_type_id: matchedType.id }
                                : {}),
                            });
                          }}
                          certificateTypeCode={cType?.code}
                          issueDate={item.issue_date}
                          existingDbNumbers={existingDbNumbers}
                          masterCatalog={data.master_catalog}
                          hasError={diag.existsInDb || diag.duplicateInForm}
                          dbMaxSeq={diag.latestPreview?.dbMaxSeq ?? pkcSeqInfo}
                          latestSuggestion={suggestion}
                          onApplyLatest={() => applyLatestTemplateToRow(idx)}
                          showQuickPatternSwitch={idx === 0}
                          onSelectBkiPattern={applyBkiTypePatternToFirst}
                        />
                      );
                    })()}
                  </div>

                  <RegisterNoInput
                    value={item.register_no}
                    onChange={(nextVal) =>
                      updateItem(idx, { register_no: nextVal })
                    }
                    latestRegisterNo={latestRegisterNo}
                    hint={
                      latestRegisterNo
                        ? `Otomatis terisi no. urut terakhir (${latestRegisterNo}) jika tersedia; dapat diubah manual.`
                        : "Opsional — no. urut ditampilkan di kolom No. pada tabel."
                    }
                  />

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Objek / Instalasi / Alat yang Disertifikasi
                    </label>
                    <input
                      type="text"
                      value={item.object_description}
                      onChange={(e) =>
                        updateItem(idx, { object_description: e.target.value })
                      }
                      placeholder="Misal: HOIST CRANE / Instalasi Penyalur Petir Gedung Produksi"
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Lokasi Objek
                    </label>
                    <input
                      type="text"
                      value={item.location}
                      onChange={(e) =>
                        updateItem(idx, { location: e.target.value })
                      }
                      placeholder="Misal: Kubu Raya, Kalimantan Barat"
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Tanggal Terbit{" "}
                      <span className="text-[var(--danger)]">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={item.issue_date}
                      onChange={(e) => {
                        const nextIssueDate = e.target.value;
                        const prevYear = item.issue_date.slice(0, 4);
                        const nextYear = nextIssueDate.slice(0, 4);
                        const pkcParts = parsePkcNumberParts(
                          item.certificate_number
                        );
                        const nextCertNum =
                          pkcParts &&
                          nextYear.length === 4 &&
                          (!pkcParts.year || pkcParts.year === prevYear)
                            ? formatPkcNumber({ ...pkcParts, year: nextYear })
                            : item.certificate_number;
                        updateItem(idx, {
                          issue_date: nextIssueDate,
                          certificate_number: nextCertNum,
                          valid_until:
                            typeof item.period_years === "number"
                              ? addMonthsStr(
                                  nextIssueDate,
                                  item.period_years * 12
                                )
                              : item.valid_until,
                        });
                      }}
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Periode Sertifikat (Tahun)
                    </label>
                    <select
                      value={item.period_years}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "manual") {
                          updateItem(idx, { period_years: "manual" });
                          return;
                        }
                        const y = Number(val);
                        updateItem(idx, {
                          period_years: y,
                          valid_until: addMonthsStr(item.issue_date, y * 12),
                        });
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
                      Tanggal Expired{" "}
                      <span className="text-[var(--danger)]">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={item.valid_until}
                      onChange={(e) =>
                        updateItem(idx, {
                          period_years: "manual",
                          valid_until: e.target.value,
                        })
                      }
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Inspeksi Berkala Berikutnya (Opsional)
                    </label>
                    <input
                      type="date"
                      value={item.next_inspection_date}
                      onChange={(e) =>
                        updateItem(idx, {
                          next_inspection_date: e.target.value,
                        })
                      }
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Account Officer Penanggung Jawab
                    </label>
                    <select
                      value={item.account_officer_id}
                      onChange={(e) =>
                        updateItem(idx, { account_officer_id: e.target.value })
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

                  <div>
                    <InspectorSelectInput
                      value={item.inspector_name}
                      onChange={(nextVal) =>
                        updateItem(idx, { inspector_name: nextVal })
                      }
                      inspectors={data.master_catalog?.inspectors ?? []}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <p className="rounded-[var(--radius-md)] border border-[#B42318]/25 bg-[#FDE8E7] px-3 py-2 text-xs font-medium text-[#B42318]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white px-6 py-4 shadow-[var(--shadow-sm)]">
          <Button
            type="button"
            variant="secondary"
            onClick={() => appendSequentialRows(1)}
          >
            <Plus className="h-4 w-4" />
            Tambah Baris Sertifikat ({items.length + 1})
          </Button>

          <div className="flex items-center gap-3">
            <Link href="/sertifikat">
              <Button type="button" variant="secondary">
                Batal
              </Button>
            </Link>
            <Button type="submit" loading={saving}>
              <Save className="h-4 w-4" />
              {items.length > 1
                ? `Simpan ${items.length} Sertifikat`
                : "Simpan Sertifikat"}
            </Button>
          </div>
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
