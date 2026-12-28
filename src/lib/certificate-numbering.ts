export const DEFAULT_CERT_NUMBER_TEMPLATE =
  "06372-03-PKC/1009/E06-L11/P8/2025";

export const PKC_SUBCODE_OPTIONS = [
  "00",
  "01",
  "02",
  "03",
  "04",
  "05",
  "06",
  "07",
  "08",
  "09",
  "10",
] as const;

export const DEFAULT_PKC_ORDER_CODE = "1009";

export interface PkcNumberParts {
  seq: string;
  subCode: string;
  branch: string;
  orderCode: string;
  eCode: string;
  lCode: string;
  pCode: string;
  year: string;
}

const PKC_TYPE_DEFAULTS: Record<
  string,
  { eCode: string; lCode: string; pCode: string }
> = {
  PAA: { eCode: "E06", lCode: "L11", pCode: "P8" },
  K3: { eCode: "E01", lCode: "L01", pCode: "P8" },
  PETIR: { eCode: "E02", lCode: "L05", pCode: "P8" },
  LISTRIK: { eCode: "E03", lCode: "L06", pCode: "P8" },
  BEJANA: { eCode: "E04", lCode: "L08", pCode: "P8" },
};

/**
 * Menentukan kode default E & L (serta P8) sesuai kode jenis sertifikasi.
 */
export function getPkcTypeDefaults(typeCode?: string | null): {
  eCode: string;
  lCode: string;
  pCode: string;
} {
  const key = (typeCode ?? "").trim().toUpperCase();
  if (/^E\d+[A-Z0-9]*$/i.test(key)) {
    return { eCode: key, lCode: "L11", pCode: "P8" };
  }
  return PKC_TYPE_DEFAULTS[key] ?? { eCode: "E06", lCode: "L11", pCode: "P8" };
}

/**
 * Mengurai format nomor PKC:
 * `{seq}-{subCode}-PKC/{orderCode}/{eCode}-{lCode}/{pCode}/{year}`
 * Mendukung Kode Dokumen ber-strip seperti `02-03`, `01`, `03`, maupun `00`..`10`.
 */
export function parsePkcNumberParts(rawInput: string): PkcNumberParts | null {
  const raw = rawInput.trim();
  if (!raw) return null;
  const m = raw.match(
    /^([^-/\s]*)-(.+?)-PKC\/([^/\s]*)\/([^-\/\s]*)-([^/\s]*)\/([^/\s]*)\/([^/\s]*)$/i
  );
  if (!m) return null;
  return {
    seq: m[1],
    subCode: m[2],
    branch: "PKC",
    orderCode: m[3] || DEFAULT_PKC_ORDER_CODE,
    eCode: m[4],
    lCode: m[5],
    pCode: m[6],
    year: m[7],
  };
}

export function formatPkcNumber(parts: PkcNumberParts): string {
  return `${parts.seq.trim()}-${parts.subCode.trim() || "03"}-PKC/${
    parts.orderCode.trim() || DEFAULT_PKC_ORDER_CODE
  }/${parts.eCode.trim()}-${parts.lCode.trim()}/${parts.pCode.trim()}/${parts.year.trim()}`;
}

export function resolveAutoPkcOrderCode(existingNumbers: string[]): string {
  for (const num of existingNumbers) {
    const m = num.trim().match(/^[^-/\s]+-.+?-PKC\/(\d+)\//i);
    if (m?.[1]) return m[1];
  }
  return DEFAULT_PKC_ORDER_CODE;
}

export function resolveLatestPkcSeq(
  existingNumbers: string[],
  fallbackSeq = "06372"
): { nextSeq: string; dbMaxSeq: number | null; padWidth: number } {
  let maxSeq: number | null = null;
  let padWidth = fallbackSeq.length;

  for (const num of existingNumbers) {
    const m = num.trim().match(/^(\d{2,})-.+?-PKC\//i);
    if (!m?.[1]) continue;
    const val = parseInt(m[1], 10);
    if (Number.isFinite(val)) {
      if (m[1].length > padWidth) padWidth = m[1].length;
      if (maxSeq === null || val > maxSeq) maxSeq = val;
    }
  }

  if (maxSeq === null) {
    return { nextSeq: fallbackSeq, dbMaxSeq: null, padWidth };
  }

  return {
    nextSeq: String(maxSeq + 1).padStart(padWidth, "0"),
    dbMaxSeq: maxSeq,
    padWidth,
  };
}

export function buildDefaultPkcNumber(params: {
  typeCode?: string | null;
  issueDate?: string;
  dbNumbers: string[];
  subCode?: string;
}): string {
  const { nextSeq } = resolveLatestPkcSeq(params.dbNumbers);
  const orderCode = resolveAutoPkcOrderCode(params.dbNumbers);
  const typeDefaults = getPkcTypeDefaults(params.typeCode);
  const year =
    params.issueDate && /^\d{4}/.test(params.issueDate)
      ? params.issueDate.slice(0, 4)
      : String(new Date().getFullYear());

  return formatPkcNumber({
    seq: nextSeq,
    subCode: params.subCode || "03",
    branch: "PKC",
    orderCode,
    eCode: typeDefaults.eCode,
    lCode: typeDefaults.lCode,
    pCode: typeDefaults.pCode,
    year,
  });
}

export interface CertNumberPattern {
  raw: string;
  prefix: string;
  seqStr: string;
  seqNum: number;
  padWidth: number;
  suffix: string;
  position: "leading" | "middle" | "trailing";
}

function isLikelyYear(seg: string): boolean {
  if (seg.length !== 4) return false;
  const n = Number(seg);
  return Number.isInteger(n) && n >= 2000 && n <= 2099;
}

/**
 * Mengurai nomor sertifikat menjadi (prefix, angka urut, suffix).
 * Mendukung format angka urut di depan (mis. 06372-03-PKC/1009/E06-L11/P8/2025)
 * maupun di belakang/tengah (mis. BKI-PTK/K3/2026/0014 atau BKI/06372/2026).
 */
export function parseCertificateNumberPattern(
  rawInput: string
): CertNumberPattern | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  // 1. Prioritas: nomor urut di awal sebelum pemisah '-', '/', atau '_'
  const leading = raw.match(/^(\d{2,})([\-/_].+)$/);
  if (leading) {
    const seqStr = leading[1];
    return {
      raw,
      prefix: "",
      seqStr,
      seqNum: parseInt(seqStr, 10),
      padWidth: seqStr.length,
      suffix: leading[2],
      position: "leading",
    };
  }

  // 2. Nomor urut di akhir setelah pemisah '-', '/', atau '_'
  const trailing = raw.match(/^(.*[\-/_])(\d{2,})$/);
  if (trailing) {
    const candidateSeq = trailing[2];
    if (!isLikelyYear(candidateSeq)) {
      return {
        raw,
        prefix: trailing[1],
        seqStr: candidateSeq,
        seqNum: parseInt(candidateSeq, 10),
        padWidth: candidateSeq.length,
        suffix: "",
        position: "trailing",
      };
    }
    // Jika blok akhir tampak seperti tahun (mis. 2025/2026), cari segmen urut di tengah
    const middle = raw.match(/^(.*[\-/_])(\d{3,})([\-/_].+)$/);
    if (middle) {
      return {
        raw,
        prefix: middle[1],
        seqStr: middle[2],
        seqNum: parseInt(middle[2], 10),
        padWidth: middle[2].length,
        suffix: middle[3],
        position: "middle",
      };
    }
    return {
      raw,
      prefix: trailing[1],
      seqStr: candidateSeq,
      seqNum: parseInt(candidateSeq, 10),
      padWidth: candidateSeq.length,
      suffix: "",
      position: "trailing",
    };
  }

  // 3. Fallback: angka di tengah yang diapit pemisah
  const middle = raw.match(/^(.*[\-/_])(\d{2,})([\-/_].+)$/);
  if (middle) {
    return {
      raw,
      prefix: middle[1],
      seqStr: middle[2],
      seqNum: parseInt(middle[2], 10),
      padWidth: middle[2].length,
      suffix: middle[3],
      position: "middle",
    };
  }

  // 4. Fallback: angka di ujung tanpa pemisah (mis. CERT001 atau 0001)
  const bareEnd = raw.match(/^(.*?)(\d+)$/);
  if (bareEnd) {
    return {
      raw,
      prefix: bareEnd[1],
      seqStr: bareEnd[2],
      seqNum: parseInt(bareEnd[2], 10),
      padWidth: bareEnd[2].length,
      suffix: "",
      position: "trailing",
    };
  }

  return null;
}

export function formatCertificateNumber(
  pattern: Pick<CertNumberPattern, "prefix" | "padWidth" | "suffix">,
  seqNum: number
): string {
  const padded = String(Math.max(0, seqNum)).padStart(pattern.padWidth, "0");
  return `${pattern.prefix}${padded}${pattern.suffix}`;
}

/**
 * Mencari nomor urut terbesar dari daftar nomor yang sudah ada
 * dengan prefix & suffix yang sama persis.
 */
export function findHighestSequenceForPattern(
  pattern: Pick<CertNumberPattern, "prefix" | "suffix">,
  existingNumbers: string[]
): number | null {
  const prefLower = pattern.prefix.toLowerCase();
  const sufLower = pattern.suffix.toLowerCase();
  let maxSeq: number | null = null;

  for (const item of existingNumbers) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (trimmed.length <= pattern.prefix.length + pattern.suffix.length) {
      continue;
    }
    if (!lower.startsWith(prefLower) || !lower.endsWith(sufLower)) {
      continue;
    }
    const middlePart = trimmed.slice(
      pattern.prefix.length,
      trimmed.length - pattern.suffix.length
    );
    if (!/^\d+$/.test(middlePart)) continue;
    const val = parseInt(middlePart, 10);
    if (Number.isFinite(val) && (maxSeq === null || val > maxSeq)) {
      maxSeq = val;
    }
  }

  return maxSeq;
}

/**
 * Menghitung nomor terbaru yang belum terpakai dari sebuah template / anchor.
 * Jika nomor anchor sudah ada (atau ada nomor lebih baru dengan pola yang sama),
 * otomatis loncat ke (nomor maksimum + 1).
 */
export function resolveLatestAvailableNumber(
  templateOrAnchor: string,
  dbNumbers: string[]
): {
  nextNumber: string;
  pattern: CertNumberPattern | null;
  dbMaxSeq: number | null;
  nextSeq: number | null;
  alreadyExistsInDb: boolean;
} {
  const pattern = parseCertificateNumberPattern(templateOrAnchor);
  if (!pattern) {
    return {
      nextNumber: templateOrAnchor.trim(),
      pattern: null,
      dbMaxSeq: null,
      nextSeq: null,
      alreadyExistsInDb: false,
    };
  }

  const trimmedLower = pattern.raw.toLowerCase();
  const alreadyExistsInDb = dbNumbers.some(
    (n) => n.trim().toLowerCase() === trimmedLower
  );
  const dbMaxSeq = findHighestSequenceForPattern(pattern, dbNumbers);

  const nextSeq =
    dbMaxSeq !== null && (alreadyExistsInDb || dbMaxSeq >= pattern.seqNum)
      ? Math.max(pattern.seqNum, dbMaxSeq) + 1
      : pattern.seqNum;

  return {
    nextNumber: formatCertificateNumber(pattern, nextSeq),
    pattern,
    dbMaxSeq,
    nextSeq,
    alreadyExistsInDb,
  };
}

/**
 * Menghitung nomor berurutan berikutnya saat menambah baris sertifikat di form multi,
 * mempertimbangkan seluruh nomor yang sudah ada di database DAN baris lain di form.
 */
export function getNextSequentialNumber(
  anchorNumber: string,
  occupiedNumbers: string[]
): string {
  const pattern = parseCertificateNumberPattern(anchorNumber);
  if (!pattern) return "";

  const maxOccupied = findHighestSequenceForPattern(pattern, occupiedNumbers);
  const nextSeq = Math.max(pattern.seqNum, maxOccupied ?? 0) + 1;
  return formatCertificateNumber(pattern, nextSeq);
}

/**
 * Mengambil nomor register (`No.`) terakhir yang sudah terisi pada database.
 * Memprioritaskan sertifikat milik `companyId` yang sedang dipilih, lalu fallback
 * ke nomor register terbaru secara global.
 */
export function resolveLatestRegisterNo(
  certificates: Array<{
    company_id: string;
    register_no?: string | null;
    created_at?: string;
    deleted_at?: string | null;
  }>,
  companyId?: string | null
): string {
  const active = certificates.filter(
    (c) => !c.deleted_at && Boolean(c.register_no && c.register_no.trim())
  );
  if (active.length === 0) return "";

  const pickLatest = (list: typeof active): string => {
    let best = list[0];
    for (const item of list) {
      if ((item.created_at ?? "") > (best.created_at ?? "")) {
        best = item;
      }
    }
    return best.register_no?.trim() ?? "";
  };

  if (companyId) {
    const companyCerts = active.filter((c) => c.company_id === companyId);
    if (companyCerts.length > 0) {
      return pickLatest(companyCerts);
    }
  }

  return pickLatest(active);
}

/**
 * Menaikkan angka di ujung nomor register sebesar +1 (mis. "478" -> "479").
 */
export function incrementRegisterNo(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (!match) return "";
  const nextVal = parseInt(match[2], 10) + 1;
  return `${match[1]}${String(nextVal).padStart(match[2].length, "0")}`;
}
