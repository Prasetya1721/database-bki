"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { Button } from "@/components/ui/Button";
import { hasPermission } from "@/lib/rbac";

interface ParsedExcelRow {
  rowNo: number;
  company_code: string;
  company_name: string;
  type_code: string;
  certificate_number: string;
  object_description: string;
  location: string;
  issue_date: string;
  valid_until: string;
}

interface PreviewResultRow {
  rowNo: number;
  raw: ParsedExcelRow;
  companyName: string;
  typeName: string;
  isValid: boolean;
  errors: string[];
}

export default function ImportCertificatesPage() {
  const router = useRouter();
  const { data, refresh, notifyToast } = useAppData();

  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedExcelRow[]>([]);
  const [preview, setPreview] = useState<{
    total: number;
    validCount: number;
    invalidCount: number;
    rows: PreviewResultRow[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  if (!data) return null;
  if (!hasPermission(data.currentUser.role, "certificate:write")) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-8 text-center">
        <p className="text-sm text-[var(--danger)]">
          Anda tidak memiliki izin untuk mengimpor data sertifikat.
        </p>
      </div>
    );
  }

  function downloadTemplate() {
    const activeTypes = data!.certificate_types.filter((t) => t.is_active);
    const code1 = activeTypes[0]?.code || "E01";
    const code2 = activeTypes[5]?.code || activeTypes[1]?.code || "E06";
    const sample = [
      {
        kode_perusahaan: data!.companies[0]?.code || "CUST-PTK-001",
        nama_perusahaan:
          data!.companies[0]?.name || "PT Sawit Khatulistiwa Nusantara",
        kode_jenis: code1,
        nomor_sertifikat: `07001-03-PKC/1009/${code1}-L11/P8/2026`,
        objek: "Instalasi Pengolahan Air Bersih & Boiler",
        lokasi: "Kubu Raya, Kalimantan Barat",
        tanggal_terbit: "2026-06-01",
        berlaku_sampai: "2027-06-01",
      },
      {
        kode_perusahaan: data!.companies[1]?.code || "CUST-PTK-002",
        nama_perusahaan:
          data!.companies[1]?.name || "PT Terminal Logistik Kapuas",
        kode_jenis: code2,
        nomor_sertifikat: `07002-03-PKC/1009/${code2}-L11/P8/2026`,
        objek: "Pompa & Kompresor Area Terminal",
        lokasi: "Pontianak Kota",
        tanggal_terbit: "2026-07-15",
        berlaku_sampai: "2027-07-15",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template Import");
    XLSX.writeFile(wb, "Template-Import-Sertifikat-BKI-Komersil.xlsx");
  }

  async function handleFileSelect(file: File) {
    setFileName(file.name);
    setLoading(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        raw: false,
      });

      const mapped: ParsedExcelRow[] = rawJson.map((r, idx) => ({
        rowNo: idx + 2,
        company_code: String(r.kode_perusahaan ?? r.company_code ?? "").trim(),
        company_name: String(r.nama_perusahaan ?? r.company_name ?? "").trim(),
        type_code: String(r.kode_jenis ?? r.type_code ?? "").trim(),
        certificate_number: String(
          r.nomor_sertifikat ?? r.certificate_number ?? ""
        ).trim(),
        object_description: String(
          r.objek ?? r.object_description ?? ""
        ).trim(),
        location: String(r.lokasi ?? r.location ?? "").trim(),
        issue_date: String(r.tanggal_terbit ?? r.issue_date ?? "").trim(),
        valid_until: String(r.berlaku_sampai ?? r.valid_until ?? "").trim(),
      }));

      setParsedRows(mapped);

      const res = await fetch("/api/certificates/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: mapped, commit: false }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal memvalidasi berkas.");
        setPreview(null);
        return;
      }
      setPreview(json);
    } catch {
      notifyToast("error", "Berkas Excel/CSV tidak dapat dibaca.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCommit() {
    if (!preview || preview.invalidCount > 0) return;
    setLoading(true);
    try {
      const res = await fetch("/api/certificates/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: parsedRows, commit: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal menyimpan import.");
        return;
      }
      notifyToast(
        "success",
        `${json.importedCount} sertifikat berhasil diimpor & jadwal reminder disiapkan.`
      );
      await refresh();
      router.push("/sertifikat");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/sertifikat"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Registri Sertifikat
          </Link>
          <h1 className="mt-1.5 text-2xl font-semibold text-[var(--gray-900)]">
            Import Massal Sertifikat (Excel / CSV)
          </h1>
          <p className="mt-1 text-sm text-[var(--gray-500)]">
            Validasi ketat per baris sebelum disimpan. Sistem menolak simpan sebagian jika terdapat baris yang tidak valid.
          </p>
        </div>

        <Button variant="secondary" onClick={downloadTemplate}>
          <Download className="h-4 w-4" />
          Unduh Template Excel
        </Button>
      </div>

      {/* Upload Box */}
      <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-6 shadow-[var(--shadow-sm)]">
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-md)] border-2 border-dashed border-[var(--gray-300)] bg-[var(--gray-50)] py-10 text-center hover:border-[var(--primary)] hover:bg-[var(--brand-blue-50)]">
          <FileSpreadsheet className="h-9 w-9 text-[var(--primary)]" />
          <p className="mt-2 text-sm font-semibold text-[var(--gray-900)]">
            {fileName
              ? `Berkas dipilih: ${fileName}`
              : "Pilih atau tarik file Excel (.xlsx / .csv)"}
          </p>
          <p className="mt-1 text-xs text-[var(--gray-500)]">
            Kolom wajib: kode_perusahaan / nama_perusahaan, kode_jenis, nomor_sertifikat, tanggal_terbit (YYYY-MM-DD), berlaku_sampai (YYYY-MM-DD)
          </p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFileSelect(f);
            }}
          />
        </label>
      </div>

      {/* Pratinjau Validasi */}
      {preview && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white px-5 py-4 shadow-[var(--shadow-sm)]">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <span>
                Total Baris:{" "}
                <strong className="tabular-nums">{preview.total}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-[#0F7B3F] font-medium">
                <CheckCircle2 className="h-4 w-4" />
                Valid: <strong className="tabular-nums">{preview.validCount}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-[#B42318] font-medium">
                <AlertCircle className="h-4 w-4" />
                Tidak Valid:{" "}
                <strong className="tabular-nums">{preview.invalidCount}</strong>
              </span>
            </div>

            <Button
              disabled={preview.invalidCount > 0 || preview.validCount === 0}
              loading={loading}
              loadingText="Menyimpan…"
              onClick={handleCommit}
            >
              <Upload className="h-4 w-4" />
              Simpan Semua ({preview.validCount} Sertifikat)
            </Button>
          </div>

          {preview.invalidCount > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[#B42318]/30 bg-[#FDE8E7] px-4 py-3 text-xs font-medium text-[#B42318]">
              Import belum dapat disimpan karena masih ada {preview.invalidCount}{" "}
              baris tidak valid. Perbaiki berkas Excel Anda dan unggah ulang.
            </div>
          )}

          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] font-semibold uppercase text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">Baris</th>
                    <th className="px-4 py-3">Perusahaan</th>
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3">Nomor Sertifikat</th>
                    <th className="px-4 py-3">Terbit — Berlaku</th>
                    <th className="px-4 py-3">Hasil Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)]">
                  {preview.rows.map((row) => (
                    <tr
                      key={row.rowNo}
                      className={row.isValid ? "" : "bg-[#FDE8E7]/40"}
                    >
                      <td className="px-4 py-3 font-mono">{row.rowNo}</td>
                      <td className="px-4 py-3 font-medium">
                        {row.companyName}
                      </td>
                      <td className="px-4 py-3">{row.typeName}</td>
                      <td className="px-4 py-3 font-mono">
                        {row.raw.certificate_number || "—"}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {row.raw.issue_date} → {row.raw.valid_until}
                      </td>
                      <td className="px-4 py-3">
                        {row.isValid ? (
                          <span className="inline-flex items-center gap-1 text-[#0F7B3F] font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Valid
                          </span>
                        ) : (
                          <ul className="list-disc pl-4 text-[#B42318] space-y-0.5">
                            {row.errors.map((err, i) => (
                              <li key={i}>{err}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
