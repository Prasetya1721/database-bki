"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

export interface MfaModalTarget {
  targetType: "internal" | "portal";
  targetId: string;
  fullName: string;
  email: string;
  mfaEnabled: boolean;
  mfaEnrolledAt?: string | null;
}

interface MfaSetupModalProps {
  target: MfaModalTarget | null;
  onClose: () => void;
  onCompleted: () => Promise<void> | void;
  onNotify?: (type: "success" | "error" | "info", message: string) => void;
}

export function MfaSetupModal({
  target,
  onClose,
  onCompleted,
  onNotify,
}: MfaSetupModalProps) {
  const [loadingQr, setLoadingQr] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [setupData, setSetupData] = useState<{
    setupToken: string;
    secret: string;
    qrDataUrl: string;
    issuer: string;
    accountName: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const startSetup = useCallback(async (t: MfaModalTarget) => {
    setLoadingQr(true);
    setErrorMsg(null);
    setBackupCodes(null);
    setVerifyCode("");
    try {
      const res = await fetch("/api/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "begin_setup",
          targetType: t.targetType,
          targetId: t.targetId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal menyiapkan QR Google Authenticator.");
        setSetupData(null);
        return;
      }
      setSetupData({
        setupToken: json.setupToken,
        secret: json.secret,
        qrDataUrl: json.qrDataUrl,
        issuer: json.issuer,
        accountName: json.accountName,
      });
    } catch {
      setErrorMsg("Gagal menghubungi server (/api/mfa).");
    } finally {
      setLoadingQr(false);
    }
  }, []);

  useEffect(() => {
    if (!target) {
      setSetupData(null);
      setBackupCodes(null);
      setVerifyCode("");
      setErrorMsg(null);
      return;
    }
    if (!target.mfaEnrolledAt) {
      void startSetup(target);
    } else {
      setSetupData(null);
      setBackupCodes(null);
      setErrorMsg(null);
    }
  }, [target, startSetup]);

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!setupData || !target) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm_setup",
          setupToken: setupData.setupToken,
          code: verifyCode,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Kode verifikasi tidak cocok.");
        return;
      }
      setBackupCodes(json.backupCodes ?? []);
      setSetupData(null);
      onNotify?.(
        "success",
        `Google Authenticator berhasil dihubungkan untuk ${target.fullName}.`
      );
      await onCompleted();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(action: "reset" | "disable") {
    if (!target) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          targetType: target.targetType,
          targetId: target.targetId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal mereset MFA.");
        return;
      }
      onNotify?.(
        "success",
        action === "disable"
          ? `MFA & Google Authenticator dinonaktifkan untuk ${target.fullName}.`
          : `Google Authenticator untuk ${target.fullName} berhasil direset.`
      );
      await onCompleted();
      if (action === "reset") {
        await startSetup({ ...target, mfaEnrolledAt: null });
      } else {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      onNotify?.("error", "Gagal menyalin ke clipboard.");
    }
  }

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={`Google Authenticator · ${target?.fullName || ""}`}
      subtitle={target?.email || ""}
      size="md"
    >
      {target && (
        <div className="space-y-4">
          {errorMsg && (
            <div className="rounded-[var(--radius-md)] border border-[#B42318]/30 bg-[#FDE8E7] px-3 py-2.5 text-xs text-[#B42318]">
              {errorMsg}
            </div>
          )}

          {/* Hasil Backup Codes setelah aktivasi sukses */}
          {backupCodes ? (
            <div className="space-y-4">
              <div className="rounded-[var(--radius-md)] border border-[#0F7B3F]/30 bg-[#E7F6EC] p-4 text-xs text-[#0F7B3F] space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <CheckCircle2 className="h-4 w-4" />
                  Google Authenticator Aktif!
                </div>
                <p>
                  Simpan kode cadangan berikut di tempat aman. Setiap kode dapat dipakai satu kali untuk login apabila ponsel Anda hilang atau tidak dapat mengakses aplikasi Authenticator.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-[var(--gray-50)] p-3 font-mono text-xs font-semibold text-[var(--gray-900)]">
                {backupCodes.map((c) => (
                  <div
                    key={c}
                    className="rounded border border-[var(--gray-200)] bg-white px-2.5 py-1.5 text-center"
                  >
                    {c}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap justify-between gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => copyText("backup", backupCodes.join("\n"))}
                >
                  {copiedKey === "backup" ? (
                    <Check className="h-3.5 w-3.5 text-[#0F7B3F]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Salin Semua Kode Cadangan
                </Button>
                <Button type="button" onClick={onClose}>
                  Selesai
                </Button>
              </div>
            </div>
          ) : target.mfaEnrolledAt && !setupData ? (
            /* Sudah terhubung Google Authenticator */
            <div className="space-y-4">
              <div className="rounded-[var(--radius-md)] border border-[#0F7B3F]/25 bg-[#E7F6EC] p-4 text-xs text-[#0F7B3F] space-y-1">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <ShieldCheck className="h-4 w-4" />
                  Google Authenticator Sudah Terhubung
                </div>
                <p>
                  Akun ini dilindungi verifikasi TOTP 6 digit setiap kali login.
                </p>
              </div>

              <div className="flex flex-wrap justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={submitting}
                  onClick={() => handleReset("disable")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Nonaktifkan MFA
                </Button>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={submitting}
                    onClick={() => handleReset("reset")}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reset &amp; Scan Ulang QR
                  </Button>
                  <Button type="button" variant="secondary" onClick={onClose}>
                    Tutup
                  </Button>
                </div>
              </div>
            </div>
          ) : loadingQr ? (
            <div className="py-8 text-center text-xs text-[var(--gray-500)]">
              Membuat QR Code Google Authenticator…
            </div>
          ) : setupData ? (
            /* Form Scan QR & Verifikasi 6 Digit Pertama */
            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_1fr] items-center">
                <div className="flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-[var(--gray-200)] bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={setupData.qrDataUrl}
                    alt="QR Code Google Authenticator"
                    className="h-44 w-44"
                  />
                  <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[var(--gray-500)]">
                    <Smartphone className="h-3 w-3" />
                    Scan via Google Authenticator
                  </span>
                </div>

                <div className="space-y-3 text-xs text-[var(--gray-700)]">
                  <ol className="list-decimal pl-4 space-y-1.5">
                    <li>
                      Buka aplikasi <strong>Google Authenticator</strong> (atau Authy / Microsoft Authenticator) di ponsel.
                    </li>
                    <li>
                      Pilih tanda <strong>+</strong> →{" "}
                      <strong>Pindai kode QR</strong>, lalu arahkan kamera ke QR di samping.
                    </li>
                    <li>
                      Masukkan kode <strong>6 digit</strong> yang muncul pada aplikasi di bawah ini untuk mengaktifkan.
                    </li>
                  </ol>

                  <div className="rounded-[var(--radius-md)] bg-[var(--gray-50)] border border-[var(--gray-200)] p-2.5 space-y-1">
                    <p className="text-[11px] font-medium text-[var(--gray-500)]">
                      Atau masukkan kunci manual (Base32):
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <code className="font-mono text-[11px] font-semibold text-[var(--gray-900)] break-all">
                        {setupData.secret}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText("secret", setupData.secret)}
                        className="shrink-0 text-[var(--primary)] hover:underline cursor-pointer"
                        title="Salin kunci manual"
                      >
                        {copiedKey === "secret" ? (
                          <Check className="h-3.5 w-3.5 text-[#0F7B3F]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--gray-700)]">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="h-3.5 w-3.5 text-[var(--primary)]" />
                    Kode 6 Digit dari Google Authenticator{" "}
                    <span className="text-[var(--danger)]">*</span>
                  </span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={verifyCode}
                  onChange={(e) =>
                    setVerifyCode(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="000000"
                  className="mt-1 h-11 w-full rounded-[var(--radius-md)] border border-[var(--gray-300)] px-3 text-center font-mono text-lg tracking-[0.35em]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  loading={submitting}
                  disabled={verifyCode.length !== 6}
                >
                  Verifikasi &amp; Aktifkan Authenticator
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
