import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { UPLOAD_DIR, readDb } from "@/lib/server/db";
import {
  buildPortalCorsHeaders,
  ensureDevPortalConfig,
  verifyPortalAuth,
} from "@/lib/server/portal-bridge";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: Request) {
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  return new Response(null, {
    status: 204,
    headers: buildPortalCorsHeaders(cfg, req.headers.get("origin")),
  });
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const db = await readDb();
  const cfg = ensureDevPortalConfig(db);
  const corsHeaders = buildPortalCorsHeaders(cfg, req.headers.get("origin"));

  if (!cfg.enabled) {
    return NextResponse.json(
      { error: "Bridge realtime portal sedang dinonaktifkan." },
      { status: 503, headers: corsHeaders }
    );
  }

  const url = new URL(req.url);
  if (!verifyPortalAuth(cfg, req, undefined, url.searchParams.get("secret"))) {
    return NextResponse.json(
      { error: "Unauthorized document download." },
      { status: 401, headers: corsHeaders }
    );
  }

  const { id } = await context.params;
  const doc = db.certificate_documents.find(
    (d) => d.id === id && !d.deleted_at && d.visible_in_portal
  );
  if (!doc) {
    return NextResponse.json(
      { error: "Dokumen tidak ditemukan atau tidak tersedia untuk portal." },
      { status: 404, headers: corsHeaders }
    );
  }

  const absPath = path.join(UPLOAD_DIR, doc.file_path);
  try {
    const buf = await fs.readFile(absPath);
    return new NextResponse(buf, {
      headers: {
        "Content-Type": doc.mime,
        "Content-Disposition": `inline; filename="${doc.file_name}"`,
        ...corsHeaders,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Berkas fisik belum diunggah." },
      { status: 404, headers: corsHeaders }
    );
  }
}
