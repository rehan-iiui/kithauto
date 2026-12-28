import { useEffect, useState } from 'react';
import { Download, FileText, Loader2, Mic, Pause, Play, X } from 'lucide-react';
import { loadEncryptedMediaBlob } from '../lib/localStore';
import { decryptBinary, type MediaMessagePayload } from '../utils/crypto';
import { formatCallDuration, formatFileSize } from '../utils/chatHelpers';

interface EncryptedMediaMessageProps {
  payload: MediaMessagePayload;
  isMine: boolean;
}

export function EncryptedMediaMessage({ payload, isMine }: EncryptedMediaMessageProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);

  useEffect(() => {
    let active = true;
    let localUrl: string | null = null;

    if (!payload.url || !/^(https?:\/\/|idb:\/\/)/i.test(payload.url)) {
      setFailed(true);
      setLoading(false);
      return;
    }

    void (async () => {
      try {
        const encryptedBuf = await loadEncryptedMediaBlob(payload.url);
        const decryptedBuf = await decryptBinary(
          encryptedBuf,
          payload.fileKeyBase64,
          payload.fileIvBase64
        );
        const blob = new Blob([decryptedBuf], { type: payload.mimeType || 'application/octet-stream' });
        localUrl = URL.createObjectURL(blob);
        if (active) {
          setObjectUrl(localUrl);
          setLoading(false);
        }
      } catch {
        if (active) {
          setFailed(true);
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [payload.url, payload.fileKeyBase64, payload.fileIvBase64, payload.mimeType]);

  const togglePlay = () => {
    if (!audioEl) return;
    if (playing) {
      audioEl.pause();
      setPlaying(false);
    } else {
      audioEl.playbackRate = rate;
      void audioEl.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs opacity-75">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>Decrypting attachment…</span>
      </div>
    );
  }

  if (failed || !objectUrl) {
    return (
      <div className="rounded-lg bg-black/8 dark:bg-white/10 px-3 py-2 text-xs opacity-80">
        Unable to decrypt this media attachment.
      </div>
    );
  }

  if (payload.kind === 'image') {
    return (
      <>
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="block overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-[#5FA08E]"
        >
          <img
            src={objectUrl}
            alt={payload.caption || payload.fileName || 'Encrypted image'}
            className="max-h-72 w-auto max-w-full rounded-xl object-cover"
          />
        </button>
        {payload.caption && <p className="mt-1.5 text-sm leading-relaxed">{payload.caption}</p>}

        {lightboxOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4"
            onClick={() => setLightboxOpen(false)}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close image preview"
              className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/25"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={objectUrl}
              alt={payload.caption || payload.fileName || 'Encrypted image preview'}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain"
            />
          </div>
        )}
      </>
    );
  }

  if (payload.kind === 'audio') {
    return (
      <div className="flex min-w-[220px] items-center gap-3 py-0.5">
        <audio
          ref={(el) => setAudioEl(el)}
          src={objectUrl}
          onEnded={() => setPlaying(false)}
          preload="metadata"
        />
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause voice note' : 'Play voice note'}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
            isMine
              ? 'bg-white/20 text-white hover:bg-white/30'
              : 'bg-[#0F3D34] text-white hover:bg-[#164F44]'
          }`}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-0.5 h-5" aria-hidden="true">
            {[40, 70, 50, 90, 60, 80, 45, 75, 95, 55, 65, 85, 50, 70].map((pct, i) => (
              <span
                key={i}
                className={`w-1 rounded-full ${
                  isMine ? 'bg-white/65' : 'bg-[#0F3D34]/50 dark:bg-[#8FC0B2]/60'
                }`}
                style={{ height: `${Math.round((pct / 100) * 18)}px` }}
              />
            ))}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] opacity-80">
            <span className="inline-flex items-center gap-1">
              <Mic className="h-3 w-3" />
              <span className="font-mono tabular-nums">
                {formatCallDuration(payload.durationSec || 0)}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
                setRate(next);
                if (audioEl) audioEl.playbackRate = next;
              }}
              className="font-mono text-[10px] font-medium hover:underline"
            >
              {rate}×
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <a
      href={objectUrl}
      download={payload.fileName || 'attachment'}
      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
        isMine
          ? 'bg-white/12 hover:bg-white/20 text-white'
          : 'bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
      }`}
    >
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${isMine ? 'bg-white/15' : 'bg-[#E3F0EC] dark:bg-[#1C332C] text-[#0F3D34] dark:text-[#8FC0B2]'}`}>
        <FileText className="h-4.5 w-4.5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{payload.fileName}</p>
        <p className="text-xs opacity-75">{formatFileSize(payload.size)}</p>
      </div>
      <Download className="h-4 w-4 shrink-0 opacity-80" />
    </a>
  );
}
