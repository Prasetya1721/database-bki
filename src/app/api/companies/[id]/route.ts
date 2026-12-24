import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { wouldCreateHierarchyCycle } from "@/lib/company-hierarchy";
import { hasPermission } from "@/lib/rbac";
import { appendAudit, mutateDb } from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });

  const { id } = await context.params;
  const body = await req.json();

  // Tangani undangan portal
  if (body.action === "invite_portal") {
    if (!hasPermission(user.role, "company:write")) {
      return NextResponse.json({ error: "Izin ditolak untuk mengundang akun portal." }, { status: 403 });
    }
    const email = String(body.email ?? "").trim().toLowerCase();
    const role = body.role === "company_admin" || body.role === "company_viewer" ? body.role : "company_staff";
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Email undangan tidak valid." }, { status: 400 });
    }
    try {
      const invitation = await mutateDb(
        (db) => {
          const co = db.companies.find((c) => c.id === id && !c.deleted_at);
          if (!co) throw new Error("Perusahaan tidak ditemukan.");
          const now = new Date();
          const token = crypto.randomBytes(16).toString("hex");
          const inv = {
            id: crypto.randomUUID(),
            company_id: id,
            email,
            role: role as "company_admin" | "company_staff" | "company_viewer",
            token_preview: `INV-${token.slice(0, 10).toUpperCase()}`,
            expires_at: new Date(now.getTime() + 7 * 86400000).toISOString(),
            accepted_at: null,
            invited_by: user.id,
            created_at: now.toISOString(),
          };
          db.portal_invitations.unshift(inv);
          // Juga catat sebagai portal user berstatus 'diundang' bila belum ada
          if (!db.portal_users.some((pu) => pu.email.toLowerCase() === email)) {
            db.portal_users.push({
              id: crypto.randomUUID(),
              company_id: id,
              parent_company_id: co.parent_company_id ?? null,
              access_scope: co.parent_company_id ? "perusahaan_saja" : "induk_dan_anak",
              controlled_by_parent: Boolean(co.parent_company_id),
              full_name: body.full_name ? String(body.full_name).trim() : email.split("@")[0],
              email,
              phone: null,
              role: role as "company_admin" | "company_staff" | "company_viewer",
              status: "diundang",
              last_login_at: null,
              created_at: now.toISOString(),
              updated_at: now.toISOString(),
              version: 1,
            });
          }
          appendAudit(db, user, "INSERT", "portal_invitations", inv.id, null, inv);
          return inv;
        },
        { entity: "portal_invitations", action: "INSERT", entityId: id }
      );
      return NextResponse.json({ invitation });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal mengirim undangan." },
        { status: 400 }
      );
    }
  }

  const canFull = hasPermission(user.role, "company:write");
  const canPic = hasPermission(user.role, "company:pic_edit");
  if (!canFull && !canPic) {
    return NextResponse.json({ error: "Izin ubah perusahaan ditolak." }, { status: 403 });
  }

  try {
    const updated = await mutateDb(
      (db) => {
        const idx = db.companies.findIndex((c) => c.id === id && !c.deleted_at);
        if (idx === -1) throw new Error("Perusahaan tidak ditemukan.");
        const existing = db.companies[idx];

        if (!canFull && existing.account_officer_id !== user.id) {
          throw new Error("Staf Marketing hanya dapat mengubah PIC perusahaan yang ditangani.");
        }

        if (typeof body.version === "number" && body.version !== existing.version) {
          const conflictErr = new Error("Data sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru.");
          (conflictErr as Error & { statusCode?: number }).statusCode = 409;
          throw conflictErr;
        }

        const before = { ...existing };
        const next = { ...existing };

        if (canFull) {
          if (body.name !== undefined) next.name = String(body.name).trim();
          if (body.parent_company_id !== undefined) {
            const nextParentId = body.parent_company_id
              ? String(body.parent_company_id).trim()
              : null;
            if (nextParentId) {
              const parentExists = db.companies.some(
                (c) => !c.deleted_at && c.id === nextParentId
              );
              if (!parentExists) {
                throw new Error("Perusahaan induk tidak ditemukan.");
              }
              if (wouldCreateHierarchyCycle(db.companies, id, nextParentId)) {
                throw new Error(
                  "Relasi induk-anak tidak valid (tidak boleh memilih diri sendiri atau anak perusahaan sendiri)."
                );
              }
            }
            next.parent_company_id = nextParentId;
          }
          if (body.code !== undefined) next.code = body.code ? String(body.code).trim() : null;
          if (body.npwp !== undefined) next.npwp = body.npwp ? String(body.npwp).trim() : null;
          if (body.address !== undefined) next.address = body.address ? String(body.address).trim() : null;
          if (body.city !== undefined) next.city = body.city ? String(body.city).trim() : null;
          if (body.province !== undefined) next.province = body.province ? String(body.province).trim() : null;
          if (body.industry !== undefined) next.industry = body.industry ? String(body.industry).trim() : null;
          if (body.account_officer_id !== undefined) next.account_officer_id = body.account_officer_id || null;
          if (body.status !== undefined) next.status = body.status === "nonaktif" ? "nonaktif" : "aktif";
        }

        // Field PIC dapat diubah admin maupun marketing pemilik AO
        if (body.pic_name !== undefined) next.pic_name = body.pic_name ? String(body.pic_name).trim() : null;
        if (body.pic_title !== undefined) next.pic_title = body.pic_title ? String(body.pic_title).trim() : null;
        if (body.pic_email !== undefined) next.pic_email = body.pic_email ? String(body.pic_email).trim() : null;
        if (body.pic_whatsapp !== undefined) next.pic_whatsapp = body.pic_whatsapp ? String(body.pic_whatsapp).trim() : null;
        if (body.backup_pic_name !== undefined) next.backup_pic_name = body.backup_pic_name ? String(body.backup_pic_name).trim() : null;
        if (body.backup_pic_email !== undefined) next.backup_pic_email = body.backup_pic_email ? String(body.backup_pic_email).trim() : null;
        if (body.backup_pic_whatsapp !== undefined) next.backup_pic_whatsapp = body.backup_pic_whatsapp ? String(body.backup_pic_whatsapp).trim() : null;

        next.updated_at = new Date().toISOString();
        next.updated_by = user.id;
        next.version = existing.version + 1;

        db.companies[idx] = next;

        // Sinkronkan relasi induk-anak pada seluruh akun portal perusahaan ini
        if (before.parent_company_id !== next.parent_company_id) {
          for (const pu of db.portal_users) {
            if (pu.company_id === id) {
              pu.parent_company_id = next.parent_company_id ?? null;
              pu.controlled_by_parent = Boolean(next.parent_company_id);
              if (next.parent_company_id && pu.access_scope === "induk_dan_anak") {
                pu.access_scope = "perusahaan_saja";
              } else if (!next.parent_company_id && !pu.access_scope) {
                pu.access_scope = "induk_dan_anak";
              }
              pu.updated_at = next.updated_at;
              pu.version += 1;
            }
          }
        }

        appendAudit(db, user, "UPDATE", "companies", id, before, next);
        return next;
      },
      { entity: "companies", action: "UPDATE", entityId: id }
    );
    return NextResponse.json({ company: updated });
  } catch (err) {
    const status = (err as Error & { statusCode?: number }).statusCode ?? 400;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui perusahaan." },
      { status }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "company:write")) {
    return NextResponse.json(
      { error: "Izin menghapus perusahaan ditolak." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const reason = String(body.reason ?? "").trim();
  if (!reason) {
    return NextResponse.json(
      { error: "Alasan penghapusan wajib diisi." },
      { status: 400 }
    );
  }

  try {
    const result = await mutateDb(
      (db) => {
        const company = db.companies.find((c) => c.id === id && !c.deleted_at);
        if (!company) throw new Error("Perusahaan tidak ditemukan.");

        const before = { ...company };
        const now = new Date().toISOString();
        company.deleted_at = now;
        company.updated_at = now;
        company.updated_by = user.id;
        company.version += 1;

        const archivedCertIds = new Set<string>();
        for (const cert of db.certificates) {
          if (cert.company_id === id && !cert.deleted_at) {
            const certBefore = { ...cert };
            cert.deleted_at = now;
            cert.updated_at = now;
            cert.updated_by = user.id;
            cert.version += 1;
            archivedCertIds.add(cert.id);
            appendAudit(db, user, "DELETE", "certificates", cert.id, certBefore, {
              deleted_at: now,
              reason: `Perusahaan dihapus: ${reason}`,
            });
          }
        }

        for (const rem of db.reminders) {
          if (
            rem.status === "ANTRI" &&
            (rem.company_id === id || archivedCertIds.has(rem.certificate_id))
          ) {
            rem.status = "DIBATALKAN";
            rem.updated_at = now;
          }
        }

        // Lepaskan sub-perusahaan agar tidak menjadi yatim jika induknya dihapus
        for (const child of db.companies) {
          if (!child.deleted_at && child.parent_company_id === id) {
            const childBefore = { ...child };
            child.parent_company_id = null;
            child.updated_at = now;
            child.updated_by = user.id;
            child.version += 1;
            for (const pu of db.portal_users) {
              if (pu.company_id === child.id) {
                pu.parent_company_id = null;
                pu.controlled_by_parent = false;
                pu.updated_at = now;
                pu.version += 1;
              }
            }
            appendAudit(db, user, "UPDATE", "companies", child.id, childBefore, child);
          }
        }

        appendAudit(db, user, "DELETE", "companies", id, before, {
          deleted_at: now,
          reason,
          archived_certificates: archivedCertIds.size,
        });

        return { archivedCertificates: archivedCertIds.size };
      },
      { entity: "companies", action: "DELETE", entityId: id }
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal menghapus perusahaan.",
      },
      { status: 400 }
    );
  }
}
