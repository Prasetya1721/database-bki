import { NextResponse } from "next/server";
import {
  clearDevSessionCookie,
  createDevSessionCookie,
  getDeveloperSession,
  isUsingDefaultDevKey,
  verifyDeveloperKey,
} from "@/lib/server/dev-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getDeveloperSession();
  return NextResponse.json({
    authenticated: Boolean(session),
    usingDefaultKey: isUsingDefaultDevKey(),
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = String(body.action ?? "login");

    if (action === "logout") {
      await clearDevSessionCookie();
      return NextResponse.json({ ok: true, authenticated: false });
    }

    const accessKey = String(body.accessKey ?? "");
    if (!accessKey.trim()) {
      return NextResponse.json(
        { error: "Developer Access Key wajib diisi." },
        { status: 400 }
      );
    }

    if (!verifyDeveloperKey(accessKey)) {
      return NextResponse.json(
        { error: "Developer Access Key tidak valid. Akses ditolak." },
        { status: 401 }
      );
    }

    await createDevSessionCookie();
    return NextResponse.json({
      ok: true,
      authenticated: true,
      usingDefaultKey: isUsingDefaultDevKey(),
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memproses autentikasi developer." },
      { status: 400 }
    );
  }
}
