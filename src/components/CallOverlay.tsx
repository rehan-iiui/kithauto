import { Maximize2, Mic, MicOff, Minimize2, Phone, PhoneOff, X } from 'lucide-react';
import type { CallSessionDoc } from '../types/app';
import { formatCallDuration } from '../utils/chatHelpers';
import { Avatar } from './Avatar';

interface CallOverlayProps {
  myUid: string;
  activeCall: CallSessionDoc | null;
  incomingCall: CallSessionDoc | null;
  isConnected: boolean;
  isMuted: boolean;
  isMinimized: boolean;
  durationSec: number;
  audioLevel: number;
  error: string | null;
  onAccept: () => void;
  onDecline: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleMinimize: () => void;
  onDismissError: () => void;
}

export function CallOverlay({
  myUid,
  activeCall,
  incomingCall,
  isConnected,
  isMuted,
  isMinimized,
  durationSec,
  audioLevel,
  error,
  onAccept,
  onDecline,
  onEnd,
  onToggleMute,
  onToggleMinimize,
  onDismissError,
}: CallOverlayProps) {
  if (error) {
    return (
      <div className="fixed bottom-6 right-6 z-50 w-full max-w-sm rounded-2xl border border-[#B42318]/25 bg-white dark:bg-[#131D1A] p-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#111917] dark:text-[#ECF1EF]">Voice call unavailable</p>
            <p className="mt-1 text-xs text-[#546560] dark:text-[#9EB0AA]">{error}</p>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss call error"
            className="rounded-lg p-1 text-[#5F6F69] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  // Incoming ringing modal
  if (incomingCall && !activeCall) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="incoming-call-title"
          className="w-full max-w-xs rounded-3xl bg-[#0B1F1B] p-7 text-center text-white shadow-2xl border border-white/10"
        >
          <p className="text-xs font-medium text-[#8FC0B2]">Incoming voice call</p>
          <div className="mt-5 flex justify-center">
            <div className="rounded-full p-2 bg-[#5FA08E]/20 ring-8 ring-[#5FA08E]/10">
              <Avatar name={incomingCall.callerName} photoURL={incomingCall.callerPhotoURL} size="xl" />
            </div>
          </div>
          <h2 id="incoming-call-title" className="mt-4 font-display text-xl font-semibold">
            {incomingCall.callerName}
          </h2>
          <p className="mt-1 text-xs text-white/65">End-to-end encrypted audio</p>

          <div className="mt-8 flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={onDecline}
              aria-label="Decline voice call"
              className="flex h-14 w-14 items-center justify-center rounded-full bg-[#C93B32] text-white hover:bg-[#B23028] transition-colors shadow-lg"
            >
              <PhoneOff className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={onAccept}
              aria-label="Accept voice call"
              className="flex h-14 w-14 items-center justify-center rounded-full bg-[#248A5E] text-white hover:bg-[#1E7550] transition-colors shadow-lg"
            >
              <Phone className="h-6 w-6" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeCall) return null;

  const peerName = activeCall.callerId === myUid ? activeCall.calleeName : activeCall.callerName;
  const peerPhoto = activeCall.callerId === myUid ? activeCall.calleePhotoURL : activeCall.callerPhotoURL;

  // Minimized floating bar so user can keep chatting during call
  if (isMinimized) {
    return (
      <div className="fixed top-4 right-4 z-50 flex items-center gap-3 rounded-2xl bg-[#0B1F1B] px-4 py-2.5 text-white shadow-xl border border-white/10">
        <Avatar name={peerName} photoURL={peerPhoto} size="sm" />
        <div className="min-w-0 pr-1">
          <p className="text-sm font-medium truncate max-w-[120px]">{peerName}</p>
          <p className="font-mono text-xs tabular-nums text-[#8FC0B2]">
            {isConnected ? formatCallDuration(durationSec) : 'Ringing…'}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
            isMuted ? 'bg-white text-[#0B1F1B]' : 'bg-white/12 text-white hover:bg-white/20'
          }`}
        >
          {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-label="Expand voice call"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onEnd}
          aria-label="End voice call"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#C93B32] text-white hover:bg-[#B23028]"
        >
          <PhoneOff className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#061411]/92 backdrop-blur-md p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Voice call with ${peerName}`}
        className="relative w-full max-w-sm rounded-3xl bg-[#0D241F] border border-white/10 p-8 text-center text-white shadow-2xl"
      >
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-label="Minimize call window"
          className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white transition-colors"
        >
          <Minimize2 className="h-4 w-4" />
        </button>

        <p className="text-xs font-medium text-[#8FC0B2]">
          {isConnected ? 'Connected · Voice call' : 'Ringing…'}
        </p>

        <div className="mt-7 flex justify-center">
          <div
            className="rounded-full p-2.5 bg-[#5FA08E]/18 transition-transform duration-150"
            style={{ transform: `scale(${1 + audioLevel * 0.16})` }}
          >
            <Avatar name={peerName} photoURL={peerPhoto} size="xl" />
          </div>
        </div>

        <h2 className="mt-5 font-display text-2xl font-semibold tracking-tight">{peerName}</h2>
        <p className="mt-1.5 font-mono text-sm tabular-nums text-white/75">
          {isConnected ? formatCallDuration(durationSec) : 'Waiting for answer'}
        </p>

        {/* Live audio level bars */}
        <div className="mt-5 flex h-6 items-center justify-center gap-1" aria-hidden="true">
          {[0.4, 0.75, 1, 0.65, 0.85, 0.5, 0.9].map((factor, i) => {
            const active = isConnected && !isMuted ? Math.max(0.18, audioLevel * factor) : 0.16;
            return (
              <span
                key={i}
                className="w-1 rounded-full bg-[#8FC0B2] transition-all duration-100"
                style={{ height: `${Math.round(active * 22)}px` }}
              />
            );
          })}
        </div>

        <div className="mt-8 flex items-center justify-center gap-6">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors ${
              isMuted
                ? 'bg-white text-[#0B1F1B]'
                : 'bg-white/12 text-white hover:bg-white/20'
            }`}
          >
            {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={onEnd}
            aria-label="End voice call"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-[#C93B32] text-white hover:bg-[#B23028] transition-colors shadow-lg"
          >
            <PhoneOff className="h-6 w-6" />
          </button>
        </div>
      </div>
    </div>
  );
}
