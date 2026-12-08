import { CertStatus } from "./types";

const MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const MONTHS_FULL_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/**
 * Mengambil tanggal hari ini pada zona waktu Asia/Pontianak (WIB, UTC+7) dalam format YYYY-MM-DD.
 */
export function todayWibStr(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Pontianak",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

/**
 * Mengambil jam WIB saat ini (0-23).
 */
export function currentHourWib(now = new Date()): number {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Pontianak",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  return parseInt(hourStr, 10);
}

/**
 * Menghitung selisih hari (dateB - dateA) dari string YYYY-MM-DD.
 */
export function diffDays(dateStr: string, baseDateStr = todayWibStr()): number {
  const [y1, m1, d1] = baseDateStr.split("-").map(Number);
  const [y2, m2, d2] = dateStr.split("-").map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
}

/**
 * Menambah N hari ke YYYY-MM-DD.
 */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Menyesuaikan tanggal akhir pekan ke hari kerja terdekat sebelumnya (Sabtu -> Jumat, Minggu -> Jumat).
 */
export function adjustToWorkday(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Minggu, 6=Sabtu
  if (dow === 6) return addDays(dateStr, -1);
  if (dow === 0) return addDays(dateStr, -2);
  return dateStr;
}

/**
 * Konversi tanggal YYYY-MM-DD jam 07:00 WIB ke ISO timestamp UTC.
 */
export function wibDateMorningToIso(dateStr: string): string {
  return `${dateStr}T07:00:00+07:00`;
}

/**
 * Format tanggal standar CertTrack: "dd MMM yyyy" (mis. "07 Des 2026").
 */
export function formatDateId(dateInput: string | null | undefined): string {
  if (!dateInput) return "—";
  const datePart = dateInput.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return dateInput;
  const [y, m, d] = datePart.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${MONTHS_ID[m - 1]} ${y}`;
}

/**
 * Format tanggal + waktu WIB: "07 Des 2026, 14.30 WIB".
 */
export function formatDateTimeWib(isoInput: string | null | undefined): string {
  if (!isoInput) return "—";
  const date = new Date(isoInput);
  if (Number.isNaN(date.getTime())) return isoInput;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Pontianak",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parseInt(parts.find((p) => p.type === "month")?.value ?? "1", 10);
  const d = parts.find((p) => p.type === "day")?.value ?? "";
  const hh = parts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${d} ${MONTHS_ID[m - 1]} ${y}, ${hh}.${mm} WIB`;
}

export function formatMonthYearId(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  if (!y || !m) return yyyyMm;
  return `${MONTHS_ID[m - 1]} ${y}`;
}

export function formatMonthFullId(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  if (!y || !m) return yyyyMm;
  return `${MONTHS_FULL_ID[m - 1]} ${y}`;
}

export function formatNumberId(val: number): string {
  return new Intl.NumberFormat("id-ID").format(val);
}

/**
 * Waktu relatif ringkas dalam Bahasa Indonesia untuk timeline dan notifikasi.
 */
export function formatRelativeWib(isoInput: string): string {
  const diffMs = Date.now() - new Date(isoInput).getTime();
  const absMins = Math.round(Math.abs(diffMs) / 60000);
  if (absMins < 1) return "baru saja";
  if (absMins < 60) return diffMs >= 0 ? `${absMins} menit lalu` : `${absMins} menit lagi`;
  const absHours = Math.round(absMins / 60);
  if (absHours < 24) return diffMs >= 0 ? `${absHours} jam lalu` : `${absHours} jam lagi`;
  const absDays = Math.round(absHours / 24);
  if (absDays < 30) return diffMs >= 0 ? `${absDays} hari lalu` : `${absDays} hari lagi`;
  return formatDateId(isoInput);
}

/**
 * Menghitung status otomatis sertifikat sesuai PRD-1 bagian 8.1 dan database.md 003_helpers.sql.
 */
export function computeExpectedStatus(params: {
  validUntil: string;
  thresholdDays: number;
  revokedAt: string | null;
  supersededById: string | null;
  renewalInProgress: boolean;
  todayStr?: string;
}): CertStatus {
  if (params.revokedAt) return "DICABUT";
  if (params.supersededById) return "DIPERPANJANG";
  if (params.renewalInProgress) return "DALAM_PERPANJANGAN";
  const left = diffDays(params.validUntil, params.todayStr ?? todayWibStr());
  if (left < 0) return "KEDALUWARSA";
  if (left <= params.thresholdDays) return "AKAN_JATUH_TEMPO";
  return "AKTIF";
}
