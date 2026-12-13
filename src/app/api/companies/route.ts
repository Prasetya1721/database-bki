import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import { appendAudit, mutateDb } from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "company:write")) {
    return NextResponse.json({ error: "Anda tidak memiliki izin menambah perusahaan." }, { status: 403 });
  }

  const body = await req.json();
  const name = String(body.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "Nama perusahaan wajib diisi." }, { status: 400 });
  }

  try {
    const company = await mutateDb(
      (db) => {
        const now = new Date().toISOString();
        const code =
          String(body.code ?? "").trim() ||
          `CUST-PTK-${String(db.companies.length + 1).padStart(3, "0")}`;
        if (db.companies.some((c) => !c.deleted_at && c.code === code)) {
          throw new Error("Kode perusahaan sudah digunakan.");
        }
        const parentCompanyId = body.parent_company_id
          ? String(body.parent_company_id).trim()
          : null;
        if (parentCompanyId) {
          const parentExists = db.companies.some(
            (c) => !c.deleted_at && c.id === parentCompanyId
          );
          if (!parentExists) {
            throw new Error("Perusahaan induk tidak ditemukan.");
          }
        }
        const record = {
          id: crypto.randomUUID(),
          code,
          name,
          parent_company_id: parentCompanyId,
          npwp: body.npwp ? String(body.npwp).trim() : null,
          address: body.address ? String(body.address).trim() : null,
          city: body.city ? String(body.city).trim() : "Pontianak",
          province: body.province ? String(body.province).trim() : "Kalimantan Barat",
          industry: body.industry ? String(body.industry).trim() : null,
          pic_name: body.pic_name ? String(body.pic_name).trim() : null,
          pic_title: body.pic_title ? String(body.pic_title).trim() : null,
          pic_email: body.pic_email ? String(body.pic_email).trim() : null,
          pic_whatsapp: body.pic_whatsapp ? String(body.pic_whatsapp).trim() : null,
          backup_pic_name: body.backup_pic_name ? String(body.backup_pic_name).trim() : null,
          backup_pic_email: body.backup_pic_email ? String(body.backup_pic_email).trim() : null,
          backup_pic_whatsapp: body.backup_pic_whatsapp ? String(body.backup_pic_whatsapp).trim() : null,
          extra_reminder_emails: Array.isArray(body.extra_reminder_emails)
            ? body.extra_reminder_emails.slice(0, 5)
            : [],
          reminder_channels: Array.isArray(body.reminder_channels) && body.reminder_channels.length > 0
            ? Array.from(new Set([...body.reminder_channels, "INAPP"]))
            : (["EMAIL", "INAPP"] as ("EMAIL" | "INAPP")[]),
          account_officer_id: body.account_officer_id || null,
          status: (body.status === "nonaktif" ? "nonaktif" : "aktif") as "aktif" | "nonaktif",
          created_at: now,
          updated_at: now,
          created_by: user.id,
          updated_by: user.id,
          version: 1,
          deleted_at: null,
        };
        db.companies.unshift(record);
        appendAudit(db, user, "INSERT", "companies", record.id, null, record);
        return record;
      },
      { entity: "companies", action: "INSERT", summary: `Perusahaan baru: ${name}` }
    );
    return NextResponse.json({ company }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan perusahaan." },
      { status: 400 }
    );
  }
}
