"use client";

import React from "react";
import { incrementRegisterNo } from "@/lib/certificate-numbering";

interface RegisterNoInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  latestRegisterNo?: string;
  placeholder?: string;
  hint?: string;
}

/**
 * Input kolom `No.` (No. Register) yang otomatis menawarkan nomor terakhir
 * serta shortcut +1 untuk mempercepat pengisian/pengeditan sertifikat.
 */
export function RegisterNoInput({
  value,
  onChange,
  latestRegisterNo = "",
  placeholder,
  hint,
}: RegisterNoInputProps) {
  const cleanLatest = latestRegisterNo.trim();
  const nextReg = cleanLatest ? incrementRegisterNo(cleanLatest) : "";

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-[var(--gray-700)]">
          No. / No. Register
        </label>
        {cleanLatest && (
          <div className="flex items-center gap-2 text-[11px]">
            {value.trim() !== cleanLatest && (
              <button
                type="button"
                onClick={() => onChange(cleanLatest)}
                className="font-medium text-[#0B4A9E] hover:underline cursor-pointer"
              >
                Terakhir: {cleanLatest}
              </button>
            )}
            {nextReg && (
              <button
                type="button"
                onClick={() => onChange(nextReg)}
                className="font-medium text-[var(--gray-600)] hover:text-[#0B4A9E] hover:underline cursor-pointer"
                title="Naikkan +1 dari nomor terakhir"
              >
                +1 ({nextReg})
              </button>
            )}
          </div>
        )}
      </div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={
          placeholder ??
          (cleanLatest ? `Otomatis terakhir: ${cleanLatest}` : "Misal: 478")
        }
        className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm tabular-nums"
      />
      {hint && (
        <p className="mt-1 text-[11px] text-[var(--gray-500)]">{hint}</p>
      )}
    </div>
  );
}
