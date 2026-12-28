import { NextResponse } from "next/server";
import { ensureMasterCatalog } from "@/lib/master-catalog-defaults";
import { hasPermission } from "@/lib/rbac";
import { readDb } from "@/lib/server/db";
import { touchOnlineAccount } from "@/lib/server/presence";
import {
  getSessionStaff,
  sanitizePortalUser,
  sanitizeStaff,
} from "@/lib/server/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionStaff();
  if (!user) {
    return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  }

  const db = await readDb();
  touchOnlineAccount({
    accountType: "internal",
    userId: user.id,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
    transport: "SESSION",
  });

  return NextResponse.json({
    currentUser: user,
    staff_profiles: db.staff_profiles.map(sanitizeStaff),
    companies: db.companies.filter((c) => !c.deleted_at),
    portal_users: db.portal_users.map(sanitizePortalUser),
    portal_invitations: db.portal_invitations,
    reminder_profiles: db.reminder_profiles,
    reminder_templates: db.reminder_templates,
    certificate_types: db.certificate_types,
    certificates: db.certificates.filter((c) => !c.deleted_at),
    certificate_internal_notes: db.certificate_internal_notes,
    certificate_documents: db.certificate_documents.filter((d) => !d.deleted_at),
    reminders: db.reminders,
    followups: db.followups,
    followup_logs: db.followup_logs,
    submissions: db.submissions,
    orders: db.orders,
    order_status_history: db.order_status_history,
    notifications: db.notifications.filter(
      (n) => n.audience === "STAFF" && n.user_id === user.id
    ),
    audit_logs: hasPermission(user.role, "audit:read") ? db.audit_logs : [],
    app_settings: db.app_settings,
    master_catalog: ensureMasterCatalog(db),
  });
}
