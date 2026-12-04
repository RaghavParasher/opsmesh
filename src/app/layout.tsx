import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpsMesh — Autonomous Multi-Agent Incident & PR Triage Control Plane",
  description:
    "Next-generation multi-agent SRE & remediation SaaS with BM25 Runbook RAG, structured tool calling, 429 fault tolerance, and HITL blast-radius governance."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-surface-0 font-sans text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
