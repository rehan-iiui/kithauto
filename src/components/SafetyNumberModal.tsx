import { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { computeSafetyNumber } from '../utils/crypto';

interface SafetyNumberModalProps {
  myName: string;
  myPublicKeyJwk: string;
  myFingerprint: string;
  peerName: string;
  peerPublicKeyJwk: string;
  peerFingerprint: string;
  onClose: () => void;
}

export function SafetyNumberModal({
  myName,
  myPublicKeyJwk,
  myFingerprint,
  peerName,
  peerPublicKeyJwk,
  peerFingerprint,
  onClose,
}: SafetyNumberModalProps) {
  const [safetyNumber, setSafetyNumber] = useState<string>('Calculating…');

  useEffect(() => {
    let active = true;
    void computeSafetyNumber(myPublicKeyJwk, peerPublicKeyJwk).then((num) => {
      if (active) setSafetyNumber(num);
    });
    return () => {
      active = false;
    };
  }, [myPublicKeyJwk, peerPublicKeyJwk]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="safety-title"
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131D1A] border border-black/8 dark:border-white/10 p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E3F0EC] dark:bg-[#1C332C] text-[#0F3D34] dark:text-[#8FC0B2]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 id="safety-title" className="font-display text-base font-semibold text-[#111917] dark:text-[#ECF1EF]">
                Verify encryption safety number
              </h2>
              <p className="text-xs text-[#546560] dark:text-[#9EB0AA]">
                Chat with {peerName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety number verification"
            className="rounded-lg p-1.5 text-[#5F6F69] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm text-[#3F4E49] dark:text-[#B4C4BE] leading-relaxed">
          Messages and media in this chat are secured with ECDH P-256 and AES-256-GCM. Compare these digits with {peerName} to confirm no one is intercepting your keys.
        </p>

        <div className="mt-5 rounded-xl bg-[#F6F7F5] dark:bg-[#0D1512] border border-black/6 dark:border-white/8 p-4 text-center">
          <p className="font-mono text-lg tracking-wider tabular-nums font-medium text-[#0F3D34] dark:text-[#8FC0B2] leading-relaxed">
            {safetyNumber}
          </p>
        </div>

        <div className="mt-4 space-y-2 text-xs text-[#546560] dark:text-[#9EB0AA]">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{myName} (You)</span>
            <span className="font-mono tabular-nums text-[#22302C] dark:text-[#D5E1DD] shrink-0">
              {myFingerprint}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{peerName}</span>
            <span className="font-mono tabular-nums text-[#22302C] dark:text-[#D5E1DD] shrink-0">
              {peerFingerprint}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full rounded-xl bg-[#0F3D34] py-2.5 text-sm font-medium text-white hover:bg-[#164F44] transition-colors"
        >
          Done
        </button>
      </div>
    </div>
  );
}
