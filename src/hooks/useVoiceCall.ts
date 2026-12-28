import { useCallback, useEffect, useRef, useState } from 'react';
import { startIncomingRingtone, stopIncomingRingtone } from '../lib/audio';
import {
  addIceCandidate,
  getCall,
  listCallsForUser,
  listIceCandidates,
  saveCall,
  subscribeStore,
  updateCall,
} from '../lib/localStore';
import { showBackgroundNotification } from '../lib/notifications';
import type { CallSessionDoc, PublicProfile } from '../types/app';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ],
};

export interface CallState {
  activeCall: CallSessionDoc | null;
  incomingCall: CallSessionDoc | null;
  callHistory: CallSessionDoc[];
  isCalling: boolean;
  isConnected: boolean;
  isMuted: boolean;
  isMinimized: boolean;
  durationSec: number;
  audioLevel: number;
  error: string | null;
}

export function useVoiceCall(params: {
  myProfile: PublicProfile | null;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  onCallLogged?: (peerUid: string, durationSec: number, status: 'ended' | 'missed' | 'declined') => void;
}) {
  const { myProfile, soundEnabled, notificationsEnabled } = params;
  const uid = myProfile?.uid ?? null;

  const [activeCall, setActiveCall] = useState<CallSessionDoc | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSessionDoc | null>(null);
  const [callHistory, setCallHistory] = useState<CallSessionDoc[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeCallRef = useRef<CallSessionDoc | null>(null);
  const callStartMsRef = useRef<number | null>(null);
  const unsubCallRef = useRef<(() => void) | null>(null);
  const unsubCandRef = useRef<(() => void) | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const seenIncomingIdsRef = useRef<Set<string>>(new Set());

  activeCallRef.current = activeCall;

  // Create hidden remote audio element once
  useEffect(() => {
    const audio = new Audio();
    audio.autoplay = true;
    remoteAudioRef.current = audio;
    return () => {
      audio.srcObject = null;
      remoteAudioRef.current = null;
    };
  }, []);

  const cleanupPeer = useCallback(() => {
    stopIncomingRingtone();
    if (unsubCallRef.current) {
      unsubCallRef.current();
      unsubCallRef.current = null;
    }
    if (unsubCandRef.current) {
      unsubCandRef.current();
      unsubCandRef.current = null;
    }
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    callStartMsRef.current = null;
    setIsConnected(false);
    setIsMuted(false);
    setIsMinimized(false);
    setDurationSec(0);
    setAudioLevel(0);
  }, []);

  const attachAudioMeter = useCallback((stream: MediaStream) => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let lastUpdate = 0;

      const tick = (now: number) => {
        if (now - lastUpdate > 90) {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          setAudioLevel(Math.min(1, sum / (data.length * 140)));
          lastUpdate = now;
        }
        meterRafRef.current = requestAnimationFrame(tick);
      };
      meterRafRef.current = requestAnimationFrame(tick);
    } catch {
      // Visualizer optional
    }
  }, []);

  // Call duration timer while connected
  useEffect(() => {
    if (!isConnected) return;
    if (!callStartMsRef.current) callStartMsRef.current = Date.now();
    const id = window.setInterval(() => {
      if (callStartMsRef.current) {
        setDurationSec(Math.floor((Date.now() - callStartMsRef.current) / 1000));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [isConnected]);

  // Listen for incoming calls and call history across tabs
  useEffect(() => {
    if (!uid) return;
    const syncCalls = () => {
      const docs = listCallsForUser(uid);
      setCallHistory(docs);

      const ringing = docs.find(
        (c) =>
          c.calleeId === uid &&
          c.status === 'ringing' &&
          activeCallRef.current?.id !== c.id
      );

      if (ringing) {
        setIncomingCall(ringing);
        if (!seenIncomingIdsRef.current.has(ringing.id)) {
          seenIncomingIdsRef.current.add(ringing.id);
          if (soundEnabled) startIncomingRingtone();
          if (notificationsEnabled && (document.visibilityState === 'hidden' || !document.hasFocus())) {
            void showBackgroundNotification({
              title: `Incoming voice call from ${ringing.callerName}`,
              body: 'Tap to answer in Kith',
              tag: `kith-call-${ringing.id}`,
              requireInteraction: true,
            });
          }
        }
      } else {
        setIncomingCall(null);
        stopIncomingRingtone();
      }
    };

    syncCalls();
    const unsub = subscribeStore(syncCalls);

    return () => {
      unsub();
      stopIncomingRingtone();
    };
  }, [uid, soundEnabled, notificationsEnabled]);

  const startCall = useCallback(
    async (peer: PublicProfile) => {
      if (!myProfile || activeCallRef.current) return;
      setError(null);

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch {
        setError('Microphone access is required to place a voice call. Please allow microphone permissions.');
        return;
      }

      localStreamRef.current = stream;
      attachAudioMeter(stream);

      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        if (remoteAudioRef.current && event.streams[0]) {
          remoteAudioRef.current.srcObject = event.streams[0];
          void remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setIsConnected(true);
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setIsConnected(false);
        }
      };

      const now = Date.now();
      const callId = `call_${now}_${Math.random().toString(36).slice(2, 8)}`;

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const json = event.candidate.toJSON();
        addIceCandidate('caller', callId, {
          id: `cand_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          senderId: myProfile.uid,
          candidate: (json.candidate || '').slice(0, 2000),
          sdpMid: (json.sdpMid || '0').slice(0, 64),
          sdpMLineIndex: typeof json.sdpMLineIndex === 'number' ? json.sdpMLineIndex : 0,
          createdAt: Date.now(),
        });
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const payload: CallSessionDoc = {
        id: callId,
        callerId: myProfile.uid,
        calleeId: peer.uid,
        participantIds: [myProfile.uid, peer.uid].sort(),
        callerName: myProfile.displayName.slice(0, 60),
        callerPhotoURL: myProfile.photoURL.slice(0, 500),
        calleeName: peer.displayName.slice(0, 60),
        calleePhotoURL: peer.photoURL.slice(0, 500),
        status: 'ringing',
        offerSdp: (offer.sdp || '').slice(0, 16000),
        answerSdp: '',
        durationSec: 0,
        createdAt: now,
        updatedAt: now,
      };

      saveCall(payload);
      setActiveCall(payload);

      const addedCandIds = new Set<string>();
      unsubCallRef.current = subscribeStore(() => {
        const data = getCall(callId);
        if (!data) return;
        setActiveCall(data);

        if (data.answerSdp && pc.signalingState === 'have-local-offer') {
          void pc
            .setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: data.answerSdp }))
            .then(() => setIsConnected(true))
            .catch(() => {});
        }

        if (data.status === 'declined' || data.status === 'ended' || data.status === 'missed') {
          cleanupPeer();
          setActiveCall(null);
        }
      });

      unsubCandRef.current = subscribeStore(() => {
        const candidates = listIceCandidates('callee', callId);
        candidates.forEach((c) => {
          if (addedCandIds.has(c.id)) return;
          addedCandIds.add(c.id);
          if (c.candidate) {
            void pc
              .addIceCandidate(
                new RTCIceCandidate({
                  candidate: c.candidate,
                  sdpMid: c.sdpMid,
                  sdpMLineIndex: c.sdpMLineIndex,
                })
              )
              .catch(() => {});
          }
        });
      });
    },
    [myProfile, attachAudioMeter, cleanupPeer]
  );

  const acceptCall = useCallback(async () => {
    if (!myProfile || !incomingCall) return;
    stopIncomingRingtone();
    setError(null);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch {
      setError('Microphone access is required to answer the call. Please allow microphone permissions.');
      return;
    }

    localStreamRef.current = stream;
    attachAudioMeter(stream);

    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.ontrack = (event) => {
      if (remoteAudioRef.current && event.streams[0]) {
        remoteAudioRef.current.srcObject = event.streams[0];
        void remoteAudioRef.current.play().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setIsConnected(true);
      }
    };

    const callId = incomingCall.id;

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      const json = event.candidate.toJSON();
      addIceCandidate('callee', callId, {
        id: `cand_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        senderId: myProfile.uid,
        candidate: (json.candidate || '').slice(0, 2000),
        sdpMid: (json.sdpMid || '0').slice(0, 64),
        sdpMLineIndex: typeof json.sdpMLineIndex === 'number' ? json.sdpMLineIndex : 0,
        createdAt: Date.now(),
      });
    };

    await pc.setRemoteDescription(
      new RTCSessionDescription({ type: 'offer', sdp: incomingCall.offerSdp })
    );
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    updateCall(callId, {
      status: 'accepted',
      answerSdp: (answer.sdp || '').slice(0, 16000),
    });

    setActiveCall({ ...incomingCall, status: 'accepted' });
    setIncomingCall(null);
    setIsConnected(true);

    const addedCandIds = new Set<string>();
    unsubCallRef.current = subscribeStore(() => {
      const data = getCall(callId);
      if (!data) return;
      setActiveCall(data);
      if (data.status === 'ended' || data.status === 'declined' || data.status === 'missed') {
        cleanupPeer();
        setActiveCall(null);
      }
    });

    const syncCallerCandidates = () => {
      const candidates = listIceCandidates('caller', callId);
      candidates.forEach((c) => {
        if (addedCandIds.has(c.id)) return;
        addedCandIds.add(c.id);
        if (c.candidate) {
          void pc
            .addIceCandidate(
              new RTCIceCandidate({
                candidate: c.candidate,
                sdpMid: c.sdpMid,
                sdpMLineIndex: c.sdpMLineIndex,
              })
            )
            .catch(() => {});
        }
      });
    };
    syncCallerCandidates();
    unsubCandRef.current = subscribeStore(syncCallerCandidates);
  }, [myProfile, incomingCall, attachAudioMeter, cleanupPeer]);

  const declineCall = useCallback(async () => {
    stopIncomingRingtone();
    if (!incomingCall) return;
    const target = incomingCall;
    setIncomingCall(null);
    updateCall(target.id, { status: 'declined' });
  }, [incomingCall]);

  const endCall = useCallback(async () => {
    const current = activeCallRef.current;
    const elapsed = callStartMsRef.current
      ? Math.max(0, Math.floor((Date.now() - callStartMsRef.current) / 1000))
      : 0;
    cleanupPeer();
    setActiveCall(null);
    if (!current) return;
    if (current.status === 'accepted') {
      updateCall(current.id, {
        status: 'ended',
        durationSec: Math.min(86400, elapsed),
      });
    } else if (current.status === 'ringing' && current.callerId === uid) {
      updateCall(current.id, { status: 'ended' });
    }
  }, [cleanupPeer, uid]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setIsMuted(next);
  }, [isMuted]);

  const dismissError = useCallback(() => setError(null), []);

  return {
    activeCall,
    incomingCall,
    callHistory,
    isCalling: Boolean(activeCall && activeCall.status === 'ringing'),
    isConnected,
    isMuted,
    isMinimized,
    durationSec,
    audioLevel,
    error,
    startCall,
    acceptCall,
    declineCall,
    endCall,
    toggleMute,
    setIsMinimized,
    dismissError,
  };
}
