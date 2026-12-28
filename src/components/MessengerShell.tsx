import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Lock,
  MessageSquare,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Search,
  Settings,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useVoiceCall } from '../hooks/useVoiceCall';
import { playMessageChime } from '../lib/audio';
import {
  getChat,
  getPublicProfile,
  listChatsForUser,
  listFriendRequestsForUser,
  saveChat,
  subscribeStore,
  updateFriendRequestStatus,
  upsertFriendRequest,
} from '../lib/localStore';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showBackgroundNotification,
} from '../lib/notifications';
import type { ChatDoc, FriendRequest, PublicProfile } from '../types/app';
import { decryptText, deriveSharedAesKey } from '../utils/crypto';
import {
  formatCallDuration,
  formatChatListTime,
  getChatId,
  getRequestId,
  shouldNotifyUser,
} from '../utils/chatHelpers';
import { AddFriendModal } from './AddFriendModal';
import { Avatar } from './Avatar';
import { CallOverlay } from './CallOverlay';
import { ChatPane } from './ChatPane';
import { SettingsPanel } from './SettingsPanel';
import emptyChatImg from '../assets/images/chat_empty_art_1798459981241.jpg';

type SidebarTab = 'chats' | 'calls' | 'settings';

export function MessengerShell() {
  const { publicProfile, privateUser, identityKeyPair, updateMyPreferences } = useAuth();
  const [activeTab, setActiveTab] = useState<SidebarTab>('chats');
  const [chats, setChats] = useState<ChatDoc[]>([]);
  const [chatPreviews, setChatPreviews] = useState<Record<string, string>>({});
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [peerProfiles, setPeerProfiles] = useState<Record<string, PublicProfile>>({});
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('chat');
  });
  const [filterQuery, setFilterQuery] = useState('');
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [notifBannerDismissed, setNotifBannerDismissed] = useState(false);
  const [notifPerm, setNotifPerm] = useState(getNotificationPermission());

  const lastSeenChatTimesRef = useRef<Record<string, number>>({});
  const initializedChatsRef = useRef(false);
  const activeChatIdRef = useRef<string | null>(activeChatId);
  activeChatIdRef.current = activeChatId;
  const peerProfilesRef = useRef<Record<string, PublicProfile>>(peerProfiles);
  peerProfilesRef.current = peerProfiles;

  const voiceCall = useVoiceCall({
    myProfile: publicProfile,
    soundEnabled: privateUser?.soundEnabled ?? true,
    notificationsEnabled: privateUser?.notificationsEnabled ?? true,
  });

  // Handle Service Worker notification clicks targeting a specific chat
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'OPEN_CHAT' && event.data?.chatId) {
        setActiveTab('chats');
        setActiveChatId(String(event.data.chatId));
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, []);

  // Listen to my chats in real time across tabs + trigger background OS notifications
  useEffect(() => {
    if (!publicProfile || !identityKeyPair) return;

    const syncChats = () => {
      const list = listChatsForUser(publicProfile.uid).slice(0, 50);
      setChats(list);

      // Refresh peer public profiles (needed for E2EE keys & live status)
      const neededUids = new Set<string>();
      list.forEach((c) => {
        const other = c.participantIds.find((id) => id !== publicProfile.uid);
        if (other) neededUids.add(other);
      });

      const resolvedUpdates: Record<string, PublicProfile> = {};
      neededUids.forEach((otherUid) => {
        const profile = getPublicProfile(otherUid);
        if (profile) {
          resolvedUpdates[otherUid] = profile;
        }
      });
      if (Object.keys(resolvedUpdates).length > 0) {
        setPeerProfiles((prev) => ({ ...prev, ...resolvedUpdates }));
        peerProfilesRef.current = { ...peerProfilesRef.current, ...resolvedUpdates };
      }

      // Decrypt chat list previews & fire OS notification for genuinely new messages
      list.forEach((c) => {
        const otherUid = c.participantIds.find((id) => id !== publicProfile.uid) || '';
        const msgMs = c.lastMessageAt ?? 0;
        const prevMs = lastSeenChatTimesRef.current[c.id] ?? 0;
        const isNew = initializedChatsRef.current && msgMs > prevMs;
        lastSeenChatTimesRef.current[c.id] = Math.max(prevMs, msgMs);

        if (!c.lastMessageCiphertext || !c.lastMessageIv) {
          setChatPreviews((prev) => ({ ...prev, [c.id]: 'Start an encrypted conversation' }));
          return;
        }

        const resolvedPeer = peerProfilesRef.current[otherUid] || getPublicProfile(otherUid);

        void (async () => {
          let previewText = 'New encrypted message';
          if (resolvedPeer?.publicKeyJwk) {
            try {
              const key = await deriveSharedAesKey(
                identityKeyPair.privateKey,
                resolvedPeer.publicKeyJwk
              );
              previewText = await decryptText(key, {
                ciphertext: c.lastMessageCiphertext,
                iv: c.lastMessageIv,
              });
            } catch {
              previewText = 'Encrypted message';
            }
          }

          setChatPreviews((prev) => ({ ...prev, [c.id]: previewText }));

          if (isNew) {
            const notify = shouldNotifyUser({
              senderId: c.lastMessageSenderId,
              currentUid: publicProfile.uid,
              activeChatId: activeChatIdRef.current,
              incomingChatId: c.id,
              documentHidden: document.visibilityState === 'hidden',
              windowFocused: document.hasFocus(),
              notificationsEnabled: privateUser?.notificationsEnabled ?? true,
            });
            if (notify) {
              const senderName =
                resolvedPeer?.displayName || c.participantNames[c.lastMessageSenderId] || 'Friend';
              if (privateUser?.soundEnabled ?? true) {
                playMessageChime();
              }
              void showBackgroundNotification({
                title: senderName,
                body: previewText,
                chatId: c.id,
                onClickFallback: () => {
                  setActiveTab('chats');
                  setActiveChatId(c.id);
                },
              });
            }
          }
        })();
      });

      initializedChatsRef.current = true;
    };

    syncChats();
    return subscribeStore(syncChats);
  }, [publicProfile?.uid, identityKeyPair?.fingerprint, privateUser?.notificationsEnabled, privateUser?.soundEnabled]);

  // Listen to friend requests
  useEffect(() => {
    if (!publicProfile) return;
    const syncRequests = () => {
      setFriendRequests(listFriendRequestsForUser(publicProfile.uid).slice(0, 50));
    };
    syncRequests();
    return subscribeStore(syncRequests);
  }, [publicProfile?.uid]);

  const ensureChatWithPeer = useCallback(
    async (peer: PublicProfile) => {
      if (!publicProfile) return;
      const chatId = getChatId(publicProfile.uid, peer.uid);
      const existing = getChat(chatId);
      if (!existing) {
        const now = Date.now();
        saveChat({
          id: chatId,
          participantIds: [publicProfile.uid, peer.uid].sort(),
          participantNames: {
            [publicProfile.uid]: publicProfile.displayName,
            [peer.uid]: peer.displayName,
          },
          participantPhotos: {
            [publicProfile.uid]: publicProfile.photoURL,
            [peer.uid]: peer.photoURL,
          },
          lastMessageCiphertext: '',
          lastMessageIv: '',
          lastMessageType: 'none',
          lastMessageSenderId: '',
          lastMessageAt: now,
          unreadBy: [],
          createdAt: now,
          updatedAt: now,
        });
      }
      setPeerProfiles((prev) => ({ ...prev, [peer.uid]: peer }));
      setActiveTab('chats');
      setActiveChatId(chatId);
    },
    [publicProfile]
  );

  const handleSendFriendRequest = useCallback(
    async (peer: PublicProfile) => {
      if (!publicProfile) return;
      const reqId = getRequestId(publicProfile.uid, peer.uid);
      const now = Date.now();
      upsertFriendRequest({
        id: reqId,
        fromUid: publicProfile.uid,
        toUid: peer.uid,
        participantIds: [publicProfile.uid, peer.uid].sort(),
        fromName: publicProfile.displayName,
        fromPhotoURL: publicProfile.photoURL,
        toName: peer.displayName,
        toPhotoURL: peer.photoURL,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });
    },
    [publicProfile]
  );

  const handleAcceptRequest = useCallback(
    async (req: FriendRequest) => {
      if (!publicProfile) return;
      updateFriendRequestStatus(req.id, 'accepted');
      const peer = getPublicProfile(req.fromUid);
      if (peer) {
        await ensureChatWithPeer(peer);
      }
    },
    [publicProfile, ensureChatWithPeer]
  );

  const handleDeclineRequest = useCallback(async (req: FriendRequest) => {
    updateFriendRequestStatus(req.id, 'declined');
  }, []);

  const filteredChats = useMemo(() => {
    if (!publicProfile) return [];
    const term = filterQuery.trim().toLowerCase();
    if (!term) return chats;
    return chats.filter((c) => {
      const other = c.participantIds.find((id) => id !== publicProfile.uid) || '';
      const name = (peerProfiles[other]?.displayName || c.participantNames[other] || '').toLowerCase();
      return name.includes(term);
    });
  }, [chats, filterQuery, peerProfiles, publicProfile]);

  const existingChatPeerIds = useMemo(() => {
    const s = new Set<string>();
    if (!publicProfile) return s;
    chats.forEach((c) => {
      const other = c.participantIds.find((id) => id !== publicProfile.uid);
      if (other) s.add(other);
    });
    return s;
  }, [chats, publicProfile]);

  const incomingRequestCount = useMemo(
    () =>
      friendRequests.filter(
        (r) => r.toUid === publicProfile?.uid && r.status === 'pending'
      ).length,
    [friendRequests, publicProfile?.uid]
  );

  const activeChat = chats.find((c) => c.id === activeChatId) || null;
  const activePeerUid = activeChat?.participantIds.find((id) => id !== publicProfile?.uid) || '';
  const activePeerProfile = activePeerUid ? peerProfiles[activePeerUid] || null : null;

  if (!publicProfile || !identityKeyPair) return null;

  const mobileShowingDetail = Boolean(activeChat && activeTab === 'chats') || activeTab === 'settings';

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#F6F7F5] dark:bg-[#0B1210] text-[#111917] dark:text-[#ECF1EF]">
      {/* Left sidebar */}
      <aside
        className={`flex h-full w-full md:w-[340px] lg:w-[372px] shrink-0 flex-col border-r border-black/8 dark:border-white/10 bg-white dark:bg-[#121C19] ${
          mobileShowingDetail ? 'hidden md:flex' : 'flex'
        }`}
      >
        {/* Brand & actions header */}
        <header className="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-black/6 dark:border-white/8 px-4 pt-safe">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="Kith" className="h-8 w-8 rounded-lg shrink-0" />
            <h1 className="font-display text-lg font-bold tracking-tight text-[#111917] dark:text-[#ECF1EF]">
              Kith
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowAddFriend(true)}
              aria-label="Add friend by name"
              title="Add friend"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[#0F3D34] dark:text-[#8FC0B2] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <UserPlus className="h-5 w-5" />
              {incomingRequestCount > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0F3D34] px-1 text-[10px] font-semibold text-white">
                  {incomingRequestCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab(activeTab === 'settings' ? 'chats' : 'settings');
              }}
              aria-label="Open settings"
              title="Settings"
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                activeTab === 'settings'
                  ? 'bg-[#E3F0EC] dark:bg-[#1C332C] text-[#0F3D34] dark:text-[#8FC0B2]'
                  : 'text-[#546560] dark:text-[#9EB0AA] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Desktop segmented tabs */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:grid grid-cols-2 gap-1 mx-4 mt-3 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] p-1"
        >
          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors ${
              activeTab === 'chats'
                ? 'bg-white dark:bg-[#1A2823] text-[#111917] dark:text-[#ECF1EF] shadow-xs'
                : 'text-[#546560] dark:text-[#9EB0AA] hover:text-[#111917] dark:hover:text-[#ECF1EF]'
            }`}
          >
            Chats
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calls')}
            className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors ${
              activeTab === 'calls'
                ? 'bg-white dark:bg-[#1A2823] text-[#111917] dark:text-[#ECF1EF] shadow-xs'
                : 'text-[#546560] dark:text-[#9EB0AA] hover:text-[#111917] dark:hover:text-[#ECF1EF]'
            }`}
          >
            Calls
          </button>
        </nav>

        {/* Opt-in notification permission banner */}
        {notifPerm === 'default' && !notifBannerDismissed && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-xl bg-[#E3F0EC] dark:bg-[#1A2E28] px-3 py-2.5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="h-4 w-4 text-[#0F3D34] dark:text-[#8FC0B2] shrink-0" />
              <button
                type="button"
                onClick={async () => {
                  const res = await requestNotificationPermission();
                  setNotifPerm(res);
                  if (res === 'granted') {
                    await updateMyPreferences({ notificationsEnabled: true });
                  }
                }}
                className="text-left font-medium text-[#0F3D34] dark:text-[#CBE3DC] hover:underline truncate"
              >
                Enable background message alerts
              </button>
            </div>
            <button
              type="button"
              onClick={() => setNotifBannerDismissed(true)}
              aria-label="Dismiss notification prompt"
              className="p-1 text-[#0F3D34]/70 dark:text-[#8FC0B2]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'calls' ? (
          <div className="flex-1 overflow-y-auto px-2 py-3">
            {voiceCall.callHistory.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                <Phone className="h-8 w-8 text-[#8FA39C]" />
                <p className="mt-3 text-sm font-medium text-[#22302C] dark:text-[#D5E1DD]">
                  No calls yet
                </p>
                <p className="mt-1 text-xs text-[#6B7C76] dark:text-[#8FA39C]">
                  Open any chat and tap the phone icon to start a voice call.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-black/5 dark:divide-white/6">
                {voiceCall.callHistory.map((call) => {
                  const outgoing = call.callerId === publicProfile.uid;
                  const peerUid = outgoing ? call.calleeId : call.callerId;
                  const peerName = outgoing ? call.calleeName : call.callerName;
                  const peerPhoto = outgoing ? call.calleePhotoURL : call.callerPhotoURL;
                  const missed = !outgoing && (call.status === 'missed' || call.status === 'declined');

                  return (
                    <div key={call.id} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
                      <Avatar name={peerName} photoURL={peerPhoto} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-medium truncate ${missed ? 'text-[#B42318] dark:text-[#F97066]' : ''}`}>
                          {peerName}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-[#6B7C76] dark:text-[#8FA39C]">
                          {missed ? (
                            <PhoneMissed className="h-3.5 w-3.5 text-[#B42318]" />
                          ) : outgoing ? (
                            <PhoneOutgoing className="h-3.5 w-3.5" />
                          ) : (
                            <PhoneIncoming className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {call.durationSec > 0
                              ? formatCallDuration(call.durationSec)
                              : call.status}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatChatListTime(call.createdAt ? new Date(call.createdAt) : null)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const peer = peerProfiles[peerUid] || getPublicProfile(peerUid);
                          if (peer) void voiceCall.startCall(peer);
                        }}
                        aria-label={`Call ${peerName} back`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl text-[#0F3D34] dark:text-[#8FC0B2] hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <Phone className="h-4.5 w-4.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Search input */}
            <div className="px-4 pt-3 pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D8E88]" />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Search conversations…"
                  aria-label="Search conversations"
                  className="w-full min-h-[40px] rounded-xl bg-[#F6F7F5] dark:bg-[#0D1512] pl-9 pr-3 text-sm text-[#111917] dark:text-[#ECF1EF] placeholder:text-[#7D8E88] focus:outline-none focus:ring-2 focus:ring-[#0F3D34]/15 dark:focus:ring-[#5FA08E]/20"
                />
              </div>
            </div>

            {/* Conversation list */}
            <div className="flex-1 overflow-y-auto px-2 pb-2">
              {filteredChats.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-8 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E3F0EC] dark:bg-[#1C332C] text-[#0F3D34] dark:text-[#8FC0B2]">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-[#111917] dark:text-[#ECF1EF]">
                    No conversations yet
                  </p>
                  <p className="mt-1 text-xs text-[#6B7C76] dark:text-[#8FA39C]">
                    Search for a friend by name to start an encrypted chat.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddFriend(true)}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0F3D34] px-4 py-2 text-xs font-medium text-white hover:bg-[#164F44] transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Add friend</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredChats.map((chat) => {
                    const otherUid = chat.participantIds.find((id) => id !== publicProfile.uid) || '';
                    const peer = peerProfiles[otherUid];
                    const name = peer?.displayName || chat.participantNames[otherUid] || 'Friend';
                    const photo = peer?.photoURL || chat.participantPhotos[otherUid] || '';
                    const isSelected = chat.id === activeChatId && activeTab === 'chats';
                    const isUnread = chat.unreadBy.includes(publicProfile.uid);
                    const preview = chatPreviews[chat.id] || (chat.lastMessageType === 'none' ? 'Start chatting' : 'Encrypted message');

                    return (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => {
                          setActiveTab('chats');
                          setActiveChatId(chat.id);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors ${
                          isSelected
                            ? 'bg-[#E3F0EC] dark:bg-[#1C332C]'
                            : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <Avatar
                          name={name}
                          photoURL={photo}
                          size="md"
                          showOnline
                          isOnline={peer?.isOnline}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className={`text-sm truncate ${isUnread ? 'font-semibold text-[#111917] dark:text-white' : 'font-medium text-[#111917] dark:text-[#ECF1EF]'}`}>
                              {name}
                            </p>
                            <span className={`text-[11px] tabular-nums shrink-0 ${isUnread ? 'font-semibold text-[#0F3D34] dark:text-[#8FC0B2]' : 'text-[#6B7C76] dark:text-[#8FA39C]'}`}>
                              {formatChatListTime(chat.lastMessageAt ? new Date(chat.lastMessageAt) : null)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p className={`text-xs truncate ${isUnread ? 'font-medium text-[#22302C] dark:text-[#D5E1DD]' : 'text-[#6B7C76] dark:text-[#8FA39C]'}`}>
                              {preview}
                            </p>
                            {isUnread && (
                              <span
                                aria-label="Unread message"
                                className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#0F3D34] dark:bg-[#5FA08E]"
                              />
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* Mobile bottom tab navigation */}
        <nav
          aria-label="Mobile navigation"
          className="grid md:hidden grid-cols-3 border-t border-black/8 dark:border-white/10 bg-white dark:bg-[#121C19] pb-safe"
        >
          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            className={`flex flex-col items-center justify-center min-h-[56px] gap-0.5 text-[11px] font-medium ${
              activeTab === 'chats' ? 'text-[#0F3D34] dark:text-[#8FC0B2]' : 'text-[#6B7C76] dark:text-[#8FA39C]'
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            <span>Chats</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calls')}
            className={`flex flex-col items-center justify-center min-h-[56px] gap-0.5 text-[11px] font-medium ${
              activeTab === 'calls' ? 'text-[#0F3D34] dark:text-[#8FC0B2]' : 'text-[#6B7C76] dark:text-[#8FA39C]'
            }`}
          >
            <Phone className="h-5 w-5" />
            <span>Calls</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`flex flex-col items-center justify-center min-h-[56px] gap-0.5 text-[11px] font-medium ${
              activeTab === 'settings' ? 'text-[#0F3D34] dark:text-[#8FC0B2]' : 'text-[#6B7C76] dark:text-[#8FA39C]'
            }`}
          >
            <Settings className="h-5 w-5" />
            <span>Settings</span>
          </button>
        </nav>

        {/* Signed-in footer bar on desktop */}
        <div className="hidden md:flex items-center justify-between gap-2 border-t border-black/6 dark:border-white/8 px-4 py-3">
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="flex min-w-0 items-center gap-2.5 text-left hover:opacity-80 transition-opacity"
          >
            <Avatar name={publicProfile.displayName} photoURL={publicProfile.photoURL} size="sm" />
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{publicProfile.displayName}</p>
              <p className="text-[11px] text-[#6B7C76] dark:text-[#8FA39C] truncate">
                {publicProfile.bio || 'Available on Kith'}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <main className={`flex-1 h-full min-w-0 ${mobileShowingDetail ? 'flex' : 'hidden md:flex'} flex-col`}>
        {activeTab === 'settings' ? (
          <SettingsPanel onClose={() => setActiveTab('chats')} />
        ) : activeChat ? (
          <ChatPane
            chat={activeChat}
            myProfile={publicProfile}
            peerProfile={activePeerProfile}
            identityKeyPair={identityKeyPair}
            onBack={() => setActiveChatId(null)}
            onStartCall={(peer) => void voiceCall.startCall(peer)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center bg-[#F6F7F5] dark:bg-[#0D1512] p-8 text-center">
            <img
              src={emptyChatImg}
              alt="Calm still life of two ceramic tea cups on pale linen"
              className="w-64 h-48 rounded-2xl object-cover shadow-sm"
            />
            <h2 className="mt-6 font-display text-2xl font-semibold tracking-tight text-[#111917] dark:text-[#ECF1EF]">
              Select a conversation
            </h2>
            <p className="mt-2 max-w-sm text-sm text-[#546560] dark:text-[#9EB0AA] leading-relaxed">
              Add a friend by searching their name to exchange end-to-end encrypted messages, media, and voice calls.
            </p>
            <button
              type="button"
              onClick={() => setShowAddFriend(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0F3D34] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#164F44] transition-colors"
            >
              <UserPlus className="h-4 w-4" />
              <span>Find a friend by name</span>
            </button>
            <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-[#6B7C76] dark:text-[#8FA39C]">
              <Lock className="h-3.5 w-3.5" />
              <span>Your messages stay encrypted end-to-end</span>
            </p>
          </div>
        )}
      </main>

      {showAddFriend && (
        <AddFriendModal
          myProfile={publicProfile}
          friendRequests={friendRequests}
          existingChatPeerIds={existingChatPeerIds}
          onClose={() => setShowAddFriend(false)}
          onSendRequest={handleSendFriendRequest}
          onAcceptRequest={handleAcceptRequest}
          onDeclineRequest={handleDeclineRequest}
          onStartChat={ensureChatWithPeer}
        />
      )}

      <CallOverlay
        myUid={publicProfile.uid}
        activeCall={voiceCall.activeCall}
        incomingCall={voiceCall.incomingCall}
        isConnected={voiceCall.isConnected}
        isMuted={voiceCall.isMuted}
        isMinimized={voiceCall.isMinimized}
        durationSec={voiceCall.durationSec}
        audioLevel={voiceCall.audioLevel}
        error={voiceCall.error}
        onAccept={() => void voiceCall.acceptCall()}
        onDecline={() => void voiceCall.declineCall()}
        onEnd={() => void voiceCall.endCall()}
        onToggleMute={voiceCall.toggleMute}
        onToggleMinimize={() => voiceCall.setIsMinimized((v) => !v)}
        onDismissError={voiceCall.dismissError}
      />
    </div>
  );
}
