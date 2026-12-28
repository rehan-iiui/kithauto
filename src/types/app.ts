export type ThemeMode = 'light' | 'dark' | 'system';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  nameLower: string;
  bio: string;
  photoURL: string;
  publicKeyJwk: string;
  keyFingerprint: string;
  discoverable: boolean;
  isOnline: boolean;
  lastSeen: number | null;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface PrivateUser {
  uid: string;
  email: string;
  displayName: string;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  theme: ThemeMode;
  createdAt: number | null;
  updatedAt: number | null;
}

export type FriendRequestStatus = 'pending' | 'accepted' | 'declined';

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  participantIds: string[];
  fromName: string;
  fromPhotoURL: string;
  toName: string;
  toPhotoURL: string;
  status: FriendRequestStatus;
  createdAt: number | null;
  updatedAt: number | null;
}

export type MessageType = 'text' | 'image' | 'audio' | 'file' | 'call';
export type MessageStatus = 'sent' | 'delivered' | 'read';

export interface ChatDoc {
  id: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  participantPhotos: Record<string, string>;
  lastMessageCiphertext: string;
  lastMessageIv: string;
  lastMessageType: 'none' | MessageType;
  lastMessageSenderId: string;
  lastMessageAt: number | null;
  unreadBy: string[];
  createdAt: number | null;
  updatedAt: number | null;
}

export interface MessageDoc {
  id: string;
  senderId: string;
  receiverId: string;
  type: MessageType;
  ciphertext: string;
  iv: string;
  encryptionVersion: 'ecdh-p256-aes256gcm-v1' | 'system';
  senderKeyFingerprint: string;
  mediaPath: string;
  status: MessageStatus;
  reaction: string;
  deleted: boolean;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface TypingDoc {
  uid: string;
  isTyping: boolean;
  updatedAt: number | null;
}

export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'ended' | 'missed';

export interface CallSessionDoc {
  id: string;
  callerId: string;
  calleeId: string;
  participantIds: string[];
  callerName: string;
  callerPhotoURL: string;
  calleeName: string;
  calleePhotoURL: string;
  status: CallStatus;
  offerSdp: string;
  answerSdp: string;
  durationSec: number;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface IceCandidateDoc {
  id: string;
  senderId: string;
  candidate: string;
  sdpMid: string;
  sdpMLineIndex: number;
  createdAt: number | null;
}
