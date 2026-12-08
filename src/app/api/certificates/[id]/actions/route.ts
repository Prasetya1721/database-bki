import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import {
  appendAudit,
  createManualReminder,
  mutateDb,
  syncCertificateStatus,
} from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";
import { ReminderChannel } from "@/lib/types";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });

  const { id } = await context.params;
  const body = await req.json();
  const action = String(body.action ?? "");

  try {
    const result = await mutateDb(
      (db) => {
        const cert = db.certificates.find((c) => c.id === id && !c.deleted_at);
        if (!cert) throw new Error("Sertifikat tidak ditemukan.");
        const now = new Date().toISOString();

        if (action === "add_note") {
          if (!hasPermission(user.role, "followup:write") && !hasPermission(user.role, "certificate:write")) {
            throw new Error("Izin menambah catatan internal ditolak.");
          }
          const noteText = String(body.note ?? "").trim();
          if (!noteText) throw new Error("Isi catatan tidak boleh kosong.");
          const note = {
            id: crypto.randomUUID(),
            certificate_id: id,
            note: noteText,
            created_by: user.id,
            created_at: now,
          };
          db.certificate_internal_notes.unshift(note);
          return { note };
        }

        if (action === "send_manual_reminder") {
          if (!hasPermission(user.role, "reminder:send_manual")) {
            throw new Error("Izin mengirim reminder manual ditolak.");
          }
          const channel: ReminderChannel =
            body.channel === "WHATSAPP" || body.channel === "INAPP"
              ? body.channel
              : "EMAIL";
          const reminder = createManualReminder(db, cert, channel, user.id);
          appendAudit(db, user, "INSERT", "reminders", reminder.id, null, reminder);
          return { reminder };
        }

        if (action === "snooze") {
          if (!hasPermission(user.role, "reminder:send_manual") && !hasPermission(user.role, "certificate:write")) {
            throw new Error("Izin menjeda reminder ditolak.");
          }
          const until = body.until ? String(body.until) : null;
          const reason = String(body.reason ?? "").trim();
          if (until && !reason) {
            throw new Error("Alasan jeda reminder wajib diisi.");
          }
          const before = { ...cert };
          cert.reminder_paused_until = until;
          cert.pause_reason = until ? reason : null;
          cert.updated_at = now;
          cert.updated_by = user.id;
          cert.version += 1;
          appendAudit(db, user, "UPDATE", "certificates", id, before, cert);
          return { certificate: cert };
        }

        if (action === "revoke") {
          if (!hasPermission(user.role, "certificate:write")) {
            throw new Error("Izin mencabut sertifikat ditolak.");
          }
          const reason = String(body.reason ?? "").trim();
          if (!reason) {
            throw new Error("Alasan pencabutan sertifikat wajib diisi.");
          }
          const before = { ...cert };
          cert.revoked_at = now;
          cert.revoked_reason = reason;
          cert.updated_at = now;
          cert.updated_by = user.id;
          cert.version += 1;
          syncCertificateStatus(db, cert);
          for (const rem of db.reminders) {
            if (rem.certificate_id === id && rem.status === "ANTRI") {
              rem.status = "DIBATALKAN";
              rem.updated_at = now;
            }
          }
          appendAudit(db, user, "UPDATE", "certificates", id, before, cert);
          return { certificate: cert };
        }

        throw new Error("Aksi tidak dikenali.");
      },
      { entity: "certificates", action: "UPDATE", entityId: id }
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses aksi sertifikat." },
      { status: 400 }
    );
  }
}
