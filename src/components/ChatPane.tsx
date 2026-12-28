import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  FileText,
  Image as ImageIcon,
  Lock,
  Mic,
  Paperclip,
  Phone,
  Send,
  ShieldCheck,
  Smile,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  addChatUnread,
  addMessage,
  clearChatUnread,
  getTypingState,
  listMessages,
  markIncomingMessagesRead,
  saveEncryptedMediaBlob,
  setTypingState,
  subscribeStore,
  updateChat,
  updateMessage,
} from '../lib/localStore';
import type { ChatDoc, MessageDoc, PublicProfile } from '../types/app';
import {
  decryptText,
  deriveSharedAesKey,
  ENCRYPTION_VERSION,
  encryptBinary,
  encryptText,
  type IdentityKeyPair,
  type MediaMessagePayload,
} from '../utils/crypto';
import {
  formatCallDuration,
  formatMessageTime,
  truncatePreview,
} from '../utils/chatHelpers';
import { Avatar } from './Avatar';
import { EncryptedMediaMessage } from './EncryptedMediaMessage';
import { SafetyNumberModal } from './SafetyNumberModal';

interface ChatPaneProps {
  chat: ChatDoc;
  myProfile: PublicProfile;
  peerProfile: PublicProfile | null;
  identityKeyPair: IdentityKeyPair;
  onBack: () => void;
  onStartCall: (peer: PublicProfile) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉', '✨', '👋', '😊', '✅', '💯', '🤝', '🌿', '☕'];
const REACTION_CHOICES = ['❤️', '👍', '😂', '😮', '🙏'];
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export function ChatPane({
  chat,
  myProfile,
  peerProfile,
  identityKeyPair,
  onBack,
  onStartCall,
}: ChatPaneProps) {
  const [messages, setMessages] = useState<MessageDoc[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, { text?: string; media?: MediaMessagePayload; error?: boolean }>>({});
  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingLabel, setUploadingLabel] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingWriteRef = useRef<number>(0);

  const peerUid = useMemo(
    () => chat.participantIds.find((id) => id !== myProfile.uid) || '',
    [chat.participantIds, myProfile.uid]
  );
  const peerName = peerProfile?.displayName || chat.participantNames[peerUid] || 'Friend';
  const peerPhoto = peerProfile?.photoURL || chat.participantPhotos[peerUid] || '';

  // Derive ECDH shared AES-256-GCM key whenever peer public key or own key changes
  useEffect(() => {
    let active = true;
    setSharedKey(null);
    if (!peerProfile?.publicKeyJwk) return;
    void deriveSharedAesKey(identityKeyPair.privateKey, peerProfile.publicKeyJwk)
      .then((key) => {
        if (active) setSharedKey(key);
      })
      .catch(() => {
        if (active) setSharedKey(null);
      });
    return () => {
      active = false;
    };
  }, [identityKeyPair.privateKey, peerProfile?.publicKeyJwk]);

  // Subscribe to messages in localStore (syncs live across tabs)
  useEffect(() => {
    const syncMessages = () => {
      setMessages(listMessages(chat.id).slice(-120));
    };
    syncMessages();
    return subscribeStore(syncMessages);
  }, [chat.id]);

  // Subscribe to peer typing indicator
  useEffect(() => {
    if (!peerUid) return;
    const syncTyping = () => {
      const data = getTypingState(chat.id, peerUid);
      if (!data) {
        setPeerTyping(false);
        return;
      }
      const fresh = data.updatedAt ? Date.now() - data.updatedAt < 8000 : false;
      setPeerTyping(Boolean(data.isTyping && fresh));
    };
    syncTyping();
    return subscribeStore(syncTyping);
  }, [chat.id, peerUid]);

  // Mark chat & incoming messages read
  useEffect(() => {
    if (chat.unreadBy.includes(myProfile.uid)) {
      clearChatUnread(chat.id, myProfile.uid);
    }

    const hasUnreadIncoming = messages.some(
      (m) => m.receiverId === myProfile.uid && m.status !== 'read'
    );
    if (hasUnreadIncoming) {
      markIncomingMessagesRead(chat.id, myProfile.uid);
    }
  }, [chat.id, chat.unreadBy, messages, myProfile.uid]);

  // Decrypt all encrypted messages in memory
  useEffect(() => {
    if (!sharedKey) return;
    let active = true;

    void (async () => {
      const next: Record<string, { text?: string; media?: MediaMessagePayload; error?: boolean }> = {};
      for (const msg of messages) {
        if (msg.deleted) {
          next[msg.id] = { text: '' };
          continue;
        }
        if (msg.encryptionVersion === 'system') {
          next[msg.id] = { text: msg.ciphertext };
          continue;
        }
        try {
          const plain = await decryptText(sharedKey, {
            ciphertext: msg.ciphertext,
            iv: msg.iv,
          });
          if (msg.type === 'text' || msg.type === 'call') {
            next[msg.id] = { text: plain };
          } else {
            next[msg.id] = { media: JSON.parse(plain) as MediaMessagePayload };
          }
        } catch {
          next[msg.id] = { error: true };
        }
      }
      if (active) setDecryptedMap(next);
    })();

    return () => {
      active = false;
    };
  }, [messages, sharedKey]);

  // Auto scroll to newest message
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, peerTyping]);

  // Throttled typing status update (>= 1.5s interval, never per keystroke!)
  const emitTyping = useCallback(
    (isTyping: boolean) => {
      const now = Date.now();
      if (isTyping && now - lastTypingWriteRef.current < 1500) return;
      lastTypingWriteRef.current = now;
      setTypingState(chat.id, myProfile.uid, isTyping);
    },
    [chat.id, myProfile.uid]
  );

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (val.trim().length > 0) {
      emitTyping(true);
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = window.setTimeout(() => emitTyping(false), 3500);
    } else {
      emitTyping(false);
    }
  };

  const sendEncryptedMessage = useCallback(
    async (
      type: MessageDoc['type'],
      plaintextPayload: string,
      previewPlaintext: string,
      mediaPath = ''
    ) => {
      if (!sharedKey || !peerUid) return;
      const envelope = await encryptText(sharedKey, plaintextPayload);
      const previewEnvelope = await encryptText(
        sharedKey,
        truncatePreview(previewPlaintext, 64)
      );
      const now = Date.now();
      const messageId = `msg_${now}_${Math.random().toString(36).slice(2, 8)}`;

      addMessage(chat.id, {
        id: messageId,
        senderId: myProfile.uid,
        receiverId: peerUid,
        type,
        ciphertext: envelope.ciphertext.slice(0, 12000),
        iv: envelope.iv.slice(0, 128),
        encryptionVersion: ENCRYPTION_VERSION,
        senderKeyFingerprint: identityKeyPair.fingerprint,
        mediaPath: mediaPath.slice(0, 500),
        status: 'sent',
        reaction: '',
        deleted: false,
        createdAt: now,
        updatedAt: now,
      });

      updateChat(chat.id, {
        lastMessageCiphertext: previewEnvelope.ciphertext.slice(0, 4000),
        lastMessageIv: previewEnvelope.iv.slice(0, 128),
        lastMessageType: type,
        lastMessageSenderId: myProfile.uid,
        lastMessageAt: now,
      });
      addChatUnread(chat.id, peerUid);
    },
    [sharedKey, peerUid, chat.id, myProfile.uid, identityKeyPair.fingerprint]
  );

  const handleSendText = async () => {
    const clean = draft.trim();
    if (!clean || sending || !sharedKey) return;
    setSending(true);
    setUploadError(null);
    setShowEmoji(false);
    emitTyping(false);
    setDraft('');
    try {
      await sendEncryptedMessage('text', clean, clean);
    } catch {
      setDraft(clean);
      setUploadError('Message failed to send. Please check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const handleUploadEncryptedFile = async (
    file: File | Blob,
    kind: 'image' | 'audio' | 'file',
    fileName: string,
    mimeType: string,
    durationSec?: number
  ) => {
    if (!sharedKey) return;
    setUploadError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Attachments must be 15 MB or smaller.');
      return;
    }

    setUploadingLabel(
      kind === 'image' ? 'Encrypting & sending image…' : kind === 'audio' ? 'Sending voice note…' : 'Encrypting & sending file…'
    );
    try {
      const buffer = await file.arrayBuffer();
      const { encryptedBytes, fileKeyBase64, fileIvBase64 } = await encryptBinary(buffer);
      const mediaId = `${chat.id}_${myProfile.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const url = await saveEncryptedMediaBlob(mediaId, encryptedBytes);

      const mediaPayload: MediaMessagePayload = {
        kind,
        url,
        fileKeyBase64,
        fileIvBase64,
        fileName,
        mimeType,
        size: file.size,
        durationSec,
      };
      const preview =
        kind === 'image' ? 'Photo' : kind === 'audio' ? 'Voice message' : `File: ${fileName}`;

      await sendEncryptedMessage(kind, JSON.stringify(mediaPayload), preview, url);
    } catch {
      setUploadError(
        'Could not save the encrypted attachment on this device. Please try a smaller file.'
      );
    } finally {
      setUploadingLabel(null);
    }
  };

  const startRecording = async () => {
    setUploadError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      recordChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      recorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordSec(0);
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 500);
    } catch {
      setUploadError('Microphone permission is needed to record voice messages.');
    }
  };

  const stopRecording = (send: boolean) => {
    const recorder = recorderRef.current;
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const elapsed = Math.max(1, Math.floor((Date.now() - recordStartRef.current) / 1000));
    setIsRecording(false);
    setRecordSec(0);
    if (!recorder) return;

    if (send) {
      recorder.onstop = () => {
        recorder.stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          void handleUploadEncryptedFile(blob, 'audio', 'voice-note.webm', blob.type, elapsed);
        }
      };
    }
    recorder.stop();
    recorderRef.current = null;
  };

  const handleReact = async (msg: MessageDoc, emoji: string) => {
    setActiveActionMsgId(null);
    const next = msg.reaction === emoji ? '' : emoji;
    updateMessage(chat.id, msg.id, { reaction: next });
  };

  const handleDeleteMessage = async (msg: MessageDoc) => {
    setActiveActionMsgId(null);
    updateMessage(chat.id, msg.id, {
      deleted: true,
      ciphertext: '',
      iv: '',
      mediaPath: '',
    });
  };

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#0D1512]">
      {/* Chat header */}
      <header className="flex h-[68px] shrink-0 items-center justify-between gap-3 border-b border-black/8 dark:border-white/10 bg-white dark:bg-[#121C19] px-3 sm:px-5 pt-safe">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to conversations"
            className="flex md:hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#3F4E49] dark:text-[#C4D3CE] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <Avatar
            name={peerName}
            photoURL={peerPhoto}
            size="md"
            showOnline
            isOnline={peerProfile?.isOnline}
          />
          <div className="min-w-0">
            <h2 className="font-display text-[15px] font-semibold text-[#111917] dark:text-[#ECF1EF] truncate">
              {peerName}
            </h2>
            <p className="text-xs text-[#546560] dark:text-[#8FA39C] truncate">
              {peerTyping
                ? 'Typing…'
                : peerProfile?.isOnline
                ? 'Online'
                : 'End-to-end encrypted'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSafetyModal(true)}
            disabled={!peerProfile}
            aria-label="Verify end-to-end encryption safety number"
            title="Verify encryption"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#0F3D34] dark:text-[#8FC0B2] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 transition-colors"
          >
            <ShieldCheck className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => peerProfile && onStartCall(peerProfile)}
            disabled={!peerProfile}
            aria-label={`Start voice call with ${peerName}`}
            title="Voice call"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E3F0EC] dark:bg-[#1C332C] text-[#0F3D34] dark:text-[#8FC0B2] hover:bg-[#CFE5DE] dark:hover:bg-[#244239] disabled:opacity-40 transition-colors"
          >
            <Phone className="h-4.5 w-4.5" />
          </button>
        </div>
      </header>

      {/* Message timeline */}
      <div className="chat-wallpaper flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2">
        <div className="mx-auto mb-4 flex max-w-md items-center justify-center gap-2 rounded-xl bg-white/80 dark:bg-[#15201D]/90 border border-black/6 dark:border-white/8 px-3.5 py-2 text-center text-[11px] text-[#4F5E59] dark:text-[#9EB0AA] backdrop-blur-xs">
          <Lock className="h-3.5 w-3.5 text-[#0F3D34] dark:text-[#8FC0B2] shrink-0" />
          <span>Messages, photos, and voice notes are end-to-end encrypted on your device.</span>
        </div>

        {!sharedKey && peerProfile && (
          <div className="py-6 text-center text-xs text-[#546560] dark:text-[#8FA39C]">
            Establishing encrypted session…
          </div>
        )}

        {messages.map((msg) => {
          const isMine = msg.senderId === myProfile.uid;
          const decoded = decryptedMap[msg.id];
          const timeStr = formatMessageTime(new Date(msg.createdAt ?? Date.now()));

          return (
            <div
              key={msg.id}
              className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
            >
              <div className="relative max-w-[82%] sm:max-w-[68%]">
                {/* Quick action popover */}
                {!msg.deleted && activeActionMsgId === msg.id && (
                  <div
                    className={`absolute -top-11 z-20 flex items-center gap-1 rounded-xl bg-white dark:bg-[#192622] border border-black/10 dark:border-white/12 px-2 py-1 shadow-lg ${
                      isMine ? 'right-0' : 'left-0'
                    }`}
                  >
                    {REACTION_CHOICES.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => void handleReact(msg, em)}
                        className="h-7 w-7 rounded-lg text-sm hover:bg-black/6 dark:hover:bg-white/10"
                      >
                        {em}
                      </button>
                    ))}
                    {isMine && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteMessage(msg)}
                        aria-label="Delete message"
                        className="ml-1 flex h-7 w-7 items-center justify-center rounded-lg text-[#B42318] dark:text-[#F97066] hover:bg-[#FEF3F2] dark:hover:bg-[#3A1715]/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                <div
                  onClick={() =>
                    !msg.deleted &&
                    setActiveActionMsgId((cur) => (cur === msg.id ? null : msg.id))
                  }
                  className={`rounded-2xl px-3.5 py-2 shadow-[0_1px_1px_rgba(0,0,0,0.04)] cursor-pointer transition-colors ${
                    msg.deleted
                      ? 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6B7C76] dark:text-[#8FA39C] italic'
                      : isMine
                      ? 'bg-[#0F3D34] text-white rounded-br-md'
                      : 'bg-white dark:bg-[#17231F] text-[#111917] dark:text-[#ECF1EF] border border-black/5 dark:border-white/6 rounded-bl-md'
                  }`}
                >
                  {msg.deleted ? (
                    <span className="text-sm">Message deleted</span>
                  ) : decoded?.error ? (
                    <span className="text-xs opacity-80 italic">
                      Encrypted with a previous device key and cannot be decrypted here.
                    </span>
                  ) : msg.type === 'text' || msg.type === 'call' ? (
                    <p className="text-[14.5px] leading-relaxed whitespace-pre-wrap break-words">
                      {decoded?.text ?? 'Decrypting…'}
                    </p>
                  ) : decoded?.media ? (
                    <EncryptedMediaMessage payload={decoded.media} isMine={isMine} />
                  ) : (
                    <span className="text-xs opacity-75">Decrypting attachment…</span>
                  )}

                  <div
                    className={`mt-1 flex items-center justify-end gap-1 text-[10.5px] tabular-nums ${
                      isMine && !msg.deleted
                        ? 'text-white/70'
                        : 'text-[#6B7C76] dark:text-[#8FA39C]'
                    }`}
                  >
                    <span>{timeStr}</span>
                    {isMine && !msg.deleted && (
                      msg.status === 'read' ? (
                        <CheckCheck className="h-3.5 w-3.5 text-[#8FC0B2]" aria-label="Read" />
                      ) : msg.status === 'delivered' ? (
                        <CheckCheck className="h-3.5 w-3.5 opacity-75" aria-label="Delivered" />
                      ) : (
                        <Check className="h-3.5 w-3.5 opacity-75" aria-label="Sent" />
                      )
                    )}
                  </div>
                </div>

                {msg.reaction && !msg.deleted && (
                  <button
                    type="button"
                    onClick={() => void handleReact(msg, msg.reaction)}
                    aria-label={`Remove reaction ${msg.reaction}`}
                    className={`-mt-2.5 flex items-center rounded-full bg-white dark:bg-[#192622] border border-black/10 dark:border-white/12 px-1.5 py-0.5 text-xs shadow-xs ${
                      isMine ? 'ml-auto mr-1' : 'mr-auto ml-1'
                    }`}
                  >
                    {msg.reaction}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {peerTyping && (
          <div className="flex items-start">
            <div className="rounded-2xl rounded-bl-md bg-white dark:bg-[#17231F] border border-black/5 dark:border-white/6 px-4 py-2.5 text-xs text-[#546560] dark:text-[#9EB0AA]">
              {peerName} is typing…
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Status notices */}
      {(uploadingLabel || uploadError) && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2 text-xs ${
            uploadError
              ? 'bg-[#FEF3F2] dark:bg-[#3A1715] text-[#912018] dark:text-[#FCA5A5]'
              : 'bg-[#E3F0EC] dark:bg-[#1C332C] text-[#0F3D34] dark:text-[#8FC0B2]'
          }`}
        >
          <span>{uploadError || uploadingLabel}</span>
          {uploadError && (
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss error"
              className="p-0.5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Composer */}
      <div className="relative shrink-0 border-t border-black/8 dark:border-white/10 bg-white dark:bg-[#121C19] px-3 sm:px-4 py-2.5 pb-safe">
        {/* Emoji picker popover */}
        {showEmoji && (
          <div className="absolute bottom-full left-3 mb-2 w-64 rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#17231F] p-3 shadow-xl grid grid-cols-8 gap-1">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setDraft((d) => d + emoji)}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-base hover:bg-black/6 dark:hover:bg-white/10"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Attachment menu */}
        {showAttachMenu && (
          <div className="absolute bottom-full left-12 mb-2 rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#17231F] p-1.5 shadow-xl space-y-1 min-w-[170px]">
            <button
              type="button"
              onClick={() => {
                setShowAttachMenu(false);
                imageInputRef.current?.click();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[#111917] dark:text-[#ECF1EF] hover:bg-black/5 dark:hover:bg-white/10"
            >
              <ImageIcon className="h-4 w-4 text-[#0F3D34] dark:text-[#8FC0B2]" />
              <span>Encrypted photo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAttachMenu(false);
                fileInputRef.current?.click();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[#111917] dark:text-[#ECF1EF] hover:bg-black/5 dark:hover:bg-white/10"
            >
              <FileText className="h-4 w-4 text-[#0F3D34] dark:text-[#8FC0B2]" />
              <span>Document or file</span>
            </button>
          </div>
        )}

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleUploadEncryptedFile(f, 'image', f.name, f.type);
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleUploadEncryptedFile(f, 'file', f.name, f.type || 'application/octet-stream');
          }}
        />

        {isRecording ? (
          <div className="flex items-center gap-3 py-1">
            <button
              type="button"
              onClick={() => stopRecording(false)}
              aria-label="Cancel voice recording"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#B42318] dark:text-[#F97066] hover:bg-[#FEF3F2] dark:hover:bg-[#3A1715]/50"
            >
              <Trash2 className="h-5 w-5" />
            </button>
            <div className="flex flex-1 items-center gap-2.5 rounded-xl bg-[#FEF3F2] dark:bg-[#3A1715]/40 px-4 py-2.5 text-sm text-[#912018] dark:text-[#FCA5A5]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D92D20] animate-pulse" />
              <span className="font-mono tabular-nums font-medium">
                {formatCallDuration(recordSec)}
              </span>
              <span className="text-xs opacity-80">Recording encrypted voice note…</span>
            </div>
            <button
              type="button"
              onClick={() => stopRecording(true)}
              aria-label="Send voice note"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0F3D34] text-white hover:bg-[#164F44]"
            >
              <Square className="h-4 w-4 fill-current" />
            </button>
          </div>
        ) : (
          <div className="flex items-end gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setShowEmoji((v) => !v);
                setShowAttachMenu(false);
              }}
              aria-label="Toggle emoji picker"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#546560] dark:text-[#9EB0AA] hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Smile className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAttachMenu((v) => !v);
                setShowEmoji(false);
              }}
              aria-label="Attach encrypted media"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#546560] dark:text-[#9EB0AA] hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Paperclip className="h-5 w-5" />
            </button>

            <textarea
              rows={1}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendText();
                }
              }}
              onBlur={() => emitTyping(false)}
              disabled={!sharedKey}
              placeholder={sharedKey ? 'Write an encrypted message…' : 'Connecting…'}
              aria-label="Message input"
              className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-black/8 dark:border-white/10 bg-[#F6F7F5] dark:bg-[#0D1512] px-3.5 py-2.5 text-sm text-[#111917] dark:text-[#ECF1EF] placeholder:text-[#7D8E88] focus:border-[#0F3D34] dark:focus:border-[#5FA08E] focus:outline-none"
            />

            {draft.trim().length > 0 ? (
              <button
                type="button"
                onClick={() => void handleSendText()}
                disabled={sending || !sharedKey}
                aria-label="Send message"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0F3D34] text-white hover:bg-[#164F44] disabled:opacity-50 transition-colors"
              >
                <Send className="h-4.5 w-4.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startRecording()}
                disabled={!sharedKey}
                aria-label="Record voice note"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0F3D34] text-white hover:bg-[#164F44] disabled:opacity-50 transition-colors"
              >
                <Mic className="h-4.5 w-4.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {showSafetyModal && peerProfile && (
        <SafetyNumberModal
          myName={myProfile.displayName}
          myPublicKeyJwk={identityKeyPair.publicKeyJwk}
          myFingerprint={identityKeyPair.fingerprint}
          peerName={peerName}
          peerPublicKeyJwk={peerProfile.publicKeyJwk}
          peerFingerprint={peerProfile.keyFingerprint}
          onClose={() => setShowSafetyModal(false)}
        />
      )}
    </div>
  );
}
