import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import { UPLOAD_DIR, appendAudit, mutateDb } from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";
import { DocCategory } from "@/lib/types";

const ALLOWED_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
]);
const MAX_SIZE = 20 * 1024 * 1024; // 20 MB

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "document:write")) {
    return NextResponse.json({ error: "Izin unggah dokumen ditolak." }, { status: 403 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const certificateId = String(formData.get("certificate_id") ?? "").trim() || null;
    const categoryRaw = String(formData.get("category") ?? "SERTIFIKAT");
    const visibleRaw = String(formData.get("visible_in_portal") ?? "false") === "true";

    if (!file) {
      return NextResponse.json({ error: "Berkas wajib dipilih." }, { status: 400 });
    }
    if (!ALLOWED_MIMES.has(file.type)) {
      return NextResponse.json(
        { error: "Format file tidak didukung. Gunakan PDF, JPG, atau PNG." },
        { status: 400 }
      );
    }
    if (file.size <= 0 || file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "Ukuran file maksimal 20 MB." },
        { status: 400 }
      );
    }
    if (!certificateId) {
      return NextResponse.json({ error: "certificate_id wajib diisi." }, { status: 400 });
    }

    const validCategories: DocCategory[] = [
      "SERTIFIKAT",
      "LAPORAN_PEMERIKSAAN",
      "LAMPIRAN",
      "DIUNGGAH_CUSTOMER",
      "LAINNYA",
    ];
    const category: DocCategory = validCategories.includes(categoryRaw as DocCategory)
      ? (categoryRaw as DocCategory)
      : "LAMPIRAN";

    const bytes = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const docId = crypto.randomUUID();

    const doc = await mutateDb(
      async (db) => {
        const cert = db.certificates.find(
          (c) => c.id === certificateId && !c.deleted_at
        );
        if (!cert) throw new Error("Sertifikat tidak ditemukan.");

        const prevSameCat = db.certificate_documents.filter(
          (d) =>
            !d.deleted_at &&
            d.certificate_id === certificateId &&
            d.category === category
        );
        const versionNo =
          prevSameCat.length > 0
            ? Math.max(...prevSameCat.map((d) => d.version_no)) + 1
            : 1;

        const relPath = `${cert.company_id}/${cert.id}/${docId}-${safeName}`;
        const absPath = path.join(UPLOAD_DIR, relPath);
        await fs.mkdir(path.dirname(absPath), { recursive: true });
        await fs.writeFile(absPath, bytes);

        const record = {
          id: docId,
          company_id: cert.company_id,
          certificate_id: cert.id,
          submission_id: null,
          order_id: null,
          category,
          file_path: relPath,
          file_name: file.name,
          mime: file.type,
          size_bytes: file.size,
          version_no: versionNo,
          replaces_id: prevSameCat[0]?.id ?? null,
          visible_in_portal: visibleRaw,
          uploaded_by: user.id,
          uploaded_side: "STAFF" as const,
          created_at: new Date().toISOString(),
          deleted_at: null,
        };
        db.certificate_documents.unshift(record);
        appendAudit(db, user, "INSERT", "certificate_documents", record.id, null, record);
        return record;
      },
      { entity: "certificate_documents", action: "INSERT", entityId: certificateId }
    );

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengunggah dokumen." },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "document:write")) {
    return NextResponse.json({ error: "Izin ubah dokumen ditolak." }, { status: 403 });
  }

  const body = await req.json();
  const docId = String(body.id ?? "");
  try {
    const doc = await mutateDb(
      (db) => {
        const found = db.certificate_documents.find(
          (d) => d.id === docId && !d.deleted_at
        );
        if (!found) throw new Error("Dokumen tidak ditemukan.");
        const before = { ...found };
        found.visible_in_portal = Boolean(body.visible_in_portal);
        appendAudit(db, user, "UPDATE", "certificate_documents", docId, before, found);
        return found;
      },
      { entity: "certificate_documents", action: "UPDATE", entityId: docId }
    );
    return NextResponse.json({ document: doc });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui dokumen." },
      { status: 400 }
    );
  }
}
