import { StaffRole } from "./types";

export const ROLE_LABELS: Record<StaffRole, string> = {
  developer: "Developer (Akses Khusus)",
  super_admin: "Super Admin",
  admin_data: "Admin Data",
  marketing: "Staf Marketing / AO",
  surveyor: "Surveyor / Inspektur",
  viewer: "Manajemen (Viewer)",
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
