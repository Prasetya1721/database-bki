import { PortalRole, StaffRole } from "./types";

export const ROLE_LABELS: Record<StaffRole, string> = {
  developer: "Developer (Akses Khusus)",
  super_admin: "Super Admin",
  admin_data: "Admin Data",
  marketing: "Staf Marketing / AO",
  surveyor: "Surveyor / Inspektur",
  viewer: "Manajemen (Viewer)",
};

export const PORTAL_ROLE_LABELS: Record<PortalRole, string> = {
  company_admin: "Admin Perusahaan",
  company_staff: "Staf Perusahaan",
  company_viewer: "Viewer Perusahaan",
};

export type Permission =
  | "dev:console"
  | "master:write"
  | "company:write"
  | "company:pic_edit"
  | "certificate:write"
  | "certificate:delete"
  | "document:write"
  | "followup:write"
  | "reminder:send_manual"
  | "order:write"
  | "submission:review"
  | "audit:read"
  | "staff:write"
  | "settings:write";

const MATRIX: Record<StaffRole, Permission[]> = {
  developer: [
    "dev:console",
    "master:write",
    "company:write",
    "company:pic_edit",
    "certificate:write",
    "certificate:delete",
    "document:write",
    "followup:write",
    "reminder:send_manual",
    "order:write",
    "submission:review",
    "audit:read",
    "staff:write",
    "settings:write",
  ],
  super_admin: [
    "master:write",
    "company:write",
    "company:pic_edit",
    "certificate:write",
    "certificate:delete",
    "document:write",
    "followup:write",
    "reminder:send_manual",
    "order:write",
    "submission:review",
    "audit:read",
    "staff:write",
    "settings:write",
  ],
  admin_data: [
    "company:write",
    "company:pic_edit",
    "certificate:write",
    "document:write",
    "followup:write",
    "reminder:send_manual",
    "order:write",
    "submission:review",
  ],
  marketing: [
    "company:pic_edit",
    "followup:write",
    "reminder:send_manual",
    "order:write",
    "submission:review",
  ],
  surveyor: ["document:write", "order:write"],
  viewer: [],
};

export function hasPermission(role: StaffRole, permission: Permission): boolean {
  return MATRIX[role]?.includes(permission) ?? false;
}

export function isUserAdminRole(role: StaffRole): boolean {
  return role === "developer" || role === "super_admin";
}
