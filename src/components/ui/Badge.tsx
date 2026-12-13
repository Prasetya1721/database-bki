"use client";

import React from "react";
import {
  Archive,
  Ban,
  CheckCircle2,
  ClockAlert,
  OctagonAlert,
  RefreshCw,
} from "lucide-react";
import {
  CertStatus,
  FollowupStage,
  OrderStatus,
  PoStatus,
  ReminderStatus,
  SubmissionStatus,
} from "@/lib/types";

const CERT_STATUS_CONFIG: Record<
  CertStatus,
  {
    label: string;
    bg: string;
    text: string;
    border: string;
    strike?: boolean;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  AKTIF: {
    label: "Aktif",
    bg: "bg-[#E7F6EC]",
    text: "text-[#0F7B3F]",
    border: "border-[#0F7B3F]/20",
    Icon: CheckCircle2,
  },
  AKAN_JATUH_TEMPO: {
    label: "Akan Jatuh Tempo",
    bg: "bg-[#FFF4DB]",
    text: "text-[#9A5B00]",
    border: "border-[#9A5B00]/25",
    Icon: ClockAlert,
  },
  KEDALUWARSA: {
    label: "Kedaluwarsa",
    bg: "bg-[#FDE8E7]",
    text: "text-[#B42318]",
    border: "border-[#B42318]/25",
    Icon: OctagonAlert,
  },
  DALAM_PERPANJANGAN: {
    label: "Dalam Perpanjangan",
    bg: "bg-[#E3EEFB]",
    text: "text-[#0B4A9E]",
    border: "border-[#0B4A9E]/20",
    Icon: RefreshCw,
  },
  DIPERPANJANG: {
    label: "Diperpanjang",
    bg: "bg-[#EEF0F3]",
    text: "text-[#475467]",
    border: "border-[#475467]/20",
    Icon: Archive,
  },
  DICABUT: {
    label: "Dicabut",
    bg: "bg-[#EEF0F3]",
    text: "text-[#475467]",
    border: "border-[#475467]/20",
    strike: true,
    Icon: Ban,
  },
};

export function CertStatusBadge({ status }: { status: CertStatus }) {
  const cfg = CERT_STATUS_CONFIG[status] ?? CERT_STATUS_CONFIG.AKTIF;
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.border} ${
        cfg.strike ? "line-through decoration-[#475467]/70" : ""
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function ReminderStatusBadge({ status }: { status: ReminderStatus }) {
  const map: Record<ReminderStatus, { label: string; cls: string }> = {
    ANTRI: { label: "Menunggu", cls: "bg-[#FFF4DB] text-[#9A5B00] border-[#9A5B00]/20" },
    TERKIRIM: { label: "Terkirim", cls: "bg-[#E7F6EC] text-[#0F7B3F] border-[#0F7B3F]/20" },
    GAGAL: { label: "Gagal", cls: "bg-[#FDE8E7] text-[#B42318] border-[#B42318]/20" },
    DIBATALKAN: { label: "Dibatalkan", cls: "bg-[#EEF0F3] text-[#475467] border-[#475467]/20" },
    DILEWATI: { label: "Dilewati", cls: "bg-[#EEF0F3] text-[#475467] border-[#475467]/20" },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export const FOLLOWUP_LABELS: Record<FollowupStage, string> = {
  BELUM_DIHUBUNGI: "Belum Dihubungi",
  SUDAH_DIHUBUNGI: "Sudah Dihubungi",
  MENUNGGU_DOKUMEN: "Menunggu Dokumen",
  PENAWARAN: "Penawaran",
  SETUJU: "Setuju",
  DIJADWALKAN: "Dijadwalkan",
  SELESAI: "Selesai",
  BATAL: "Batal",
};

export function FollowupStageBadge({ stage }: { stage: FollowupStage }) {
  const clsMap: Record<FollowupStage, string> = {
    BELUM_DIHUBUNGI: "bg-[#EEF0F3] text-[#475467]",
    SUDAH_DIHUBUNGI: "bg-[#E3EEFB] text-[#0B4A9E]",
    MENUNGGU_DOKUMEN: "bg-[#FFF4DB] text-[#9A5B00]",
    PENAWARAN: "bg-[#FFF4DB] text-[#9A5B00]",
    SETUJU: "bg-[#E7F6EC] text-[#0F7B3F]",
    DIJADWALKAN: "bg-[#E3EEFB] text-[#0B4A9E]",
    SELESAI: "bg-[#E7F6EC] text-[#0F7B3F]",
    BATAL: "bg-[#FDE8E7] text-[#B42318]",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${clsMap[stage]}`}>
      {FOLLOWUP_LABELS[stage]}
    </span>
  );
}

export function SubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  const map: Record<SubmissionStatus, { label: string; cls: string }> = {
    DRAF: { label: "Draf", cls: "bg-[#EEF0F3] text-[#475467]" },
    DIKIRIM: { label: "Baru Masuk", cls: "bg-[#FFF4DB] text-[#9A5B00]" },
    DITINJAU: { label: "Ditinjau", cls: "bg-[#E3EEFB] text-[#0B4A9E]" },
    PERLU_PERBAIKAN: { label: "Perlu Perbaikan", cls: "bg-[#FFF4DB] text-[#9A5B00]" },
    DITERIMA: { label: "Diterima", cls: "bg-[#E7F6EC] text-[#0F7B3F]" },
    DITOLAK: { label: "Ditolak", cls: "bg-[#FDE8E7] text-[#B42318]" },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const map: Record<OrderStatus, { label: string; cls: string }> = {
    DITERIMA: { label: "Diterima", cls: "bg-[#E3EEFB] text-[#0B4A9E]" },
    PENJADWALAN: { label: "Penjadwalan", cls: "bg-[#FFF4DB] text-[#9A5B00]" },
    PEMERIKSAAN: { label: "Pemeriksaan", cls: "bg-[#E3EEFB] text-[#0B4A9E]" },
    PENERBITAN: { label: "Penerbitan", cls: "bg-[#FFF4DB] text-[#9A5B00]" },
    SELESAI: { label: "Selesai", cls: "bg-[#E7F6EC] text-[#0F7B3F]" },
    DIBATALKAN: { label: "Dibatalkan", cls: "bg-[#FDE8E7] text-[#B42318]" },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function PoStatusBadge({ status }: { status?: PoStatus }) {
  const effective: PoStatus = status ?? "MENUNGGU_PO";
  const map: Record<PoStatus, { label: string; cls: string }> = {
    MENUNGGU_PO: { label: "Menunggu PO", cls: "bg-[#FFF4DB] text-[#9A5B00]" },
    PO_DIKIRIM: { label: "PO Dikirim", cls: "bg-[#E3EEFB] text-[#0B4A9E]" },
    PO_TERVERIFIKASI: {
      label: "PO Terverifikasi",
      cls: "bg-[#E7F6EC] text-[#0F7B3F]",
    },
    PO_DITOLAK: { label: "PO Ditolak", cls: "bg-[#FDE8E7] text-[#B42318]" },
    TANPA_PO: { label: "Tanpa PO", cls: "bg-[#EEF0F3] text-[#475467]" },
  };
  const cfg = map[effective];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}
