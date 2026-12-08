import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "CertTrack · BKI Komersil Pontianak",
  description:
    "Sistem Database Sertifikat, Reminder Terjadwal, dan Manajemen Perpanjangan BKI Komersil Cabang Pontianak",
  icons: {
    icon: "/bki-logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={inter.variable}>
      <body className="min-h-screen bg-[var(--bg-page)] text-[var(--text)] antialiased">
        {children}
      </body>
    </html>
  );
}
