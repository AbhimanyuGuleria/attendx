import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ClickBurst } from "@/components/cinematic/click-burst";
import { AuthProvider } from "@/lib/auth";

import "./globals.css";

export const metadata: Metadata = {
  title: "AttendX — GPS-verified attendance",
  description:
    "A geofenced, role-based attendance platform with layered anti-spoofing checks, built with FastAPI, PostGIS and Android.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="min-h-screen bg-[#06100d] font-sans text-slate-100 antialiased">
        <ClickBurst />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
