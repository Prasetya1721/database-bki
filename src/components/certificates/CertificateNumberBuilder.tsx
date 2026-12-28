"use client";

import React, { useEffect, useMemo, useState } from "react";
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
import { createDefaultMasterCatalog } from "@/lib/master-catalog-defaults";
import { MasterCatalog } from "@/lib/types";

interface CertificateNumberBuilderProps {
  value: string;
  onChange: (nextValue: string) => void;
  certificateTypeCode?: string | null;
  issueDate?: string;
  existingDbNumbers: string[];
  masterCatalog?: MasterCatalog;
  hasError?: boolean;
  dbMaxSeq?: number | null;
  latestSuggestion?: string | null;
  onApplyLatest?: () => void;
  onSelectBkiPattern?: () => void;
  showQuickPatternSwitch?: boolean;
}

const FALLBACK_CATALOG = createDefaultMasterCatalog();

/**
 * Input nomor sertifikat dengan mode terpisah khusus pola PKC terhubung ke Master Data:
 * [Urut]-[Kode Dokumen 01/02-03/03/00..10]-[PKC tetap]/[1009 otomatis]/[Produk E01..E55]-[Kompetensi L01..L13]/[Pasar P1..P9]/[Tahun]
 * Setiap segmen master juga dapat diisi manual.
 */
export function CertificateNumberBuilder({
  value,
  onChange,
  certificateTypeCode,
  issueDate,
  existingDbNumbers,
  masterCatalog,
  hasError = false,
  dbMaxSeq = null,
  latestSuggestion = null,
  onApplyLatest,
  onSelectBkiPattern,
  showQuickPatternSwitch = false,
}: CertificateNumberBuilderProps) {
  const catalog = masterCatalog ?? FALLBACK_CATALOG;
  const parsedPkc = parsePkcNumberParts(value);
  const [inputMode, setInputMode] = useState<"pkc" | "manual">(() =>
    parsedPkc || !value.trim() ? "pkc" : "manual"
  );

  // Override manual per segmen ketika user memilih opsi "Isi manual..."
  const [manualSeg, setManualSeg] = useState({
    subCode: false,
    eCode: false,
    lCode: false,
    pCode: false,
  });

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

  const docOptions = useMemo(() => {
    const activeDocs = catalog.document_codes.filter((d) => d.is_active);
    const seen = new Set(activeDocs.map((d) => d.code));
    const extras = PKC_SUBCODE_OPTIONS.filter((code) => !seen.has(code)).map(
      (code) => ({
        id: `legacy-${code}`,
        code,
        name: `Kode Numerik ${code}`,
        is_active: true,
      })
    );
    return [...activeDocs, ...extras];
  }, [catalog.document_codes]);

  const activeProducts = useMemo(
    () => catalog.products.filter((p) => p.is_active),
    [catalog.products]
  );
  const activeCompetencies = useMemo(
    () => catalog.competency_codes.filter((c) => c.is_active),
    [catalog.competency_codes]
  );
  const activeMarkets = useMemo(
    () => catalog.market_codes.filter((m) => m.is_active),
    [catalog.market_codes]
  );

  const isDocInList = docOptions.some((d) => d.code === activeParts.subCode);
  const isProdInList = activeProducts.some(
    (p) => p.code.toUpperCase() === activeParts.eCode.toUpperCase()
  );
  const isCompInList = activeCompetencies.some(
    (c) => c.code.toUpperCase() === activeParts.lCode.toUpperCase()
  );
  const isMktInList = activeMarkets.some(
    (m) => m.code.toUpperCase() === activeParts.pCode.toUpperCase()
  );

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

  const selectedProduct = activeProducts.find(
    (p) => p.code.toUpperCase() === activeParts.eCode.toUpperCase()
  );
  const selectedComp = activeCompetencies.find(
    (c) => c.code.toUpperCase() === activeParts.lCode.toUpperCase()
  );
  const selectedMkt = activeMarkets.find(
    (m) => m.code.toUpperCase() === activeParts.pCode.toUpperCase()
  );
  const selectedDoc = docOptions.find((d) => d.code === activeParts.subCode);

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

            {/* 2. Kode Dokumen (Master Data + 00..10 + Manual) */}
            <div className="w-[104px]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-medium text-[var(--gray-500)]">
                  Kode Dok
                </span>
                {manualSeg.subCode && (
                  <button
                    type="button"
                    onClick={() =>
                      setManualSeg((s) => ({ ...s, subCode: false }))
                    }
                    className="text-[9px] text-[#0B4A9E] hover:underline cursor-pointer"
                  >
                    List
                  </button>
                )}
              </div>
              {manualSeg.subCode || !isDocInList ? (
                <input
                  type="text"
                  required
                  aria-label="Kode dokumen manual"
                  value={activeParts.subCode}
                  onChange={(e) => updateParts({ subCode: e.target.value })}
                  placeholder="02-03"
                  className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)]"
                />
              ) : (
                <select
                  aria-label="Pilih Kode Dokumen"
                  title={selectedDoc ? `${selectedDoc.code} — ${selectedDoc.name}` : undefined}
                  value={activeParts.subCode}
                  onChange={(e) => {
                    if (e.target.value === "__MANUAL__") {
                      setManualSeg((s) => ({ ...s, subCode: true }));
                      return;
                    }
                    updateParts({ subCode: e.target.value });
                  }}
                  className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 font-mono text-xs font-semibold text-[var(--gray-900)]"
                >
                  {docOptions.map((d) => (
                    <option key={d.id} value={d.code}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                  <option value="__MANUAL__">✎ Isi manual…</option>
                </select>
              )}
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
                title="Kode order otomatis"
                className="mt-0.5 flex h-9 items-center rounded-[var(--radius-sm)] border border-[#0B4A9E]/20 bg-[#E3EEFB]/60 px-2.5 font-mono text-xs font-bold text-[#0B4A9E] tabular-nums select-none"
              >
                {activeParts.orderCode || DEFAULT_PKC_ORDER_CODE}
              </div>
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">/</span>

            {/* 5. Produk E01..E55 (Master Data + Manual) */}
            <div className="w-[96px]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-medium text-[var(--gray-500)]">
                  Produk (E)
                </span>
                {manualSeg.eCode && (
                  <button
                    type="button"
                    onClick={() => setManualSeg((s) => ({ ...s, eCode: false }))}
                    className="text-[9px] text-[#0B4A9E] hover:underline cursor-pointer"
                  >
                    List
                  </button>
                )}
              </div>
              {manualSeg.eCode || (!isProdInList && activeParts.eCode.trim() !== "") ? (
                <input
                  type="text"
                  required
                  aria-label="Kode Produk E manual"
                  value={activeParts.eCode}
                  onChange={(e) =>
                    updateParts({ eCode: e.target.value.toUpperCase() })
                  }
                  placeholder={typeDefaults.eCode}
                  className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)]"
                />
              ) : (
                <select
                  aria-label="Pilih Kode Produk"
                  title={
                    selectedProduct
                      ? `${selectedProduct.code} — ${selectedProduct.name}`
                      : undefined
                  }
                  value={activeParts.eCode.toUpperCase()}
                  onChange={(e) => {
                    if (e.target.value === "__MANUAL__") {
                      setManualSeg((s) => ({ ...s, eCode: true }));
                      return;
                    }
                    updateParts({ eCode: e.target.value });
                  }}
                  className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 font-mono text-xs font-semibold text-[var(--gray-900)]"
                >
                  {activeProducts.map((p) => (
                    <option key={p.id} value={p.code.toUpperCase()}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                  <option value="__MANUAL__">✎ Isi manual…</option>
                </select>
              )}
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">-</span>

            {/* 6. Kompetensi L01..L13 (Master Data + Manual) */}
            <div className="w-[90px]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-medium text-[var(--gray-500)]">
                  Komp. (L)
                </span>
                {manualSeg.lCode && (
                  <button
                    type="button"
                    onClick={() => setManualSeg((s) => ({ ...s, lCode: false }))}
                    className="text-[9px] text-[#0B4A9E] hover:underline cursor-pointer"
                  >
                    List
                  </button>
                )}
              </div>
              {manualSeg.lCode || (!isCompInList && activeParts.lCode.trim() !== "") ? (
                <input
                  type="text"
                  required
                  aria-label="Kode Kompetensi L manual"
                  value={activeParts.lCode}
                  onChange={(e) =>
                    updateParts({ lCode: e.target.value.toUpperCase() })
                  }
                  placeholder={typeDefaults.lCode}
                  className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)]"
                />
              ) : (
                <select
                  aria-label="Pilih Kode Kompetensi"
                  title={
                    selectedComp
                      ? `${selectedComp.code} — ${selectedComp.name}`
                      : undefined
                  }
                  value={activeParts.lCode.toUpperCase()}
                  onChange={(e) => {
                    if (e.target.value === "__MANUAL__") {
                      setManualSeg((s) => ({ ...s, lCode: true }));
                      return;
                    }
                    updateParts({ lCode: e.target.value });
                  }}
                  className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 font-mono text-xs font-semibold text-[var(--gray-900)]"
                >
                  {activeCompetencies.map((c) => (
                    <option key={c.id} value={c.code.toUpperCase()}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                  <option value="__MANUAL__">✎ Isi manual…</option>
                </select>
              )}
            </div>

            <span className="pb-2 font-mono text-sm text-[var(--gray-400)]">/</span>

            {/* 7. Pasar P1..P9 (Master Data + Manual) */}
            <div className="w-[78px]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-medium text-[var(--gray-500)]">
                  Pasar (P)
                </span>
                {manualSeg.pCode && (
                  <button
                    type="button"
                    onClick={() => setManualSeg((s) => ({ ...s, pCode: false }))}
                    className="text-[9px] text-[#0B4A9E] hover:underline cursor-pointer"
                  >
                    List
                  </button>
                )}
              </div>
              {manualSeg.pCode || (!isMktInList && activeParts.pCode.trim() !== "") ? (
                <input
                  type="text"
                  required
                  aria-label="Kode Pasar P manual"
                  value={activeParts.pCode}
                  onChange={(e) =>
                    updateParts({ pCode: e.target.value.toUpperCase() })
                  }
                  placeholder={typeDefaults.pCode}
                  className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 text-center font-mono text-xs font-semibold text-[var(--gray-900)]"
                />
              ) : (
                <select
                  aria-label="Pilih Kode Pasar"
                  title={
                    selectedMkt
                      ? `${selectedMkt.code} — ${selectedMkt.name}`
                      : undefined
                  }
                  value={activeParts.pCode.toUpperCase()}
                  onChange={(e) => {
                    if (e.target.value === "__MANUAL__") {
                      setManualSeg((s) => ({ ...s, pCode: true }));
                      return;
                    }
                    updateParts({ pCode: e.target.value });
                  }}
                  className="mt-0.5 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--gray-300)] bg-white px-1.5 font-mono text-xs font-semibold text-[var(--gray-900)]"
                >
                  {activeMarkets.map((m) => (
                    <option key={m.id} value={m.code.toUpperCase()}>
                      {m.code} — {m.name}
                    </option>
                  ))}
                  <option value="__MANUAL__">✎ Isi manual…</option>
                </select>
              )}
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

          {/* Keterangan Master Data Terpilih */}
          {(selectedDoc || selectedProduct || selectedComp || selectedMkt) && (
            <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-[var(--gray-600)]">
              {selectedDoc && (
                <span className="rounded bg-white px-1.5 py-0.5 border border-[var(--gray-200)]">
                  Dok: <strong>{selectedDoc.code}</strong> ({selectedDoc.name})
                </span>
              )}
              {selectedProduct && (
                <span className="rounded bg-white px-1.5 py-0.5 border border-[var(--gray-200)] max-w-full truncate">
                  Produk: <strong>{selectedProduct.code}</strong> ({selectedProduct.name})
                </span>
              )}
              {selectedComp && (
                <span className="rounded bg-white px-1.5 py-0.5 border border-[var(--gray-200)]">
                  Kompetensi: <strong>{selectedComp.code}</strong> ({selectedComp.name})
                </span>
              )}
              {selectedMkt && (
                <span className="rounded bg-white px-1.5 py-0.5 border border-[var(--gray-200)]">
                  Pasar: <strong>{selectedMkt.code}</strong> ({selectedMkt.name})
                </span>
              )}
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--gray-200)]/80 pt-1.5 text-[11px]">
            <span className="text-[var(--gray-500)]">
              Nomor gabung:{" "}
              <strong className="font-mono text-[var(--gray-900)]">
                {value || "—"}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setManualSeg({
                  subCode: false,
                  eCode: false,
                  lCode: false,
                  pCode: false,
                });
                updateParts({
                  eCode: typeDefaults.eCode,
                  lCode: typeDefaults.lCode,
                  pCode: typeDefaults.pCode,
                  year: fallbackYear,
                });
              }}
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
