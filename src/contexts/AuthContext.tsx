import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getPrivateUser,
  getPublicProfile,
  savePrivateUser,
  savePublicProfile,
  searchPublicProfilesByName,
  updatePrivateUser,
  updatePublicProfile,
} from '../lib/localStore';
import type { AuthUser, PrivateUser, PublicProfile, ThemeMode } from '../types/app';
import {
  generateIdentityKeyPair,
  importEncryptedKeyBackup,
  type IdentityKeyPair,
} from '../utils/crypto';
import { loadLocalKeyPair, saveLocalKeyPair } from '../utils/keyStore';
import { normalizeName, validateDisplayName } from '../utils/chatHelpers';

const SESSION_KEY = 'kith-active-user-v1';

function loadStoredSessionUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return {
      uid: parsed.uid,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : 'Friend',
      photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : '',
    };
  } catch {
    return null;
  }
}

function saveStoredSessionUser(user: AuthUser | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!user) {
      window.localStorage.removeItem(SESSION_KEY);
    } else {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore storage errors
  }
}

interface AuthContextValue {
  user: AuthUser | null;
  authReady: boolean;
  publicProfile: PublicProfile | null;
  privateUser: PrivateUser | null;
  identityKeyPair: IdentityKeyPair | null;
  needsOnboarding: boolean;
  profileLoading: boolean;
  keyMismatchWarning: boolean;
  enterWithFullName: (fullName: string) => Promise<void>;
  completeOnboarding: (
    name: string,
    bio: string,
    backupFileJson?: string,
    backupPassphrase?: string
  ) => Promise<void>;
  updateMyProfile: (updates: {
    displayName?: string;
    bio?: string;
    discoverable?: boolean;
  }) => Promise<void>;
  updateMyPreferences: (updates: {
    notificationsEnabled?: boolean;
    soundEnabled?: boolean;
    theme?: ThemeMode;
  }) => Promise<void>;
  restoreKeyBackup: (backupJson: string, passphrase: string) => Promise<void>;
  regenerateIdentityKey: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(null);
  const [privateUser, setPrivateUser] = useState<PrivateUser | null>(null);
  const [identityKeyPair, setIdentityKeyPair] = useState<IdentityKeyPair | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [keyMismatchWarning, setKeyMismatchWarning] = useState(false);

  const loadUserRecords = useCallback(async (authUser: AuthUser) => {
    setProfileLoading(true);
    setKeyMismatchWarning(false);
    try {
      const pubData = getPublicProfile(authUser.uid);
      const privData = getPrivateUser(authUser.uid);

      if (!pubData || !privData) {
        setPublicProfile(null);
        setPrivateUser(null);
        setIdentityKeyPair(null);
        setNeedsOnboarding(true);
        return;
      }

      let kp = await loadLocalKeyPair(authUser.uid);
      if (!kp) {
        kp = await generateIdentityKeyPair();
        setKeyMismatchWarning(true);
      } else if (kp.fingerprint !== pubData.keyFingerprint) {
        setKeyMismatchWarning(true);
      }

      const updatedPub =
        updatePublicProfile(authUser.uid, {
          isOnline: true,
          lastSeen: Date.now(),
        }) || pubData;

      setPublicProfile(updatedPub);
      setPrivateUser(privData);
      setIdentityKeyPair(kp);
      setNeedsOnboarding(false);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    const stored = loadStoredSessionUser();
    setUser(stored);
    setAuthReady(true);
    if (stored) {
      void loadUserRecords(stored);
    }
  }, [loadUserRecords]);

  useEffect(() => {
    if (!user || needsOnboarding || !publicProfile) return;
    const setPresence = (online: boolean) => {
      updatePublicProfile(user.uid, { isOnline: online, lastSeen: Date.now() });
    };
    const onVisibility = () => setPresence(document.visibilityState === 'visible');
    const onUnload = () => setPresence(false);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [user, needsOnboarding, publicProfile?.uid]);

  const enterWithFullName = useCallback(async (rawName: string) => {
    const validationErr = validateDisplayName(rawName);
    if (validationErr) {
      throw new Error(validationErr);
    }

    const cleanName = rawName.trim().replace(/\s+/g, ' ').slice(0, 60);
    const normalized = normalizeName(cleanName);

    // If a profile with this exact normalized name already exists on this browser, resume it cleanly.
    const existingMatch = searchPublicProfilesByName(normalized, '', 50).find(
      (p) => p.nameLower === normalized
    );

    if (existingMatch && getPrivateUser(existingMatch.uid)) {
      const resumedUser: AuthUser = {
        uid: existingMatch.uid,
        email: '',
        displayName: existingMatch.displayName,
        photoURL: existingMatch.photoURL || '',
      };
      saveStoredSessionUser(resumedUser);
      setUser(resumedUser);
      await loadUserRecords(resumedUser);
      return;
    }

    setProfileLoading(true);
    try {
      const uid = `u_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const kp = await generateIdentityKeyPair();
      await saveLocalKeyPair(uid, kp);

      const now = Date.now();
      const authUser: AuthUser = {
        uid,
        email: '',
        displayName: cleanName,
        photoURL: '',
      };
      const pub: PublicProfile = {
        uid,
        displayName: cleanName,
        nameLower: normalized,
        bio: 'Available on Kith',
        photoURL: '',
        publicKeyJwk: kp.publicKeyJwk,
        keyFingerprint: kp.fingerprint,
        discoverable: true,
        isOnline: true,
        lastSeen: now,
        createdAt: now,
        updatedAt: now,
      };
      const priv: PrivateUser = {
        uid,
        email: '',
        displayName: cleanName,
        notificationsEnabled: true,
        soundEnabled: true,
        theme: 'light',
        createdAt: now,
        updatedAt: now,
      };

      savePublicProfile(pub);
      savePrivateUser(priv);
      saveStoredSessionUser(authUser);

      setUser(authUser);
      setPublicProfile(pub);
      setPrivateUser(priv);
      setIdentityKeyPair(kp);
      setNeedsOnboarding(false);
      setKeyMismatchWarning(false);
    } finally {
      setProfileLoading(false);
    }
  }, [loadUserRecords]);

  const completeOnboarding = useCallback(
    async (
      name: string,
      bio: string,
      backupFileJson?: string,
      backupPassphrase?: string
    ) => {
      if (!user) return;
      const cleanName = name.trim().replace(/\s+/g, ' ').slice(0, 60);
      const cleanBio = bio.trim().slice(0, 160);

      const kp =
        backupFileJson && backupPassphrase
          ? await importEncryptedKeyBackup(backupFileJson, backupPassphrase)
          : await generateIdentityKeyPair();
      await saveLocalKeyPair(user.uid, kp);

      const now = Date.now();
      const pub: PublicProfile = {
        uid: user.uid,
        displayName: cleanName,
        nameLower: normalizeName(cleanName),
        bio: cleanBio || 'Available on Kith',
        photoURL: user.photoURL.slice(0, 500),
        publicKeyJwk: kp.publicKeyJwk,
        keyFingerprint: kp.fingerprint,
        discoverable: true,
        isOnline: true,
        lastSeen: now,
        createdAt: now,
        updatedAt: now,
      };
      const priv: PrivateUser = {
        uid: user.uid,
        email: user.email.slice(0, 254),
        displayName: cleanName,
        notificationsEnabled: true,
        soundEnabled: true,
        theme: 'light',
        createdAt: now,
        updatedAt: now,
      };

      savePublicProfile(pub);
      savePrivateUser(priv);
      saveStoredSessionUser({ ...user, displayName: cleanName });

      setPublicProfile(pub);
      setPrivateUser(priv);
      setIdentityKeyPair(kp);
      setNeedsOnboarding(false);
      setKeyMismatchWarning(false);
    },
    [user]
  );

  const updateMyProfile = useCallback(
    async (updates: { displayName?: string; bio?: string; discoverable?: boolean }) => {
      if (!user || !publicProfile) return;
      const patch: Partial<PublicProfile> = {};
      if (typeof updates.displayName === 'string') {
        const clean = updates.displayName.trim().replace(/\s+/g, ' ').slice(0, 60);
        patch.displayName = clean;
        patch.nameLower = normalizeName(clean);
        updatePrivateUser(user.uid, { displayName: clean });
        saveStoredSessionUser({ ...user, displayName: clean });
      }
      if (typeof updates.bio === 'string') {
        patch.bio = updates.bio.trim().slice(0, 160);
      }
      if (typeof updates.discoverable === 'boolean') {
        patch.discoverable = updates.discoverable;
      }
      const next = updatePublicProfile(user.uid, patch);
      if (next) setPublicProfile(next);
    },
    [user, publicProfile]
  );

  const updateMyPreferences = useCallback(
    async (updates: {
      notificationsEnabled?: boolean;
      soundEnabled?: boolean;
      theme?: ThemeMode;
    }) => {
      if (!user || !privateUser) return;
      const next = updatePrivateUser(user.uid, updates);
      if (next) setPrivateUser(next);
    },
    [user, privateUser]
  );

  const restoreKeyBackup = useCallback(
    async (backupJson: string, passphrase: string) => {
      if (!user) return;
      const kp = await importEncryptedKeyBackup(backupJson, passphrase);
      await saveLocalKeyPair(user.uid, kp);
      const next = updatePublicProfile(user.uid, {
        publicKeyJwk: kp.publicKeyJwk,
        keyFingerprint: kp.fingerprint,
      });
      setIdentityKeyPair(kp);
      setKeyMismatchWarning(false);
      if (next) setPublicProfile(next);
    },
    [user]
  );

  const regenerateIdentityKey = useCallback(async () => {
    if (!user) return;
    const kp = await generateIdentityKeyPair();
    await saveLocalKeyPair(user.uid, kp);
    const next = updatePublicProfile(user.uid, {
      publicKeyJwk: kp.publicKeyJwk,
      keyFingerprint: kp.fingerprint,
    });
    setIdentityKeyPair(kp);
    setKeyMismatchWarning(false);
    if (next) setPublicProfile(next);
  }, [user]);

  const logout = useCallback(async () => {
    if (user) {
      updatePublicProfile(user.uid, { isOnline: false, lastSeen: Date.now() });
    }
    saveStoredSessionUser(null);
    setUser(null);
    setPublicProfile(null);
    setPrivateUser(null);
    setIdentityKeyPair(null);
    setNeedsOnboarding(false);
    setKeyMismatchWarning(false);
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        publicProfile,
        privateUser,
        identityKeyPair,
        needsOnboarding,
        profileLoading,
        keyMismatchWarning,
        enterWithFullName,
        completeOnboarding,
        updateMyProfile,
        updateMyPreferences,
        restoreKeyBackup,
        regenerateIdentityKey,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
