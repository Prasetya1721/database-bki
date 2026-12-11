import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import { appendAudit, mutateDb } from "@/lib/server/db";
import { hashPassword } from "@/lib/server/seed";
import { getSessionStaff, sanitizeStaff } from "@/lib/server/session";
import { StaffRole } from "@/lib/types";

export async function PATCH(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });

  const body = await req.json();
  const kind = String(body.kind ?? "");

  if (kind === "notifications_read") {
    await mutateDb((db) => {
      const now = new Date().toISOString();
      for (const n of db.notifications) {
        if (n.audience === "STAFF" && n.user_id === user.id && !n.read_at) {
          if (!body.id || n.id === body.id) {
            n.read_at = now;
          }
        }
      }
    });
    return NextResponse.json({ ok: true });
  }

  if (kind === "app_settings") {
    if (!hasPermission(user.role, "settings:write")) {
      return NextResponse.json({ error: "Izin ubah pengaturan ditolak." }, { status: 403 });
    }
    const settings = await mutateDb(
      (db) => {
        const before = { ...db.app_settings };
        db.app_settings = {
          reminder_send_window: {
            start: String(body.start ?? db.app_settings.reminder_send_window.start),
            end: String(body.end ?? db.app_settings.reminder_send_window.end),
            tz: "Asia/Pontianak",
          },
          portal_base_url: String(body.portal_base_url ?? db.app_settings.portal_base_url).trim(),
          default_ao_contact: String(body.default_ao_contact ?? db.app_settings.default_ao_contact).trim(),
        };
        appendAudit(db, user, "UPDATE", "app_settings", null, before, db.app_settings);
        return db.app_settings;
      },
      { entity: "app_settings", action: "UPDATE" }
    );
    return NextResponse.json({ app_settings: settings });
  }

  if (kind === "staff") {
    if (!hasPermission(user.role, "staff:write")) {
      return NextResponse.json({ error: "Hanya Super Admin yang dapat mengelola pengguna." }, { status: 403 });
    }
    if (body.role === "developer") {
      return NextResponse.json(
        { error: "Peran Developer tidak dapat dibuat melalui manajemen staf biasa." },
        { status: 403 }
      );
    }
    try {
      const staff = await mutateDb(
        (db) => {
          const now = new Date().toISOString();
          if (body.id) {
            const idx = db.staff_profiles.findIndex((s) => s.id === body.id);
            if (idx === -1) throw new Error("Pengguna tidak ditemukan.");
            const before = sanitizeStaff(db.staff_profiles[idx]);
            const next = {
              ...db.staff_profiles[idx],
              full_name: body.full_name ? String(body.full_name).trim() : db.staff_profiles[idx].full_name,
              phone: body.phone !== undefined ? (body.phone ? String(body.phone).trim() : null) : db.staff_profiles[idx].phone,
              role: (body.role as StaffRole) ?? db.staff_profiles[idx].role,
              status: body.status === "nonaktif" ? ("nonaktif" as const) : ("aktif" as const),
              mfa_enabled: body.mfa_enabled !== undefined ? Boolean(body.mfa_enabled) : db.staff_profiles[idx].mfa_enabled,
              updated_at: now,
              version: db.staff_profiles[idx].version + 1,
            };
            db.staff_profiles[idx] = next;
            appendAudit(db, user, "UPDATE", "staff_profiles", next.id, before, sanitizeStaff(next));
            return sanitizeStaff(next);
          } else {
            const email = String(body.email ?? "").trim().toLowerCase();
            const fullName = String(body.full_name ?? "").trim();
            if (!email || !fullName) throw new Error("Nama lengkap dan email wajib diisi.");
            if (db.staff_profiles.some((s) => s.email.toLowerCase() === email)) {
              throw new Error("Email staf sudah terdaftar.");
            }
            const role = (body.role as StaffRole) || "viewer";
            const created = {
              id: crypto.randomUUID(),
              full_name: fullName,
              email,
              phone: body.phone ? String(body.phone).trim() : null,
              role,
              status: "aktif" as const,
              mfa_enabled: role === "super_admin" || role === "admin_data",
              password_hash: hashPassword(String(body.password || "bki12345")),
              created_at: now,
              updated_at: now,
              version: 1,
            };
            db.staff_profiles.push(created);
            appendAudit(db, user, "INSERT", "staff_profiles", created.id, null, sanitizeStaff(created));
            return sanitizeStaff(created);
          }
        },
        { entity: "staff_profiles", action: "UPDATE" }
      );
      return NextResponse.json({ staff });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal menyimpan pengguna." },
        { status: 400 }
      );
    }
  }

  return NextResponse.json({ error: "Aksi tidak dikenali." }, { status: 400 });
}
