/**
 * End-to-End Encryption core using the Web Crypto API.
 * - Identity keys: ECDH P-256 (private key never leaves the device).
 * - Shared secret: ECDH + HKDF-SHA256 -> AES-256-GCM symmetric key.
 * - Every text message & media attachment uses a fresh random 12-byte IV.
 * - Safety number: deterministic symmetric SHA-256 fingerprint across both public keys.
 */

export const ENCRYPTION_VERSION = 'ecdh-p256-aes256gcm-v1' as const;

export interface IdentityKeyPair {
  publicKey: CryptoKey;
  privateKey: CryptoKey;
  publicKeyJwk: string;
  fingerprint: string;
}

export interface EncryptedEnvelope {
  ciphertext: string; // base64
  iv: string; // base64
}

export interface MediaMessagePayload {
  kind: 'image' | 'audio' | 'file';
  url: string;
  fileKeyBase64: string;
  fileIvBase64: string;
  fileName: string;
  mimeType: string;
  size: number;
  caption?: string;
  durationSec?: number;
}

function getSubtle(): SubtleCrypto {
  if (typeof globalThis.crypto?.subtle !== 'undefined') {
    return globalThis.crypto.subtle;
  }
  throw new Error('Web Crypto API is unavailable in this environment.');
}

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computePublicKeyFingerprint(publicKeyJwk: string): Promise<string> {
  const subtle = getSubtle();
  const parsed = JSON.parse(publicKeyJwk) as JsonWebKey;
  const canonical = `${parsed.kty}|${parsed.crv}|${parsed.x}|${parsed.y}`;
  const hash = await subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const hex = toHex(new Uint8Array(hash)).toUpperCase();
  return `${hex.slice(0, 4)} ${hex.slice(4, 8)} ${hex.slice(8, 12)} ${hex.slice(12, 16)}`;
}

export async function computeSafetyNumber(pubJwkA: string, pubJwkB: string): Promise<string> {
  const subtle = getSubtle();
  const norm = (jwk: string) => {
    const p = JSON.parse(jwk) as JsonWebKey;
    return `${p.kty}|${p.crv}|${p.x}|${p.y}`;
  };
  const pair = [norm(pubJwkA), norm(pubJwkB)].sort().join('::');
  const hash = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(pair)));
  // Produce 30 decimal digits in 6 groups of 5 (WhatsApp/Signal style)
  let digits = '';
  for (let i = 0; i < 30; i++) {
    digits += (hash[i % hash.length] % 10).toString();
  }
  return digits.match(/.{1,5}/g)?.join(' ') ?? digits;
}

export async function generateIdentityKeyPair(): Promise<IdentityKeyPair> {
  const subtle = getSubtle();
  const keyPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const pubJwkObj = await subtle.exportKey('jwk', keyPair.publicKey);
  const publicKeyJwk = JSON.stringify({
    kty: pubJwkObj.kty,
    crv: pubJwkObj.crv,
    x: pubJwkObj.x,
    y: pubJwkObj.y,
  });
  const fingerprint = await computePublicKeyFingerprint(publicKeyJwk);
  return {
    publicKey: keyPair.publicKey,
    privateKey: keyPair.privateKey,
    publicKeyJwk,
    fingerprint,
  };
}

export async function importPublicKeyJwk(publicKeyJwk: string): Promise<CryptoKey> {
  const subtle = getSubtle();
  const jwk = JSON.parse(publicKeyJwk) as JsonWebKey;
  return subtle.importKey(
    'jwk',
    { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true },
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
}

export async function deriveSharedAesKey(
  myPrivateKey: CryptoKey,
  peerPublicKeyJwk: string
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const peerPublicKey = await importPublicKeyJwk(peerPublicKeyJwk);
  const sharedBits = await subtle.deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    myPrivateKey,
    256
  );
  const hkdfKey = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('kith-e2ee-v1-salt'),
      info: new TextEncoder().encode('kith-chat-aes-256-gcm'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptText(
  sharedKey: CryptoKey,
  plaintext: string
): Promise<EncryptedEnvelope> {
  const subtle = getSubtle();
  const iv = getRandomBytes(12);
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    sharedKey,
    encoded
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    iv: bytesToBase64(iv),
  };
}

export async function decryptText(
  sharedKey: CryptoKey,
  envelope: EncryptedEnvelope
): Promise<string> {
  const subtle = getSubtle();
  const iv = base64ToBytes(envelope.iv);
  const cipherBytes = base64ToBytes(envelope.ciphertext);
  const plainBuffer = await subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    sharedKey,
    cipherBytes as BufferSource
  );
  return new TextDecoder().decode(plainBuffer);
}

export async function encryptBinary(data: ArrayBuffer): Promise<{
  encryptedBytes: Uint8Array;
  fileKeyBase64: string;
  fileIvBase64: string;
}> {
  const subtle = getSubtle();
  const fileKey = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const iv = getRandomBytes(12);
  const encryptedBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    fileKey,
    data
  );
  const rawKey = new Uint8Array(await subtle.exportKey('raw', fileKey));
  return {
    encryptedBytes: new Uint8Array(encryptedBuffer),
    fileKeyBase64: bytesToBase64(rawKey),
    fileIvBase64: bytesToBase64(iv),
  };
}

export async function decryptBinary(
  encryptedBuffer: ArrayBuffer,
  fileKeyBase64: string,
  fileIvBase64: string
): Promise<ArrayBuffer> {
  const subtle = getSubtle();
  const rawKey = base64ToBytes(fileKeyBase64);
  const iv = base64ToBytes(fileIvBase64);
  const fileKey = await subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );
  return subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    fileKey,
    encryptedBuffer
  );
}

/** Export private + public identity key encrypted with a user passphrase (PBKDF2 + AES-GCM). */
export async function exportEncryptedKeyBackup(
  keyPair: IdentityKeyPair,
  passphrase: string
): Promise<string> {
  if (passphrase.trim().length < 6) {
    throw new Error('Passphrase must be at least 6 characters.');
  }
  const subtle = getSubtle();
  const privateJwk = await subtle.exportKey('jwk', keyPair.privateKey);
  const payload = JSON.stringify({
    v: 1,
    publicKeyJwk: keyPair.publicKeyJwk,
    privateKeyJwk: privateJwk,
    fingerprint: keyPair.fingerprint,
  });

  const salt = getRandomBytes(16);
  const iv = getRandomBytes(12);
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const wrapKey = await subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    wrapKey,
    new TextEncoder().encode(payload)
  );
  return JSON.stringify({
    app: 'kith',
    type: 'e2ee-key-backup',
    v: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  });
}

export async function importEncryptedKeyBackup(
  backupJson: string,
  passphrase: string
): Promise<IdentityKeyPair> {
  const subtle = getSubtle();
  const parsed = JSON.parse(backupJson) as {
    app?: string;
    salt: string;
    iv: string;
    ciphertext: string;
  };
  if (parsed.app !== 'kith' || !parsed.salt || !parsed.iv || !parsed.ciphertext) {
    throw new Error('Invalid backup file format.');
  }
  const salt = base64ToBytes(parsed.salt);
  const iv = base64ToBytes(parsed.iv);
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const wrapKey = await subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      wrapKey,
      base64ToBytes(parsed.ciphertext) as BufferSource
    );
  } catch {
    throw new Error('Incorrect passphrase or corrupted backup file.');
  }
  const data = JSON.parse(new TextDecoder().decode(decryptedBuf)) as {
    publicKeyJwk: string;
    privateKeyJwk: JsonWebKey;
  };
  const publicKey = await importPublicKeyJwk(data.publicKeyJwk);
  const privateKey = await subtle.importKey(
    'jwk',
    data.privateKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const fingerprint = await computePublicKeyFingerprint(data.publicKeyJwk);
  return {
    publicKey,
    privateKey,
    publicKeyJwk: data.publicKeyJwk,
    fingerprint,
  };
}
