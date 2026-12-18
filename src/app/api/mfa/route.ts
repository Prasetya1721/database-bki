import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { hasPermission } from "@/lib/rbac";
import { appendAudit, mutateDb, readDb } from "@/lib/server/db";
import { DEV_STAFF_ID } from "@/lib/server/dev-auth";
import {
  getSessionStaffOrDev,
  sanitizePortalUser,
  sanitizeStaff,
} from "@/lib/server/session";
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateTotpSecret,
  signMfaSetupToken,
  verifyMfaSetupToken,
  verifyTotpCode,
} from "@/lib/server/totp";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionStaffOrDev();
  if (!user) {
    return NextResponse.json({ error: "Sesi berakhir." }, { status: 401 });
  }

  if (user.id === DEV_STAFF_ID) {
    return NextResponse.json({
      isDeveloper: true,
      mfa_enabled: false,
      mfa_enrolled_at: null,
      issuer: "BKI CertTrack",
    });
  }

  const db = await readDb();
  const staff = db.staff_profiles.find((s) => s.id === user.id);
  if (!staff) {
    return NextResponse.json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json({
    isDeveloper: false,
    mfa_enabled: staff.mfa_enabled,
    mfa_enrolled_at: staff.mfa_enrolled_at ?? null,
    backup_codes_remaining: staff.mfa_backup_hashes?.length ?? 0,
    issuer: "BKI CertTrack",
    accountName: staff.email,
  });
}

export async function POST(req: Request) {
  const user = await getSessionStaffOrDev();
  if (!user) {
    return NextResponse.json({ error: "Sesi berakhir." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const canAdminUsers = hasPermission(user.role, "staff:write");

    if (action === "begin_setup") {
      const targetType: "internal" | "portal" =
        body.targetType === "portal" ? "portal" : "internal";
      const targetId = body.targetId ? String(body.targetId).trim() : user.id;

      if (targetId === DEV_STAFF_ID && targetType === "internal") {
        return NextResponse.json(
          {
            error:
              "Akun Developer menggunakan Developer Access Key khusus, bukan TOTP staf.",
          },
          { status: 400 }
        );
      }

      const isSelf = targetType === "internal" && targetId === user.id;
      if (!isSelf && !canAdminUsers) {
        return NextResponse.json(
          { error: "Izin ditolak untuk mengatur MFA pengguna lain." },
          { status: 403 }
        );
      }

      const db = await readDb();
      let accountEmail = "";
      let targetName = "";

      if (targetType === "internal") {
        const staff = db.staff_profiles.find((s) => s.id === targetId);
        if (!staff) {
          return NextResponse.json(
            { error: "User internal tidak ditemukan." },
            { status: 404 }
          );
        }
        accountEmail = staff.email;
        targetName = staff.full_name;
      } else {
        const portalUser = db.portal_users.find((u) => u.id === targetId);
        if (!portalUser) {
          return NextResponse.json(
            { error: "User portal tidak ditemukan." },
            { status: 404 }
          );
        }
        accountEmail = portalUser.email;
        targetName = portalUser.full_name;
      }

      const secret = generateTotpSecret();
      const issuer =
        targetType === "portal" ? "BKI Portal Customer" : "BKI CertTrack";
      const otpauthUri = buildOtpAuthUri({
        issuer,
        accountName: accountEmail,
        secret,
      });
      const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
        width: 220,
        margin: 1,
      });
      const setupToken = signMfaSetupToken({
        targetType,
        targetId,
        secret,
      });

      return NextResponse.json({
        setupToken,
        secret,
        otpauthUri,
        qrDataUrl,
        issuer,
        accountName: accountEmail,
        targetName,
      });
    }

    if (action === "confirm_setup") {
      const setupToken = String(body.setupToken ?? "").trim();
      const code = String(body.code ?? "").trim();

      const parsed = verifyMfaSetupToken(setupToken);
      if (!parsed) {
        return NextResponse.json(
          {
            error:
              "Sesi QR setup sudah kedaluwarsa (maksimal 15 menit). Silakan buat QR baru.",
          },
          { status: 400 }
        );
      }

      const isSelf =
        parsed.targetType === "internal" && parsed.targetId === user.id;
      if (!isSelf && !canAdminUsers) {
        return NextResponse.json(
          { error: "Izin ditolak untuk mengaktifkan MFA pengguna lain." },
          { status: 403 }
        );
      }

      if (!verifyTotpCode(parsed.secret, code, 1)) {
        return NextResponse.json(
          {
            error:
              "Kode 6 digit dari Google Authenticator tidak cocok. Pastikan waktu perangkat Anda otomatis/sinkron.",
          },
          { status: 400 }
        );
      }

      const backup = generateBackupCodes(6);
      const now = new Date().toISOString();

      if (parsed.targetType === "internal") {
        await mutateDb(
          (db) => {
            const idx = db.staff_profiles.findIndex(
              (s) => s.id === parsed.targetId
            );
            if (idx === -1) throw new Error("User internal tidak ditemukan.");
            const before = sanitizeStaff(db.staff_profiles[idx]);
            db.staff_profiles[idx] = {
              ...db.staff_profiles[idx],
              mfa_enabled: true,
              mfa_secret: parsed.secret,
              mfa_enrolled_at: now,
              mfa_backup_hashes: backup.hashes,
              updated_at: now,
              version: db.staff_profiles[idx].version + 1,
            };
            appendAudit(
              db,
              user,
              "UPDATE",
              "staff_profiles",
              parsed.targetId,
              before,
              {
                ...sanitizeStaff(db.staff_profiles[idx]),
                note: "Google Authenticator TOTP diaktifkan",
              }
            );
          },
          { entity: "staff_profiles", action: "UPDATE", entityId: parsed.targetId }
        );
      } else {
        await mutateDb(
          (db) => {
            const idx = db.portal_users.findIndex(
              (u) => u.id === parsed.targetId
            );
            if (idx === -1) throw new Error("User portal tidak ditemukan.");
            const before = sanitizePortalUser(db.portal_users[idx]);
            db.portal_users[idx] = {
              ...db.portal_users[idx],
              mfa_enabled: true,
              mfa_secret: parsed.secret,
              mfa_enrolled_at: now,
              mfa_backup_hashes: backup.hashes,
              updated_at: now,
              version: db.portal_users[idx].version + 1,
            };
            appendAudit(
              db,
              user,
              "UPDATE",
              "portal_users",
              parsed.targetId,
              before,
              {
                ...sanitizePortalUser(db.portal_users[idx]),
                note: "Google Authenticator TOTP portal diaktifkan",
              }
            );
          },
          {
            entity: "portal_users",
            action: "UPDATE",
            entityId: parsed.targetId,
            summary: "Aktivasi Google Authenticator user portal",
          }
        );
      }

      return NextResponse.json({
        ok: true,
        mfa_enrolled_at: now,
        backupCodes: backup.plain,
      });
    }

    if (action === "reset" || action === "disable") {
      const targetType: "internal" | "portal" =
        body.targetType === "portal" ? "portal" : "internal";
      const targetId = body.targetId ? String(body.targetId).trim() : user.id;

      const isSelf = targetType === "internal" && targetId === user.id;
      if (!isSelf && !canAdminUsers) {
        return NextResponse.json(
          { error: "Izin ditolak untuk mereset MFA pengguna lain." },
          { status: 403 }
        );
      }

      const now = new Date().toISOString();
      if (targetType === "internal") {
        await mutateDb(
          (db) => {
            const idx = db.staff_profiles.findIndex((s) => s.id === targetId);
            if (idx === -1) throw new Error("User internal tidak ditemukan.");
            const before = sanitizeStaff(db.staff_profiles[idx]);
            db.staff_profiles[idx] = {
              ...db.staff_profiles[idx],
              mfa_enabled:
                action === "disable"
                  ? false
                  : db.staff_profiles[idx].mfa_enabled,
              mfa_secret: null,
              mfa_enrolled_at: null,
              mfa_backup_hashes: [],
              updated_at: now,
              version: db.staff_profiles[idx].version + 1,
            };
            appendAudit(
              db,
              user,
              "UPDATE",
              "staff_profiles",
              targetId,
              before,
              {
                ...sanitizeStaff(db.staff_profiles[idx]),
                note:
                  action === "disable"
                    ? "MFA & Google Authenticator dinonaktifkan"
                    : "Secret Google Authenticator direset",
              }
            );
          },
          { entity: "staff_profiles", action: "UPDATE", entityId: targetId }
        );
      } else {
        await mutateDb(
          (db) => {
            const idx = db.portal_users.findIndex((u) => u.id === targetId);
            if (idx === -1) throw new Error("User portal tidak ditemukan.");
            const before = sanitizePortalUser(db.portal_users[idx]);
            db.portal_users[idx] = {
              ...db.portal_users[idx],
              mfa_enabled:
                action === "disable"
                  ? false
                  : db.portal_users[idx].mfa_enabled ?? false,
              mfa_secret: null,
              mfa_enrolled_at: null,
              mfa_backup_hashes: [],
              updated_at: now,
              version: db.portal_users[idx].version + 1,
            };
            appendAudit(
              db,
              user,
              "UPDATE",
              "portal_users",
              targetId,
              before,
              {
                ...sanitizePortalUser(db.portal_users[idx]),
                note:
                  action === "disable"
                    ? "MFA & Google Authenticator portal dinonaktifkan"
                    : "Secret Google Authenticator portal direset",
              }
            );
          },
          {
            entity: "portal_users",
            action: "UPDATE",
            entityId: targetId,
            summary: "Reset Google Authenticator user portal",
          }
        );
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Aksi MFA tidak dikenali." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal memproses pengaturan MFA.",
      },
      { status: 400 }
    );
  }
}
