import { NextResponse } from "next/server";
import {
  DEV_STAFF_ID,
  clearDevSessionCookie,
  createDevSessionCookie,
  getDeveloperAccountInfo,
  getDeveloperSession,
  getVirtualDeveloperStaff,
  isDevDemoEnabled,
  isDeveloperEmail,
  isUsingDefaultDevKey,
  verifyDeveloperKey,
} from "@/lib/server/dev-auth";
import {
  disconnectOnlineAccount,
  touchOnlineAccount,
} from "@/lib/server/presence";
import { clearSessionCookie, createSessionCookie } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getDeveloperSession();
  const info = getDeveloperAccountInfo();
  const demoEnabled = isDevDemoEnabled();
  return NextResponse.json({
    authenticated: Boolean(session),
    usingDefaultKey: isUsingDefaultDevKey(),
    demoEnabled,
    devAccount: {
      email: info.email,
      full_name: info.full_name,
      role: info.role,
    },
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = String(body.action ?? "login");
    const info = getDeveloperAccountInfo();

    if (action === "logout") {
      await clearDevSessionCookie();
      await clearSessionCookie();
      disconnectOnlineAccount({
        accountType: "internal",
        userId: DEV_STAFF_ID,
        forceOffline: true,
        reason: "Keluar dari Developer Console (/dev)",
      });
      return NextResponse.json({ ok: true, authenticated: false });
    }

    if (action === "demo_login") {
      if (!isDevDemoEnabled()) {
        return NextResponse.json(
          { error: "Akun demo Developer dinonaktifkan pada environment ini." },
          { status: 403 }
        );
      }
      await createDevSessionCookie();
      await createSessionCookie(DEV_STAFF_ID, true);
      touchOnlineAccount({
        accountType: "internal",
        userId: DEV_STAFF_ID,
        fullName: info.full_name,
        email: info.email,
        role: info.role,
        transport: "SESSION",
        currentPath: "/dev",
        logEvent: "ONLINE",
        logDetail: "Masuk Dev Console (Demo Developer)",
      });
      return NextResponse.json({
        ok: true,
        authenticated: true,
        usingDefaultKey: isUsingDefaultDevKey(),
        demoEnabled: true,
        user: getVirtualDeveloperStaff(),
      });
    }

    const email = body.email ? String(body.email).trim() : "";
    const accessKey = String(body.accessKey ?? "");
    if (!accessKey.trim()) {
      return NextResponse.json(
        { error: "Developer Access Key / Password wajib diisi." },
        { status: 400 }
      );
    }

    if (email && !isDeveloperEmail(email)) {
      return NextResponse.json(
        { error: "Email bukan merupakan akun Developer terdaftar." },
        { status: 401 }
      );
    }

    if (!verifyDeveloperKey(accessKey)) {
      return NextResponse.json(
        { error: "Developer Access Key tidak valid. Akses ditolak." },
        { status: 401 }
      );
    }

    await createDevSessionCookie();
    await createSessionCookie(DEV_STAFF_ID, true);
    touchOnlineAccount({
      accountType: "internal",
      userId: DEV_STAFF_ID,
      fullName: info.full_name,
      email: info.email,
      role: info.role,
      transport: "SESSION",
      currentPath: "/dev",
      logEvent: "ONLINE",
      logDetail: "Masuk Developer Console (/dev)",
    });
    return NextResponse.json({
      ok: true,
      authenticated: true,
      usingDefaultKey: isUsingDefaultDevKey(),
      demoEnabled: isDevDemoEnabled(),
      devAccount: {
        email: info.email,
        full_name: info.full_name,
        role: info.role,
      },
      user: getVirtualDeveloperStaff(),
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memproses autentikasi developer." },
      { status: 400 }
    );
  }
}
