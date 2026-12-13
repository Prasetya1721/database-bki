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
    return NextResponse.json(
      { error: "Izin unggah dokumen ditolak." },
      { status: 403 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const certificateId =
      String(formData.get("certificate_id") ?? "").trim() || null;
    const orderId = String(formData.get("order_id") ?? "").trim() || null;
    const submissionId =
      String(formData.get("submission_id") ?? "").trim() || null;
    const categoryRaw = String(formData.get("category") ?? "SERTIFIKAT");
    const visibleRaw =
      String(formData.get("visible_in_portal") ?? "false") === "true";

    if (!file) {
      return NextResponse.json(
        { error: "Berkas wajib dipilih." },
        { status: 400 }
      );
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
    if (!certificateId && !orderId && !submissionId) {
      return NextResponse.json(
        {
          error:
            "Salah satu dari certificate_id, order_id, atau submission_id wajib diisi.",
        },
        { status: 400 }
      );
    }

    const validCategories: DocCategory[] = [
      "SERTIFIKAT",
      "LAPORAN_PEMERIKSAAN",
      "PO",
      "LAMPIRAN",
      "DIUNGGAH_CUSTOMER",
      "LAINNYA",
    ];
    const category: DocCategory = validCategories.includes(
      categoryRaw as DocCategory
    )
      ? (categoryRaw as DocCategory)
      : "LAMPIRAN";

    const bytes = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const docId = crypto.randomUUID();

    const doc = await mutateDb(
      async (db) => {
        const cert = certificateId
          ? db.certificates.find(
              (c) => c.id === certificateId && !c.deleted_at
            )
          : null;
        if (certificateId && !cert) {
          throw new Error("Sertifikat tidak ditemukan.");
        }

        const ord = orderId
          ? db.orders.find((o) => o.id === orderId)
          : null;
        if (orderId && !ord) {
          throw new Error("Order tidak ditemukan.");
        }

        const sub = submissionId
          ? db.submissions.find((s) => s.id === submissionId)
          : null;
        if (submissionId && !sub) {
          throw new Error("Pengajuan tidak ditemukan.");
        }

        const companyId =
          cert?.company_id || ord?.company_id || sub?.company_id || "";
        const targetKey = cert?.id || ord?.id || sub?.id || docId;

        const prevSameCat = db.certificate_documents.filter(
          (d) =>
            !d.deleted_at &&
            d.category === category &&
            ((certificateId && d.certificate_id === certificateId) ||
              (orderId && d.order_id === orderId) ||
              (submissionId && d.submission_id === submissionId))
        );
        const versionNo =
          prevSameCat.length > 0
            ? Math.max(...prevSameCat.map((d) => d.version_no)) + 1
            : 1;

        const relPath = `${companyId}/${targetKey}/${docId}-${safeName}`;
        const absPath = path.join(UPLOAD_DIR, relPath);
        await fs.mkdir(path.dirname(absPath), { recursive: true });
        await fs.writeFile(absPath, bytes);

        const now = new Date().toISOString();
        const record = {
          id: docId,
          company_id: companyId,
          certificate_id: cert?.id ?? ord?.resulting_certificate_id ?? null,
          submission_id: sub?.id ?? ord?.submission_id ?? null,
          order_id: ord?.id ?? null,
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
          created_at: now,
          deleted_at: null,
        };
        db.certificate_documents.unshift(record);
        appendAudit(
          db,
          user,
          "INSERT",
          "certificate_documents",
          record.id,
          null,
          record
        );

        if (ord && category === "PO") {
          const curPo = ord.po_status ?? "MENUNGGU_PO";
          if (curPo === "MENUNGGU_PO" || curPo === "PO_DITOLAK") {
            ord.po_status = "PO_DIKIRIM";
          }
          ord.updated_at = now;
          ord.version += 1;
          db.order_status_history.push({
            id: db.sequences.order_history++,
            order_id: ord.id,
            from_status: ord.status,
            to_status: ord.status,
            note: `Dokumen PO "${file.name}" diunggah.`,
            visible_in_portal: visibleRaw,
            changed_by: user.id,
            changed_at: now,
          });
        }

        return record;
      },
      {
        entity: "certificate_documents",
        action: "INSERT",
        entityId: certificateId || orderId || submissionId || docId,
      }
    );

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal mengunggah dokumen.",
      },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "document:write")) {
    return NextResponse.json(
      { error: "Izin ubah dokumen ditolak." },
      { status: 403 }
    );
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
        appendAudit(
          db,
          user,
          "UPDATE",
          "certificate_documents",
          docId,
          before,
          found
        );
        return found;
      },
      { entity: "certificate_documents", action: "UPDATE", entityId: docId }
    );
    return NextResponse.json({ document: doc });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal memperbarui dokumen.",
      },
      { status: 400 }
    );
  }
}
