import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-xl bg-[#0F3D34] px-3 py-2 text-xs font-medium text-white hover:bg-[#164F44] transition-colors whitespace-nowrap shrink-0'
            : 'flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F3D34] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#164F44] transition-colors whitespace-nowrap'
        }
      >
        <Download className="h-4 w-4" />
        <span>Install Kith App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/15 px-3 py-2 text-xs font-medium text-[#111917] dark:text-[#ECF1EF] hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0'
              : 'flex w-full items-center justify-center gap-2 rounded-xl border border-black/10 dark:border-white/15 px-4 py-2.5 text-sm font-medium text-[#111917] dark:text-[#ECF1EF] hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap'
          }
        >
          <Share className="h-4 w-4" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131D1A] p-6 shadow-xl border border-black/8 dark:border-white/10"
            >
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="ios-install-title"
                  className="text-base font-semibold text-[#111917] dark:text-[#ECF1EF]"
                >
                  Install Kith on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close installation guide"
                  className="rounded-lg p-1.5 text-[#5F6F69] hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#3F4E49] dark:text-[#B4C4BE] list-decimal list-inside">
                <li>
                  Tap the <strong>Share</strong> button in the Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>Open Kith from your home screen to enable mobile notifications.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#0F3D34] py-2.5 text-sm font-medium text-white hover:bg-[#164F44] transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
