'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { ShieldCheck, Globe2, FileText, MailCheck, Briefcase, Moon, Sun } from 'lucide-react';
import { GoogleSignInButton, PWAInstallButton } from './PWAComponents';

interface AuthLandingProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function AuthLanding({
  onSignIn,
  loading,
  error,
  theme,
  onToggleTheme,
}: AuthLandingProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B1220]/90 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            JOBORA AI
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#platforms" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Cross-Platform
            </a>
            <a href="#security" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Privacy &amp; Security
            </a>
            <a href="#plans" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Plans
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Hero */}
      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-3">
              ZendaForge Technologies Limited · Autonomous Career Agent
            </p>
            <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12] [text-wrap:balance]">
              Your Career. On Autopilot.
            </h1>
            <p className="mt-5 text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Upload your master CV once. JOBORA AI verifies your career knowledge profile, discovers global and visa-sponsored roles from live recruitment APIs, tailors ATS-compatible CVs and cover letters, monitors recruitment emails, and prepares you for every interview.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <GoogleSignInButton
                onClick={onSignIn}
                disabled={loading}
                label={loading ? 'Connecting workspace...' : 'Sign in with Google'}
              />
            </div>

            {error && (
              <div className="mt-4 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 max-w-md">
                {error}
              </div>
            )}

            <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-6 max-w-lg">
              <div>
                <div className="font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">6+ Sources</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Live job feeds &amp; ATS</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">8 Templates</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">PDF &amp; DOCX CV Studio</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">3 Modes</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Manual, Assisted, Autopilot</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[360px] lg:min-h-[480px]">
            {!imgFailed ? (
              <Image
                src="/images/jobora-showcase.jpg"
                alt="JOBORA AI Executive Career Command Workspace"
                fill
                priority
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-[#0F172A] to-blue-950 p-8 text-center">
                <Briefcase className="w-12 h-12 text-blue-400 mb-3" />
                <p className="font-display text-lg font-semibold text-white">JOBORA AI Command Center</p>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex items-end p-6">
              <div className="text-white">
                <p className="text-xs font-medium text-blue-300">Cross-Device Synchronized Workspace</p>
                <p className="text-sm text-slate-200 mt-1">
                  Web · Installable PWA · Android &amp; iOS (Capacitor) · Windows &amp; macOS (Tauri)
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Core Capabilities */}
        <section id="capabilities" className="mt-16 pt-12 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-3" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Verified Knowledge &amp; CV Studio
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Extracts your Master CV with OCR, enforces zero-fabrication integrity, and exports ATS-ready PDF and DOCX resumes.
            </p>
          </div>
          <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <Globe2 className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-3" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Global &amp; Visa Discovery
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Queries live job boards, Greenhouse, and Lever boards with weighted scoring and explicit visa sponsorship evidence checks.
            </p>
          </div>
          <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <MailCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-3" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Gmail &amp; Calendar Intelligence
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Classifies recruitment messages, detects interview invites, drafts safe replies, and schedules Calendar reminders with your confirmation.
            </p>
          </div>
          <div id="security" className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-3" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Strict Isolation &amp; Emergency Stop
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Tenant-isolated Firestore rules, prompt-injection boundaries, NDPA/GDPR data export, and instant pause controls.
            </p>
          </div>
        </section>

        <section id="platforms" className="mt-10 p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Built for Web, PWA, Android, iOS, Windows &amp; macOS
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Install directly from your browser as a standalone app or package natively with the included Capacitor and Tauri configurations.
            </p>
          </div>
          <div id="plans" className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Free · Pro ($24/mo) · Autopilot ($59/mo)
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-6 text-xs text-slate-500 dark:text-slate-400 max-w-7xl w-full mx-auto flex flex-wrap items-center justify-between gap-4">
        <span>© 2026 ZendaForge Technologies Limited · JOBORA AI</span>
        <span>NDPA &amp; GDPR Compliant Privacy Architecture</span>
      </footer>
    </div>
  );
}
