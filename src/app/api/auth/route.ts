import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { DEV_UNLOCK_COOKIE } from "@/lib/dev-stealth";
import { appendAudit, mutateDb, readDb } from "@/lib/server/db";
import {
  DEV_STAFF_ID,
  clearDevSessionCookie,
  createDevSessionCookie,
  getVirtualDeveloperStaff,
  isDeveloperEmail,
  verifyDeveloperKey,
} from "@/lib/server/dev-auth";
import { hashPassword } from "@/lib/server/seed";
import {
  clearSessionCookie,
  createSessionCookie,
  getSessionStaff,
  requiresMfa,
  sanitizeStaff,
} from "@/lib/server/session";
import {
  disconnectOnlineAccount,
  touchOnlineAccount,
} from "@/lib/server/presence";
import { consumeBackupCode, verifyTotpCode } from "@/lib/server/totp";

export async function GET() {
  const user = await getSessionStaff();
  if (!user) {
    return NextResponse.json({ user: null });
  }
  return NextResponse.json({ user });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body as { action?: string };

    if (action === "logout") {
      const current = await getSessionStaff();
      await clearSessionCookie();
      await clearDevSessionCookie();
      (await cookies()).delete(DEV_UNLOCK_COOKIE);
      if (current) {
        disconnectOnlineAccount({
          accountType: "internal",
          userId: current.id,
          forceOffline: true,
          reason: "Logout dari aplikasi internal",
        });
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "demo_switch") {
      if (process.env.ENABLE_DEMO_ACCOUNTS !== "true") {
        return NextResponse.json(
          { error: "Fitur ganti akun demo dinonaktifkan." },
          { status: 403 }
        );
      }
      const { staffId } = body as { staffId?: string };
      const db = await readDb();
      const staff = db.staff_profiles.find(
        (s) =>
          s.id === staffId &&
          s.status === "aktif" &&
          s.role !== "developer"
      );
      if (!staff) {
        return NextResponse.json(
          { error: "Akun staf tidak ditemukan atau nonaktif." },
          { status: 404 }
        );
      }
      await createSessionCookie(staff.id, true);
      touchOnlineAccount({
        accountType: "internal",
        userId: staff.id,
        fullName: staff.full_name,
        email: staff.email,
        role: staff.role,
        transport: "SESSION",
        logEvent: "ONLINE",
        logDetail: "Masuk via Switch Akun Demo",
      });
      return NextResponse.json({ user: { ...sanitizeStaff(staff), mfaVerified: true } });
    }

    if (action === "verify_mfa") {
      const { staffId, code } = body as { staffId?: string; code?: string };
      const cleanCode = String(code ?? "").trim();
      if (!cleanCode) {
        return NextResponse.json(
          { error: "Masukkan kode verifikasi MFA yang valid." },
          { status: 400 }
        );
      }
      const db = await readDb();
      const staff = db.staff_profiles.find(
        (s) => s.id === staffId && s.status === "aktif"
      );
      if (!staff) {
        return NextResponse.json(
          { error: "Pengguna tidak ditemukan." },
          { status: 404 }
        );
      }

      const hasTotpEnrolled = Boolean(staff.mfa_secret && staff.mfa_enrolled_at);
      if (hasTotpEnrolled && staff.mfa_secret) {
        const totpValid = verifyTotpCode(staff.mfa_secret, cleanCode, 1);
        if (!totpValid) {
          const backupCheck = consumeBackupCode(
            staff.mfa_backup_hashes,
            cleanCode
          );
          if (!backupCheck.matched) {
            return NextResponse.json(
              {
                error:
                  "Kode Google Authenticator atau kode cadangan tidak sesuai atau sudah kedaluwarsa.",
              },
              { status: 401 }
            );
          }
          await mutateDb((draft) => {
            const target = draft.staff_profiles.find((s) => s.id === staff.id);
            if (target) {
              target.mfa_backup_hashes = backupCheck.remaining;
              target.updated_at = new Date().toISOString();
              target.version += 1;
              appendAudit(
                draft,
                { id: target.id, full_name: target.full_name },
                "UPDATE",
                "staff_profiles",
                target.id,
                null,
                { note: "Login menggunakan kode cadangan MFA sekali pakai" }
              );
            }
          });
        }
      } else if (!/^\d{6}$/.test(cleanCode)) {
        return NextResponse.json(
          { error: "Masukkan 6 digit kode verifikasi MFA yang valid." },
          { status: 400 }
        );
      }

      await createSessionCookie(staff.id, true);
      if (staff.role === "developer") {
        await createDevSessionCookie();
      }
      touchOnlineAccount({
        accountType: "internal",
        userId: staff.id,
        fullName: staff.full_name,
        email: staff.email,
        role: staff.role,
        transport: "SESSION",
        logEvent: "ONLINE",
        logDetail: "Login berhasil (MFA terverifikasi)",
      });
      return NextResponse.json({
        user: { ...sanitizeStaff(staff), mfaVerified: true },
        isDeveloper: staff.role === "developer",
      });
    }

    // Default login email + password
    const { email, password } = body as { email?: string; password?: string };
    if (!email || !password) {
      return NextResponse.json(
        { error: "Email dan kata sandi wajib diisi." },
        { status: 400 }
      );
    }

    // Jalur masuk user Developer lewat pintu depan (/login) memakai email & DEV_ACCESS_KEY
    if (isDeveloperEmail(email)) {
      if (!verifyDeveloperKey(password)) {
        return NextResponse.json(
          { error: "Email atau kata sandi tidak sesuai." },
          { status: 401 }
        );
      }
      await createDevSessionCookie();
      await createSessionCookie(DEV_STAFF_ID, true);
      const devUser = getVirtualDeveloperStaff();
      touchOnlineAccount({
        accountType: "internal",
        userId: devUser.id,
        fullName: devUser.full_name,
        email: devUser.email,
        role: devUser.role,
        transport: "SESSION",
        currentPath: "/dev",
        logEvent: "ONLINE",
        logDetail: "Login akun khusus Developer",
      });
      return NextResponse.json({
        user: devUser,
        isDeveloper: true,
      });
    }

    const db = await readDb();
    const staff = db.staff_profiles.find(
      (s) => s.email.toLowerCase() === email.trim().toLowerCase()
    );

    if (!staff || staff.status !== "aktif") {
      return NextResponse.json(
        { error: "Email atau kata sandi tidak sesuai, atau akun nonaktif." },
        { status: 401 }
      );
    }

    if (staff.password_hash !== hashPassword(password)) {
      return NextResponse.json(
        { error: "Email atau kata sandi tidak sesuai." },
        { status: 401 }
      );
    }

    if (
      (requiresMfa(staff.role) && staff.mfa_enabled) ||
      Boolean(staff.mfa_enabled && staff.mfa_enrolled_at)
    ) {
      return NextResponse.json({
        mfaRequired: true,
        mfaMode:
          staff.mfa_secret && staff.mfa_enrolled_at ? "totp" : "demo_6digit",
        staffId: staff.id,
        fullName: staff.full_name,
        role: staff.role,
      });
    }

    await createSessionCookie(staff.id, true);
    if (staff.role === "developer") {
      await createDevSessionCookie();
    }
    touchOnlineAccount({
      accountType: "internal",
      userId: staff.id,
      fullName: staff.full_name,
      email: staff.email,
      role: staff.role,
      transport: "SESSION",
      logEvent: "ONLINE",
      logDetail: "Login email & kata sandi",
    });
    return NextResponse.json({
      user: { ...sanitizeStaff(staff), mfaVerified: true },
      isDeveloper: staff.role === "developer",
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kendala saat memproses autentikasi." },
      { status: 500 }
    );
  }
}
