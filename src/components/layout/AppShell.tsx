"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  Bell,
  Building2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileBadge2,
  Inbox,
  LayoutDashboard,
  LogOut,
  MailCheck,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { useAppData } from "@/components/AppProvider";
import { ROLE_LABELS, hasPermission } from "@/lib/rbac";
import { formatRelativeWib } from "@/lib/date-wib";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/perusahaan", label: "Perusahaan", Icon: Building2 },
  { href: "/sertifikat", label: "Sertifikat", Icon: FileBadge2 },
  { href: "/reminder", label: "Reminder", Icon: MailCheck },
  { href: "/follow-up", label: "Follow-up", Icon: ClipboardCheck },
  { href: "/order?tab=submissions", label: "Permintaan", Icon: Inbox },
  { href: "/order?tab=po", label: "PO Customer", Icon: ReceiptText },
  { href: "/order?tab=orders", label: "Order", Icon: ClipboardList },
  { href: "/laporan", label: "Laporan", Icon: BarChart3 },
  { href: "/pengaturan", label: "Pengaturan", Icon: Settings },
];

function SidebarNavLinks({
  pathname,
  collapsed,
  pendingSubmissionsCount,
  pendingPoCount,
  isDeveloper,
  onNavigate,
}: {
  pathname: string;
  collapsed: boolean;
  pendingSubmissionsCount: number;
  pendingPoCount: number;
  isDeveloper: boolean;
  onNavigate: () => void;
}) {
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab") || "submissions";

  const isNavActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/order?tab=submissions") {
      return pathname === "/order" && currentTab === "submissions";
    }
    if (href === "/order?tab=po") {
      return pathname === "/order" && currentTab === "po";
    }
    if (href === "/order?tab=orders") {
      return pathname === "/order" && currentTab === "orders";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <nav aria-label="Navigasi utama" className="space-y-0.5 px-2">
      {NAV_ITEMS.map(({ href, label, Icon }) => {
        const active = isNavActive(href);
        const badge =
          href === "/order?tab=submissions" && pendingSubmissionsCount > 0
            ? pendingSubmissionsCount
            : href === "/order?tab=po" && pendingPoCount > 0
            ? pendingPoCount
            : null;
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            title={collapsed ? label : undefined}
            className={`relative flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${
              active
                ? "bg-[var(--brand-navy-800)] text-white before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r before:bg-[var(--brand-blue-500)]"
                : "text-white/75 hover:bg-[var(--brand-navy-800)]/60 hover:text-white"
            }`}
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            {!collapsed && <span className="flex-1 truncate">{label}</span>}
            {!collapsed && badge !== null && (
              <span className="rounded-full bg-[var(--brand-blue-500)] px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                {badge}
              </span>
            )}
          </Link>
        );
      })}

      {isDeveloper && (
        <div className="mt-2 border-t border-white/10 pt-2">
          <Link
            href="/dev"
            onClick={onNavigate}
            title={collapsed ? "Dev Console (Akses Khusus)" : undefined}
            className={`relative flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${
              pathname === "/dev" || pathname.startsWith("/dev/")
                ? "bg-[#18A3C9]/20 text-[#38BDF8]"
                : "text-[#7DD3FC] hover:bg-white/10 hover:text-white"
            }`}
          >
            <Terminal className="h-4.5 w-4.5 shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1 truncate">Dev Console</span>
                <span className="rounded bg-[#18A3C9]/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#38BDF8]">
                  DEV
                </span>
              </>
            )}
          </Link>
        </div>
      )}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    data,
    loading,
    realtimeState,
    refresh,
    notifyToast,
    reconnectRealtime,
  } = useAppData();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const unreadCount = useMemo(
    () => (data?.notifications ?? []).filter((n) => !n.read_at).length,
    [data]
  );

  const pendingSubmissionsCount = useMemo(
    () =>
      (data?.submissions ?? []).filter((s) => s.status === "DIKIRIM").length,
    [data]
  );

  const pendingPoCount = useMemo(
    () =>
      (data?.orders ?? []).filter(
        (o) =>
          o.status !== "SELESAI" &&
          o.status !== "DIBATALKAN" &&
          (!o.po_status ||
            o.po_status === "MENUNGGU_PO" ||
            o.po_status === "PO_DIKIRIM")
      ).length,
    [data]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !data) return { companies: [], certificates: [] };
    const companies = data.companies
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.code ?? "").toLowerCase().includes(q)
      )
      .slice(0, 4);
    const certificates = data.certificates
      .filter(
        (c) =>
          c.certificate_number.toLowerCase().includes(q) ||
          (c.object_description ?? "").toLowerCase().includes(q)
      )
      .slice(0, 5);
    return { companies, certificates };
  }, [data, searchQuery]);

  async function markAllRead() {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "notifications_read" }),
    });
    await refresh();
  }

  async function handleDemoSwitch(staffId: string) {
    setUserMenuOpen(false);
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "demo_switch", staffId }),
    });
    if (res.ok) {
      notifyToast("info", "Peran pengguna aktif telah diganti.");
      await refresh();
    }
  }

  async function handleLogout() {
    await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    router.replace("/login");
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-page)]">
      {/* Header Navy 56px */}
      <header className="no-print sticky top-0 z-40 flex h-14 items-center justify-between gap-3 bg-[var(--brand-navy-900)] px-4 text-white shadow-[var(--shadow-sm)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Buka menu navigasi"
            className="rounded-md p-1.5 text-white/80 hover:bg-[var(--brand-navy-800)] hover:text-white lg:hidden cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <Logo brand="bki" variant="white" height={28} />
            <span className="hidden sm:inline-block h-4 w-px bg-white/25" />
            <span className="hidden sm:inline-block text-xs font-medium tracking-wide text-[#E3EEFB]">
              Komersil · Pontianak
            </span>
          </Link>
        </div>

        {/* Pencarian global */}
        <div className="relative hidden md:block w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/60" />
          <input
            type="search"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Cari perusahaan atau nomor sertifikat…"
            className="h-9 w-full rounded-[var(--radius-md)] border border-white/15 bg-white/10 pl-9 pr-3 text-sm text-white placeholder:text-white/60 focus:border-[var(--brand-blue-500)] focus:bg-white focus:text-[var(--gray-900)] focus:placeholder:text-[var(--gray-500)]"
          />
          {searchOpen &&
            searchQuery.trim().length > 0 &&
            (searchResults.companies.length > 0 ||
              searchResults.certificates.length > 0) && (
              <div className="absolute left-0 right-0 top-11 z-50 rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-white p-2 text-[var(--gray-900)] shadow-[var(--shadow-md)]">
                {searchResults.companies.length > 0 && (
                  <div className="mb-2">
                    <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--gray-500)]">
                      Perusahaan
                    </p>
                    {searchResults.companies.map((co) => (
                      <Link
                        key={co.id}
                        href={`/perusahaan/${co.id}`}
                        className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-[var(--brand-blue-50)]"
                      >
                        <span className="font-medium truncate">{co.name}</span>
                        <span className="text-xs text-[var(--gray-500)] shrink-0 ml-2">
                          {co.city || "-"}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
                {searchResults.certificates.length > 0 && (
                  <div>
                    <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--gray-500)]">
                      Sertifikat
                    </p>
                    {searchResults.certificates.map((cert) => {
                      const co = data?.companies.find(
                        (c) => c.id === cert.company_id
                      );
                      return (
                        <Link
                          key={cert.id}
                          href={`/sertifikat/${cert.id}`}
                          className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-[var(--brand-blue-50)]"
                        >
                          <span className="font-medium tabular-nums truncate">
                            {cert.certificate_number}
                          </span>
                          <span className="text-xs text-[var(--gray-500)] truncate ml-2 max-w-[160px]">
                            {co?.name}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
        </div>

        {/* Kanan: Live indicator, Bell, User */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Indikator Realtime sesuai desain.md 7.6 */}
          <div
            className="hidden sm:flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium"
            title="Status sinkronisasi realtime ke Portal Customer"
          >
            {realtimeState === "connected" && (
              <>
                <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                <span>Live</span>
              </>
            )}
            {realtimeState === "reconnecting" && (
              <>
                <span className="h-2 w-2 rounded-full bg-[#FBBF24] animate-pulse" />
                <span>Menyambung ulang…</span>
              </>
            )}
            {realtimeState === "offline" && (
              <button
                type="button"
                onClick={reconnectRealtime}
                className="flex items-center gap-1.5 text-white/90 hover:text-white cursor-pointer"
              >
                <span className="h-2 w-2 rounded-full bg-[#98A2B3]" />
                <span>Offline</span>
                <RefreshCw className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Lonceng Notifikasi */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(!notifOpen);
                setUserMenuOpen(false);
              }}
              aria-label="Notifikasi"
              className="relative flex h-9 w-9 items-center justify-center rounded-md text-white/85 hover:bg-[var(--brand-navy-800)] hover:text-white cursor-pointer"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B42318] px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-11 z-50 w-80 sm:w-96 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white text-[var(--gray-900)] shadow-[var(--shadow-md)]">
                <div className="flex items-center justify-between border-b border-[var(--gray-200)] px-4 py-3">
                  <span className="text-sm font-semibold">Notifikasi</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      Tandai semua dibaca
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[var(--gray-100)]">
                  {(data?.notifications ?? []).length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-[var(--gray-500)]">
                      Belum ada notifikasi baru.
                    </p>
                  ) : (
                    (data?.notifications ?? []).slice(0, 10).map((n) => (
                      <Link
                        key={n.id}
                        href={n.link || "/"}
                        onClick={() => setNotifOpen(false)}
                        className={`block px-4 py-3 hover:bg-[var(--brand-blue-50)] ${
                          !n.read_at ? "bg-[#F2F7FD]/60" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-[var(--gray-900)]">
                            {n.title}
                          </p>
                          {!n.read_at && (
                            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--brand-blue-700)]" />
                          )}
                        </div>
                        {n.body && (
                          <p className="mt-0.5 text-xs text-[var(--gray-700)] line-clamp-2">
                            {n.body}
                          </p>
                        )}
                        <p className="mt-1 text-[11px] text-[var(--gray-500)]">
                          {formatRelativeWib(n.created_at)}
                        </p>
                      </Link>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Menu Pengguna */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(!userMenuOpen);
                setNotifOpen(false);
              }}
              className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-[var(--brand-navy-800)] cursor-pointer"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--brand-blue-700)] text-xs font-semibold text-white">
                {data?.currentUser.full_name.slice(0, 2).toUpperCase() || "BK"}
              </div>
              <div className="hidden lg:block leading-tight">
                <p className="text-xs font-medium text-white max-w-[140px] truncate">
                  {data?.currentUser.full_name || "Memuat…"}
                </p>
                <p className="text-[11px] text-white/70">
                  {data ? ROLE_LABELS[data.currentUser.role] : ""}
                </p>
              </div>
              <ChevronDown className="h-4 w-4 text-white/70" />
            </button>

            {userMenuOpen && data && (
              <div className="absolute right-0 top-11 z-50 w-72 rounded-[var(--radius-lg)] border border-[var(--gray-200)] bg-white p-2 text-[var(--gray-900)] shadow-[var(--shadow-md)]">
                <div className="border-b border-[var(--gray-200)] px-3 py-2">
                  <p className="text-sm font-semibold">
                    {data.currentUser.full_name}
                  </p>
                  <p className="text-xs text-[var(--gray-500)]">
                    {data.currentUser.email}
                  </p>
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--brand-blue-50)] px-2 py-0.5 text-[11px] font-medium text-[var(--brand-blue-700)]">
                    <ShieldCheck className="h-3 w-3" />
                    {ROLE_LABELS[data.currentUser.role]}
                  </span>
                </div>

                <div className="py-1.5">
                  <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--gray-500)]">
                    Uji Peran RBAC (Demo)
                  </p>
                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                    {data.staff_profiles
                      .filter((s) => s.status === "aktif" && s.role !== "developer")
                      .map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => handleDemoSwitch(s.id)}
                          className={`flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-xs hover:bg-[var(--brand-blue-50)] cursor-pointer ${
                            s.id === data.currentUser.id
                              ? "bg-[var(--brand-blue-100)] font-semibold text-[var(--brand-blue-700)]"
                              : "text-[var(--gray-700)]"
                          }`}
                        >
                          <span className="truncate">{s.full_name}</span>
                          <span className="ml-2 shrink-0 text-[10px] text-[var(--gray-500)]">
                            {ROLE_LABELS[s.role]}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>

                {hasPermission(data.currentUser.role, "dev:console") && (
                  <div className="border-t border-[var(--gray-200)] py-1">
                    <Link
                      href="/dev"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex w-full items-center justify-between rounded-md px-3 py-2 text-xs font-semibold text-[#0B4A9E] hover:bg-[#E3EEFB]"
                    >
                      <span className="flex items-center gap-2">
                        <Terminal className="h-4 w-4" />
                        Developer Console (/dev)
                      </span>
                      <span className="rounded bg-[#0A2540] px-1.5 py-0.5 font-mono text-[10px] text-[#38BDF8]">
                        KHUSUS
                      </span>
                    </Link>
                  </div>
                )}

                <div className="border-t border-[var(--gray-200)] pt-1">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[var(--danger)] hover:bg-[#FDE8E7] cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Keluar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Body: Sidebar + Main */}
      <div className="flex flex-1 min-h-0">
        {/* Mobile drawer overlay */}
        {mobileOpen && (
          <div
            className="no-print fixed inset-0 z-40 bg-[#0A2540]/50 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}

        {/* Sidebar Navy */}
        <aside
          className={`no-print fixed inset-y-0 left-0 z-40 flex flex-col justify-between bg-[var(--brand-navy-900)] text-white transition-all duration-200 lg:static ${
            mobileOpen ? "translate-x-0 w-60 pt-14 lg:pt-0" : "-translate-x-full lg:translate-x-0"
          } ${collapsed ? "lg:w-16" : "lg:w-60"}`}
        >
          <div className="flex flex-col gap-1 py-3">
            {mobileOpen && (
              <div className="flex items-center justify-between px-4 pb-2 lg:hidden">
                <span className="text-xs font-semibold uppercase tracking-wider text-white/60">
                  Menu Internal
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="p-1 text-white/70 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <Suspense fallback={<div className="px-3 py-2 text-xs text-white/50">Memuat menu…</div>}>
              <SidebarNavLinks
                pathname={pathname}
                collapsed={collapsed}
                pendingSubmissionsCount={pendingSubmissionsCount}
                pendingPoCount={pendingPoCount}
                isDeveloper={Boolean(
                  data && hasPermission(data.currentUser.role, "dev:console")
                )}
                onNavigate={() => setMobileOpen(false)}
              />
            </Suspense>
          </div>

          {/* Collapse button desktop */}
          <div className="hidden lg:flex border-t border-white/10 p-2">
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              className="flex w-full items-center justify-center gap-2 rounded-md py-2 text-xs text-white/70 hover:bg-[var(--brand-navy-800)] hover:text-white cursor-pointer"
              title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4" />
                  <span>Ciutkan menu</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Konten utama */}
        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1280px]">
            {loading && !data ? (
              <div className="space-y-4">
                <div className="h-8 w-64 animate-pulse rounded bg-[var(--gray-200)]" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-28 animate-pulse rounded-[var(--radius-lg)] bg-[var(--gray-200)]"
                    />
                  ))}
                </div>
                <div className="h-80 animate-pulse rounded-[var(--radius-lg)] bg-[var(--gray-200)]" />
              </div>
            ) : (
              children
            )}
          </div>
        </main>
      </div>

      {/* Footer tipis sesuai desain.md 2.2 & 6.1 */}
      <footer className="no-print border-t border-white/10 bg-[var(--brand-navy-900)] px-6 py-3 text-white">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 text-xs text-white/75">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-white/60">Bagian dari</span>
            <Logo brand="idsurvey" variant="white" height={20} />
            <Logo brand="danantara" variant="white" height={20} />
          </div>
          <p className="text-white/70">
            © {new Date().getFullYear()} PT Biro Klasifikasi Indonesia (Persero) · Cabang Komersil Pontianak · Zona Waktu WIB (UTC+7)
          </p>
        </div>
      </footer>
    </div>
  );
}
