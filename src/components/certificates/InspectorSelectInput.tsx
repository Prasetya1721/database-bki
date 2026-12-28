"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, UserCheck, X } from "lucide-react";
import { MasterInspectorItem } from "@/lib/types";

interface InspectorSelectInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  inspectors: MasterInspectorItem[];
  placeholder?: string;
}

/**
 * Input pencarian + pilihan nama Inspektur dari Master Data, tetap mengizinkan
 * pengetikan nama manual bila inspektur belum terdaftar di master.
 */
export function InspectorSelectInput({
  value,
  onChange,
  inspectors,
  placeholder = "Cari atau ketik nama inspektur…",
}: InspectorSelectInputProps) {
  const [open, setOpen] = useState(false);

  const activeInspectors = useMemo(
    () => inspectors.filter((i) => i.is_active),
    [inspectors]
  );

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return activeInspectors.slice(0, 30);
    return activeInspectors
      .filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          (i.code ?? "").toLowerCase().includes(q) ||
          (i.specialization ?? "").toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [activeInspectors, value]);

  return (
    <div className="relative">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-[var(--gray-700)]">
          Inspektur Pelaksana
        </label>
        <span className="text-[11px] text-[var(--gray-500)]">
          {activeInspectors.length} inspektur di Master Data
        </span>
      </div>

      <div className="relative mt-1">
        <UserCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-400)]" />
        <input
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 160)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white pl-9 pr-14 text-sm text-[var(--gray-900)]"
        />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {value && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange("")}
              aria-label="Kosongkan inspektur"
              className="rounded p-1 text-[var(--gray-400)] hover:bg-[var(--gray-100)] hover:text-[var(--gray-700)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpen((v) => !v)}
            aria-label="Tampilkan daftar inspektur"
            className="rounded p-1 text-[var(--gray-500)] hover:bg-[var(--gray-100)] hover:text-[var(--gray-800)] cursor-pointer"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-white py-1 shadow-lg">
          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-[var(--gray-500)]">
              Tidak ada di Master Data — teks &ldquo;{value}&rdquo; akan
              disimpan sebagai input manual.
            </div>
          ) : (
            filtered.map((insp) => (
              <button
                key={insp.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(insp.name);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--brand-blue-50)] cursor-pointer ${
                  value.trim().toUpperCase() === insp.name.toUpperCase()
                    ? "bg-[var(--brand-blue-50)] font-semibold text-[#0B4A9E]"
                    : "text-[var(--gray-800)]"
                }`}
              >
                <span className="truncate">{insp.name}</span>
                {insp.specialization && (
                  <span className="shrink-0 text-[10px] text-[var(--gray-500)]">
                    {insp.specialization}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
