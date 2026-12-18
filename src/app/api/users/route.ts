import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { wouldCreateHierarchyCycle } from "@/lib/company-hierarchy";
import { hasPermission } from "@/lib/rbac";
import { appendAudit, mutateDb, readDb } from "@/lib/server/db";
import { DEV_STAFF_ID } from "@/lib/server/dev-auth";
import { hashPassword } from "@/lib/server/seed";
import {
  getSessionStaffOrDev,
  sanitizePortalUser,
  sanitizeStaff,
} from "@/lib/server/session";
import {
  CertTrackDatabase,
  Company,
  PortalAccessScope,
  PortalInvitation,
  PortalRole,
  PortalUser,
  StaffProfile,
  StaffRole,
  UserStatus,
} from "@/lib/types";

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

function enrichPortalUserView(
  pu: PortalUser,
  companies: Company[]
): Omit<PortalUser, "password_hash"> {
  const safe = sanitizePortalUser(pu);
  const co = companies.find((c) => !c.deleted_at && c.id === safe.company_id);
  const derivedParentId = safe.parent_company_id ?? co?.parent_company_id ?? null;
  const derivedScope: PortalAccessScope =
    safe.access_scope ??
    (derivedParentId ? "perusahaan_saja" : "induk_dan_anak");
  const derivedControlled =
    safe.controlled_by_parent !== undefined
      ? safe.controlled_by_parent
      : Boolean(derivedParentId);
  return {
    ...safe,
    parent_company_id: derivedParentId,
    access_scope: derivedScope,
    controlled_by_parent: derivedControlled,
  };
}

function createCompanyRecordInDb(
  db: CertTrackDatabase,
  actor: { id: string | null; full_name: string },
  params: {
    name: string;
    parentCompanyId?: string | null;
    picName?: string | null;
    picEmail?: string | null;
    picWhatsapp?: string | null;
    nowIso: string;
  }
): Company {
  const cleanName = params.name.trim();
  if (!cleanName) {
    throw new Error(
      params.parentCompanyId
        ? "Nama anak perusahaan wajib diisi."
        : "Nama perusahaan induk wajib diisi."
    );
  }
  const parent = params.parentCompanyId
    ? db.companies.find(
        (c) => !c.deleted_at && c.id === params.parentCompanyId
      )
    : null;
  if (params.parentCompanyId && !parent) {
    throw new Error("Perusahaan induk tidak ditemukan.");
  }

  const code = params.parentCompanyId
    ? `CUST-SUB-${String(db.companies.length + 1).padStart(3, "0")}`
    : `CUST-PTK-${String(db.companies.length + 1).padStart(3, "0")}`;
  const created: Company = {
    id: crypto.randomUUID(),
    code,
    name: cleanName,
    parent_company_id: parent?.id ?? null,
    npwp: null,
    address: parent?.address ?? null,
    city: parent?.city || "Pontianak",
    province: parent?.province || "Kalimantan Barat",
    industry: parent?.industry ?? null,
    pic_name: params.picName?.trim() || null,
    pic_title: parent ? "PIC Portal Anak Perusahaan" : "PIC Portal Perusahaan Induk",
    pic_email: params.picEmail?.trim() || null,
    pic_whatsapp: params.picWhatsapp?.trim() || null,
    backup_pic_name: null,
    backup_pic_email: null,
    backup_pic_whatsapp: null,
    extra_reminder_emails: [],
    reminder_channels: ["EMAIL", "INAPP"],
    account_officer_id: parent?.account_officer_id || null,
    status: "aktif",
    created_at: params.nowIso,
    updated_at: params.nowIso,
    created_by: actor.id,
    updated_by: actor.id,
    version: 1,
    deleted_at: null,
  };
  db.companies.unshift(created);
  appendAudit(db, actor, "INSERT", "companies", created.id, null, created);
  return created;
}

function createPortalUserInDb(
  db: CertTrackDatabase,
  actor: { id: string | null; full_name: string },
  params: {
    companyId: string;
    parentCompanyId?: string | null;
    linkCompanyToParent?: boolean;
    accessScope?: PortalAccessScope;
    controlledByParent?: boolean;
    fullName: string;
    email: string;
    phone?: string | null;
    role: PortalRole;
    status: UserStatus;
    password?: string;
    sendInvitation?: boolean;
    now: Date;
  }
): {
  portalUser: Omit<PortalUser, "password_hash">;
  invitation: PortalInvitation | null;
} {
  const company = db.companies.find(
    (c) => c.id === params.companyId && !c.deleted_at
  );
  if (!company) throw new Error("Perusahaan customer tidak ditemukan.");

  const email = params.email.trim().toLowerCase();
  const fullName = params.fullName.trim();
  if (!fullName || !email || !email.includes("@")) {
    throw new Error("Nama lengkap dan email perusahaan yang valid wajib diisi.");
  }
  if (params.password && params.password.length < 6) {
    throw new Error(`Kata sandi untuk ${email} minimal 6 karakter.`);
  }
  if (db.portal_users.some((pu) => pu.email.toLowerCase() === email)) {
    throw new Error(`Email user portal (${email}) sudah terdaftar.`);
  }

  const nowIso = params.now.toISOString();
  const requestedParentId = params.parentCompanyId
    ? params.parentCompanyId.trim()
    : null;

  if (requestedParentId) {
    const parentExists = db.companies.some(
      (c) => !c.deleted_at && c.id === requestedParentId
    );
    if (!parentExists) {
      throw new Error("Perusahaan induk pengendali tidak ditemukan.");
    }
    if (wouldCreateHierarchyCycle(db.companies, company.id, requestedParentId)) {
      throw new Error(
        `Relasi induk-anak untuk ${company.name} membentuk siklus tidak valid.`
      );
    }
    if (
      params.linkCompanyToParent &&
      company.id !== requestedParentId &&
      company.parent_company_id !== requestedParentId
    ) {
      const beforeCo = { ...company };
      company.parent_company_id = requestedParentId;
      company.updated_at = nowIso;
      company.updated_by = actor.id;
      company.version += 1;
      appendAudit(db, actor, "UPDATE", "companies", company.id, beforeCo, company);
    }
  }

  const effectiveParentId =
    company.parent_company_id ||
    (requestedParentId && requestedParentId !== company.id
      ? requestedParentId
      : null);

  const effectiveScope: PortalAccessScope = effectiveParentId
    ? "perusahaan_saja"
    : params.accessScope === "perusahaan_saja"
    ? "perusahaan_saja"
    : "induk_dan_anak";
  const effectiveControlled = effectiveParentId
    ? params.controlledByParent !== false
    : false;

  const created: PortalUser = {
    id: crypto.randomUUID(),
    company_id: company.id,
    parent_company_id: effectiveParentId,
    access_scope: effectiveScope,
    controlled_by_parent: effectiveControlled,
    full_name: fullName,
    email,
    phone: params.phone?.trim() || null,
    role: params.role,
    status: params.status,
    ...(params.password ? { password_hash: hashPassword(params.password) } : {}),
    last_login_at: null,
    created_at: nowIso,
    updated_at: nowIso,
    version: 1,
  };
  db.portal_users.push(created);
  appendAudit(
    db,
    actor,
    "INSERT",
    "portal_users",
    created.id,
    null,
    sanitizePortalUser(created)
  );

  let invitation: PortalInvitation | null = null;
  if (params.status === "diundang" || params.sendInvitation) {
    const token = crypto.randomBytes(16).toString("hex");
    invitation = {
      id: crypto.randomUUID(),
      company_id: company.id,
      email,
      role: params.role,
      token_preview: `INV-${token.slice(0, 10).toUpperCase()}`,
      expires_at: new Date(params.now.getTime() + 7 * 86400000).toISOString(),
      accepted_at: null,
      invited_by: actor.id,
      created_at: nowIso,
    };
    db.portal_invitations.unshift(invitation);
    appendAudit(
      db,
      actor,
      "INSERT",
      "portal_invitations",
      invitation.id,
      null,
      invitation
    );
  }

  return {
    portalUser: enrichPortalUserView(created, db.companies),
    invitation,
  };
}

export async function GET() {
  const { error, user } = await requireUserAdmin();
  if (error || !user) return error!;

  const db = await readDb();
  return NextResponse.json({
    currentUser: user,
    staff_profiles: db.staff_profiles.map(sanitizeStaff),
    portal_users: db.portal_users.map((u) =>
      enrichPortalUserView(u, db.companies)
    ),
    portal_invitations: db.portal_invitations,
    companies: db.companies
      .filter((c) => !c.deleted_at)
      .map((c) => ({
        id: c.id,
        name: c.name,
        code: c.code,
        parent_company_id: c.parent_company_id ?? null,
        pic_name: c.pic_name ?? null,
        pic_email: c.pic_email ?? null,
        pic_whatsapp: c.pic_whatsapp ?? null,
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
      const companyIdRaw = String(body.company_id ?? "").trim();
      const newParentName = body.new_parent_name
        ? String(body.new_parent_name).trim()
        : "";
      const newSubsidiaryName = body.new_subsidiary_name
        ? String(body.new_subsidiary_name).trim()
        : "";
      const parentCompanyId = body.parent_company_id
        ? String(body.parent_company_id).trim()
        : null;
      const linkCompanyToParent = Boolean(body.link_company_to_parent);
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

      if (
        (!companyIdRaw && !newSubsidiaryName && !newParentName) ||
        !fullName ||
        !email ||
        !email.includes("@")
      ) {
        return NextResponse.json(
          {
            error:
              "Perusahaan, nama lengkap, dan email perusahaan yang valid wajib diisi.",
          },
          { status: 400 }
        );
      }

      const result = await mutateDb(
        (db) => {
          const now = new Date();
          const nowIso = now.toISOString();
          let targetCompanyId = companyIdRaw;
          let resolvedParentId = parentCompanyId;
          let createdCompany: Company | null = null;

          if (companyIdRaw === "__NEW_PARENT__" || newParentName) {
            createdCompany = createCompanyRecordInDb(db, user, {
              name: newParentName,
              parentCompanyId: null,
              picName: fullName,
              picEmail: email,
              picWhatsapp: body.phone ? String(body.phone) : null,
              nowIso,
            });
            targetCompanyId = createdCompany.id;
            resolvedParentId = null;
          } else if (companyIdRaw === "__NEW_SUBSIDIARY__" || newSubsidiaryName) {
            if (!resolvedParentId) {
              throw new Error(
                "Pilih Perusahaan Induk terlebih dahulu sebelum membuat anak perusahaan."
              );
            }
            createdCompany = createCompanyRecordInDb(db, user, {
              name: newSubsidiaryName,
              parentCompanyId: resolvedParentId,
              picName: fullName,
              picEmail: email,
              picWhatsapp: body.phone ? String(body.phone) : null,
              nowIso,
            });
            targetCompanyId = createdCompany.id;
          }

          const created = createPortalUserInDb(
            db,
            user,
            {
              companyId: targetCompanyId,
              parentCompanyId: resolvedParentId,
              linkCompanyToParent,
              accessScope: body.access_scope as PortalAccessScope | undefined,
              controlledByParent:
                body.controlled_by_parent !== undefined
                  ? Boolean(body.controlled_by_parent)
                  : undefined,
              fullName,
              email,
              phone: body.phone ? String(body.phone) : null,
              role,
              status,
              password,
              sendInvitation,
              now,
            }
          );

          return { ...created, createdCompany };
        },
        {
          entity: "portal_users",
          action: "INSERT",
          summary: `Tambah user portal ${fullName}`,
        }
      );

      return NextResponse.json(result, { status: 201 });
    }

    if (userType === "portal_batch") {
      const parentCompanyIdRaw = String(body.parent_company_id ?? "").trim();
      const newParentName = body.new_parent_name
        ? String(body.new_parent_name).trim()
        : "";
      const items = Array.isArray(body.items) ? body.items : [];
      const sendInvitation = Boolean(body.send_invitation);

      if (!parentCompanyIdRaw && !newParentName) {
        return NextResponse.json(
          { error: "Perusahaan Induk wajib dipilih atau dibuat baru." },
          { status: 400 }
        );
      }
      if (parentCompanyIdRaw === "__NEW_PARENT__" && !newParentName) {
        return NextResponse.json(
          { error: "Nama Perusahaan Induk Baru wajib diisi." },
          { status: 400 }
        );
      }
      if (items.length === 0) {
        return NextResponse.json(
          { error: "Pilih minimal 1 akun perusahaan atau anak perusahaan." },
          { status: 400 }
        );
      }

      const seenEmails = new Set<string>();
      for (const item of items) {
        const em = String(item.email ?? "").trim().toLowerCase();
        const nm = String(item.full_name ?? "").trim();
        if (!nm || !em || !em.includes("@")) {
          return NextResponse.json(
            {
              error:
                "Setiap baris akun yang dipilih wajib memiliki nama lengkap dan email perusahaan yang valid.",
            },
            { status: 400 }
          );
        }
        if (seenEmails.has(em)) {
          return NextResponse.json(
            { error: `Email duplikat di dalam daftar: ${em}` },
            { status: 400 }
          );
        }
        seenEmails.add(em);
      }

      const batchResult = await mutateDb(
        (db) => {
          const now = new Date();
          const nowIso = now.toISOString();
          const createdCompanies: Company[] = [];
          let resolvedParentId = parentCompanyIdRaw;

          if (parentCompanyIdRaw === "__NEW_PARENT__" || newParentName) {
            const parentItem = items.find(
              (i: Record<string, unknown>) =>
                String(i.company_id ?? "") === "__NEW_PARENT__"
            );
            const createdParent = createCompanyRecordInDb(db, user, {
              name: newParentName,
              parentCompanyId: null,
              picName: parentItem ? String(parentItem.full_name ?? "") : null,
              picEmail: parentItem ? String(parentItem.email ?? "") : null,
              picWhatsapp:
                parentItem && parentItem.phone
                  ? String(parentItem.phone)
                  : null,
              nowIso,
            });
            resolvedParentId = createdParent.id;
            createdCompanies.push(createdParent);
          } else {
            const parentExists = db.companies.some(
              (c) => !c.deleted_at && c.id === resolvedParentId
            );
            if (!parentExists) {
              throw new Error("Perusahaan Induk tidak ditemukan.");
            }
          }

          const createdUsers: Omit<PortalUser, "password_hash">[] = [];
          const createdInvitations: PortalInvitation[] = [];

          for (const rawItem of items) {
            let targetCompanyId = String(rawItem.company_id ?? "").trim();
            const newSubName = rawItem.new_subsidiary_name
              ? String(rawItem.new_subsidiary_name).trim()
              : "";

            if (targetCompanyId === "__NEW_PARENT__") {
              targetCompanyId = resolvedParentId;
            } else if (!targetCompanyId || targetCompanyId === "__NEW_SUBSIDIARY__") {
              const createdCo = createCompanyRecordInDb(db, user, {
                name: newSubName,
                parentCompanyId: resolvedParentId,
                picName: String(rawItem.full_name ?? ""),
                picEmail: String(rawItem.email ?? ""),
                picWhatsapp: rawItem.phone ? String(rawItem.phone) : null,
                nowIso,
              });
              targetCompanyId = createdCo.id;
              createdCompanies.push(createdCo);
            }

            const role: PortalRole = ALLOWED_PORTAL_ROLES.has(
              rawItem.role as PortalRole
            )
              ? (rawItem.role as PortalRole)
              : "company_staff";
            const status: UserStatus =
              rawItem.status === "nonaktif"
                ? "nonaktif"
                : rawItem.status === "diundang" || sendInvitation
                ? "diundang"
                : "aktif";

            const isParent = targetCompanyId === resolvedParentId;
            const res = createPortalUserInDb(db, user, {
              companyId: targetCompanyId,
              parentCompanyId: isParent ? null : resolvedParentId,
              linkCompanyToParent: !isParent,
              accessScope: isParent ? "induk_dan_anak" : "perusahaan_saja",
              controlledByParent: !isParent,
              fullName: String(rawItem.full_name ?? ""),
              email: String(rawItem.email ?? ""),
              phone: rawItem.phone ? String(rawItem.phone) : null,
              role,
              status,
              password: rawItem.password ? String(rawItem.password).trim() : "",
              sendInvitation,
              now,
            });
            createdUsers.push(res.portalUser);
            if (res.invitation) createdInvitations.push(res.invitation);
          }

          return {
            createdCount: createdUsers.length,
            portalUsers: createdUsers,
            invitations: createdInvitations,
            createdCompanies,
          };
        },
        {
          entity: "portal_users",
          action: "INSERT",
          summary: `Tambah massal ${items.length} user portal grup perusahaan`,
        }
      );

      return NextResponse.json(batchResult, { status: 201 });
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
          const targetCompany = db.companies.find(
            (c) => c.id === nextCompanyId && !c.deleted_at
          );
          if (!targetCompany) {
            throw new Error("Perusahaan customer tidak ditemukan.");
          }

          const requestedParentId =
            body.parent_company_id !== undefined
              ? body.parent_company_id
                ? String(body.parent_company_id).trim()
                : null
              : existing.parent_company_id ?? targetCompany.parent_company_id ?? null;

          if (requestedParentId && requestedParentId !== targetCompany.id) {
            const parentExists = db.companies.some(
              (c) => !c.deleted_at && c.id === requestedParentId
            );
            if (!parentExists) {
              throw new Error("Perusahaan induk pengendali tidak ditemukan.");
            }
            if (
              wouldCreateHierarchyCycle(
                db.companies,
                targetCompany.id,
                requestedParentId
              )
            ) {
              throw new Error(
                "Relasi induk-anak tidak valid karena membentuk siklus."
              );
            }
            if (
              body.link_company_to_parent &&
              targetCompany.parent_company_id !== requestedParentId
            ) {
              const beforeCo = { ...targetCompany };
              targetCompany.parent_company_id = requestedParentId;
              targetCompany.updated_at = now;
              targetCompany.updated_by = user.id;
              targetCompany.version += 1;
              appendAudit(
                db,
                user,
                "UPDATE",
                "companies",
                targetCompany.id,
                beforeCo,
                targetCompany
              );
            }
          }

          const effectiveParentId =
            targetCompany.parent_company_id ||
            (requestedParentId && requestedParentId !== targetCompany.id
              ? requestedParentId
              : null);

          const nextScope: PortalAccessScope = effectiveParentId
            ? "perusahaan_saja"
            : body.access_scope === "perusahaan_saja"
            ? "perusahaan_saja"
            : body.access_scope === "induk_dan_anak"
            ? "induk_dan_anak"
            : existing.access_scope ?? "induk_dan_anak";

          const nextControlled = effectiveParentId
            ? body.controlled_by_parent !== undefined
              ? Boolean(body.controlled_by_parent)
              : existing.controlled_by_parent ?? true
            : false;

          const next: PortalUser = {
            ...existing,
            company_id: nextCompanyId,
            parent_company_id: effectiveParentId,
            access_scope: nextScope,
            controlled_by_parent: nextControlled,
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
          return enrichPortalUserView(next, db.companies);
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
