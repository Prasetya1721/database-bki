"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  GitBranch,
  Globe,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { MfaModalTarget, MfaSetupModal } from "@/components/users/MfaSetupModal";
import { formatDateId, formatDateTimeWib } from "@/lib/date-wib";
import { PORTAL_ROLE_LABELS, ROLE_LABELS } from "@/lib/rbac";
import {
  PortalAccessScope,
  PortalInvitation,
  PortalRole,
  PortalUser,
  StaffProfile,
  StaffRole,
  UserStatus,
} from "@/lib/types";

interface CompanySummary {
  id: string;
  name: string;
  code: string | null;
  parent_company_id: string | null;
  pic_name: string | null;
  pic_email: string | null;
  pic_whatsapp: string | null;
  status: "aktif" | "nonaktif";
}

type PortalCreateMode = "single_parent" | "single_subsidiary" | "batch";

interface PortalBatchRow {
  key: string;
  selected: boolean;
  isParent: boolean;
  company_id: string;
  company_label: string;
  new_subsidiary_name: string;
  full_name: string;
  email: string;
  phone: string;
  role: PortalRole;
  password: string;
}

interface UsersApiPayload {
  currentUser: Omit<StaffProfile, "password_hash">;
  staff_profiles: Omit<StaffProfile, "password_hash">[];
  portal_users: Omit<PortalUser, "password_hash">[];
  portal_invitations: PortalInvitation[];
  companies: CompanySummary[];
}

export interface UserManagementPanelProps {
  /** Tampilkan tab khusus atau kedua-duanya ("all") */
  mode?: "all" | "internal" | "portal";
  /** Otomatis buka modal tambah user portal saat navigasi dari halaman Perusahaan */
  initialPortalCreateMode?: PortalCreateMode;
  /** ID Perusahaan Induk preset untuk modal portal */
  initialParentCompanyId?: string;
  /** Callback notifikasi toast / banner */
  onNotify?: (type: "success" | "error" | "info", message: string) => void;
  /** Dipanggil setelah mutasi sukses agar state AppProvider ikut tersinkron */
  onMutated?: () => Promise<void> | void;
}

const INTERNAL_ROLES: StaffRole[] = [
  "super_admin",
  "admin_data",
  "marketing",
  "surveyor",
  "viewer",
];

const PORTAL_ROLES: PortalRole[] = [
  "company_admin",
  "company_staff",
  "company_viewer",
];

function StatusPill({ status }: { status: UserStatus }) {
  const cls =
    status === "aktif"
      ? "bg-[#E7F6EC] text-[#0F7B3F]"
      : status === "diundang"
      ? "bg-[#FEF3C7] text-[#B45309]"
      : "bg-[#EEF0F3] text-[#475467]";
  const label =
    status === "aktif"
      ? "Aktif"
      : status === "diundang"
      ? "Diundang"
      : "Nonaktif";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {label}
    </span>
  );
}

export function UserManagementPanel({
  mode = "all",
  initialPortalCreateMode,
  initialParentCompanyId,
  onNotify,
  onMutated,
}: UserManagementPanelProps) {
  const [payload, setPayload] = useState<UsersApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"internal" | "portal">(
    mode === "portal" ? "portal" : "internal"
  );

  // Filter User Internal
  const [internalSearch, setInternalSearch] = useState("");
  const [internalRoleFilter, setInternalRoleFilter] = useState<"all" | StaffRole>(
    "all"
  );
  const [internalStatusFilter, setInternalStatusFilter] = useState<
    "all" | "aktif" | "nonaktif"
  >("all");

  // Filter User Portal
  const [portalSearch, setPortalSearch] = useState("");
  const [portalCompanyFilter, setPortalCompanyFilter] = useState<string>("all");
  const [portalScopeFilter, setPortalScopeFilter] = useState<
    "all" | "parent" | "subsidiary"
  >("all");
  const [portalRoleFilter, setPortalRoleFilter] = useState<"all" | PortalRole>(
    "all"
  );
  const [portalStatusFilter, setPortalStatusFilter] = useState<
    "all" | UserStatus
  >("all");

  // Modal Tambah/Edit Staf Internal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({
    id: "",
    full_name: "",
    email: "",
    phone: "",
    role: "marketing" as StaffRole,
    status: "aktif" as "aktif" | "nonaktif",
    mfa_enabled: false,
    password: "",
  });

  // Modal Tambah/Edit User Portal
  const [portalModalOpen, setPortalModalOpen] = useState(false);
  const [portalCreateMode, setPortalCreateMode] =
    useState<PortalCreateMode>("single_parent");
  const [portalForm, setPortalForm] = useState({
    id: "",
    company_id: "",
    parent_company_id: "",
    new_parent_name: "",
    new_subsidiary_name: "",
    link_company_to_parent: true,
    access_scope: "induk_dan_anak" as PortalAccessScope,
    controlled_by_parent: true,
    full_name: "",
    email: "",
    phone: "",
    role: "company_admin" as PortalRole,
    status: "aktif" as UserStatus,
    password: "",
    send_invitation: false,
  });
  const [batchParentId, setBatchParentId] = useState("");
  const [batchNewParentName, setBatchNewParentName] = useState("");
  const [handledInitialPreset, setHandledInitialPreset] = useState(false);
  const [batchRows, setBatchRows] = useState<PortalBatchRow[]>([]);
  const [batchSendInvitation, setBatchSendInvitation] = useState(false);
  const [batchResultTokens, setBatchResultTokens] = useState<
    { email: string; token: string }[]
  >([]);

  // Modal Konfirmasi Hapus
  const [deleteTarget, setDeleteTarget] = useState<{
    userType: "internal" | "portal" | "invitation";
    id: string;
    label: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [latestInviteToken, setLatestInviteToken] = useState<string | null>(null);
  const [mfaTarget, setMfaTarget] = useState<MfaModalTarget | null>(null);

  useEffect(() => {
    if (mode === "internal") setActiveTab("internal");
    else if (mode === "portal") setActiveTab("portal");
  }, [mode]);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/users", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error || "Gagal memuat data pengguna.");
        return;
      }
      setPayload(json);
    } catch {
      setLoadError("Gagal menghubungi server (/api/users).");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const notify = useCallback(
    (type: "success" | "error" | "info", msg: string) => {
      if (onNotify) onNotify(type, msg);
    },
    [onNotify]
  );

  const filteredInternal = useMemo(() => {
    if (!payload) return [];
    const q = internalSearch.trim().toLowerCase();
    return payload.staff_profiles.filter((s) => {
      if (internalRoleFilter !== "all" && s.role !== internalRoleFilter) {
        return false;
      }
      if (internalStatusFilter !== "all" && s.status !== internalStatusFilter) {
        return false;
      }
      if (q) {
        const hay = `${s.full_name} ${s.email} ${s.phone ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payload, internalSearch, internalRoleFilter, internalStatusFilter]);

  const filteredPortal = useMemo(() => {
    if (!payload) return [];
    const q = portalSearch.trim().toLowerCase();
    return payload.portal_users.filter((u) => {
      const co = payload.companies.find((c) => c.id === u.company_id);
      const effectiveParentId =
        u.parent_company_id ?? co?.parent_company_id ?? null;

      if (portalCompanyFilter !== "all") {
        if (
          u.company_id !== portalCompanyFilter &&
          effectiveParentId !== portalCompanyFilter
        ) {
          return false;
        }
      }
      if (portalScopeFilter === "parent" && effectiveParentId) {
        return false;
      }
      if (portalScopeFilter === "subsidiary" && !effectiveParentId) {
        return false;
      }
      if (portalRoleFilter !== "all" && u.role !== portalRoleFilter) {
        return false;
      }
      if (portalStatusFilter !== "all" && u.status !== portalStatusFilter) {
        return false;
      }
      if (q) {
        const parentCo = effectiveParentId
          ? payload.companies.find((c) => c.id === effectiveParentId)
          : null;
        const hay = `${u.full_name} ${u.email} ${u.phone ?? ""} ${
          co?.name ?? ""
        } ${parentCo?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    payload,
    portalSearch,
    portalCompanyFilter,
    portalScopeFilter,
    portalRoleFilter,
    portalStatusFilter,
  ]);

  const filteredInvitations = useMemo(() => {
    if (!payload) return [];
    const q = portalSearch.trim().toLowerCase();
    return payload.portal_invitations.filter((inv) => {
      if (
        portalCompanyFilter !== "all" &&
        inv.company_id !== portalCompanyFilter
      ) {
        return false;
      }
      if (q) {
        const co = payload.companies.find((c) => c.id === inv.company_id);
        const hay = `${inv.email} ${inv.token_preview} ${
          co?.name ?? ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payload, portalSearch, portalCompanyFilter]);

  function openInternalModal(s?: Omit<StaffProfile, "password_hash">) {
    if (s) {
      setStaffForm({
        id: s.id,
        full_name: s.full_name,
        email: s.email,
        phone: s.phone ?? "",
        role: s.role,
        status: s.status === "nonaktif" ? "nonaktif" : "aktif",
        mfa_enabled: s.mfa_enabled,
        password: "",
      });
    } else {
      setStaffForm({
        id: "",
        full_name: "",
        email: "",
        phone: "",
        role: "marketing",
        status: "aktif",
        mfa_enabled: false,
        password: "",
      });
    }
    setStaffModalOpen(true);
  }

  function buildBatchRowsForParent(
    parentId: string,
    companies: CompanySummary[]
  ): PortalBatchRow[] {
    const parent = companies.find((c) => c.id === parentId);
    if (!parent) return [];
    const children = companies.filter((c) => c.parent_company_id === parent.id);
    const list = [parent, ...children];
    return list.map((c, idx) => ({
      key: `co-${c.id}`,
      selected: idx > 0 || children.length === 0,
      isParent: c.id === parent.id,
      company_id: c.id,
      company_label: c.name,
      new_subsidiary_name: "",
      full_name: c.pic_name || "",
      email: c.pic_email || "",
      phone: c.pic_whatsapp || "",
      role: c.id === parent.id ? "company_admin" : "company_staff",
      password: "",
    }));
  }

  function openPortalModal(
    u?: Omit<PortalUser, "password_hash">,
    presetMode?: PortalCreateMode,
    presetParentId?: string
  ) {
    setLatestInviteToken(null);
    setBatchResultTokens([]);
    const allCompanies = payload?.companies ?? [];
    const rootCompanies = allCompanies.filter((c) => !c.parent_company_id);

    if (u) {
      const co = allCompanies.find((c) => c.id === u.company_id);
      const effectiveParentId =
        u.parent_company_id ?? co?.parent_company_id ?? "";
      setPortalCreateMode(
        effectiveParentId ? "single_subsidiary" : "single_parent"
      );
      setPortalForm({
        id: u.id,
        company_id: u.company_id,
        parent_company_id: effectiveParentId,
        new_parent_name: "",
        new_subsidiary_name: "",
        link_company_to_parent: Boolean(effectiveParentId),
        access_scope:
          u.access_scope ??
          (effectiveParentId ? "perusahaan_saja" : "induk_dan_anak"),
        controlled_by_parent:
          u.controlled_by_parent !== undefined
            ? u.controlled_by_parent
            : Boolean(effectiveParentId),
        full_name: u.full_name,
        email: u.email,
        phone: u.phone ?? "",
        role: u.role,
        status: u.status,
        password: "",
        send_invitation: false,
      });
    } else {
      const modeToUse: PortalCreateMode = presetMode ?? "single_parent";
      setPortalCreateMode(modeToUse);

      const defaultParent =
        (presetParentId
          ? allCompanies.find((c) => c.id === presetParentId)
          : undefined) ??
        rootCompanies.find((c) =>
          allCompanies.some((sub) => sub.parent_company_id === c.id)
        ) ??
        rootCompanies.find((c) => c.status === "aktif") ??
        allCompanies[0];

      const defaultParentId = defaultParent?.id || "";
      const subsOfParent = allCompanies.filter(
        (c) => c.parent_company_id === defaultParentId
      );
      const defaultTargetCo =
        modeToUse === "single_subsidiary"
          ? subsOfParent[0]?.id || "__NEW_SUBSIDIARY__"
          : defaultParentId || "__NEW_PARENT__";
      const pickedCo = allCompanies.find((c) => c.id === defaultTargetCo);

      setPortalForm({
        id: "",
        company_id: defaultTargetCo,
        parent_company_id: defaultParentId,
        new_parent_name: "",
        new_subsidiary_name: "",
        link_company_to_parent: true,
        access_scope:
          modeToUse === "single_subsidiary"
            ? "perusahaan_saja"
            : "induk_dan_anak",
        controlled_by_parent: modeToUse === "single_subsidiary",
        full_name: pickedCo?.pic_name || "",
        email: pickedCo?.pic_email || "",
        phone: pickedCo?.pic_whatsapp || "",
        role: modeToUse === "single_subsidiary" ? "company_staff" : "company_admin",
        status: "aktif",
        password: "",
        send_invitation: false,
      });

      setBatchParentId(defaultParentId || "__NEW_PARENT__");
      setBatchNewParentName("");
      setBatchRows(
        defaultParentId
          ? buildBatchRowsForParent(defaultParentId, allCompanies)
          : [
              {
                key: "new-parent",
                selected: true,
                isParent: true,
                company_id: "__NEW_PARENT__",
                company_label: "Perusahaan Induk Baru",
                new_subsidiary_name: "",
                full_name: "",
                email: "",
                phone: "",
                role: "company_admin",
                password: "",
              },
              {
                key: "new-sub-1",
                selected: true,
                isParent: false,
                company_id: "__NEW_SUBSIDIARY__",
                company_label: "Anak Perusahaan Baru",
                new_subsidiary_name: "",
                full_name: "",
                email: "",
                phone: "",
                role: "company_staff",
                password: "",
              },
            ]
      );
      setBatchSendInvitation(false);
    }
    setPortalModalOpen(true);
  }

  useEffect(() => {
    if (!payload || !initialPortalCreateMode || handledInitialPreset) return;
    setHandledInitialPreset(true);
    openPortalModal(undefined, initialPortalCreateMode, initialParentCompanyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, initialPortalCreateMode, initialParentCompanyId, handledInitialPreset]);

  async function saveInternalUser(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const isEdit = Boolean(staffForm.id);
      const res = await fetch("/api/users", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userType: "internal",
          ...(isEdit ? { id: staffForm.id } : {}),
          full_name: staffForm.full_name,
          email: staffForm.email,
          phone: staffForm.phone,
          role: staffForm.role,
          status: staffForm.status,
          mfa_enabled: staffForm.mfa_enabled,
          ...(isEdit
            ? staffForm.password
              ? { new_password: staffForm.password }
              : {}
            : staffForm.password
            ? { password: staffForm.password }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json.error || "Gagal menyimpan pengguna internal.");
        return;
      }
      notify(
        "success",
        isEdit
          ? `User internal ${json.staff.full_name} diperbarui.`
          : `User internal ${json.staff.full_name} berhasil ditambahkan.`
      );
      setStaffModalOpen(false);
      await fetchUsers();
      await onMutated?.();
    } finally {
      setBusy(false);
    }
  }

  async function savePortalUser(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const isEdit = Boolean(portalForm.id);

      if (!isEdit && portalCreateMode === "batch") {
        const selected = batchRows.filter((r) => r.selected);
        if (!batchParentId) {
          notify("error", "Pilih atau buat Perusahaan Induk terlebih dahulu.");
          return;
        }
        if (batchParentId === "__NEW_PARENT__" && !batchNewParentName.trim()) {
          notify("error", "Nama Perusahaan Induk Baru wajib diisi.");
          return;
        }
        if (selected.length === 0) {
          notify("error", "Centang minimal 1 perusahaan/anak perusahaan.");
          return;
        }
        const res = await fetch("/api/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userType: "portal_batch",
            parent_company_id: batchParentId,
            new_parent_name:
              batchParentId === "__NEW_PARENT__"
                ? batchNewParentName.trim()
                : undefined,
            send_invitation: batchSendInvitation,
            items: selected.map((r) => ({
              company_id: r.company_id,
              new_subsidiary_name: r.new_subsidiary_name,
              full_name: r.full_name,
              email: r.email,
              phone: r.phone,
              role: r.role,
              password: r.password,
            })),
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          notify("error", json.error || "Gagal menyimpan akun grup perusahaan.");
          return;
        }
        const invites = Array.isArray(json.invitations)
          ? json.invitations.map(
              (inv: { email: string; token_preview: string }) => ({
                email: inv.email,
                token: inv.token_preview,
              })
            )
          : [];
        setBatchResultTokens(invites);
        notify(
          "success",
          `${json.createdCount} akun Portal Customer berhasil dibuat & terhubung dengan Perusahaan Induk.`
        );
        if (invites.length === 0) {
          setPortalModalOpen(false);
        }
        await fetchUsers();
        await onMutated?.();
        return;
      }

      const isSubMode =
        !isEdit && portalCreateMode === "single_subsidiary";
      const res = await fetch("/api/users", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userType: "portal",
          ...(isEdit ? { id: portalForm.id } : {}),
          company_id: portalForm.company_id,
          ...(isSubMode
            ? {
                parent_company_id: portalForm.parent_company_id,
                new_subsidiary_name:
                  portalForm.company_id === "__NEW_SUBSIDIARY__"
                    ? portalForm.new_subsidiary_name
                    : undefined,
                link_company_to_parent: portalForm.link_company_to_parent,
                access_scope: "perusahaan_saja",
                controlled_by_parent: portalForm.controlled_by_parent,
              }
            : {
                new_parent_name:
                  !isEdit && portalForm.company_id === "__NEW_PARENT__"
                    ? portalForm.new_parent_name
                    : undefined,
                parent_company_id: portalForm.parent_company_id || null,
                link_company_to_parent:
                  Boolean(portalForm.parent_company_id) &&
                  portalForm.link_company_to_parent,
                access_scope: portalForm.access_scope,
                controlled_by_parent: portalForm.controlled_by_parent,
              }),
          full_name: portalForm.full_name,
          email: portalForm.email,
          phone: portalForm.phone,
          role: portalForm.role,
          status: portalForm.status,
          ...(isEdit
            ? portalForm.password
              ? { new_password: portalForm.password }
              : {}
            : {
                ...(portalForm.password
                  ? { password: portalForm.password }
                  : {}),
                send_invitation: portalForm.send_invitation,
              }),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json.error || "Gagal menyimpan pengguna portal.");
        return;
      }
      if (json.invitation?.token_preview) {
        setLatestInviteToken(json.invitation.token_preview);
      }
      notify(
        "success",
        isEdit
          ? `User portal ${json.portalUser.full_name} diperbarui & disinkronkan.`
          : `User portal ${json.portalUser.full_name} berhasil ditambahkan & disinkronkan.`
      );
      if (!json.invitation?.token_preview) {
        setPortalModalOpen(false);
      }
      await fetchUsers();
      await onMutated?.();
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(
    userType: "internal" | "portal",
    id: string,
    nextStatus: UserStatus,
    name: string
  ) {
    setBusy(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userType, id, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json.error || "Gagal mengubah status pengguna.");
        return;
      }
      notify(
        "success",
        `Status ${name} diubah menjadi ${
          nextStatus === "aktif" ? "Aktif" : "Nonaktif"
        }.`
      );
      await fetchUsers();
      await onMutated?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleInvitationAction(
    id: string,
    action: "resend" | "activate"
  ) {
    setBusy(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userType: "invitation", id, action }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json.error || "Gagal memproses undangan.");
        return;
      }
      notify(
        "success",
        action === "activate"
          ? "Undangan diaktifkan & akun portal berstatus Aktif."
          : `Token undangan diperbarui (${json.invitation?.token_preview || ""}).`
      );
      await fetchUsers();
      await onMutated?.();
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await fetch("/api/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userType: deleteTarget.userType,
          id: deleteTarget.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json.error || "Gagal menghapus pengguna.");
        return;
      }
      notify("success", `${deleteTarget.label} berhasil dihapus.`);
      setDeleteTarget(null);
      await fetchUsers();
      await onMutated?.();
    } finally {
      setBusy(false);
    }
  }

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTokenId(id);
      setTimeout(() => setCopiedTokenId(null), 1500);
    } catch {
      notify("error", "Gagal menyalin ke clipboard.");
    }
  }

  if (loading && !payload) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-8 text-center text-sm text-[var(--gray-500)]">
        Memuat data pengguna internal dan portal…
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[#FDE8E7] bg-[#FEF2F2] p-5 text-sm text-[#B42318]">
        {loadError}
      </div>
    );
  }

  if (!payload) return null;

  const showInternal = mode === "internal" || (mode === "all" && activeTab === "internal");
  const showPortal = mode === "portal" || (mode === "all" && activeTab === "portal");

  return (
    <div className="space-y-4">
      {mode === "all" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-3 shadow-[var(--shadow-sm)]">
          <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("internal")}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold cursor-pointer ${
                activeTab === "internal"
                  ? "bg-white text-[var(--primary)] shadow-xs"
                  : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              User Internal ({payload.staff_profiles.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("portal")}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold cursor-pointer ${
                activeTab === "portal"
                  ? "bg-white text-[var(--primary)] shadow-xs"
                  : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              User Portal Customer ({payload.portal_users.length})
            </button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={fetchUsers}
            disabled={loading}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Muat Ulang
          </Button>
        </div>
      )}

      {/* BAGIAN USER INTERNAL */}
      {showInternal && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="flex flex-wrap flex-1 items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-500)]" />
                <input
                  type="search"
                  value={internalSearch}
                  onChange={(e) => setInternalSearch(e.target.value)}
                  placeholder="Cari nama, email BKI, atau telepon…"
                  className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] pl-9 pr-3 text-sm"
                />
              </div>
              <select
                value={internalRoleFilter}
                onChange={(e) =>
                  setInternalRoleFilter(e.target.value as "all" | StaffRole)
                }
                className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs"
              >
                <option value="all">Semua Peran RBAC</option>
                {INTERNAL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <select
                value={internalStatusFilter}
                onChange={(e) =>
                  setInternalStatusFilter(
                    e.target.value as "all" | "aktif" | "nonaktif"
                  )
                }
                className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs"
              >
                <option value="all">Semua Status</option>
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </div>
            <Button onClick={() => openInternalModal()}>
              <Plus className="h-4 w-4" />
              Tambah User Internal
            </Button>
          </div>

          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">Nama &amp; Email</th>
                    <th className="px-4 py-3">Peran RBAC</th>
                    <th className="px-4 py-3">MFA</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)]">
                  {filteredInternal.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-xs text-[var(--gray-500)]"
                      >
                        Tidak ada pengguna internal yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredInternal.map((s) => {
                      const isSelf = s.id === payload.currentUser.id;
                      return (
                        <tr
                          key={s.id}
                          className="hover:bg-[var(--brand-blue-50)]/50"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <p className="font-medium text-[var(--gray-900)]">
                                {s.full_name}
                              </p>
                              {isSelf && (
                                <span className="rounded bg-[#E3EEFB] px-1.5 py-0.5 text-[10px] font-semibold text-[#0B4A9E]">
                                  Anda
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[var(--gray-500)]">
                              {s.email} · {s.phone || "-"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs font-medium">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-blue-50)] px-2.5 py-0.5 text-[var(--brand-blue-700)]">
                              <Shield className="h-3 w-3" />
                              {ROLE_LABELS[s.role]}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs space-y-1">
                            {s.mfa_enrolled_at ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F6EC] px-2 py-0.5 text-[11px] font-medium text-[#0F7B3F]">
                                <Smartphone className="h-3 w-3" />
                                Google Auth Aktif
                              </span>
                            ) : s.mfa_enabled ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-medium text-[#B45309]">
                                Wajib (Belum Setup)
                              </span>
                            ) : (
                              <span className="text-[var(--gray-500)]">
                                Opsional
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill status={s.status} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setMfaTarget({
                                    targetType: "internal",
                                    targetId: s.id,
                                    fullName: s.full_name,
                                    email: s.email,
                                    mfaEnabled: s.mfa_enabled,
                                    mfaEnrolledAt: s.mfa_enrolled_at,
                                  })
                                }
                                title="Hubungkan atau reset Google Authenticator"
                              >
                                <Smartphone className="h-3.5 w-3.5" />
                                {s.mfa_enrolled_at ? "MFA Aktif" : "Setup MFA"}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => openInternalModal(s)}
                              >
                                Ubah
                              </Button>
                              {!isSelf && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      toggleStatus(
                                        "internal",
                                        s.id,
                                        s.status === "aktif"
                                          ? "nonaktif"
                                          : "aktif",
                                        s.full_name
                                      )
                                    }
                                  >
                                    {s.status === "aktif" ? (
                                      <>
                                        <UserX className="h-3.5 w-3.5" />
                                        Nonaktifkan
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck className="h-3.5 w-3.5" />
                                        Aktifkan
                                      </>
                                    )}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={busy}
                                    onClick={() =>
                                      setDeleteTarget({
                                        userType: "internal",
                                        id: s.id,
                                        label: `User internal ${s.full_name}`,
                                      })
                                    }
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* BAGIAN USER PORTAL CUSTOMER */}
      {showPortal && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="flex flex-wrap flex-1 items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-500)]" />
                <input
                  type="search"
                  value={portalSearch}
                  onChange={(e) => setPortalSearch(e.target.value)}
                  placeholder="Cari nama, email portal, atau perusahaan…"
                  className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] pl-9 pr-3 text-sm"
                />
              </div>
              <select
                value={portalCompanyFilter}
                onChange={(e) => setPortalCompanyFilter(e.target.value)}
                className="h-9 max-w-[230px] rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs"
              >
                <option value="all">Semua Perusahaan / Grup</option>
                {payload.companies.map((c) => {
                  const childCount = payload.companies.filter(
                    (sub) => sub.parent_company_id === c.id
                  ).length;
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.parent_company_id
                        ? " (Anak)"
                        : childCount > 0
                        ? ` (Induk · ${childCount} anak)`
                        : ""}
                    </option>
                  );
                })}
              </select>
              <select
                value={portalScopeFilter}
                onChange={(e) =>
                  setPortalScopeFilter(
                    e.target.value as "all" | "parent" | "subsidiary"
                  )
                }
                className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs"
              >
                <option value="all">Semua Lingkup</option>
                <option value="parent">Perusahaan Induk / Mandiri</option>
                <option value="subsidiary">Anak Perusahaan</option>
              </select>
              <select
                value={portalRoleFilter}
                onChange={(e) =>
                  setPortalRoleFilter(e.target.value as "all" | PortalRole)
                }
                className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs"
              >
                <option value="all">Semua Peran Portal</option>
                {PORTAL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {PORTAL_ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <select
                value={portalStatusFilter}
                onChange={(e) =>
                  setPortalStatusFilter(e.target.value as "all" | UserStatus)
                }
                className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs"
              >
                <option value="all">Semua Status</option>
                <option value="aktif">Aktif</option>
                <option value="diundang">Diundang</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => openPortalModal(undefined, "batch")}
              >
                <Users className="h-4 w-4" />
                + Akun Induk &amp; Anak
              </Button>
              <Button
                variant="secondary"
                onClick={() => openPortalModal(undefined, "single_subsidiary")}
              >
                <GitBranch className="h-4 w-4" />
                + Akun Anak Perusahaan
              </Button>
              <Button onClick={() => openPortalModal(undefined, "single_parent")}>
                <Plus className="h-4 w-4" />
                Tambah User Portal
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-3">Pengguna Portal</th>
                    <th className="px-4 py-3">Perusahaan &amp; Kontrol Induk</th>
                    <th className="px-4 py-3">Peran Portal</th>
                    <th className="px-4 py-3">Status &amp; Login Terakhir</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)]">
                  {filteredPortal.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-xs text-[var(--gray-500)]"
                      >
                        Tidak ada pengguna portal yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredPortal.map((u) => {
                      const co = payload.companies.find(
                        (c) => c.id === u.company_id
                      );
                      const effectiveParentId =
                        u.parent_company_id ?? co?.parent_company_id ?? null;
                      const parentCo = effectiveParentId
                        ? payload.companies.find(
                            (c) => c.id === effectiveParentId
                          )
                        : null;
                      const childCount = co
                        ? payload.companies.filter(
                            (sub) => sub.parent_company_id === co.id
                          ).length
                        : 0;

                      return (
                        <tr
                          key={u.id}
                          className="hover:bg-[var(--brand-blue-50)]/50"
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium text-[var(--gray-900)]">
                              {u.full_name}
                            </p>
                            <p className="text-xs text-[var(--gray-500)]">
                              {u.email} · {u.phone || "-"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs space-y-1">
                            <div className="flex items-center gap-1.5 font-medium text-[var(--gray-900)]">
                              <Building2 className="h-3.5 w-3.5 text-[var(--gray-400)] shrink-0" />
                              <span>{co?.name || "Perusahaan terhapus"}</span>
                            </div>
                            {effectiveParentId ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded bg-[#E3EEFB] px-1.5 py-0.5 text-[10px] font-medium text-[#0B4A9E]">
                                  <GitBranch className="h-2.5 w-2.5" />
                                  Anak · Induk: {parentCo?.name || "—"}
                                </span>
                                {u.controlled_by_parent !== false && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-[#E7F6EC] px-1.5 py-0.5 text-[10px] font-medium text-[#0F7B3F]">
                                    <ShieldCheck className="h-2.5 w-2.5" />
                                    Terkontrol Induk
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {childCount > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded bg-[#F3E8FF] px-1.5 py-0.5 text-[10px] font-medium text-[#6B21A8]">
                                    <GitBranch className="h-2.5 w-2.5" />
                                    Induk ({childCount} anak)
                                  </span>
                                )}
                                <span className="rounded bg-[var(--gray-100)] px-1.5 py-0.5 text-[10px] text-[var(--gray-700)]">
                                  {u.access_scope === "perusahaan_saja"
                                    ? "Lingkup: Perusahaan Ini"
                                    : "Lingkup: Induk & Semua Anak"}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E3EEFB] px-2.5 py-0.5 font-medium text-[#0B4A9E]">
                              {PORTAL_ROLE_LABELS[u.role]}
                            </span>
                            {u.mfa_enrolled_at && (
                              <div>
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F6EC] px-2 py-0.5 text-[10px] font-medium text-[#0F7B3F]">
                                  <Smartphone className="h-2.5 w-2.5" />
                                  Google Auth Aktif
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <StatusPill status={u.status} />
                            <p className="mt-1 text-[11px] text-[var(--gray-500)] tabular-nums">
                              {u.last_login_at
                                ? `Login: ${formatDateTimeWib(u.last_login_at)}`
                                : "Belum pernah login"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {!effectiveParentId && co && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() =>
                                    openPortalModal(
                                      undefined,
                                      "single_subsidiary",
                                      co.id
                                    )
                                  }
                                  title="Tambah akun Portal untuk anak perusahaan di bawah induk ini"
                                >
                                  <GitBranch className="h-3.5 w-3.5" />
                                  + Akun Anak
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setMfaTarget({
                                    targetType: "portal",
                                    targetId: u.id,
                                    fullName: u.full_name,
                                    email: u.email,
                                    mfaEnabled: Boolean(u.mfa_enabled),
                                    mfaEnrolledAt: u.mfa_enrolled_at,
                                  })
                                }
                                title="Hubungkan atau reset Google Authenticator"
                              >
                                <Smartphone className="h-3.5 w-3.5" />
                                {u.mfa_enrolled_at ? "MFA" : "+ MFA"}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => openPortalModal(u)}
                              >
                                Ubah
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() =>
                                  toggleStatus(
                                    "portal",
                                    u.id,
                                    u.status === "aktif" ? "nonaktif" : "aktif",
                                    u.full_name
                                  )
                                }
                              >
                                {u.status === "aktif" ? "Nonaktifkan" : "Aktifkan"}
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busy}
                                onClick={() =>
                                  setDeleteTarget({
                                    userType: "portal",
                                    id: u.id,
                                    label: `User portal ${u.full_name}`,
                                  })
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Daftar Undangan Portal */}
          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gray-200)] px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[var(--gray-900)]">
                  Riwayat &amp; Token Undangan Portal ({filteredInvitations.length})
                </h3>
                <p className="text-xs text-[var(--gray-500)]">
                  Kelola token undangan yang dibuat untuk aktivasi akun Portal Customer.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] font-semibold uppercase text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-2.5">Email &amp; Perusahaan</th>
                    <th className="px-4 py-2.5">Peran</th>
                    <th className="px-4 py-2.5">Token Undangan</th>
                    <th className="px-4 py-2.5">Kedaluwarsa &amp; Status</th>
                    <th className="px-4 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)]">
                  {filteredInvitations.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-6 text-center text-[var(--gray-500)]"
                      >
                        Belum ada undangan portal yang tercatat.
                      </td>
                    </tr>
                  ) : (
                    filteredInvitations.map((inv) => {
                      const co = payload.companies.find(
                        (c) => c.id === inv.company_id
                      );
                      const isAccepted = Boolean(inv.accepted_at);
                      const isExpired =
                        !isAccepted &&
                        new Date(inv.expires_at).getTime() < Date.now();
                      return (
                        <tr key={inv.id}>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[var(--gray-900)]">
                              {inv.email}
                            </p>
                            <p className="text-[11px] text-[var(--gray-500)]">
                              {co?.name || "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            {PORTAL_ROLE_LABELS[inv.role]}
                          </td>
                          <td className="px-4 py-3">
                            <div className="inline-flex items-center gap-1.5 font-mono">
                              <span className="rounded bg-[var(--gray-100)] px-2 py-0.5">
                                {inv.token_preview}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  copyText(inv.id, inv.token_preview)
                                }
                                className="text-[var(--primary)] hover:underline cursor-pointer"
                                title="Salin token undangan"
                              >
                                {copiedTokenId === inv.id ? (
                                  <Check className="h-3.5 w-3.5 text-[#0F7B3F]" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 tabular-nums">
                            {isAccepted ? (
                              <span className="inline-flex items-center gap-1 text-[#0F7B3F] font-medium">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Diterima ({formatDateId(inv.accepted_at)})
                              </span>
                            ) : isExpired ? (
                              <span className="text-[#B42318] font-medium">
                                Kedaluwarsa ({formatDateId(inv.expires_at)})
                              </span>
                            ) : (
                              <span className="text-[#B45309] font-medium">
                                Menunggu · s.d. {formatDateId(inv.expires_at)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {!isAccepted && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      handleInvitationAction(inv.id, "activate")
                                    }
                                  >
                                    Aktivasi
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      handleInvitationAction(inv.id, "resend")
                                    }
                                  >
                                    <Mail className="h-3 w-3" />
                                    Reset Token
                                  </Button>
                                </>
                              )}
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busy}
                                onClick={() =>
                                  setDeleteTarget({
                                    userType: "invitation",
                                    id: inv.id,
                                    label: `Undangan ${inv.email}`,
                                  })
                                }
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit User Internal */}
      <Modal
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        title={
          staffForm.id ? "Ubah User Internal BKI" : "Tambah User Internal BKI"
        }
        subtitle="Atur profil staf, peran hak akses (RBAC), kewajiban MFA, dan kata sandi."
        size="sm"
      >
        <form onSubmit={saveInternalUser} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Nama Lengkap <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              type="text"
              required
              value={staffForm.full_name}
              onChange={(e) =>
                setStaffForm({ ...staffForm, full_name: e.target.value })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Email BKI <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              type="email"
              required
              value={staffForm.email}
              onChange={(e) =>
                setStaffForm({ ...staffForm, email: e.target.value })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Nomor Telepon / WhatsApp
            </label>
            <input
              type="text"
              value={staffForm.phone}
              onChange={(e) =>
                setStaffForm({ ...staffForm, phone: e.target.value })
              }
              placeholder="0812…"
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Peran RBAC
            </label>
            <select
              value={staffForm.role}
              onChange={(e) =>
                setStaffForm({
                  ...staffForm,
                  role: e.target.value as StaffRole,
                })
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              {INTERNAL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              <span className="inline-flex items-center gap-1">
                <KeyRound className="h-3.5 w-3.5 text-[var(--gray-500)]" />
                {staffForm.id
                  ? "Reset Kata Sandi Baru (Kosongkan jika tetap)"
                  : "Kata Sandi Awal (Default: bki12345)"}
              </span>
            </label>
            <input
              type="password"
              minLength={6}
              value={staffForm.password}
              onChange={(e) =>
                setStaffForm({ ...staffForm, password: e.target.value })
              }
              placeholder={
                staffForm.id
                  ? "Minimal 6 karakter untuk mengganti…"
                  : "Minimal 6 karakter atau kosongkan"
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={staffForm.mfa_enabled}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, mfa_enabled: e.target.checked })
                }
              />
              Wajib MFA saat login
            </label>
            <select
              value={staffForm.status}
              onChange={(e) =>
                setStaffForm({
                  ...staffForm,
                  status: e.target.value as "aktif" | "nonaktif",
                })
              }
              className="h-8 rounded border border-[var(--gray-300)] bg-white px-2"
            >
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStaffModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" loading={busy}>
              Simpan User Internal
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah / Edit User Portal Customer */}
      <Modal
        open={portalModalOpen}
        onClose={() => {
          setPortalModalOpen(false);
          setLatestInviteToken(null);
          setBatchResultTokens([]);
        }}
        title={
          portalForm.id
            ? "Ubah User Portal Customer"
            : portalCreateMode === "batch"
            ? "Tambah Akun Portal Grup (Induk + Anak Perusahaan)"
            : portalCreateMode === "single_subsidiary"
            ? "Tambah Akun Anak Perusahaan (Terkontrol Induk)"
            : "Tambah User Portal Customer"
        }
        subtitle="Setiap perusahaan induk maupun anak perusahaan dapat menggunakan email perusahaannya masing-masing dan tetap terhubung dalam kontrol induk."
        size={portalCreateMode === "batch" && !portalForm.id ? "lg" : "md"}
      >
        <form onSubmit={savePortalUser} className="space-y-4">
          {!portalForm.id && (
            <div className="grid grid-cols-3 gap-1.5 rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setPortalCreateMode("single_parent");
                  const rootCo =
                    payload.companies.find(
                      (c) => !c.parent_company_id && c.status === "aktif"
                    ) ?? payload.companies[0];
                  setPortalForm((prev) => ({
                    ...prev,
                    company_id: rootCo?.id || "",
                    parent_company_id: "",
                    new_subsidiary_name: "",
                    access_scope: "induk_dan_anak",
                    controlled_by_parent: false,
                    full_name: rootCo?.pic_name || "",
                    email: rootCo?.pic_email || "",
                    phone: rootCo?.pic_whatsapp || "",
                    role: "company_admin",
                  }));
                }}
                className={`rounded px-2.5 py-2 font-medium cursor-pointer text-center ${
                  portalCreateMode === "single_parent"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                Perusahaan Induk
              </button>
              <button
                type="button"
                onClick={() => {
                  setPortalCreateMode("single_subsidiary");
                  const parentCo =
                    payload.companies.find(
                      (c) =>
                        !c.parent_company_id &&
                        payload.companies.some(
                          (sub) => sub.parent_company_id === c.id
                        )
                    ) ??
                    payload.companies.find((c) => !c.parent_company_id) ??
                    payload.companies[0];
                  const firstSub = parentCo
                    ? payload.companies.find(
                        (s) => s.parent_company_id === parentCo.id
                      )
                    : undefined;
                  setPortalForm((prev) => ({
                    ...prev,
                    parent_company_id: parentCo?.id || "",
                    company_id: firstSub?.id || "__NEW_SUBSIDIARY__",
                    new_subsidiary_name: "",
                    link_company_to_parent: true,
                    access_scope: "perusahaan_saja",
                    controlled_by_parent: true,
                    full_name: firstSub?.pic_name || "",
                    email: firstSub?.pic_email || "",
                    phone: firstSub?.pic_whatsapp || "",
                    role: "company_staff",
                  }));
                }}
                className={`inline-flex items-center justify-center gap-1 rounded px-2.5 py-2 font-medium cursor-pointer ${
                  portalCreateMode === "single_subsidiary"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                <GitBranch className="h-3.5 w-3.5" />
                Anak Perusahaan
              </button>
              <button
                type="button"
                onClick={() => {
                  setPortalCreateMode("batch");
                  const parentCo =
                    payload.companies.find(
                      (c) =>
                        !c.parent_company_id &&
                        payload.companies.some(
                          (sub) => sub.parent_company_id === c.id
                        )
                    ) ??
                    payload.companies.find((c) => !c.parent_company_id) ??
                    payload.companies[0];
                  const pid = parentCo?.id || "";
                  setBatchParentId(pid);
                  setBatchRows(
                    pid ? buildBatchRowsForParent(pid, payload.companies) : []
                  );
                }}
                className={`rounded px-2.5 py-2 font-medium cursor-pointer text-center ${
                  portalCreateMode === "batch"
                    ? "bg-white text-[var(--primary)] shadow-xs"
                    : "text-[var(--gray-600)] hover:text-[var(--gray-900)]"
                }`}
              >
                Sekaligus (Induk + Anak)
              </button>
            </div>
          )}

          {latestInviteToken && (
            <div className="rounded-[var(--radius-md)] border border-[#0F7B3F]/30 bg-[#E7F6EC] p-3 text-xs text-[#0F7B3F] space-y-1">
              <p className="font-semibold">
                Akun portal &amp; token undangan berhasil dibuat:
              </p>
              <p className="font-mono font-bold text-sm">{latestInviteToken}</p>
            </div>
          )}

          {batchResultTokens.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[#0F7B3F]/30 bg-[#E7F6EC] p-3 text-xs text-[#0F7B3F] space-y-1.5">
              <p className="font-semibold">
                Token undangan Portal berhasil dibuat:
              </p>
              {batchResultTokens.map((t) => (
                <p key={t.token} className="font-mono">
                  {t.email}: <strong>{t.token}</strong>
                </p>
              ))}
            </div>
          )}

          {/* MODE BATCH: INDUK + ANAK PERUSAHAAN SEKALIGUS */}
          {!portalForm.id && portalCreateMode === "batch" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[var(--gray-700)]">
                    Pilih Perusahaan Induk Pengendali{" "}
                    <span className="text-[var(--danger)]">*</span>
                  </label>
                  <select
                    required
                    value={batchParentId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setBatchParentId(pid);
                      if (pid === "__NEW_PARENT__") {
                        setBatchRows([
                          {
                            key: "new-parent",
                            selected: true,
                            isParent: true,
                            company_id: "__NEW_PARENT__",
                            company_label: "Perusahaan Induk Baru",
                            new_subsidiary_name: "",
                            full_name: "",
                            email: "",
                            phone: "",
                            role: "company_admin",
                            password: "",
                          },
                          {
                            key: "new-sub-1",
                            selected: true,
                            isParent: false,
                            company_id: "__NEW_SUBSIDIARY__",
                            company_label: "Anak Perusahaan Baru",
                            new_subsidiary_name: "",
                            full_name: "",
                            email: "",
                            phone: "",
                            role: "company_staff",
                            password: "",
                          },
                        ]);
                      } else {
                        setBatchRows(
                          pid ? buildBatchRowsForParent(pid, payload.companies) : []
                        );
                      }
                    }}
                    className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                  >
                    <option value="">-- Pilih Perusahaan Induk --</option>
                    {payload.companies
                      .filter((c) => !c.parent_company_id)
                      .map((c) => {
                        const subCount = payload.companies.filter(
                          (s) => s.parent_company_id === c.id
                        ).length;
                        return (
                          <option key={c.id} value={c.id}>
                            {c.name}
                            {subCount > 0 ? ` (${subCount} anak perusahaan)` : ""}
                          </option>
                        );
                      })}
                    <option value="__NEW_PARENT__">
                      + Buat Perusahaan Induk Baru &amp; Anak Sekaligus
                    </option>
                  </select>
                </div>

                {batchParentId === "__NEW_PARENT__" && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Nama Perusahaan Induk Baru{" "}
                      <span className="text-[var(--danger)]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={batchNewParentName}
                      onChange={(e) => setBatchNewParentName(e.target.value)}
                      placeholder="Misal: PT Induk Grup Nusantara"
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--gray-600)]">
                  Centang perusahaan induk atau anak perusahaan yang ingin dibuatkan akun. Setiap anak dapat memakai <strong>email perusahaannya masing-masing</strong>.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!batchParentId}
                  onClick={() =>
                    setBatchRows((prev) => [
                      ...prev,
                      {
                        key: `new-${Date.now()}-${prev.length}`,
                        selected: true,
                        isParent: false,
                        company_id: "__NEW_SUBSIDIARY__",
                        company_label: "Anak Perusahaan Baru",
                        new_subsidiary_name: "",
                        full_name: "",
                        email: "",
                        phone: "",
                        role: "company_staff",
                        password: "",
                      },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Baris Anak Perusahaan Baru
                </Button>
              </div>

              <div className="max-h-[340px] overflow-auto rounded-[var(--radius-md)] border border-[var(--gray-200)]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] font-semibold uppercase text-[var(--gray-500)]">
                    <tr>
                      <th className="px-3 py-2 w-8">Pilih</th>
                      <th className="px-3 py-2 min-w-[180px]">
                        Perusahaan (Induk / Anak)
                      </th>
                      <th className="px-3 py-2 min-w-[140px]">Nama User</th>
                      <th className="px-3 py-2 min-w-[190px]">
                        Email Perusahaan Masing-Masing
                      </th>
                      <th className="px-3 py-2 min-w-[130px]">Peran Portal</th>
                      <th className="px-3 py-2 min-w-[120px]">
                        Kata Sandi (Opsional)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--gray-200)]">
                    {batchRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-6 text-center text-[var(--gray-500)]"
                        >
                          Pilih Perusahaan Induk di atas untuk memuat daftar perusahaan.
                        </td>
                      </tr>
                    ) : (
                      batchRows.map((row, idx) => (
                        <tr
                          key={row.key}
                          className={row.selected ? "bg-[#F8FBFF]" : "opacity-65"}
                        >
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setBatchRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, selected: checked } : r
                                  )
                                );
                              }}
                            />
                          </td>
                          <td className="px-3 py-2">
                            {row.company_id === "__NEW_PARENT__" ? (
                              <div>
                                <p className="font-semibold text-[var(--gray-900)]">
                                  {batchNewParentName.trim() || "Perusahaan Induk Baru"}
                                </p>
                                <span className="mt-0.5 inline-block rounded bg-[#F3E8FF] px-1.5 py-0.5 text-[10px] font-medium text-[#6B21A8]">
                                  Perusahaan Induk Baru
                                </span>
                              </div>
                            ) : row.company_id === "__NEW_SUBSIDIARY__" ? (
                              <input
                                type="text"
                                required={row.selected}
                                value={row.new_subsidiary_name}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setBatchRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, new_subsidiary_name: val }
                                        : r
                                    )
                                  );
                                }}
                                placeholder="Nama PT Anak Baru…"
                                className="h-8 w-full rounded border border-[var(--gray-300)] px-2 text-xs"
                              />
                            ) : (
                              <div>
                                <p className="font-semibold text-[var(--gray-900)]">
                                  {row.company_label}
                                </p>
                                <span
                                  className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    row.isParent
                                      ? "bg-[#F3E8FF] text-[#6B21A8]"
                                      : "bg-[#E3EEFB] text-[#0B4A9E]"
                                  }`}
                                >
                                  {row.isParent
                                    ? "Perusahaan Induk"
                                    : "Anak · Terkontrol Induk"}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              required={row.selected}
                              disabled={!row.selected}
                              value={row.full_name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBatchRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, full_name: val } : r
                                  )
                                );
                              }}
                              placeholder="Nama PIC…"
                              className="h-8 w-full rounded border border-[var(--gray-300)] px-2 text-xs disabled:bg-[var(--gray-100)]"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="email"
                              required={row.selected}
                              disabled={!row.selected}
                              value={row.email}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBatchRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, email: val } : r
                                  )
                                );
                              }}
                              placeholder="pic@perusahaan.co.id"
                              className="h-8 w-full rounded border border-[var(--gray-300)] px-2 text-xs disabled:bg-[var(--gray-100)]"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <select
                              disabled={!row.selected}
                              value={row.role}
                              onChange={(e) => {
                                const val = e.target.value as PortalRole;
                                setBatchRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, role: val } : r
                                  )
                                );
                              }}
                              className="h-8 w-full rounded border border-[var(--gray-300)] bg-white px-2 text-xs disabled:bg-[var(--gray-100)]"
                            >
                              {PORTAL_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {PORTAL_ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="password"
                              minLength={6}
                              disabled={!row.selected}
                              value={row.password}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBatchRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, password: val } : r
                                  )
                                );
                              }}
                              placeholder="Min 6 kar."
                              className="h-8 w-full rounded border border-[var(--gray-300)] px-2 text-xs disabled:bg-[var(--gray-100)]"
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--gray-700)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchSendInvitation}
                  onChange={(e) => setBatchSendInvitation(e.target.checked)}
                />
                <span>
                  Terbitkan token undangan aktivasi Portal untuk setiap akun yang dipilih
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setPortalModalOpen(false);
                    setBatchResultTokens([]);
                  }}
                >
                  {batchResultTokens.length > 0 ? "Tutup" : "Batal"}
                </Button>
                <Button
                  type="submit"
                  loading={busy}
                  disabled={batchRows.filter((r) => r.selected).length === 0}
                >
                  Buat {batchRows.filter((r) => r.selected).length} Akun Portal
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* MODE TUNGGAL (TAMBAH INDUK, TAMBAH ANAK, ATAU EDIT) */}
              {(portalForm.id || portalCreateMode === "single_subsidiary") && (
                <div>
                  <label className="block text-xs font-medium text-[var(--gray-700)]">
                    Perusahaan Induk Pengendali{" "}
                    {portalCreateMode === "single_subsidiary" && (
                      <span className="text-[var(--danger)]">*</span>
                    )}
                  </label>
                  <select
                    required={portalCreateMode === "single_subsidiary"}
                    value={portalForm.parent_company_id}
                    onChange={(e) => {
                      const pid = e.target.value;
                      if (portalForm.id) {
                        setPortalForm({
                          ...portalForm,
                          parent_company_id: pid,
                          link_company_to_parent: Boolean(pid),
                          controlled_by_parent: Boolean(pid),
                          access_scope: pid
                            ? "perusahaan_saja"
                            : "induk_dan_anak",
                        });
                      } else {
                        const subs = payload.companies.filter(
                          (s) => s.parent_company_id === pid
                        );
                        const firstSub = subs[0];
                        setPortalForm({
                          ...portalForm,
                          parent_company_id: pid,
                          company_id: firstSub?.id || "__NEW_SUBSIDIARY__",
                          full_name: firstSub?.pic_name || "",
                          email: firstSub?.pic_email || "",
                          phone: firstSub?.pic_whatsapp || "",
                        });
                      }
                    }}
                    className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                  >
                    {portalForm.id && (
                      <option value="">
                        -- Tidak Ada Induk (Perusahaan Induk / Mandiri) --
                      </option>
                    )}
                    {!portalForm.id && (
                      <option value="">-- Pilih Perusahaan Induk --</option>
                    )}
                    {payload.companies
                      .filter(
                        (c) =>
                          !c.parent_company_id && c.id !== portalForm.company_id
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  {portalCreateMode === "single_subsidiary" && !portalForm.id
                    ? "Anak Perusahaan"
                    : "Perusahaan Customer"}{" "}
                  <span className="text-[var(--danger)]">*</span>
                </label>
                <select
                  required
                  value={portalForm.company_id}
                  onChange={(e) => {
                    const cid = e.target.value;
                    const picked = payload.companies.find((c) => c.id === cid);
                    setPortalForm((prev) => ({
                      ...prev,
                      company_id: cid,
                      ...(!prev.id && picked
                        ? {
                            full_name: picked.pic_name || prev.full_name,
                            email: picked.pic_email || "",
                            phone: picked.pic_whatsapp || prev.phone,
                          }
                        : {}),
                    }));
                  }}
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                >
                  <option value="">-- Pilih Perusahaan --</option>
                  {!portalForm.id && portalCreateMode === "single_subsidiary" ? (
                    <>
                      {payload.companies
                        .filter(
                          (c) =>
                            c.parent_company_id === portalForm.parent_company_id
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} (Sudah terdaftar di induk ini)
                          </option>
                        ))}
                      <option value="__NEW_SUBSIDIARY__">
                        + Buat Anak Perusahaan Baru di Bawah Induk Ini
                      </option>
                      {payload.companies
                        .filter(
                          (c) =>
                            !c.parent_company_id &&
                            c.id !== portalForm.parent_company_id
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            Tautkan: {c.name}
                          </option>
                        ))}
                    </>
                  ) : (
                    <>
                      {payload.companies.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.parent_company_id ? " (Anak Perusahaan)" : ""}
                        </option>
                      ))}
                      {!portalForm.id && portalCreateMode === "single_parent" && (
                        <option value="__NEW_PARENT__">
                          + Buat Perusahaan Induk Baru
                        </option>
                      )}
                    </>
                  )}
                </select>
              </div>

              {!portalForm.id &&
                portalCreateMode === "single_parent" &&
                portalForm.company_id === "__NEW_PARENT__" && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Nama Perusahaan Induk Baru{" "}
                      <span className="text-[var(--danger)]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={portalForm.new_parent_name}
                      onChange={(e) =>
                        setPortalForm({
                          ...portalForm,
                          new_parent_name: e.target.value,
                        })
                      }
                      placeholder="Misal: PT Induk Grup Nusantara"
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                    />
                  </div>
                )}

              {!portalForm.id &&
                portalCreateMode === "single_subsidiary" &&
                portalForm.company_id === "__NEW_SUBSIDIARY__" && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--gray-700)]">
                      Nama Anak Perusahaan Baru{" "}
                      <span className="text-[var(--danger)]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={portalForm.new_subsidiary_name}
                      onChange={(e) =>
                        setPortalForm({
                          ...portalForm,
                          new_subsidiary_name: e.target.value,
                        })
                      }
                      placeholder="Misal: PT Anak Perusahaan Nusantara"
                      className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                    />
                  </div>
                )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[var(--gray-700)]">
                    Nama Lengkap <span className="text-[var(--danger)]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={portalForm.full_name}
                    onChange={(e) =>
                      setPortalForm({ ...portalForm, full_name: e.target.value })
                    }
                    className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--gray-700)]">
                    No. WhatsApp / Telepon
                  </label>
                  <input
                    type="text"
                    value={portalForm.phone}
                    onChange={(e) =>
                      setPortalForm({ ...portalForm, phone: e.target.value })
                    }
                    placeholder="0812…"
                    className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  Email Login Portal (Email Perusahaan Masing-Masing){" "}
                  <span className="text-[var(--danger)]">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={portalForm.email}
                  onChange={(e) =>
                    setPortalForm({ ...portalForm, email: e.target.value })
                  }
                  placeholder="pic@perusahaan-masing-masing.co.id"
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
                <p className="mt-1 text-[11px] text-[var(--gray-500)]">
                  Setiap anak perusahaan bebas menggunakan domain atau alamat email perusahaannya sendiri.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--gray-700)]">
                    Peran Portal
                  </label>
                  <select
                    value={portalForm.role}
                    onChange={(e) =>
                      setPortalForm({
                        ...portalForm,
                        role: e.target.value as PortalRole,
                      })
                    }
                    className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                  >
                    {PORTAL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {PORTAL_ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--gray-700)]">
                    Status Akun
                  </label>
                  <select
                    value={portalForm.status}
                    onChange={(e) =>
                      setPortalForm({
                        ...portalForm,
                        status: e.target.value as UserStatus,
                      })
                    }
                    className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="diundang">Diundang</option>
                    <option value="nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="h-3.5 w-3.5 text-[var(--gray-500)]" />
                    {portalForm.id
                      ? "Reset Kata Sandi Portal (Opsional)"
                      : "Kata Sandi Portal (Opsional)"}
                  </span>
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={portalForm.password}
                  onChange={(e) =>
                    setPortalForm({ ...portalForm, password: e.target.value })
                  }
                  placeholder="Minimal 6 karakter…"
                  className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
                />
              </div>

              {/* Pengaturan Kontrol Induk - Anak */}
              <div className="space-y-2 rounded-[var(--radius-md)] border border-[#0B4A9E]/20 bg-[#F4F8FD] p-3 text-xs">
                {portalForm.parent_company_id ? (
                  <>
                    <label className="flex items-start gap-2 text-[var(--gray-800)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={portalForm.controlled_by_parent}
                        onChange={(e) =>
                          setPortalForm({
                            ...portalForm,
                            controlled_by_parent: e.target.checked,
                          })
                        }
                        className="mt-0.5"
                      />
                      <span>
                        <strong>Terkontrol oleh Perusahaan Induk</strong>
                        <span className="mt-0.5 block text-[11px] text-[var(--gray-600)]">
                          Perusahaan induk dapat memantau aktivitas, order, dan sertifikat anak perusahaan ini di Portal Customer.
                        </span>
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-[var(--gray-700)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={portalForm.link_company_to_parent}
                        onChange={(e) =>
                          setPortalForm({
                            ...portalForm,
                            link_company_to_parent: e.target.checked,
                          })
                        }
                      />
                      <span>
                        Sinkronkan relasi induk-anak pada master perusahaan
                      </span>
                    </label>
                  </>
                ) : (
                  <div>
                    <label className="block font-medium text-[var(--gray-800)]">
                      Lingkup Akses Perusahaan Induk di Portal
                    </label>
                    <select
                      value={portalForm.access_scope}
                      onChange={(e) =>
                        setPortalForm({
                          ...portalForm,
                          access_scope: e.target.value as PortalAccessScope,
                        })
                      }
                      className="mt-1.5 h-9 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-2.5 text-xs"
                    >
                      <option value="induk_dan_anak">
                        Perusahaan Induk + Pantau Seluruh Anak Perusahaan
                      </option>
                      <option value="perusahaan_saja">
                        Hanya Perusahaan Ini Saja
                      </option>
                    </select>
                  </div>
                )}
              </div>

              {!portalForm.id && portalForm.status !== "diundang" && (
                <label className="flex items-center gap-2 text-xs text-[var(--gray-700)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={portalForm.send_invitation}
                    onChange={(e) =>
                      setPortalForm({
                        ...portalForm,
                        send_invitation: e.target.checked,
                      })
                    }
                  />
                  <span>Sekaligus terbitkan token undangan aktivasi Portal</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setPortalModalOpen(false);
                    setLatestInviteToken(null);
                  }}
                >
                  {latestInviteToken ? "Tutup" : "Batal"}
                </Button>
                <Button type="submit" loading={busy}>
                  Simpan User Portal
                </Button>
              </div>
            </>
          )}
        </form>
      </Modal>

      {/* Modal Konfirmasi Hapus */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Konfirmasi Hapus Pengguna"
        size="sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--gray-700)]">
              Anda yakin ingin menghapus{" "}
              <strong className="text-[var(--gray-900)]">
                {deleteTarget.label}
              </strong>
              ? Akun yang dihapus tidak lagi dapat digunakan untuk masuk, namun riwayat audit tetap tersimpan.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={busy}
                onClick={confirmDelete}
              >
                Hapus Permanen
              </Button>
            </div>
          </div>
        )}
      </Modal>
      {/* Modal Setup / Reset Google Authenticator */}
      <MfaSetupModal
        target={mfaTarget}
        onClose={() => setMfaTarget(null)}
        onCompleted={async () => {
          await fetchUsers();
          await onMutated?.();
        }}
        onNotify={notify}
      />
    </div>
  );
}
