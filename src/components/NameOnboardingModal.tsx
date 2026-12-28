import React, { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { validateBio, validateDisplayName } from '../utils/chatHelpers';

export function NameOnboardingModal() {
  const { user, completeOnboarding, logout } = useAuth();
  const [name, setName] = useState(user?.displayName || '');
  const [bio, setBio] = useState('Available on Kith');
  const [showRestore, setShowRestore] = useState(false);
  const [backupJson, setBackupJson] = useState('');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setBackupJson(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const nameErr = validateDisplayName(name);
    if (nameErr) {
      setError(nameErr);
      return;
    }
    const bioErr = validateBio(bio);
    if (bioErr) {
      setError(bioErr);
      return;
    }
    if (showRestore && (!backupJson || !backupPassphrase)) {
      setError('Select your backup file and enter its passphrase, or turn off restore.');
      return;
    }

    setSubmitting(true);
    try {
      await completeOnboarding(
        name,
        bio,
        showRestore ? backupJson : undefined,
        showRestore ? backupPassphrase : undefined
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish setup. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F6F7F5] dark:bg-[#0B1210] flex items-center justify-center p-6">
      <main className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131D1A] border border-black/8 dark:border-white/10 p-6 sm:p-8 shadow-sm">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E3F0EC] dark:bg-[#1C332C] text-[#0F3D34] dark:text-[#8FC0B2]">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold tracking-tight text-[#111917] dark:text-[#ECF1EF]">
          Set your searchable name
        </h1>
        <p className="mt-1.5 text-sm text-[#546560] dark:text-[#9EB0AA]">
          Friends can find you by this name and send encrypted messages. A private ECDH P-256 encryption key will be created on this device.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="onboard-name"
              className="block text-sm font-medium text-[#22302C] dark:text-[#D5E1DD]"
            >
              Display name
            </label>
            <input
              id="onboard-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Maya Lin"
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-black/12 dark:border-white/14 bg-white dark:bg-[#0F1715] px-3.5 text-sm text-[#111917] dark:text-[#ECF1EF] placeholder:text-[#7D8E88] focus:border-[#0F3D34] dark:focus:border-[#5FA08E] focus:outline-none focus:ring-2 focus:ring-[#0F3D34]/15"
            />
          </div>

          <div>
            <label
              htmlFor="onboard-bio"
              className="block text-sm font-medium text-[#22302C] dark:text-[#D5E1DD]"
            >
              About (optional)
            </label>
            <input
              id="onboard-bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Available on Kith"
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-black/12 dark:border-white/14 bg-white dark:bg-[#0F1715] px-3.5 text-sm text-[#111917] dark:text-[#ECF1EF] placeholder:text-[#7D8E88] focus:border-[#0F3D34] dark:focus:border-[#5FA08E] focus:outline-none focus:ring-2 focus:ring-[#0F3D34]/15"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowRestore((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F3D34] dark:text-[#8FC0B2] hover:underline"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{showRestore ? 'Create a new encryption key instead' : 'Restore an existing encrypted key backup'}</span>
          </button>

          {showRestore && (
            <div className="space-y-3 rounded-xl border border-black/8 dark:border-white/10 bg-[#F6F7F5] dark:bg-[#0F1715] p-3.5">
              <div>
                <label htmlFor="onboard-backup-file" className="block text-xs font-medium text-[#3F4E49] dark:text-[#B4C4BE]">
                  Key backup file (.json)
                </label>
                <input
                  id="onboard-backup-file"
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileChange}
                  className="mt-1 block w-full text-xs text-[#546560] dark:text-[#9EB0AA] file:mr-3 file:rounded-lg file:border-0 file:bg-[#0F3D34] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white"
                />
              </div>
              <div>
                <label htmlFor="onboard-backup-pass" className="block text-xs font-medium text-[#3F4E49] dark:text-[#B4C4BE]">
                  Backup passphrase
                </label>
                <input
                  id="onboard-backup-pass"
                  type="password"
                  value={backupPassphrase}
                  onChange={(e) => setBackupPassphrase(e.target.value)}
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-black/12 dark:border-white/14 bg-white dark:bg-[#131D1A] px-3 text-sm"
                />
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-[#B42318] dark:text-[#F97066]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-[#0F3D34] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#164F44] disabled:opacity-60 transition-colors"
          >
            {submitting ? 'Generating encryption keys…' : 'Enter Kith'}
          </button>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-2 text-xs font-medium text-[#6B7C76] dark:text-[#849690] hover:text-[#111917] dark:hover:text-[#ECF1EF]"
          >
            Use a different account
          </button>
        </form>
      </main>
    </div>
  );
}
