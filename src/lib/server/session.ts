import crypto from "node:crypto";
import { cookies } from "next/headers";
import { PortalUser, StaffProfile, StaffRole } from "../types";
import { readDb } from "./db";
import {
  DEV_STAFF_ID,
  getDeveloperSession,
  getVirtualDeveloperStaff,
} from "./dev-auth";

const COOKIE_NAME = "certtrack_session";

function getSecret(): string {
  return (
    process.env.APP_SESSION_SECRET ||
    "certtrack-bki-komersil-pontianak-local-secret"
  );
}

interface SessionPayload {
  userId: string;
  mfaVerified: boolean;
  exp: number;
}

function sign(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verify(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function createSessionCookie(
  userId: string,
  mfaVerified = true
): Promise<void> {
  const store = await cookies();
  const token = sign({
    userId,
    mfaVerified,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 hari
  });
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function getSessionStaff(): Promise<
  (Omit<StaffProfile, "password_hash"> & { mfaVerified: boolean }) | null
> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = verify(token);
  if (!payload) return null;
  if (payload.userId === DEV_STAFF_ID) {
    const devSession = await getDeveloperSession();
    if (!devSession) return null;
    return getVirtualDeveloperStaff();
  }
  const db = await readDb();
  const staff = db.staff_profiles.find(
    (s) => s.id === payload.userId && s.status === "aktif"
  );
  if (!staff) return null;
  const {
    password_hash: _ph,
    mfa_secret: _ms,
    mfa_backup_hashes: _mb,
    ...safe
  } = staff;
  void _ph;
  void _ms;
  void _mb;
  return { ...safe, mfaVerified: payload.mfaVerified };
}

export async function getSessionStaffOrDev(): Promise<
  (Omit<StaffProfile, "password_hash"> & { mfaVerified: boolean }) | null
> {
  const staff = await getSessionStaff();
  if (staff) return staff;
  const devSession = await getDeveloperSession();
  if (devSession) return getVirtualDeveloperStaff();
  return null;
}

export function sanitizeStaff(
  staff: StaffProfile
): Omit<StaffProfile, "password_hash" | "mfa_secret" | "mfa_backup_hashes"> {
  const {
    password_hash: _ph,
    mfa_secret: _ms,
    mfa_backup_hashes: _mb,
    ...safe
  } = staff;
  void _ph;
  void _ms;
  void _mb;
  return safe;
}

export function sanitizePortalUser(
  portalUser: PortalUser
): Omit<PortalUser, "password_hash" | "mfa_secret" | "mfa_backup_hashes"> {
  const {
    password_hash: _ph,
    mfa_secret: _ms,
    mfa_backup_hashes: _mb,
    ...safe
  } = portalUser;
  void _ph;
  void _ms;
  void _mb;
  return safe;
}

export function requiresMfa(role: StaffRole): boolean {
  return role === "super_admin" || role === "admin_data";
}
