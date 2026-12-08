import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import { diffDays } from "@/lib/date-wib";
import {
  dispatchDueReminders,
  mutateDb,
  notifyStaffAdmins,
  planRemindersForCertificate,
  refreshAllCertStatuses,
} from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "reminder:send_manual")) {
    return NextResponse.json({ error: "Izin menjalankan dispatcher ditolak." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const ignoreWindow = body.ignoreSendWindow !== false;

  const summary = await mutateDb(
    (db) => {
      const statusChanged = refreshAllCertStatuses(db);
      for (const c of db.certificates) {
        if (!c.deleted_at) planRemindersForCertificate(db, c.id);
      }
      const dispatched = dispatchDueReminders(db, {
        ignoreSendWindow: ignoreWindow,
      });

      // Cek kandidat eskalasi H-30 tanpa follow-up
      const escalationList = db.certificates.filter((c) => {
        if (c.deleted_at) return false;
        if (c.status !== "AKAN_JATUH_TEMPO" && c.status !== "KEDALUWARSA") return false;
        if (diffDays(c.valid_until) > 30) return false;
        const fu = db.followups.find(
          (f) => f.certificate_id === c.id && f.stage !== "BELUM_DIHUBUNGI"
        );
        return !fu;
      });

      if (escalationList.length > 0) {
        notifyStaffAdmins(
          db,
          "SISTEM",
          "Eskalasi H-30: Perlu tindak lanjut",
          `${escalationList.length} sertifikat jatuh tempo <= 30 hari belum ditindaklanjuti.`,
          "/follow-up",
          "certificates",
          escalationList[0].id
        );
      }

      return {
        statusChanged,
        ...dispatched,
        escalationCount: escalationList.length,
      };
    },
    { entity: "reminders", action: "SYNC", summary: "Siklus scheduler reminder dijalankan" }
  );

  return NextResponse.json(summary);
}
