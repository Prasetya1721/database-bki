"use client";

import React, { useEffect, useState } from "react";
import {
  DEFAULT_CERT_NUMBER_TEMPLATE,
  DEFAULT_PKC_ORDER_CODE,
  PKC_SUBCODE_OPTIONS,
  PkcNumberParts,
  buildDefaultPkcNumber,
  formatPkcNumber,
  getPkcTypeDefaults,
  parseCertificateNumberPattern,
  parsePkcNumberParts,
  resolveAutoPkcOrderCode,
} from "@/lib/certificate-numbering";

interface CertificateNumberBuilderProps {
  value: string;
  onChange: (nextValue: string) => void;
  certificateTypeCode?: string | null;
  issueDate?: string;
  existingDbNumbers: string[];
  hasError?: boolean;
  dbMaxSeq?: number | null;
  latestSuggestion?: string | null;
  onApplyLatest?: () => void;
  onSelectBkiPattern?: () => void;
  showQuickPatternSwitch?: boolean;
}

/**
 * Input nomor sertifikat dengan mode terpisah khusus pola PKC:
 * [Urut]-[00..10]-[PKC tetap]/[1009 otomatis]/[E..]-[L..]/[P..]/[Tahun]
 * serta mode teks bebas untuk pola BKI-PTK atau nomor custom.
 */
export function CertificateNumberBuilder({
  value,
  onChange,
  certificateTypeCode,
  issueDate,
  existingDbNumbers,
  hasError = false,
  dbMaxSeq = null,
  latestSuggestion = null,
  onApplyLatest,
  onSelectBkiPattern,
  showQuickPatternSwitch = false,
}: CertificateNumberBuilderProps) {
  const parsedPkc = parsePkcNumberParts(value);
  const [inputMode, setInputMode] = useState<"pkc" | "manual">(() =>
    parsedPkc || !value.trim() ? "pkc" : "manual"
  );

  // Jika nilai eksternal berubah menjadi pola BKI-PTK, otomatis alihkan ke mode manual
  useEffect(() => {
    if (value.trim().toUpperCase().startsWith("BKI-PTK")) {
      setInputMode("manual");
    }
  }, [value]);

  const fallbackYear =
    issueDate && /^\d{4}/.test(issueDate)
      ? issueDate.slice(0, 4)
      : String(new Date().getFullYear());
  const typeDefaults = getPkcTypeDefaults(certificateTypeCode);
  const autoOrderCode = resolveAutoPkcOrderCode(existingDbNumbers);

  const activeParts: PkcNumberParts = parsedPkc ?? {
    seq: "06372",
    subCode: "03",
    branch: "PKC",
    orderCode: autoOrderCode || DEFAULT_PKC_ORDER_CODE,
    eCode: typeDefaults.eCode,
    lCode: typeDefaults.lCode,
    pCode: typeDefaults.pCode,
    year: fallbackYear,
  };

  function updateParts(patch: Partial<PkcNumberParts>) {
    const next: PkcNumberParts = {
      ...activeParts,
      ...patch,
      branch: "PKC",
    };
    onChange(formatPkcNumber(next));
  }

  function switchToPkcMode() {
    setInputMode("pkc");
    if (!parsePkcNumberParts(value)) {
      const next = buildDefaultPkcNumber({
        typeCode: certificateTypeCode,
        issueDate,
        dbNumbers: existingDbNumbers,
      });
      onChange(next);
    }
  }

  const parsedPattern = parseCertificateNumberPattern(value);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-medium text-[var(--gray-700)]">
          Nomor Sertifikat <span className="text-[var(--danger)]">*</span>
        </label>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-0.5">
            <button
              type="button"
              onClick={switchToPkcMode}
              className={`rounded px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                inputMode === "pkc"
                  ? "bg-white text-[#0B4A9E] shadow-2xs"
                  : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
              }`}
            >
              Terpisah PKC
            </button>
            <button
              type="button"
              onClick={() => setInputMode("manual")}
              className={`rounded px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                inputMode === "manual"
                  ? "bg-white text-[#0B4A9E] shadow-2xs"
                  : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
              }`}
            >
              Manual / Bebas
            </button>
          </div>

          {showQuickPatternSwitch && onSelectBkiPattern && (
            <button
              type="button"
              onClick={() => {
                setInputMode("manual");
                onSelectBkiPattern();
              }}
              className="font-medium text-[#0B4A9E] hover:underline cursor-pointer"
            >
              Pola BKI-PTK
            </button>
          )}
        </div>
      </div>

      {inputMode === "pkc" ? (
        <div
          className={`mt-1.5 rounded-[var(--radius-md)] border p-2.5 ${
            hasError
              ? "border-[#B42318] bg-[#FFF5F5]"
              : "border-[var(--gray-300)] bg-[var(--gray-50)]/60"
          }`}
        >
          <div className="flex flex-wrap items-end gap-1.5">
            {/* 1. Nomor Urut */}
            <div className="w-[82px]">
              <span className="block text-[10px] font-medium text-[var(--gray-500)]">
                Urut
              </span>
              <input
                type="text"
                required
                aria-label="Nomor urut sertifikat"
                value={activeParts.seq}
                onChange={(e) => updateParts({ seq: e.target.value })}
                placeholder="06372"
                className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-2 text-center font-mono text-xs font-semibold text-[var(--gray-900)] tabular-nums"
              />
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">-</span>

            {/* 2. Kode 00 - 10 */}
            <div className="w-[66px]">
              <span className="block text-[10px] font-medium text-[var(--gray-500)]">
                00–10
              </span>
              <select
                aria-label="Pilih kode 00 hingga 10"
                value={activeParts.subCode}
                onChange={(e) => updateParts({ subCode: e.target.value })}
                className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)]"
              >
                {PKC_SUBCODE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">-</span>

            {/* 3. PKC Tetap */}
            <div>
              <span className="block text-[10px] font-medium text-[var(--gray-500)]">
                Tetap
              </span>
              <div
                title="Kode PKC tetap"
                className="mt-0.5 flex h-9 items-center rounded-[var(--radius-sm)] border border-[var(--gray-200)] bg-[var(--gray-100)] px-2.5 font-mono text-xs font-bold text-[var(--gray-700)] select-none"
              >
                PKC
              </div>
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">/</span>

            {/* 4. 1009 Otomatis */}
            <div>
              <span className="block text-[10px] font-medium text-[var(--gray-500)]">
                Otomatis
              </span>
              <div
                title="Kode otomatis"
                className="mt-0.5 flex h-9 items-center rounded-[var(--radius-sm)] border border-[#0B4A9E]/20 bg-[#E3EEFB]/60 px-2.5 font-mono text-xs font-bold text-[#0B4A9E] tabular-nums select-none"
              >
                {activeParts.orderCode || DEFAULT_PKC_ORDER_CODE}
              </div>
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">/</span>

            {/* 5. E06 (sesuai jenis, bisa manual) */}
            <div className="w-[62px]">
              <span className="block text-[10px] font-medium text-[var(--gray-500)]">
                Kode E
              </span>
              <input
                type="text"
                required
                aria-label="Kode E sesuai jenis atau manual"
                value={activeParts.eCode}
                onChange={(e) =>
                  updateParts({ eCode: e.target.value.toUpperCase() })
                }
                placeholder={typeDefaults.eCode}
                className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)]"
              />
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">-</span>

            {/* 6. L11 (sesuai jenis, bisa manual) */}
            <div className="w-[62px]">
              <span className="block text-[10px] font-medium text-[var(--gray-500)]">
                Kode L
              </span>
              <input
                type="text"
                required
                aria-label="Kode L sesuai jenis atau manual"
                value={activeParts.lCode}
                onChange={(e) =>
                  updateParts({ lCode: e.target.value.toUpperCase() })
                }
                placeholder={typeDefaults.lCode}
                className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)]"
              />
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">/</span>

            {/* 7. P8 (bisa manual) */}
            <div className="w-[54px]">
              <span className="block text-[10px] font-medium text-[var(--gray-500)]">
                Kode P
              </span>
              <input
                type="text"
                required
                aria-label="Kode P"
                value={activeParts.pCode}
                onChange={(e) =>
                  updateParts({ pCode: e.target.value.toUpperCase() })
                }
                placeholder={typeDefaults.pCode}
                className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)]"
              />
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">/</span>

            {/* 8. Tahun (otomatis dari Tanggal Terbit, bisa manual) */}
            <div className="w-[68px]">
              <span className="block text-[10px] font-medium text-[var(--gray-500)]">
                Tahun
              </span>
              <input
                type="text"
                required
                maxLength={4}
                aria-label="Tahun sertifikat"
                value={activeParts.year}
                onChange={(e) => updateParts({ year: e.target.value })}
                placeholder={fallbackYear}
                className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)] tabular-nums"
              />
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--gray-200)]/80 pt-1.5 text-[11px]">
            <span className="text-[var(--gray-500)]">
              Nomor gabung:{" "}
              <strong className="font-mono text-[var(--gray-900)]">
                {value || "—"}
              </strong>
            </span>
            <button
              type="button"
              onClick={() =>
                updateParts({
                  eCode: typeDefaults.eCode,
                  lCode: typeDefaults.lCode,
                  pCode: typeDefaults.pCode,
                  year: fallbackYear,
                })
              }
              className="font-medium text-[#0B4A9E] hover:underline cursor-pointer"
            >
              Reset sesuai jenis &amp; tahun ({typeDefaults.eCode}-{typeDefaults.lCode}/{fallbackYear})
            </button>
          </div>
        </div>
      ) : (
        <input
          type="text"
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`Contoh: ${DEFAULT_CERT_NUMBER_TEMPLATE}`}
          className={`mt-1 h-10 w-full rounded-[var(--radius-md)] border px-3 text-sm tabular-nums ${
            hasError
              ? "border-[#B42318] bg-[#FFF5F5]"
              : "border-[var(--gray-300)]"
          }`}
        />
      )}

      {/* Info Pola Urut & Tombol Pakai Nomor Terbaru */}
      {parsedPattern ? (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--gray-600)]">
          <span>
            Urut:{" "}
            <strong className="font-mono text-[var(--gray-900)]">
              {parsedPattern.seqStr}
            </strong>
            {dbMaxSeq !== null && dbMaxSeq !== undefined && (
              <>
                {" "}
                · Terakhir di DB:{" "}
                <strong className="font-mono">
                  {String(dbMaxSeq).padStart(parsedPattern.padWidth, "0")}
                </strong>
              </>
            )}
          </span>

          {latestSuggestion && onApplyLatest && (
            <button
              type="button"
              onClick={onApplyLatest}
              className="inline-flex items-center gap-1 rounded bg-[#E3EEFB] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0B4A9E] hover:bg-[#D0E3FA] cursor-pointer"
            >
              Pakai terbaru: {latestSuggestion}
            </button>
          )}
        </div>
      ) : (
        <p className="mt-1 text-[11px] text-[var(--gray-500)]">
          Masukkan angka urut (mis. 06372-...) agar penambahan baris otomatis
          berlanjut.
        </p>
      )}
    </div>
  );
}
