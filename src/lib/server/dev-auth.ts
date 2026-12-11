import crypto from "node:crypto";
import { cookies } from "next/headers";

const DEV_COOKIE_NAME = "certtrack_dev_session";

function getDevSessionSecret(): string {
  const base =
    process.env.APP_SESSION_SECRET ||
    "certtrack-bki-komersil-pontianak-local-secret";
  return `${base}:developer-console`;
}

export function isUsingDefaultDevKey(): boolean {
  return !process.env.DEV_ACCESS_KEY?.trim();
}

function getExpectedDevKey(): string {
  return process.env.DEV_ACCESS_KEY?.trim() || "bki-dev-2026";
}

export function verifyDeveloperKey(candidate: string): boolean {
  const expected = getExpectedDevKey();
  const a = crypto.createHash("sha256").update(candidate.trim()).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

interface DevSessionPayload {
  role: "developer";
  exp: number;
}

function signDevToken(payload: DevSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getDevSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyDevToken(token: string): DevSessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getDevSessionSecret())
    .update(encoded)
    .digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as DevSessionPayload;
    if (parsed.role !== "developer" || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function createDevSessionCookie(): Promise<void> {
  const store = await cookies();
  const token = signDevToken({
    role: "developer",
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 jam
  });
  store.set(DEV_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function clearDevSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(DEV_COOKIE_NAME);
}

export async function getDeveloperSession(): Promise<DevSessionPayload | null> {
  const store = await cookies();
  const token = store.get(DEV_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyDevToken(token);
}
