import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import { UPLOAD_DIR, appendAudit, mutateDb, readDb } from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionStaff();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const { id } = await context.params;
  const db = await readDb();
  const doc = db.certificate_documents.find((d) => d.id === id && !d.deleted_at);
  if (!doc) return new Response("Not found", { status: 404 });

  const absPath = path.join(UPLOAD_DIR, doc.file_path);
  try {
    const bytes = await fs.readFile(absPath);
    return new Response(bytes, {
      headers: {
        "Content-Type": doc.mime,
        "Content-Disposition": `inline; filename="${encodeURIComponent(doc.file_name)}"`,
      },
    });
  } catch {
    // Untuk dokumen seed demo yang belum punya file fisik, kembalikan placeholder PDF/teks ringkas
    const placeholder = `Dokumen CertTrack BKI Komersil Pontianak\nNama file: ${doc.file_name}\nKategori: ${doc.category}\nTampil di Portal: ${doc.visible_in_portal ? "Ya" : "Tidak"}\n`;
    return new Response(placeholder, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(doc.file_name)}.txt"`,
      },
    });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "document:write")) {
    return NextResponse.json({ error: "Izin hapus dokumen ditolak." }, { status: 403 });
  }

  const { id } = await context.params;
  await mutateDb(
    (db) => {
      const doc = db.certificate_documents.find((d) => d.id === id && !d.deleted_at);
      if (!doc) throw new Error("Dokumen tidak ditemukan.");
      doc.deleted_at = new Date().toISOString();
      appendAudit(db, user, "DELETE", "certificate_documents", id, { file_name: doc.file_name }, { deleted_at: doc.deleted_at });
    },
    { entity: "certificate_documents", action: "DELETE", entityId: id }
  );
  return NextResponse.json({ ok: true });
}
