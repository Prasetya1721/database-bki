"use client";

import React from "react";

export type BrandName = "bki" | "idsurvey" | "danantara";
export type LogoVariant = "color" | "white" | "mark";

interface LogoProps {
  brand?: BrandName;
  variant?: LogoVariant;
  /** Tinggi logo dalam px. Minimum BKI = 24px, endorser = 20px sesuai desain.md */
  height?: number;
  /** Tambahkan jarak aman di sekeliling logo */
  safeArea?: boolean;
  className?: string;
}

const LOGO_SRC: Record<BrandName, Partial<Record<LogoVariant, string>>> = {
  bki: {
    color: "/bki-logo.svg",
    white: "/brand/bki-white.svg",
    mark: "/bki-logo.svg",
  },
  idsurvey: {
    color: "/idsurvey-logo.svg",
    white: "/brand/idsurvey-white.svg",
  },
  danantara: {
    color: "/danantara-logo.svg",
    white: "/brand/danantara-white.svg",
  },
};

const ALT_TEXT: Record<BrandName, string> = {
  bki: "Logo BKI",
  idsurvey: "Logo IDSurvey",
  danantara: "Logo Danantara Indonesia",
};

/**
 * Satu-satunya komponen yang boleh me-render logo BKI, IDSurvey, dan Danantara.
 * Menggunakan berkas SVG resmi dari /public dan versi putih untuk latar biru tua.
 */
export function Logo({
  brand = "bki",
  variant = "color",
  height,
  safeArea = false,
  className = "",
}: LogoProps) {
  const minHeight = brand === "bki" ? 24 : 20;
  const resolvedHeight = Math.max(height ?? minHeight, minHeight);
  const src =
    LOGO_SRC[brand][variant] ??
    LOGO_SRC[brand].color ??
    "/bki-logo.svg";

  return (
    <span
      className={`inline-flex items-center shrink-0 select-none ${
        safeArea ? "p-2" : ""
      } ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={ALT_TEXT[brand]}
        style={{ height: `${resolvedHeight}px`, width: "auto" }}
        className="block object-contain"
        draggable={false}
      />
    </span>
  );
}
