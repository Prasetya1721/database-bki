"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

const DEMO_ACCOUNTS = [
  {
    email: "hendra.wijaya@bki-komersil.id",
    name: "Hendra Wijaya",
    role: "Super Admin (MFA)",
  },
  {
    email: "siti.rahma@bki-komersil.id",
    name: "Siti Rahmawati",
    role: "Admin Data (MFA)",
  },
  {
    email: "bagus.ao@bki-komersil.id",
    name: "Bagus Prasetyo",
    role: "Staf Marketing / AO",
  },
  {
    email: "bambang.surveyor@bki-komersil.id",
    name: "Ir. Bambang Sutrisno",
    role: "Surveyor / Inspektur",
  },
  {
    email: "darmawan.kacab@bki-komersil.id",
    name: "Darmawan Putra",
    role: "Manajemen (Viewer)",
  },
];

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateSecurityCode(): string {
  let out = "";
  for (let i = 0; i < 5; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("hendra.wijaya@bki-komersil.id");
  const [password, setPassword] = useState("bki12345");
  const [showPass, setShowPass] = useState(false);

  const [securityCode, setSecurityCode] = useState("GP9BD");
  const [securityInput, setSecurityInput] = useState("");
  const [showDemoList, setShowDemoList] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mfaState, setMfaState] = useState<{
    staffId: string;
    fullName: string;
    mfaMode: "totp" | "demo_6digit";
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("123456");

  const [infoModal, setInfoModal] = useState<{
    title: string;
    body: string;
  } | null>(null);

  const refreshCode = useCallback(() => {
    setSecurityCode(generateSecurityCode());
    setSecurityInput("");
  }, []);

  useEffect(() => {
    setSecurityCode(generateSecurityCode());
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (
      securityInput.trim().toUpperCase() !== securityCode.toUpperCase()
    ) {
      setError("Kode keamanan (5 karakter) tidak sesuai. Silakan periksa kembali.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Email atau password tidak sesuai.");
        refreshCode();
        return;
      }
      if (json.mfaRequired) {
        const mode = json.mfaMode === "totp" ? "totp" : "demo_6digit";
        setMfaState({
          staffId: json.staffId,
          fullName: json.fullName,
          mfaMode: mode,
        });
        setMfaCode(mode === "totp" ? "" : "123456");
        return;
      }
      router.replace("/");
    } catch {
      setError("Terjadi kendala koneksi. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaState) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_mfa",
          staffId: mfaState.staffId,
          code: mfaCode,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Kode MFA tidak valid.");
        return;
      }
      router.replace("/");
    } catch {
      setError("Gagal memverifikasi MFA.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-white flex items-center justify-center px-4 py-10 sm:px-8">
      {/* Dekorasi cahaya lembut sudut kiri atas & kanan bawah seperti acuan desain */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-40 -top-40 h-[440px] w-[440px] rounded-full bg-[#DCE8FA] opacity-65 blur-[90px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -right-40 h-[440px] w-[440px] rounded-full bg-[#DCE8FA] opacity-65 blur-[90px]"
      />

      <div className="relative z-10 mx-auto grid w-full max-w-[1040px] grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Kolom Kiri: Identitas Merek & Nama Sistem */}
        <div className="lg:col-span-6 space-y-5 text-center lg:text-left">
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4">
            <Logo brand="bki" variant="color" height={40} />
            <span className="h-7 w-px bg-[var(--gray-300)]" />
            <Logo brand="idsurvey" variant="color" height={30} />
            <span className="h-7 w-px bg-[var(--gray-300)]" />
            <Logo brand="danantara" variant="color" height={30} />
          </div>

          <div className="space-y-2 pt-1">
            <h1 className="text-[28px] sm:text-[34px] leading-[1.2] font-bold tracking-tight text-[var(--gray-900)]">
              CertTrack · Database Sertifikat
            </h1>
            <p className="text-base sm:text-lg font-semibold text-[#173A82]">
              BKI Komersil Cabang Pontianak
            </p>
            <p className="mx-auto lg:mx-0 max-w-md text-sm leading-6 text-[var(--gray-500)]">
              Aplikasi Manajemen Sertifikat Jasa Komersil, Reminder Jatuh Tempo
              Otomatis, Follow-up Perpanjangan &amp; Sinkronisasi Portal Customer
              Terintegrasi.
            </p>
          </div>
        </div>

        {/* Kolom Kanan: Kartu Form Login */}
        <div className="lg:col-span-6">
          <div className="mx-auto w-full max-w-[440px] rounded-[16px] border border-[var(--gray-200)] bg-white p-6 sm:p-8 shadow-[0_12px_36px_rgba(10,37,64,0.08)]">
            {!mfaState ? (
              <>
                <div className="flex flex-col items-center text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE8FA] bg-[#F2F7FD] text-[#173A82]">
                    <Lock className="h-5 w-5" />
                  </div>
                  <h2 className="mt-3.5 text-xl font-bold text-[var(--gray-900)]">
                    Login ke Akun Anda
                  </h2>
                  <p className="mt-1 text-xs text-[var(--gray-500)]">
                    Gunakan email BKI Komersil dan password Anda
                  </p>
                </div>

                <form onSubmit={handleLogin} className="mt-6 space-y-4">
                  {/* Email */}
                  <div>
                    <label
                      htmlFor="email"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[var(--gray-700)]"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[#173A82]" />
                      <span>
                        Email BKI Komersil{" "}
                        <span className="text-[var(--danger)]">*</span>
                      </span>
                    </label>
                    <input
                      id="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@bki-komersil.id…"
                      className="mt-1.5 h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[#F9FAFB] px-3 text-base sm:text-sm text-[var(--gray-900)] focus:bg-white"
                    />
                  </div>

                  {/* Password */}
                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="password"
                        className="flex items-center gap-1.5 text-xs font-semibold text-[var(--gray-700)]"
                      >
                        <Lock className="h-3.5 w-3.5 text-[#173A82]" />
                        <span>
                          Password Akun{" "}
                          <span className="text-[var(--danger)]">*</span>
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setInfoModal({
                            title: "Reset Kata Sandi Staf Internal",
                            body: "Hubungi Super Admin Cabang Pontianak atau kirim permintaan ke cs@bki.co.id untuk reset akses akun CertTrack Internal Anda.",
                          })
                        }
                        className="text-xs font-medium text-[#173A82] hover:underline cursor-pointer"
                      >
                        Lupa Password?
                      </button>
                    </div>
                    <div className="relative mt-1.5">
                      <input
                        id="password"
                        type={showPass ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password akun Anda…"
                        className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[#F9FAFB] pl-3 pr-10 text-base sm:text-sm text-[var(--gray-900)] focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        aria-label="Tampilkan atau sembunyikan kata sandi"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--gray-500)] hover:text-[var(--gray-900)] cursor-pointer"
                      >
                        {showPass ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Kode Keamanan (Anti-Bot) */}
                  <div>
                    <label
                      htmlFor="security-code"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[var(--gray-700)]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#173A82]" />
                      <span>
                        Kode Keamanan (Anti-Bot){" "}
                        <span className="text-[var(--danger)]">*</span>
                      </span>
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      {/* Visual SVG kode keamanan lokal */}
                      <div className="relative flex h-10 w-[132px] shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-md)] border border-[#CBD5E1] bg-gradient-to-br from-[#EEF4FC] via-[#DCE9FA] to-[#E6F2FA] select-none">
                        <svg
                          aria-hidden="true"
                          className="absolute inset-0 h-full w-full opacity-45"
                          viewBox="0 0 132 40"
                        >
                          <path
                            d="M4 28 Q 36 8 68 24 T 128 14"
                            fill="none"
                            stroke="#60A5FA"
                            strokeWidth="1.4"
                          />
                          <path
                            d="M8 12 Q 44 34 86 14 T 126 30"
                            fill="none"
                            stroke="#93C5FD"
                            strokeWidth="1.2"
                          />
                        </svg>
                        <span className="relative z-10 font-mono text-base font-bold tracking-[0.22em] text-[#173A82]">
                          {securityCode}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={refreshCode}
                        aria-label="Muat ulang kode keamanan"
                        title="Muat ulang kode"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-white text-[var(--gray-600)] hover:bg-[var(--gray-50)] hover:text-[var(--gray-900)] cursor-pointer"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>

                      <input
                        id="security-code"
                        type="text"
                        required
                        maxLength={5}
                        value={securityInput}
                        onChange={(e) =>
                          setSecurityInput(e.target.value.toUpperCase())
                        }
                        placeholder="KETIK 5 KODE"
                        className="h-10 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[#F9FAFB] px-2.5 text-center font-mono text-xs font-semibold uppercase tracking-wider text-[var(--gray-900)] placeholder:text-[var(--gray-400)] focus:bg-white"
                      />
                    </div>
                  </div>

                  {error && (
                    <p className="rounded-[var(--radius-md)] border border-[#B42318]/25 bg-[#FDE8E7] px-3 py-2 text-xs font-medium text-[#B42318]">
                      {error}
                    </p>
                  )}

                  <Button
                    type="submit"
                    loading={loading}
                    loadingText="Memeriksa…"
                    className="w-full h-11 !bg-[#1A3B88] hover:!bg-[#132C68] text-sm font-semibold"
                  >
                    <span>Masuk ke Sistem</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </form>

                {/* Pilihan Akun Uji Cepat (terlipat rapi agar tampilan tetap bersih) */}
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => setShowDemoList(!showDemoList)}
                    className="flex w-full items-center justify-between rounded-[var(--radius-md)] border border-dashed border-[var(--gray-300)] bg-[var(--gray-50)] px-3 py-1.5 text-[11px] font-medium text-[var(--gray-600)] hover:text-[var(--gray-900)] cursor-pointer"
                  >
                    <span>Pilih Akun Uji Cepat RBAC (Demo)</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        showDemoList ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {showDemoList && (
                    <div className="mt-2 space-y-1 rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-2">
                      {DEMO_ACCOUNTS.map((acc) => (
                        <button
                          key={acc.email}
                          type="button"
                          onClick={() => {
                            setEmail(acc.email);
                            setPassword("bki12345");
                            setSecurityInput(securityCode);
                            setError(null);
                          }}
                          className="flex w-full items-center justify-between rounded px-2.5 py-1 text-left text-[11px] bg-white border border-[var(--gray-200)] hover:border-[#173A82] cursor-pointer"
                        >
                          <span className="font-medium text-[var(--gray-900)]">
                            {acc.name}
                          </span>
                          <span className="text-[var(--gray-500)]">
                            {acc.role}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Akses terpisah khusus Developer (tidak digabung dengan demo biasa) */}
                <div className="mt-4 border-t border-[var(--gray-200)] pt-3 text-center">
                  <Link
                    href="/dev"
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0B4A9E] hover:underline"
                  >
                    <Terminal className="h-3.5 w-3.5" />
                    <span>Portal Akses Khusus Developer (/dev) →</span>
                  </Link>
                </div>
              </>
            ) : (
              <form onSubmit={handleVerifyMfa} className="space-y-4">
                <div className="flex flex-col items-center text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE8FA] bg-[#F2F7FD] text-[#173A82]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <h2 className="mt-3 text-lg font-bold text-[var(--gray-900)]">
                    Verifikasi Dua Langkah (MFA)
                  </h2>
                  {mfaState.mfaMode === "totp" ? (
                    <p className="mt-1 text-xs text-[var(--gray-500)]">
                      Akun <strong>{mfaState.fullName}</strong> terhubung ke{" "}
                      <strong>Google Authenticator</strong>. Masukkan 6 digit kode OTP dari aplikasi (atau kode cadangan 8 karakter).
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-[var(--gray-500)]">
                      Peran <strong>{mfaState.fullName}</strong> mewajibkan MFA
                      6 digit (mode demo: <code className="font-mono">123456</code> · hubungkan Google Authenticator di menu Pengaturan).
                    </p>
                  )}
                </div>

                <input
                  id="mfa"
                  type="text"
                  autoFocus
                  maxLength={9}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder={mfaState.mfaMode === "totp" ? "000000" : "123456"}
                  className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-center font-mono text-lg tracking-[0.35em]"
                />

                {error && (
                  <p className="rounded-[var(--radius-md)] border border-[#B42318]/25 bg-[#FDE8E7] px-3 py-2 text-xs font-medium text-[#B42318]">
                    {error}
                  </p>
                )}

                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setMfaState(null)}
                  >
                    Kembali
                  </Button>
                  <Button
                    type="submit"
                    loading={loading}
                    loadingText="Memverifikasi…"
                    className="flex-1 !bg-[#1A3B88] hover:!bg-[#132C68]"
                  >
                    Verifikasi &amp; Masuk
                  </Button>
                </div>
              </form>
            )}

            {/* Footer Kartu sesuai acuan layout & aturan BKI Komersil */}
            <div className="mt-6 border-t border-[var(--gray-200)] pt-4 text-center text-[11px] leading-relaxed text-[var(--gray-500)]">
              <p>
                © {new Date().getFullYear()} PT Biro Klasifikasi Indonesia
                (Persero) · Cabang Komersil Pontianak. All rights reserved.
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-medium text-[var(--gray-700)]">
                <button
                  type="button"
                  onClick={() =>
                    setInfoModal({
                      title: "Tentang CertTrack · BKI Komersil",
                      body: "CertTrack Internal adalah sistem terpusat BKI Komersil Cabang Pontianak untuk pencatatan sertifikat jasa komersil (K3, Penangkal Petir, Bejana Tekan, Kelistrikan, PAA), mesin pengingat otomatis, dan integrasi Portal Customer.",
                    })
                  }
                  className="hover:text-[#173A82] hover:underline cursor-pointer"
                >
                  Tentang Kami
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() =>
                    setInfoModal({
                      title: "Kontak & Bantuan",
                      body: "Cabang Komersil Pontianak · Telepon: +62 561 734567 · Email dukungan: cs@bki.co.id (Senin–Jumat, 07.00–17.00 WIB).",
                    })
                  }
                  className="hover:text-[#173A82] hover:underline cursor-pointer"
                >
                  Kontak &amp; Bantuan
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() =>
                    setInfoModal({
                      title: "Kebijakan Privasi & Keamanan Data",
                      body: "Seluruh data perusahaan dan kontak PIC dikelola sesuai UU Perlindungan Data Pribadi (UU PDP) khusus untuk keperluan layanan sertifikasi komersil dan pengingat jatuh tempo.",
                    })
                  }
                  className="hover:text-[#173A82] hover:underline cursor-pointer"
                >
                  Kebijakan Privasi
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3 w-3 text-[#B42318]" />
                  <span>Telp Cabang:</span>
                  <strong className="text-[var(--gray-900)] tabular-nums">
                    +62 561 734567
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3 w-3 text-[#173A82]" />
                  <span>Email:</span>
                  <strong className="text-[var(--gray-900)]">
                    cs@bki.co.id
                  </strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal informasi footer */}
      <Modal
        open={Boolean(infoModal)}
        onClose={() => setInfoModal(null)}
        title={infoModal?.title || ""}
        size="sm"
      >
        <p className="text-sm leading-6 text-[var(--gray-700)]">
          {infoModal?.body}
        </p>
        <div className="mt-4 flex justify-end">
          <Button size="sm" onClick={() => setInfoModal(null)}>
            Tutup
          </Button>
        </div>
      </Modal>
    </div>
  );
}
