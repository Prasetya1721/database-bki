"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  GitBranch,
  Mail,
  Phone,
  Plus,
  ReceiptText,
  Send,
  UserPlus,
} from "lucide-react";
import { useAppData } from "@/components/AppProvider";
import { CertStatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  getChildCompanies,
  getCompanyScopeIds,
  getParentCompany,
} from "@/lib/company-hierarchy";
import { diffDays, formatDateId, todayWibStr } from "@/lib/date-wib";
import { hasPermission } from "@/lib/rbac";

export default function CompanyDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, refresh, notifyToast } = useAppData();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<
    "company_admin" | "company_staff" | "company_viewer"
  >("company_admin");
  const [inviting, setInviting] = useState(false);
  const [lastToken, setLastToken] = useState<string | null>(null);
  const [certScopeFilter, setCertScopeFilter] = useState<string>("all");

  const company = useMemo(
    () => data?.companies.find((c) => c.id === params.id),
    [data, params.id]
  );

  const parentCompany = useMemo(
    () =>
      company && data ? getParentCompany(data.companies, company) : null,
    [data, company]
  );

  const childCompanies = useMemo(
    () =>
      company && data ? getChildCompanies(data.companies, company.id) : [],
    [data, company]
  );

  const scopeIds = useMemo(
    () =>
      company && data
        ? getCompanyScopeIds(data.companies, company.id)
        : new Set<string>(),
    [data, company]
  );

  const ownCerts = useMemo(
    () =>
      (data?.certificates ?? []).filter((c) => c.company_id === params.id),
    [data, params.id]
  );

  const allScopeCerts = useMemo(
    () =>
      (data?.certificates ?? []).filter((c) => scopeIds.has(c.company_id)),
    [data, scopeIds]
  );

  const displayedCerts = useMemo(() => {
    if (certScopeFilter === "all") return allScopeCerts;
    if (certScopeFilter === "own") return ownCerts;
    return allScopeCerts.filter((c) => c.company_id === certScopeFilter);
  }, [allScopeCerts, ownCerts, certScopeFilter]);

  const portalUsers = useMemo(
    () =>
      (data?.portal_users ?? []).filter((u) => scopeIds.has(u.company_id)),
    [data, scopeIds]
  );

  const invitations = useMemo(
    () =>
      (data?.portal_invitations ?? []).filter((i) => scopeIds.has(i.company_id)),
    [data, scopeIds]
  );

  if (!data) return null;
  if (!company) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-8 text-center">
        <p className="text-sm text-[var(--gray-500)]">
          Perusahaan tidak ditemukan.
        </p>
        <Link href="/perusahaan" className="mt-3 inline-block text-sm text-[var(--primary)] underline">
          Kembali ke daftar perusahaan
        </Link>
      </div>
    );
  }

  const ao = data.staff_profiles.find(
    (s) => s.id === company.account_officer_id
  );
  const canManage = hasPermission(data.currentUser.role, "company:write");
  const canManageUsers = hasPermission(data.currentUser.role, "staff:write");
  const canCreateOrder =
    hasPermission(data.currentUser.role, "submission:review") ||
    hasPermission(data.currentUser.role, "order:write");
  const canWriteCert = hasPermission(
    data.currentUser.role,
    "certificate:write"
  );
  const today = todayWibStr();

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await fetch(`/api/companies/${company!.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "invite_portal",
          email: inviteEmail,
          full_name: inviteName,
          role: inviteRole,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyToast("error", json.error || "Gagal mengirim undangan.");
        return;
      }
      setLastToken(json.invitation.token_preview);
      notifyToast("success", `Undangan Portal dikirim ke ${inviteEmail}.`);
      setInviteEmail("");
      setInviteName("");
      await refresh();
    } finally {
      setInviting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/perusahaan"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--gray-500)] hover:text-[var(--gray-900)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Daftar Perusahaan
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-[var(--gray-900)]">
              {company.name}
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                company.status === "aktif"
                  ? "bg-[#E7F6EC] text-[#0F7B3F]"
                  : "bg-[#EEF0F3] text-[#475467]"
              }`}
            >
              {company.status === "aktif" ? "Aktif" : "Nonaktif"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--gray-500)]">
            {company.code || "—"} · {company.industry || "Bidang usaha belum diisi"}
          </p>
          {parentCompany && (
            <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#E3EEFB] px-2.5 py-0.5 text-xs font-medium text-[#0B4A9E]">
              <GitBranch className="h-3.5 w-3.5" />
              Sub-Perusahaan dari{" "}
              <Link
                href={`/perusahaan/${parentCompany.id}`}
                className="font-semibold underline"
              >
                {parentCompany.name}
              </Link>
            </p>
          )}
          {childCompanies.length > 0 && (
            <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#E3EEFB] px-2.5 py-0.5 text-xs font-medium text-[#0B4A9E]">
              <GitBranch className="h-3.5 w-3.5" />
              Perusahaan Induk · Membawahi {childCompanies.length} Sub-Perusahaan
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canManage && !parentCompany && (
            <Link href={`/perusahaan?parentId=${company.id}`}>
              <Button variant="secondary">
                <GitBranch className="h-4 w-4" />
                + Sub-Perusahaan
              </Button>
            </Link>
          )}
          {canManage && (
            <Button
              variant="secondary"
              onClick={() => {
                setInviteEmail(company.pic_email || "");
                setInviteName(company.pic_name || "");
                setLastToken(null);
                setInviteOpen(true);
              }}
            >
              <UserPlus className="h-4 w-4" />
              Undang ke Portal
            </Button>
          )}
          {canCreateOrder && (
            <Link href={`/order?tab=submissions&new=1&companyId=${company.id}`}>
              <Button variant="secondary">
                <ReceiptText className="h-4 w-4" />
                + Permintaan
              </Button>
            </Link>
          )}
          {canWriteCert && (
            <Link href={`/sertifikat/baru?companyId=${company.id}`}>
              <Button>
                <Plus className="h-4 w-4" />
                Tambah Sertifikat
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Info grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--gray-900)]">
            <Building2 className="h-4 w-4 text-[var(--brand-blue-700)]" />
            Profil Perusahaan
          </div>
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-[var(--gray-500)]">NPWP</dt>
              <dd className="font-medium text-[var(--gray-900)] tabular-nums">
                {company.npwp || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--gray-500)]">Alamat</dt>
              <dd className="font-medium text-[var(--gray-900)]">
                {company.address || "—"}, {company.city || ""}{" "}
                {company.province || ""}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--gray-500)]">Account Officer BKI</dt>
              <dd className="font-medium text-[var(--gray-900)]">
                {ao ? `${ao.full_name} (${ao.phone || ao.email})` : "Belum ditentukan"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-3">
          <h2 className="text-sm font-semibold text-[var(--gray-900)]">
            PIC & Penerima Reminder
          </h2>
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-[var(--gray-500)]">PIC Utama</dt>
              <dd className="font-medium text-[var(--gray-900)]">
                {company.pic_name || "—"} ({company.pic_title || "-"})
              </dd>
              <dd className="mt-1 flex items-center gap-1.5 text-[var(--gray-700)]">
                <Mail className="h-3.5 w-3.5" />
                {company.pic_email || "Email belum diisi"}
              </dd>
              <dd className="mt-0.5 flex items-center gap-1.5 text-[var(--gray-700)] tabular-nums">
                <Phone className="h-3.5 w-3.5" />
                {company.pic_whatsapp || "WhatsApp belum diisi"}
              </dd>
            </div>
            <div className="border-t border-[var(--gray-100)] pt-2">
              <dt className="text-[var(--gray-500)]">PIC Cadangan</dt>
              <dd className="font-medium text-[var(--gray-900)]">
                {company.backup_pic_name || "—"}
              </dd>
              <dd className="text-[var(--gray-700)]">
                {company.backup_pic_email || "-"} ·{" "}
                {company.backup_pic_whatsapp || "-"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-5 shadow-[var(--shadow-sm)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--gray-900)]">
              Akun Portal Customer ({portalUsers.length})
            </h2>
            {canManageUsers && (
              <Link
                href={`/pengaturan?tab=portal_users&createPortal=batch&parentId=${
                  parentCompany ? parentCompany.id : company.id
                }`}
                className="text-[11px] font-semibold text-[var(--primary)] hover:underline"
              >
                Buat Akun Induk &amp; Anak →
              </Link>
            )}
          </div>
          {portalUsers.length === 0 ? (
            <p className="text-xs text-[var(--gray-500)]">
              Belum ada akun portal terdaftar. Klik tombol{" "}
              <strong>Undang ke Portal</strong> atau atur akun lengkap di menu{" "}
              <strong>Pengaturan</strong>.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {portalUsers.map((pu) => {
                const puCo = data.companies.find((c) => c.id === pu.company_id);
                const isSubUser = pu.company_id !== company.id;
                return (
                  <li
                    key={pu.id}
                    className="flex items-center justify-between rounded-md bg-[var(--gray-50)] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--gray-900)] truncate">
                        {pu.full_name}
                        {isSubUser && puCo && (
                          <span className="ml-1.5 rounded bg-[#E3EEFB] px-1.5 py-0.5 text-[10px] text-[#0B4A9E]">
                            Anak: {puCo.name}
                          </span>
                        )}
                      </p>
                      <p className="text-[var(--gray-500)] truncate">{pu.email}</p>
                    </div>
                    <span
                      className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        pu.status === "aktif"
                          ? "bg-[#E7F6EC] text-[#0F7B3F]"
                          : pu.status === "diundang"
                          ? "bg-[#FFF4DB] text-[#9A5B00]"
                          : "bg-[#EEF0F3] text-[#475467]"
                      }`}
                    >
                      {pu.status === "aktif"
                        ? "Aktif"
                        : pu.status === "diundang"
                        ? "Diundang"
                        : "Nonaktif"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {invitations.length > 0 && (
            <p className="text-[11px] text-[var(--gray-500)]">
              {invitations.length} undangan telah diterbitkan.
            </p>
          )}
        </div>
      </div>

      {/* Daftar Sub-Perusahaan (khusus Perusahaan Induk) */}
      {(childCompanies.length > 0 || !parentCompany) && (
        <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gray-200)] px-5 py-4">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#0B4A9E]" />
              <h2 className="text-base font-semibold text-[var(--gray-900)]">
                Sub / Anak Perusahaan ({childCompanies.length})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canManageUsers && !parentCompany && (
                <Link
                  href={`/pengaturan?tab=portal_users&createPortal=batch&parentId=${company.id}`}
                >
                  <Button size="sm" variant="secondary">
                    <UserPlus className="h-3.5 w-3.5" />
                    Buat Akun Portal Induk &amp; Anak
                  </Button>
                </Link>
              )}
              {canManage && !parentCompany && (
                <Link href={`/perusahaan?parentId=${company.id}`}>
                  <Button size="sm" variant="secondary">
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Sub-Perusahaan
                  </Button>
                </Link>
              )}
            </div>
          </div>
          {childCompanies.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[var(--gray-500)]">
              Belum ada sub-perusahaan di bawah {company.name}. Klik{" "}
              <strong>Tambah Sub-Perusahaan</strong> untuk menambahkan anak
              perusahaan yang memiliki sertifikat masing-masing namun tetap
              terpantau dari perusahaan induk ini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
                  <tr>
                    <th className="px-4 py-2.5">Nama Sub-Perusahaan</th>
                    <th className="px-4 py-2.5">Kota</th>
                    <th className="px-4 py-2.5">PIC</th>
                    <th className="px-4 py-2.5 text-right">Sertifikat</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gray-200)]">
                  {childCompanies.map((sub) => {
                    const subCertCount = data.certificates.filter(
                      (c) =>
                        c.company_id === sub.id &&
                        c.status !== "DIPERPANJANG" &&
                        c.status !== "DICABUT"
                    ).length;
                    return (
                      <tr
                        key={sub.id}
                        className="hover:bg-[var(--brand-blue-50)]"
                      >
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/perusahaan/${sub.id}`}
                            className="font-semibold text-[var(--primary)] hover:underline"
                          >
                            {sub.name}
                          </Link>
                          <p className="text-xs text-[var(--gray-500)]">
                            {sub.code || "—"}
                          </p>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-[var(--gray-700)]">
                          {sub.city || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-[var(--gray-700)]">
                          {sub.pic_name || "—"}{" "}
                          {sub.pic_email ? `· ${sub.pic_email}` : ""}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs font-semibold tabular-nums">
                          {subCertCount}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              sub.status === "aktif"
                                ? "bg-[#E7F6EC] text-[#0F7B3F]"
                                : "bg-[#EEF0F3] text-[#475467]"
                            }`}
                          >
                            {sub.status === "aktif" ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap text-xs">
                          <Link
                            href={`/perusahaan/${sub.id}`}
                            className="font-medium text-[var(--primary)] hover:underline"
                          >
                            Detail
                          </Link>
                          {canWriteCert && (
                            <Link
                              href={`/sertifikat/baru?companyId=${sub.id}`}
                              className="font-medium text-[var(--gray-700)] hover:text-[var(--primary)] hover:underline"
                            >
                              + Sertifikat
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Daftar sertifikat milik perusahaan (dan sub-perusahaan jika induk) */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white shadow-[var(--shadow-sm)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gray-200)] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--gray-900)]">
              {childCompanies.length > 0
                ? `Seluruh Sertifikat (Induk & Sub-Perusahaan) (${displayedCerts.length})`
                : `Sertifikat Perusahaan (${displayedCerts.length})`}
            </h2>
            {childCompanies.length > 0 && (
              <p className="text-xs text-[var(--gray-500)]">
                {ownCerts.length} milik induk ·{" "}
                {allScopeCerts.length - ownCerts.length} milik sub-perusahaan
              </p>
            )}
          </div>
          {childCompanies.length > 0 && (
            <select
              value={certScopeFilter}
              onChange={(e) => setCertScopeFilter(e.target.value)}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-xs font-medium"
            >
              <option value="all">
                Semua ({allScopeCerts.length} — Induk + Sub)
              </option>
              <option value="own">
                Milik Induk Saja ({ownCerts.length})
              </option>
              {childCompanies.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  Sub: {sub.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[var(--gray-50)] border-b border-[var(--gray-200)] text-xs font-semibold uppercase text-[var(--gray-500)]">
              <tr>
                <th className="px-4 py-3">Nomor Sertifikat</th>
                {childCompanies.length > 0 && (
                  <th className="px-4 py-3">Pemilik (Induk / Sub)</th>
                )}
                <th className="px-4 py-3">Jenis Sertifikasi</th>
                <th className="px-4 py-3">Objek / Lokasi</th>
                <th className="px-4 py-3">Berlaku s.d.</th>
                <th className="px-4 py-3 text-right">Sisa Hari</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gray-200)] text-sm">
              {displayedCerts.length === 0 ? (
                <tr>
                  <td
                    colSpan={childCompanies.length > 0 ? 7 : 6}
                    className="px-4 py-10 text-center text-xs text-[var(--gray-500)]"
                  >
                    Belum ada sertifikat tercatat.
                  </td>
                </tr>
              ) : (
                displayedCerts.map((cert) => {
                  const ownerCo = data.companies.find(
                    (x) => x.id === cert.company_id
                  );
                  const cType = data.certificate_types.find(
                    (t) => t.id === cert.certificate_type_id
                  );
                  const days = diffDays(cert.valid_until, today);
                  const isOwn = cert.company_id === company.id;
                  return (
                    <tr
                      key={cert.id}
                      className="hover:bg-[var(--brand-blue-50)]"
                    >
                      <td className="px-4 py-3 font-semibold tabular-nums">
                        <Link
                          href={`/sertifikat/${cert.id}`}
                          className="text-[var(--primary)] hover:underline"
                        >
                          {cert.certificate_number}
                        </Link>
                      </td>
                      {childCompanies.length > 0 && (
                        <td className="px-4 py-3 text-xs">
                          <Link
                            href={`/perusahaan/${cert.company_id}`}
                            className="font-medium text-[var(--gray-900)] hover:text-[var(--primary)] hover:underline"
                          >
                            {ownerCo?.name || "—"}
                          </Link>
                          <span
                            className={`ml-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              isOwn
                                ? "bg-[#E3EEFB] text-[#0B4A9E]"
                                : "bg-[var(--gray-100)] text-[var(--gray-700)]"
                            }`}
                          >
                            {isOwn ? "Induk" : "Sub"}
                          </span>
                        </td>
                      )}
                      <td className="px-4 py-3 text-xs">{cType?.name}</td>
                      <td className="px-4 py-3 text-xs text-[var(--gray-700)] max-w-xs truncate">
                        {cert.object_description || cert.location || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {formatDateId(cert.valid_until)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-semibold tabular-nums">
                        {cert.status === "DIPERPANJANG" || cert.status === "DICABUT"
                          ? "—"
                          : days < 0
                          ? `-${Math.abs(days)} hr`
                          : `${days} hr`}
                      </td>
                      <td className="px-4 py-3">
                        <CertStatusBadge status={cert.status} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Undang ke Portal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Undang Pengguna ke Portal Customer"
        subtitle={`Kirim tautan undangan aktivasi akun portal untuk ${company.name}.`}
        size="sm"
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Nama Lengkap
            </label>
            <input
              type="text"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Email Undangan <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--gray-700)]">
              Peran Portal
            </label>
            <select
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(
                  e.target.value as
                    | "company_admin"
                    | "company_staff"
                    | "company_viewer"
                )
              }
              className="mt-1 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] bg-white px-3 text-sm"
            >
              <option value="company_admin">Admin Perusahaan</option>
              <option value="company_staff">Staf Perusahaan</option>
              <option value="company_viewer">Viewer Perusahaan</option>
            </select>
          </div>

          {lastToken && (
            <div className="rounded-[var(--radius-md)] border border-[#0F7B3F]/30 bg-[#E7F6EC] p-3 text-xs text-[#0F7B3F]">
              Undangan berhasil dibuat! Kode referensi undangan:{" "}
              <strong className="font-mono">{lastToken}</strong> (berlaku 7 hari).
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setInviteOpen(false)}
            >
              Tutup
            </Button>
            <Button type="submit" loading={inviting} loadingText="Mengirim…">
              <Send className="h-4 w-4" />
              Kirim Undangan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
