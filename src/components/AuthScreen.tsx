import React, { useState } from 'react';
import { ArrowRight, Bell, Lock, Moon, Phone, Sun, UserSearch } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../hooks/useTheme';
import { validateDisplayName } from '../utils/chatHelpers';
import { PWAInstallButton } from './PWAInstallButton';
import authHeroImg from '../assets/images/auth_hero_messenger_1798459980412.jpg';

export function AuthScreen() {
  const { enterWithFullName } = useAuth();
  const { theme, setTheme } = useTheme();
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationErr = validateDisplayName(fullName);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      await enterWithFullName(fullName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enter Kith. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F6F7F5] dark:bg-[#0B1210] text-[#111917] dark:text-[#ECF1EF] flex flex-col lg:grid lg:grid-cols-12 items-stretch">
      {/* Left editorial visual column (desktop) */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 overflow-hidden bg-[#0F3D34]">
        <img
          src={authHeroImg}
          alt="Sunlit architectural courtyard with frosted emerald glass representing private conversation"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08231E]/88 via-[#08231E]/32 to-[#08231E]/18" />

        <div className="relative z-10 flex flex-col justify-between w-full p-10 xl:p-14 text-white">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt="Kith logo"
              className="h-9 w-9 rounded-xl shadow-sm"
            />
            <span className="font-display text-xl font-bold tracking-tight">Kith</span>
          </div>

          <div className="max-w-lg">
            <h1 className="font-display text-4xl xl:text-5xl font-semibold tracking-tight leading-[1.08] text-balance">
              Private conversations, built around names.
            </h1>
            <p className="mt-4 text-base text-white/82 leading-relaxed">
              Every message and media file is encrypted directly on your device before it leaves your browser. Connect by name, talk over crystal-clear voice calls, and get alerts even when you switch tabs.
            </p>

            <div className="mt-8 grid grid-cols-2 gap-x-8 gap-y-3.5 border-t border-white/20 pt-6 text-sm text-white/90">
              <div className="flex items-center gap-2.5 whitespace-nowrap">
                <Lock className="h-4 w-4 text-[#8FC0B2] shrink-0" />
                <span>End-to-end encrypted chats</span>
              </div>
              <div className="flex items-center gap-2.5 whitespace-nowrap">
                <Phone className="h-4 w-4 text-[#8FC0B2] shrink-0" />
                <span>Direct WebRTC voice calling</span>
              </div>
              <div className="flex items-center gap-2.5 whitespace-nowrap">
                <UserSearch className="h-4 w-4 text-[#8FC0B2] shrink-0" />
                <span>Find friends simply by name</span>
              </div>
              <div className="flex items-center gap-2.5 whitespace-nowrap">
                <Bell className="h-4 w-4 text-[#8FC0B2] shrink-0" />
                <span>Desktop &amp; mobile alerts</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right full-name entry column */}
      <div className="flex-1 lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-6 sm:p-10 xl:p-14">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt="Kith logo"
              className="h-8 w-8 rounded-lg"
            />
            <span className="font-display text-lg font-bold tracking-tight">Kith</span>
          </div>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 text-[#3F4E49] dark:text-[#C4D3CE] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <main className="mx-auto w-full max-w-sm py-10">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.015em] text-[#111917] dark:text-[#ECF1EF]">
            Enter your full name
          </h2>
          <p className="mt-2.5 text-sm text-[#546560] dark:text-[#9EB0AA] leading-relaxed">
            No account or password needed. Your name lets friends find you on Kith right away, and your encryption keys are created on this device.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="entry-full-name"
                className="block text-sm font-medium text-[#22302C] dark:text-[#D5E1DD]"
              >
                Full name
              </label>
              <input
                id="entry-full-name"
                type="text"
                autoFocus
                autoComplete="name"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. Maya Lin"
                className="mt-1.5 w-full min-h-[48px] rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#131D1A] px-4 text-sm text-[#111917] dark:text-[#ECF1EF] placeholder:text-[#7D8E88] focus:border-[#0F3D34] dark:focus:border-[#5FA08E] focus:outline-none focus:ring-2 focus:ring-[#0F3D34]/15"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#B42318]/25 bg-[#FEF3F2] dark:bg-[#3A1715]/60 px-3.5 py-2.5 text-xs text-[#912018] dark:text-[#FCA5A5] leading-relaxed"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0F3D34] px-5 py-3 text-sm font-medium text-white shadow-xs hover:bg-[#164F44] disabled:opacity-60 transition-colors"
            >
              <span>{submitting ? 'Opening your chats…' : 'Continue to Kith'}</span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>
        </main>

        <footer className="text-xs text-[#6B7C76] dark:text-[#849690] flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
          <span>End-to-end encrypted with Web Crypto</span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span>Private keys stay on this device</span>
        </footer>
      </div>
    </div>
  );
}
