import { NextResponse } from "next/server";
import { readDb } from "@/lib/server/db";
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
      await clearSessionCookie();
      await clearDevSessionCookie();
      return NextResponse.json({ ok: true });
    }

    if (action === "demo_switch") {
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
      return NextResponse.json({ user: { ...sanitizeStaff(staff), mfaVerified: true } });
    }

    if (action === "verify_mfa") {
      const { staffId, code } = body as { staffId?: string; code?: string };
      if (!code || !/^\d{6}$/.test(code.trim())) {
        return NextResponse.json(
          { error: "Masukkan 6 digit kode verifikasi MFA yang valid." },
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
      await createSessionCookie(staff.id, true);
      return NextResponse.json({
        user: { ...sanitizeStaff(staff), mfaVerified: true },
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

    // Jalur khusus login akun Developer (terpisah dari staf biasa)
    if (isDeveloperEmail(email)) {
      if (!verifyDeveloperKey(password)) {
        return NextResponse.json(
          { error: "Kredensial Developer tidak valid." },
          { status: 401 }
        );
      }
      await createDevSessionCookie();
      await createSessionCookie(DEV_STAFF_ID, true);
      return NextResponse.json({
        user: getVirtualDeveloperStaff(),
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

    if (requiresMfa(staff.role) && staff.mfa_enabled) {
      return NextResponse.json({
        mfaRequired: true,
        staffId: staff.id,
        fullName: staff.full_name,
        role: staff.role,
      });
    }

    await createSessionCookie(staff.id, true);
    return NextResponse.json({
      user: { ...sanitizeStaff(staff), mfaVerified: true },
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kendala saat memproses autentikasi." },
      { status: 500 }
    );
  }
}
