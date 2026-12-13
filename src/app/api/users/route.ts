import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import { appendAudit, mutateDb, readDb } from "@/lib/server/db";
import { DEV_STAFF_ID } from "@/lib/server/dev-auth";
import { hashPassword } from "@/lib/server/seed";
import {
  getSessionStaffOrDev,
  sanitizePortalUser,
  sanitizeStaff,
} from "@/lib/server/session";
import { PortalRole, PortalUser, StaffProfile, StaffRole, UserStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_INTERNAL_ROLES = new Set<StaffRole>([
  "super_admin",
  "admin_data",
  "marketing",
  "surveyor",
  "viewer",
]);

const ALLOWED_PORTAL_ROLES = new Set<PortalRole>([
  "company_admin",
  "company_staff",
  "company_viewer",
]);

async function requireUserAdmin() {
  const user = await getSessionStaffOrDev();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Sesi berakhir." }, { status: 401 }),
      user: null,
    };
  }
  if (!hasPermission(user.role, "staff:write")) {
    return {
      error: NextResponse.json(
        { error: "Hanya Super Admin dan Developer yang dapat mengelola pengguna." },
        { status: 403 }
      ),
      user: null,
    };
  }
  return { error: null, user };
}

export async function GET() {
  const { error, user } = await requireUserAdmin();
  if (error || !user) return error!;

  const db = await readDb();
  return NextResponse.json({
    currentUser: user,
    staff_profiles: db.staff_profiles.map(sanitizeStaff),
    portal_users: db.portal_users.map(sanitizePortalUser),
    portal_invitations: db.portal_invitations,
    companies: db.companies
      .filter((c) => !c.deleted_at)
      .map((c) => ({
        id: c.id,
        name: c.name,
        code: c.code,
        parent_company_id: c.parent_company_id ?? null,
        status: c.status,
      })),
  });
}

export async function POST(req: Request) {
  const { error, user } = await requireUserAdmin();
  if (error || !user) return error!;

  try {
    const body = await req.json();
    const userType = String(body.userType ?? "internal");

    if (userType === "internal") {
      if (body.role === "developer") {
        return NextResponse.json(
          { error: "Akun Developer menggunakan autentikasi konsol Dev khusus." },
          { status: 403 }
        );
      }
      const role = ALLOWED_INTERNAL_ROLES.has(body.role as StaffRole)
        ? (body.role as StaffRole)
        : "viewer";
      const email = String(body.email ?? "").trim().toLowerCase();
      const fullName = String(body.full_name ?? "").trim();
      const password = String(body.password ?? "").trim();

      if (!fullName || !email || !email.includes("@")) {
        return NextResponse.json(
          { error: "Nama lengkap dan email BKI yang valid wajib diisi." },
          { status: 400 }
        );
      }
      if (password && password.length < 6) {
        return NextResponse.json(
          { error: "Kata sandi minimal 6 karakter." },
          { status: 400 }
        );
      }

      const staff = await mutateDb(
        (db) => {
          if (db.staff_profiles.some((s) => s.email.toLowerCase() === email)) {
            throw new Error("Email staf internal sudah terdaftar.");
          }
          const now = new Date().toISOString();
          const status: UserStatus =
            body.status === "nonaktif" ? "nonaktif" : "aktif";
          const created: StaffProfile = {
            id: crypto.randomUUID(),
            full_name: fullName,
            email,
            phone: body.phone ? String(body.phone).trim() : null,
            role,
            status,
            mfa_enabled:
              body.mfa_enabled !== undefined
                ? Boolean(body.mfa_enabled)
                : role === "super_admin" || role === "admin_data",
            password_hash: hashPassword(password || "bki12345"),
            created_at: now,
            updated_at: now,
            version: 1,
          };
          db.staff_profiles.push(created);
          appendAudit(
            db,
            user,
            "INSERT",
            "staff_profiles",
            created.id,
            null,
            sanitizeStaff(created)
          );
          return sanitizeStaff(created);
        },
        { entity: "staff_profiles", action: "INSERT", summary: `Tambah staf ${fullName}` }
      );
      return NextResponse.json({ staff }, { status: 201 });
    }

    if (userType === "portal") {
      const companyId = String(body.company_id ?? "").trim();
      const fullName = String(body.full_name ?? "").trim();
      const email = String(body.email ?? "").trim().toLowerCase();
      const password = String(body.password ?? "").trim();
      const role: PortalRole = ALLOWED_PORTAL_ROLES.has(body.role as PortalRole)
        ? (body.role as PortalRole)
        : "company_staff";
      const sendInvitation = Boolean(body.send_invitation);
      const status: UserStatus =
        body.status === "nonaktif"
          ? "nonaktif"
          : body.status === "diundang" || sendInvitation
          ? "diundang"
          : "aktif";

      if (!companyId || !fullName || !email || !email.includes("@")) {
        return NextResponse.json(
          { error: "Perusahaan, nama lengkap, dan email portal yang valid wajib diisi." },
          { status: 400 }
        );
      }
      if (password && password.length < 6) {
        return NextResponse.json(
          { error: "Kata sandi portal minimal 6 karakter." },
          { status: 400 }
        );
      }

      const result = await mutateDb(
        (db) => {
          const company = db.companies.find(
            (c) => c.id === companyId && !c.deleted_at
          );
          if (!company) throw new Error("Perusahaan customer tidak ditemukan.");
          if (db.portal_users.some((pu) => pu.email.toLowerCase() === email)) {
            throw new Error("Email user portal sudah terdaftar.");
          }

          const now = new Date();
          const nowIso = now.toISOString();
          const created: PortalUser = {
            id: crypto.randomUUID(),
            company_id: companyId,
            full_name: fullName,
            email,
            phone: body.phone ? String(body.phone).trim() : null,
            role,
            status,
            ...(password ? { password_hash: hashPassword(password) } : {}),
            last_login_at: null,
            created_at: nowIso,
            updated_at: nowIso,
            version: 1,
          };
          db.portal_users.push(created);
          appendAudit(
            db,
            user,
            "INSERT",
            "portal_users",
            created.id,
            null,
            sanitizePortalUser(created)
          );

          let invitation = null;
          if (status === "diundang" || sendInvitation) {
            const token = crypto.randomBytes(16).toString("hex");
            invitation = {
              id: crypto.randomUUID(),
              company_id: companyId,
              email,
              role,
              token_preview: `INV-${token.slice(0, 10).toUpperCase()}`,
              expires_at: new Date(now.getTime() + 7 * 86400000).toISOString(),
              accepted_at: null,
              invited_by: user.id,
              created_at: nowIso,
            };
            db.portal_invitations.unshift(invitation);
            appendAudit(
              db,
              user,
              "INSERT",
              "portal_invitations",
              invitation.id,
              null,
              invitation
            );
          }

          return { portalUser: sanitizePortalUser(created), invitation };
        },
        {
          entity: "portal_users",
          action: "INSERT",
          summary: `Tambah user portal ${fullName}`,
        }
      );

      return NextResponse.json(result, { status: 201 });
    }

    return NextResponse.json({ error: "userType tidak valid." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal menambahkan pengguna.",
      },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const { error, user } = await requireUserAdmin();
  if (error || !user) return error!;

  try {
    const body = await req.json();
    const userType = String(body.userType ?? "internal");
    const id = String(body.id ?? "").trim();
    if (!id) {
      return NextResponse.json({ error: "ID pengguna wajib diisi." }, { status: 400 });
    }

    if (userType === "internal") {
      if (id === DEV_STAFF_ID || body.role === "developer") {
        return NextResponse.json(
          { error: "Akun Developer tidak dapat dimodifikasi melalui menu ini." },
          { status: 403 }
        );
      }

      const newPassword = body.new_password ? String(body.new_password).trim() : "";
      if (newPassword && newPassword.length < 6) {
        return NextResponse.json(
          { error: "Kata sandi baru minimal 6 karakter." },
          { status: 400 }
        );
      }

      const staff = await mutateDb(
        (db) => {
          const idx = db.staff_profiles.findIndex((s) => s.id === id);
          if (idx === -1) throw new Error("Pengguna internal tidak ditemukan.");
          const existing = db.staff_profiles[idx];
          const before = sanitizeStaff(existing);

          const nextRole = body.role
            ? ALLOWED_INTERNAL_ROLES.has(body.role as StaffRole)
              ? (body.role as StaffRole)
              : existing.role
            : existing.role;
          const nextStatus: UserStatus =
            body.status === "nonaktif"
              ? "nonaktif"
              : body.status === "aktif"
              ? "aktif"
              : existing.status;

          if (id === user.id && nextStatus === "nonaktif") {
            throw new Error("Anda tidak dapat menonaktifkan akun yang sedang dipakai login.");
          }
          if (id === user.id && existing.role === "super_admin" && nextRole !== "super_admin") {
            throw new Error("Anda tidak dapat menurunkan peran Super Admin milik sendiri.");
          }
          if (
            existing.role === "super_admin" &&
            existing.status === "aktif" &&
            (nextRole !== "super_admin" || nextStatus !== "aktif")
          ) {
            const otherActiveSuperAdmins = db.staff_profiles.filter(
              (s) => s.id !== id && s.role === "super_admin" && s.status === "aktif"
            ).length;
            if (otherActiveSuperAdmins === 0) {
              throw new Error("Harus tersisa minimal 1 Super Admin aktif di sistem.");
            }
          }

          let nextEmail = existing.email;
          if (body.email !== undefined) {
            const candidateEmail = String(body.email).trim().toLowerCase();
            if (!candidateEmail || !candidateEmail.includes("@")) {
              throw new Error("Format email tidak valid.");
            }
            if (
              candidateEmail !== existing.email.toLowerCase() &&
              db.staff_profiles.some(
                (s) => s.id !== id && s.email.toLowerCase() === candidateEmail
              )
            ) {
              throw new Error("Email staf internal sudah digunakan akun lain.");
            }
            nextEmail = candidateEmail;
          }

          const next: StaffProfile = {
            ...existing,
            full_name: body.full_name
              ? String(body.full_name).trim()
              : existing.full_name,
            email: nextEmail,
            phone:
              body.phone !== undefined
                ? body.phone
                  ? String(body.phone).trim()
                  : null
                : existing.phone,
            role: nextRole,
            status: nextStatus,
            mfa_enabled:
              body.mfa_enabled !== undefined
                ? Boolean(body.mfa_enabled)
                : existing.mfa_enabled,
            ...(newPassword ? { password_hash: hashPassword(newPassword) } : {}),
            updated_at: new Date().toISOString(),
            version: existing.version + 1,
          };

          db.staff_profiles[idx] = next;
          appendAudit(
            db,
            user,
            "UPDATE",
            "staff_profiles",
            next.id,
            before,
            sanitizeStaff(next)
          );
          return sanitizeStaff(next);
        },
        { entity: "staff_profiles", action: "UPDATE", entityId: id }
      );
      return NextResponse.json({ staff });
    }

    if (userType === "portal") {
      const newPassword = body.new_password ? String(body.new_password).trim() : "";
      if (newPassword && newPassword.length < 6) {
        return NextResponse.json(
          { error: "Kata sandi portal minimal 6 karakter." },
          { status: 400 }
        );
      }

      const portalUser = await mutateDb(
        (db) => {
          const idx = db.portal_users.findIndex((u) => u.id === id);
          if (idx === -1) throw new Error("Pengguna portal tidak ditemukan.");
          const existing = db.portal_users[idx];
          const before = sanitizePortalUser(existing);

          let nextCompanyId = existing.company_id;
          if (body.company_id !== undefined) {
            const coId = String(body.company_id).trim();
            if (!db.companies.some((c) => c.id === coId && !c.deleted_at)) {
              throw new Error("Perusahaan customer tidak ditemukan.");
            }
            nextCompanyId = coId;
          }

          let nextEmail = existing.email;
          if (body.email !== undefined) {
            const candidateEmail = String(body.email).trim().toLowerCase();
            if (!candidateEmail || !candidateEmail.includes("@")) {
              throw new Error("Format email portal tidak valid.");
            }
            if (
              candidateEmail !== existing.email.toLowerCase() &&
              db.portal_users.some(
                (pu) => pu.id !== id && pu.email.toLowerCase() === candidateEmail
              )
            ) {
              throw new Error("Email user portal sudah digunakan akun lain.");
            }
            nextEmail = candidateEmail;
          }

          const nextRole: PortalRole = body.role
            ? ALLOWED_PORTAL_ROLES.has(body.role as PortalRole)
              ? (body.role as PortalRole)
              : existing.role
            : existing.role;

          const nextStatus: UserStatus =
            body.status === "nonaktif" ||
            body.status === "aktif" ||
            body.status === "diundang"
              ? body.status
              : existing.status;

          const now = new Date().toISOString();
          const next: PortalUser = {
            ...existing,
            company_id: nextCompanyId,
            full_name: body.full_name
              ? String(body.full_name).trim()
              : existing.full_name,
            email: nextEmail,
            phone:
              body.phone !== undefined
                ? body.phone
                  ? String(body.phone).trim()
                  : null
                : existing.phone,
            role: nextRole,
            status: nextStatus,
            ...(newPassword ? { password_hash: hashPassword(newPassword) } : {}),
            updated_at: now,
            version: existing.version + 1,
          };

          db.portal_users[idx] = next;

          if (nextStatus === "aktif") {
            for (const inv of db.portal_invitations) {
              if (
                !inv.accepted_at &&
                inv.email.toLowerCase() === next.email.toLowerCase()
              ) {
                inv.accepted_at = now;
              }
            }
          }

          appendAudit(
            db,
            user,
            "UPDATE",
            "portal_users",
            next.id,
            before,
            sanitizePortalUser(next)
          );
          return sanitizePortalUser(next);
        },
        {
          entity: "portal_users",
          action: "UPDATE",
          entityId: id,
          summary: "Update akses pengguna portal customer",
        }
      );
      return NextResponse.json({ portalUser });
    }

    if (userType === "invitation") {
      const action = String(body.action ?? "resend");
      const result = await mutateDb(
        (db) => {
          const inv = db.portal_invitations.find((i) => i.id === id);
          if (!inv) throw new Error("Undangan portal tidak ditemukan.");
          const now = new Date();
          const nowIso = now.toISOString();
          if (action === "activate") {
            inv.accepted_at = nowIso;
            const pu = db.portal_users.find(
              (u) => u.email.toLowerCase() === inv.email.toLowerCase()
            );
            if (pu) {
              pu.status = "aktif";
              pu.updated_at = nowIso;
              pu.version += 1;
            }
          } else {
            const token = crypto.randomBytes(16).toString("hex");
            inv.token_preview = `INV-${token.slice(0, 10).toUpperCase()}`;
            inv.expires_at = new Date(now.getTime() + 7 * 86400000).toISOString();
            inv.accepted_at = null;
          }
          appendAudit(db, user, "UPDATE", "portal_invitations", inv.id, null, inv);
          return inv;
        },
        {
          entity: "portal_users",
          action: "UPDATE",
          entityId: id,
          summary: `Undangan portal (${action})`,
        }
      );
      return NextResponse.json({ invitation: result });
    }

    return NextResponse.json({ error: "userType tidak valid." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Gagal memperbarui pengguna.",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const { error, user } = await requireUserAdmin();
  if (error || !user) return error!;

  try {
    const body = await req.json();
    const userType = String(body.userType ?? "");
    const id = String(body.id ?? "").trim();
    if (!id) {
      return NextResponse.json({ error: "ID pengguna wajib diisi." }, { status: 400 });
    }

    if (userType === "internal") {
      if (id === user.id || id === DEV_STAFF_ID) {
        return NextResponse.json(
          { error: "Tidak dapat menghapus akun yang sedang aktif atau akun Developer." },
          { status: 400 }
        );
      }

      await mutateDb(
        (db) => {
          const idx = db.staff_profiles.findIndex((s) => s.id === id);
          if (idx === -1) throw new Error("Pengguna internal tidak ditemukan.");
          const existing = db.staff_profiles[idx];
          if (existing.role === "super_admin" && existing.status === "aktif") {
            const remaining = db.staff_profiles.filter(
              (s) => s.id !== id && s.role === "super_admin" && s.status === "aktif"
            ).length;
            if (remaining === 0) {
              throw new Error("Harus tersisa minimal 1 Super Admin aktif di sistem.");
            }
          }
          db.staff_profiles.splice(idx, 1);
          appendAudit(
            db,
            user,
            "DELETE",
            "staff_profiles",
            id,
            sanitizeStaff(existing),
            null
          );
        },
        { entity: "staff_profiles", action: "DELETE", entityId: id }
      );
      return NextResponse.json({ ok: true });
    }

    if (userType === "portal") {
      await mutateDb(
        (db) => {
          const idx = db.portal_users.findIndex((u) => u.id === id);
          if (idx === -1) throw new Error("Pengguna portal tidak ditemukan.");
          const existing = db.portal_users[idx];
          db.portal_users.splice(idx, 1);
          db.portal_invitations = db.portal_invitations.filter(
            (inv) =>
              inv.accepted_at !== null ||
              inv.email.toLowerCase() !== existing.email.toLowerCase()
          );
          appendAudit(
            db,
            user,
            "DELETE",
            "portal_users",
            id,
            sanitizePortalUser(existing),
            null
          );
        },
        {
          entity: "portal_users",
          action: "DELETE",
          entityId: id,
          summary: "Hapus akun pengguna portal customer",
        }
      );
      return NextResponse.json({ ok: true });
    }

    if (userType === "invitation") {
      await mutateDb(
        (db) => {
          const idx = db.portal_invitations.findIndex((i) => i.id === id);
          if (idx === -1) throw new Error("Undangan portal tidak ditemukan.");
          const existing = db.portal_invitations[idx];
          db.portal_invitations.splice(idx, 1);
          appendAudit(
            db,
            user,
            "DELETE",
            "portal_invitations",
            id,
            existing,
            null
          );
        },
        { entity: "portal_users", action: "DELETE", entityId: id }
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "userType tidak valid." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Gagal menghapus pengguna.",
      },
      { status: 400 }
    );
  }
}
