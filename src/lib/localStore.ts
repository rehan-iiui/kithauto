/**
 * Local persistent data store + cross-tab real-time sync (BroadcastChannel + storage event)
 * + IndexedDB encrypted media blob store. Replaces Firebase completely with zero billing.
 */

import type {
  CallSessionDoc,
  ChatDoc,
  FriendRequest,
  IceCandidateDoc,
  MessageDoc,
  PrivateUser,
  PublicProfile,
  TypingDoc,
} from '../types/app';
import { normalizeName } from '../utils/chatHelpers';

interface KithLocalDb {
  publicProfiles: Record<string, PublicProfile>;
  users: Record<string, PrivateUser>;
  friendRequests: Record<string, FriendRequest>;
  chats: Record<string, ChatDoc>;
  messages: Record<string, Record<string, MessageDoc>>;
  typing: Record<string, Record<string, TypingDoc>>;
  calls: Record<string, CallSessionDoc>;
  callerCandidates: Record<string, Record<string, IceCandidateDoc>>;
  calleeCandidates: Record<string, Record<string, IceCandidateDoc>>;
}

const DB_STORAGE_KEY = 'kith-local-db-v1';
const CHANNEL_NAME = 'kith-realtime-sync-v1';
const MEDIA_DB_NAME = 'kith-media-store';
const MEDIA_DB_VERSION = 1;
const MEDIA_STORE_NAME = 'blobs';

type SyncListener = () => void;

const listeners = new Set<SyncListener>();
let channel: BroadcastChannel | null = null;
let initializedListeners = false;

function emptyDb(): KithLocalDb {
  return {
    publicProfiles: {},
    users: {},
    friendRequests: {},
    chats: {},
    messages: {},
    typing: {},
    calls: {},
    callerCandidates: {},
    calleeCandidates: {},
  };
}

function readDb(): KithLocalDb {
  if (typeof window === 'undefined') return emptyDb();
  try {
    const raw = window.localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw) as Partial<KithLocalDb>;
    return {
      publicProfiles: parsed.publicProfiles || {},
      users: parsed.users || {},
      friendRequests: parsed.friendRequests || {},
      chats: parsed.chats || {},
      messages: parsed.messages || {},
      typing: parsed.typing || {},
      calls: parsed.calls || {},
      callerCandidates: parsed.callerCandidates || {},
      calleeCandidates: parsed.calleeCandidates || {},
    };
  } catch {
    return emptyDb();
  }
}

function notifyAll(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // keep notifying other listeners
    }
  });
}

function ensureSyncListeners(): void {
  if (initializedListeners || typeof window === 'undefined') return;
  initializedListeners = true;

  if ('BroadcastChannel' in window) {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = () => notifyAll();
  }
  window.addEventListener('storage', (e) => {
    if (e.key === DB_STORAGE_KEY) {
      notifyAll();
    }
  });
}

function writeDb(db: KithLocalDb): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // quota or privacy mode fallback
  }
  notifyAll();
  try {
    channel?.postMessage({ type: 'db_updated', at: Date.now() });
  } catch {
    // ignore closed channel
  }
}

export function subscribeStore(listener: SyncListener): () => void {
  ensureSyncListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Public profiles & Find-by-Name search (unchanged search contract)
export function getPublicProfile(uid: string): PublicProfile | null {
  return readDb().publicProfiles[uid] ?? null;
}

export function savePublicProfile(profile: PublicProfile): void {
  const db = readDb();
  db.publicProfiles[profile.uid] = profile;
  writeDb(db);
}

export function updatePublicProfile(
  uid: string,
  patch: Partial<PublicProfile>
): PublicProfile | null {
  const db = readDb();
  const existing = db.publicProfiles[uid];
  if (!existing) return null;
  const next: PublicProfile = { ...existing, ...patch, updatedAt: Date.now() };
  db.publicProfiles[uid] = next;
  writeDb(db);
  return next;
}

export function searchPublicProfilesByName(
  rawTerm: string,
  excludeUid: string,
  maxResults = 20
): PublicProfile[] {
  const term = normalizeName(rawTerm);
  const all = Object.values(readDb().publicProfiles).filter(
    (p) => p.discoverable && p.uid !== excludeUid
  );
  const filtered = term
    ? all.filter((p) => p.nameLower.startsWith(term) || p.nameLower.includes(term))
    : all;
  return filtered
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .slice(0, maxResults);
}

// Private user preferences
export function getPrivateUser(uid: string): PrivateUser | null {
  return readDb().users[uid] ?? null;
}

export function savePrivateUser(user: PrivateUser): void {
  const db = readDb();
  db.users[user.uid] = user;
  writeDb(db);
}

export function updatePrivateUser(
  uid: string,
  patch: Partial<PrivateUser>
): PrivateUser | null {
  const db = readDb();
  const existing = db.users[uid];
  if (!existing) return null;
  const next: PrivateUser = { ...existing, ...patch, updatedAt: Date.now() };
  db.users[uid] = next;
  writeDb(db);
  return next;
}

// Friend requests
export function listFriendRequestsForUser(uid: string): FriendRequest[] {
  return Object.values(readDb().friendRequests).filter((r) =>
    r.participantIds.includes(uid)
  );
}

export function upsertFriendRequest(req: FriendRequest): void {
  const db = readDb();
  db.friendRequests[req.id] = req;
  writeDb(db);
}

export function updateFriendRequestStatus(
  id: string,
  status: FriendRequest['status']
): void {
  const db = readDb();
  const existing = db.friendRequests[id];
  if (!existing) return;
  db.friendRequests[id] = { ...existing, status, updatedAt: Date.now() };
  writeDb(db);
}

// Chats
export function getChat(chatId: string): ChatDoc | null {
  return readDb().chats[chatId] ?? null;
}

export function listChatsForUser(uid: string): ChatDoc[] {
  return Object.values(readDb().chats)
    .filter((c) => c.participantIds.includes(uid))
    .sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0));
}

export function saveChat(chat: ChatDoc): void {
  const db = readDb();
  db.chats[chat.id] = chat;
  writeDb(db);
}

export function updateChat(chatId: string, patch: Partial<ChatDoc>): void {
  const db = readDb();
  const existing = db.chats[chatId];
  if (!existing) return;
  db.chats[chatId] = { ...existing, ...patch, updatedAt: Date.now() };
  writeDb(db);
}

export function clearChatUnread(chatId: string, uid: string): void {
  const db = readDb();
  const existing = db.chats[chatId];
  if (!existing || !existing.unreadBy.includes(uid)) return;
  db.chats[chatId] = {
    ...existing,
    unreadBy: existing.unreadBy.filter((id) => id !== uid),
    updatedAt: Date.now(),
  };
  writeDb(db);
}

export function addChatUnread(chatId: string, uid: string): void {
  const db = readDb();
  const existing = db.chats[chatId];
  if (!existing) return;
  if (!existing.unreadBy.includes(uid)) {
    db.chats[chatId] = {
      ...existing,
      unreadBy: [...existing.unreadBy, uid].slice(0, 2),
      updatedAt: Date.now(),
    };
    writeDb(db);
  }
}

// Messages
export function listMessages(chatId: string): MessageDoc[] {
  const bucket = readDb().messages[chatId] || {};
  return Object.values(bucket).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
}

export function addMessage(chatId: string, msg: MessageDoc): void {
  const db = readDb();
  if (!db.messages[chatId]) db.messages[chatId] = {};
  db.messages[chatId][msg.id] = msg;
  writeDb(db);
}

export function updateMessage(
  chatId: string,
  messageId: string,
  patch: Partial<MessageDoc>
): void {
  const db = readDb();
  const existing = db.messages[chatId]?.[messageId];
  if (!existing) return;
  db.messages[chatId][messageId] = { ...existing, ...patch, updatedAt: Date.now() };
  writeDb(db);
}

export function markIncomingMessagesRead(chatId: string, receiverUid: string): void {
  const db = readDb();
  const bucket = db.messages[chatId];
  if (!bucket) return;
  let changed = false;
  const now = Date.now();
  Object.values(bucket).forEach((m) => {
    if (m.receiverId === receiverUid && m.status !== 'read') {
      bucket[m.id] = { ...m, status: 'read', updatedAt: now };
      changed = true;
    }
  });
  if (changed) writeDb(db);
}

// Typing indicator
export function getTypingState(chatId: string, uid: string): TypingDoc | null {
  return readDb().typing[chatId]?.[uid] ?? null;
}

export function setTypingState(chatId: string, uid: string, isTyping: boolean): void {
  const db = readDb();
  if (!db.typing[chatId]) db.typing[chatId] = {};
  db.typing[chatId][uid] = { uid, isTyping, updatedAt: Date.now() };
  writeDb(db);
}

// Calls & WebRTC ICE candidates
export function getCall(callId: string): CallSessionDoc | null {
  return readDb().calls[callId] ?? null;
}

export function listCallsForUser(uid: string): CallSessionDoc[] {
  return Object.values(readDb().calls)
    .filter((c) => c.participantIds.includes(uid))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .slice(0, 30);
}

export function saveCall(call: CallSessionDoc): void {
  const db = readDb();
  db.calls[call.id] = call;
  writeDb(db);
}

export function updateCall(callId: string, patch: Partial<CallSessionDoc>): void {
  const db = readDb();
  const existing = db.calls[callId];
  if (!existing) return;
  db.calls[callId] = { ...existing, ...patch, updatedAt: Date.now() };
  writeDb(db);
}

export function addIceCandidate(
  side: 'caller' | 'callee',
  callId: string,
  candidate: IceCandidateDoc
): void {
  const db = readDb();
  const key = side === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  if (!db[key][callId]) db[key][callId] = {};
  db[key][callId][candidate.id] = candidate;
  writeDb(db);
}

export function listIceCandidates(
  side: 'caller' | 'callee',
  callId: string
): IceCandidateDoc[] {
  const key = side === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  const bucket = readDb()[key][callId] || {};
  return Object.values(bucket).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
}

// IndexedDB encrypted media blob storage (replaces Cloud Storage locally)
function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        db.createObjectStore(MEDIA_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveEncryptedMediaBlob(
  mediaId: string,
  bytes: Uint8Array
): Promise<string> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_STORE_NAME).put(bytes.slice().buffer, mediaId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return `idb://${mediaId}`;
}

export async function loadEncryptedMediaBlob(url: string): Promise<ArrayBuffer> {
  if (!url.startsWith('idb://')) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Download failed');
    return res.arrayBuffer();
  }
  const mediaId = url.slice('idb://'.length);
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
    const req = tx.objectStore(MEDIA_STORE_NAME).get(mediaId);
    req.onsuccess = () => {
      const buf = req.result as ArrayBuffer | undefined;
      if (!buf) reject(new Error('Media blob not found on this device.'));
      else resolve(buf);
    };
    req.onerror = () => reject(req.error);
  });
}
