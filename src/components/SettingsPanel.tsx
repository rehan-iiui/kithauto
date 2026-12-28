import React, { useState } from 'react';
import {
  Bell,
  Download,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  ShieldAlert,
  Sun,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../hooks/useTheme';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showBackgroundNotification,
} from '../lib/notifications';
import type { ThemeMode } from '../types/app';
import { exportEncryptedKeyBackup } from '../utils/crypto';
import { validateBio, validateDisplayName } from '../utils/chatHelpers';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsPanelProps {
  onClose?: () => void;
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const {
    publicProfile,
    privateUser,
    identityKeyPair,
    keyMismatchWarning,
    updateMyProfile,
    updateMyPreferences,
    restoreKeyBackup,
    regenerateIdentityKey,
    logout,
  } = useAuth();
  const { theme, setTheme } = useTheme();

  const [displayName, setDisplayName] = useState(publicProfile?.displayName || '');
  const [bio, setBio] = useState(publicProfile?.bio || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [notifPermission, setNotifPermission] = useState(getNotificationPermission());
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restoreJson, setRestoreJson] = useState('');
  const [keyNotice, setKeyNotice] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);

  if (!publicProfile || !privateUser) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setProfileError(null);
    const nameErr = validateDisplayName(displayName);
    if (nameErr) {
      setProfileError(nameErr);
      return;
    }
    const bioErr = validateBio(bio);
    if (bioErr) {
      setProfileError(bioErr);
      return;
    }
    setSavingProfile(true);
    try {
      await updateMyProfile({ displayName, bio });
      setProfileNotice('Profile updated.');
    } catch {
      setProfileError('Could not save profile changes.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleEnableNotifications = async () => {
    const result = await requestNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      await updateMyPreferences({ notificationsEnabled: true });
      void showBackgroundNotification({
        title: 'Kith notifications enabled',
        body: 'You will now be alerted when new messages arrive in the background.',
      });
    }
  };

  const handleExportBackup = async () => {
    setKeyError(null);
    setKeyNotice(null);
    if (!identityKeyPair) return;
    if (backupPassphrase.trim().length < 6) {
      setKeyError('Choose a passphrase of at least 6 characters to encrypt your backup.');
      return;
    }
    try {
      const json = await exportEncryptedKeyBackup(identityKeyPair, backupPassphrase);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kith-key-backup-${publicProfile.nameLower.replace(/\s+/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupPassphrase('');
      setKeyNotice('Encrypted key backup downloaded.');
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Backup export failed.');
    }
  };

  const handleRestoreBackup = async () => {
    setKeyError(null);
    setKeyNotice(null);
    if (!restoreJson || !restorePassphrase) {
      setKeyError('Choose your backup file and enter its passphrase.');
      return;
    }
    try {
      await restoreKeyBackup(restoreJson, restorePassphrase);
      setRestorePassphrase('');
      setRestoreJson('');
      setKeyNotice('Identity encryption key restored successfully.');
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Could not restore key backup.');
    }
  };

  const themeOptions: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { value: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
    { value: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
    { value: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-full flex-col bg-[#F6F7F5] dark:bg-[#0D1512]">
      <header className="flex items-center justify-between border-b border-black/8 dark:border-white/10 bg-white dark:bg-[#121C19] px-5 py-4">
        <h2 className="font-display text-lg font-semibold text-[#111917] dark:text-[#ECF1EF]">
          Settings
        </h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#5F6F69] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto p-5 sm:p-6">
        <div className="mx-auto max-w-2xl space-y-6">
          {keyMismatchWarning && (
            <div className="rounded-2xl border border-[#B54708]/30 bg-[#FFFAEB] dark:bg-[#3A270B]/50 p-4 flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <ShieldAlert className="h-5 w-5 text-[#B54708] dark:text-[#FDB022] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-[#111917] dark:text-[#ECF1EF]">
                    New device encryption key detected
                  </p>
                  <p className="mt-0.5 text-xs text-[#546560] dark:text-[#C5D1CC] leading-relaxed">
                    Your original private key is not stored in this browser. Restore an encrypted key backup below to read older messages, or publish this new key for future conversations.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void regenerateIdentityKey()}
                className="self-start rounded-lg bg-[#0F3D34] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#164F44]"
              >
                Use this device key for new chats
              </button>
            </div>
          )}

          {/* Profile section */}
          <section className="rounded-2xl bg-white dark:bg-[#121C19] border border-black/8 dark:border-white/10 p-5">
            <div className="flex items-center gap-4 pb-5 border-b border-black/6 dark:border-white/8">
              <Avatar name={publicProfile.displayName} photoURL={publicProfile.photoURL} size="lg" />
              <div className="min-w-0">
                <p className="font-display text-base font-semibold text-[#111917] dark:text-[#ECF1EF] truncate">
                  {publicProfile.displayName}
                </p>
                <p className="text-xs text-[#6B7C76] dark:text-[#849690] truncate">
                  {privateUser.email || 'Searchable name profile'}
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-5 space-y-4">
              <div>
                <label htmlFor="settings-name" className="block text-xs font-medium text-[#3F4E49] dark:text-[#B4C4BE]">
                  Searchable name
                </label>
                <input
                  id="settings-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1.5 w-full min-h-[42px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F6F7F5] dark:bg-[#0D1512] px-3.5 text-sm focus:border-[#0F3D34] dark:focus:border-[#5FA08E] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="settings-bio" className="block text-xs font-medium text-[#3F4E49] dark:text-[#B4C4BE]">
                  About
                </label>
                <input
                  id="settings-bio"
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="mt-1.5 w-full min-h-[42px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F6F7F5] dark:bg-[#0D1512] px-3.5 text-sm focus:border-[#0F3D34] dark:focus:border-[#5FA08E] focus:outline-none"
                />
              </div>

              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                <span className="text-sm text-[#22302C] dark:text-[#D5E1DD]">
                  Allow friends to find me by name
                </span>
                <input
                  type="checkbox"
                  checked={publicProfile.discoverable}
                  onChange={(e) => void updateMyProfile({ discoverable: e.target.checked })}
                  className="h-4.5 w-4.5 accent-[#0F3D34]"
                />
              </label>

              {profileError && <p className="text-xs text-[#B42318] dark:text-[#F97066]">{profileError}</p>}
              {profileNotice && <p className="text-xs text-[#0F3D34] dark:text-[#8FC0B2]">{profileNotice}</p>}

              <button
                type="submit"
                disabled={savingProfile}
                className="rounded-xl bg-[#0F3D34] px-4 py-2 text-sm font-medium text-white hover:bg-[#164F44] disabled:opacity-60"
              >
                {savingProfile ? 'Saving…' : 'Save profile'}
              </button>
            </form>
          </section>

          {/* Notifications & sound */}
          <section className="rounded-2xl bg-white dark:bg-[#121C19] border border-black/8 dark:border-white/10 p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-[#111917] dark:text-[#ECF1EF]">
              Notifications &amp; sound
            </h3>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Bell className="h-4 w-4 text-[#0F3D34] dark:text-[#8FC0B2] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-[#111917] dark:text-[#ECF1EF]">
                    Desktop &amp; mobile push alerts
                  </p>
                  <p className="text-xs text-[#6B7C76] dark:text-[#849690]">
                    {notifPermission === 'granted'
                      ? 'Enabled — alerts appear when Kith is in another tab or minimized.'
                      : notifPermission === 'denied'
                      ? 'Blocked in browser settings. Allow notifications for this site to enable alerts.'
                      : notifPermission === 'unsupported'
                      ? 'Notifications are not supported in this browser.'
                      : 'Get notified immediately when someone messages or calls you.'}
                  </p>
                </div>
              </div>
              {notifPermission !== 'granted' && notifPermission !== 'unsupported' ? (
                <button
                  type="button"
                  onClick={() => void handleEnableNotifications()}
                  className="rounded-xl bg-[#0F3D34] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#164F44] whitespace-nowrap"
                >
                  Enable alerts
                </button>
              ) : notifPermission === 'granted' ? (
                <button
                  type="button"
                  onClick={() =>
                    void showBackgroundNotification({
                      title: 'Kith test alert',
                      body: 'Background notifications are active on this device.',
                    })
                  }
                  className="rounded-xl border border-black/12 dark:border-white/15 px-3.5 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap"
                >
                  Send test alert
                </button>
              ) : null}
            </div>

            <label className="flex items-center justify-between gap-3 pt-2 border-t border-black/6 dark:border-white/8 cursor-pointer">
              <span className="flex items-center gap-2.5 text-sm text-[#22302C] dark:text-[#D5E1DD]">
                <Volume2 className="h-4 w-4 text-[#0F3D34] dark:text-[#8FC0B2]" />
                <span>Play chime for incoming messages and calls</span>
              </span>
              <input
                type="checkbox"
                checked={privateUser.soundEnabled}
                onChange={(e) => void updateMyPreferences({ soundEnabled: e.target.checked })}
                className="h-4.5 w-4.5 accent-[#0F3D34]"
              />
            </label>
          </section>

          {/* Appearance & App install */}
          <section className="rounded-2xl bg-white dark:bg-[#121C19] border border-black/8 dark:border-white/10 p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-[#111917] dark:text-[#ECF1EF]">
              Appearance &amp; app
            </h3>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-1">
              {themeOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setTheme(opt.value);
                    void updateMyPreferences({ theme: opt.value });
                  }}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
                    theme === opt.value
                      ? 'bg-white dark:bg-[#192622] text-[#111917] dark:text-[#ECF1EF] shadow-xs'
                      : 'text-[#546560] dark:text-[#9EB0AA] hover:text-[#111917] dark:hover:text-[#ECF1EF]'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
            <PWAInstallButton />
          </section>

          {/* End-to-End Encryption keys */}
          <section className="rounded-2xl bg-white dark:bg-[#121C19] border border-black/8 dark:border-white/10 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <KeyRound className="h-4.5 w-4.5 text-[#0F3D34] dark:text-[#8FC0B2] mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-sm font-semibold text-[#111917] dark:text-[#ECF1EF]">
                  End-to-end encryption keys
                </h3>
                <p className="mt-1 text-xs text-[#6B7C76] dark:text-[#849690]">
                  Device fingerprint:{' '}
                  <span className="font-mono tabular-nums text-[#22302C] dark:text-[#D5E1DD]">
                    {identityKeyPair?.fingerprint || publicProfile.keyFingerprint}
                  </span>
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-black/6 dark:border-white/8">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#22302C] dark:text-[#D5E1DD]">
                  Back up private key
                </p>
                <input
                  type="password"
                  value={backupPassphrase}
                  onChange={(e) => setBackupPassphrase(e.target.value)}
                  placeholder="Backup passphrase (6+ chars)"
                  className="w-full min-h-[38px] rounded-lg border border-black/10 dark:border-white/12 bg-[#F6F7F5] dark:bg-[#0D1512] px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleExportBackup()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 dark:border-white/15 px-3 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download backup</span>
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#22302C] dark:text-[#D5E1DD]">
                  Restore private key
                </p>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => setRestoreJson(String(reader.result || ''));
                    reader.readAsText(f);
                  }}
                  className="block w-full text-[11px] text-[#546560] dark:text-[#9EB0AA] file:mr-2 file:rounded-md file:border-0 file:bg-[#E3F0EC] dark:file:bg-[#1C332C] file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-[#0F3D34] dark:file:text-[#8FC0B2]"
                />
                <input
                  type="password"
                  value={restorePassphrase}
                  onChange={(e) => setRestorePassphrase(e.target.value)}
                  placeholder="Backup passphrase"
                  className="w-full min-h-[38px] rounded-lg border border-black/10 dark:border-white/12 bg-[#F6F7F5] dark:bg-[#0D1512] px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleRestoreBackup()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 dark:border-white/15 px-3 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Restore key</span>
                </button>
              </div>
            </div>

            {keyError && <p className="text-xs text-[#B42318] dark:text-[#F97066]">{keyError}</p>}
            {keyNotice && <p className="text-xs text-[#0F3D34] dark:text-[#8FC0B2]">{keyNotice}</p>}
          </section>

          <div className="pb-6">
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#B42318]/25 bg-white dark:bg-[#121C19] px-4 py-2.5 text-sm font-medium text-[#B42318] dark:text-[#F97066] hover:bg-[#FEF3F2] dark:hover:bg-[#3A1715]/40 transition-colors"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
