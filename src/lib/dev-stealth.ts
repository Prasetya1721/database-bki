export const DEV_SESSION_COOKIE = "certtrack_dev_session";
export const DEV_UNLOCK_COOKIE = "certtrack_dev_unlock";
export const DEV_UNLOCK_MAX_AGE_SECONDS = 60 * 15; // 15 menit untuk membuka & login ke /dev

const DEFAULT_DEV_STEALTH_PATH = "/ops-bki-db-8x4k";
const encoder = new TextEncoder();

export function getDevStealthPath(): string {
  const raw = process.env.DEV_ROUTE_SLUG?.trim() || DEFAULT_DEV_STEALTH_PATH;
  const normalized = raw.startsWith("/") ? raw : `/${raw}`;
  return normalized.replace(/\/+$/, "") || DEFAULT_DEV_STEALTH_PATH;
}

function getBaseSecret(): string {
  return (
    process.env.APP_SESSION_SECRET?.trim() ||
    "certtrack-bki-komersil-pontianak-local-secret"
  );
}

function getDevSessionSecret(): string {
  return `${getBaseSecret()}:developer-console`;
}

function getDevUnlockSecret(): string {
  return `${process.env.DEV_ACCESS_SECRET?.trim() || getBaseSecret()}:developer-gate`;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64UrlToString(b64u: string): string {
  const padLen = (4 - (b64u.length % 4)) % 4;
  const b64 = b64u.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLen);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacBase64Url(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return toBase64Url(new Uint8Array(sig));
}

export async function createDevUnlockToken(): Promise<string> {
  const payload = JSON.stringify({
    gate: "dev_unlock",
    exp: Date.now() + DEV_UNLOCK_MAX_AGE_SECONDS * 1000,
  });
  const bytes = encoder.encode(payload);
  const encoded = toBase64Url(bytes);
  const sig = await hmacBase64Url(encoded, getDevUnlockSecret());
  return `${encoded}.${sig}`;
}

export async function verifyDevUnlockToken(
  token: string | undefined | null
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const expectedSig = await hmacBase64Url(encoded, getDevUnlockSecret());
  if (!constantTimeEqualStrings(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(fromBase64UrlToString(encoded)) as {
      gate?: string;
      exp?: number;
    };
    return parsed.gate === "dev_unlock" && typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export async function verifyDevSessionTokenEdge(
  token: string | undefined | null
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const expectedSig = await hmacBase64Url(encoded, getDevSessionSecret());
  if (!constantTimeEqualStrings(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(fromBase64UrlToString(encoded)) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === "developer" && typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}
