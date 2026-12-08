import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import { appendAudit, mutateDb, syncCertificateStatus } from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";
import { FollowupStage } from "@/lib/types";

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "followup:write")) {
    return NextResponse.json({ error: "Izin kelola follow-up ditolak." }, { status: 403 });
  }

  const body = await req.json();
  const action = String(body.action ?? "upsert");

  try {
    const result = await mutateDb(
      (db) => {
        const now = new Date().toISOString();

        if (action === "add_log") {
          const followupId = String(body.followup_id ?? "");
          const note = String(body.note ?? "").trim();
          if (!followupId || !note) throw new Error("Catatan kontak wajib diisi.");
          const fu = db.followups.find((f) => f.id === followupId);
          if (!fu) throw new Error("Follow-up tidak ditemukan.");
          const log = {
            id: crypto.randomUUID(),
            followup_id: followupId,
            note,
            created_by: user.id,
            created_at: now,
          };
          db.followup_logs.unshift(log);
          return { log };
        }

        const certificateId = String(body.certificate_id ?? "");
        const stage = String(body.stage ?? "SUDAH_DIHUBUNGI") as FollowupStage;
        const cert = db.certificates.find((c) => c.id === certificateId && !c.deleted_at);
        if (!cert) throw new Error("Sertifikat tidak ditemukan.");

        let fu = db.followups.find(
          (f) => f.certificate_id === certificateId && f.stage !== "SELESAI" && f.stage !== "BATAL"
        );
        if (!fu && body.followup_id) {
          fu = db.followups.find((f) => f.id === body.followup_id);
        }

        if (fu) {
          const before = { ...fu };
          fu.stage = stage;
          if (body.owner_id !== undefined) fu.owner_id = body.owner_id || null;
          if (body.next_action_at !== undefined) fu.next_action_at = body.next_action_at || null;
          fu.updated_at = now;
          fu.version += 1;
          appendAudit(db, user, "UPDATE", "followups", fu.id, before, fu);
        } else {
          fu = {
            id: crypto.randomUUID(),
            certificate_id: certificateId,
            company_id: cert.company_id,
            stage,
            owner_id: body.owner_id || cert.account_officer_id || user.id,
            next_action_at: body.next_action_at || null,
            created_at: now,
            updated_at: now,
            version: 1,
          };
          db.followups.unshift(fu);
          appendAudit(db, user, "INSERT", "followups", fu.id, null, fu);
        }

        if (body.note && String(body.note).trim()) {
          db.followup_logs.unshift({
            id: crypto.randomUUID(),
            followup_id: fu.id,
            note: String(body.note).trim(),
            created_by: user.id,
            created_at: now,
          });
        }

        // Aturan PRD 8.1: Follow-up tahap SETUJU atau DIJADWALKAN otomatis menandai sertifikat DALAM_PERPANJANGAN
        if (stage === "SETUJU" || stage === "DIJADWALKAN") {
          cert.renewal_in_progress = true;
          cert.updated_at = now;
          cert.version += 1;
          syncCertificateStatus(db, cert);
        } else if (stage === "BATAL") {
          cert.renewal_in_progress = false;
          cert.updated_at = now;
          cert.version += 1;
          syncCertificateStatus(db, cert);
        }

        return { followup: fu };
      },
      { entity: "followups", action: "UPDATE" }
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui follow-up." },
      { status: 400 }
    );
  }
}
