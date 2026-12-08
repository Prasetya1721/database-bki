"use client";

import React from "react";
import { Loader2 } from "lucide-react";

type ButtonVariant = "primary" | "secondary" | "tertiary" | "danger";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  loadingText?: string;
  size?: "sm" | "md";
}

export function Button({
  variant = "primary",
  loading = false,
  loadingText = "Menyimpan…",
  size = "md",
  className = "",
  disabled,
  children,
  ...rest
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap";

  const sizes =
    size === "sm"
      ? "h-8 px-3 text-xs"
      : "h-10 sm:h-10 min-h-[44px] sm:min-h-[40px] px-4 text-sm";

  const variants: Record<ButtonVariant, string> = {
    primary:
      "bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] shadow-[var(--shadow-sm)]",
    secondary:
      "bg-white text-[var(--gray-900)] border border-[var(--gray-300)] hover:bg-[var(--gray-50)] shadow-[var(--shadow-sm)]",
    tertiary:
      "bg-transparent text-[var(--primary)] hover:bg-[var(--brand-blue-50)]",
    danger:
      "bg-[var(--danger)] text-white hover:bg-[#911B12] shadow-[var(--shadow-sm)]",
  };

  return (
    <button
      disabled={disabled || loading}
      className={`${base} ${sizes} ${variants[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{loadingText}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
