/**
 * Pure deterministic helpers for Kith messaging, validation, formatting, and notification triggers.
 */

export function getChatId(uidA: string, uidB: string): string {
  const sorted = [uidA.trim(), uidB.trim()].sort();
  return `${sorted[0]}_${sorted[1]}`;
}

export function getRequestId(uidA: string, uidB: string): string {
  return getChatId(uidA, uidB);
}

export function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function validateDisplayName(raw: string): string | null {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) {
    return 'Name must be at least 2 characters.';
  }
  if (trimmed.length > 60) {
    return 'Name must be 60 characters or fewer.';
  }
  return null;
}

export function validateEmail(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 'Enter your email address.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Enter a valid email address.';
  }
  if (trimmed.length > 254) {
    return 'Email address is too long.';
  }
  return null;
}

export function validatePassword(raw: string): string | null {
  if (!raw) {
    return 'Enter your password.';
  }
  if (raw.length < 6) {
    return 'Password must be at least 6 characters.';
  }
  return null;
}

export function validateBio(raw: string): string | null {
  if (raw.trim().length > 160) {
    return 'About text must be 160 characters or fewer.';
  }
  return null;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_PALETTE = [
  'bg-[#0F3D34] text-[#F2F7F5]',
  'bg-[#2C5D63] text-[#F2F7F5]',
  'bg-[#4A5D4E] text-[#F4F6F4]',
  'bg-[#5D4E46] text-[#F7F4F2]',
  'bg-[#3E4C59] text-[#F2F4F7]',
  'bg-[#6B5B3E] text-[#FAF7F2]',
];

export function getAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function formatMessageTime(date: Date | null): string {
  if (!date) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatChatListTime(date: Date | null, now = new Date()): string {
  if (!date) return '';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDay) / 86_400_000);
  if (diffDays <= 0) return formatMessageTime(date);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function shouldNotifyUser(params: {
  senderId: string;
  currentUid: string;
  activeChatId: string | null;
  incomingChatId: string;
  documentHidden: boolean;
  windowFocused: boolean;
  notificationsEnabled: boolean;
}): boolean {
  if (!params.notificationsEnabled) return false;
  if (params.senderId === params.currentUid) return false;
  if (params.documentHidden || !params.windowFocused) return true;
  return params.activeChatId !== params.incomingChatId;
}

export function truncatePreview(text: string, maxLength = 72): string {
  const single = text.replace(/\s+/g, ' ').trim();
  if (single.length <= maxLength) return single;
  return `${single.slice(0, maxLength - 1)}…`;
}
