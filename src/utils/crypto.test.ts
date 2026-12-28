import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateIdentityKeyPair,
  deriveSharedAesKey,
  encryptText,
  decryptText,
  encryptBinary,
  decryptBinary,
  computeSafetyNumber,
  exportEncryptedKeyBackup,
  importEncryptedKeyBackup,
} from './crypto';

test('ECDH P-256 + AES-256-GCM round-trips encrypted text in both directions', async () => {
  const alice = await generateIdentityKeyPair();
  const bob = await generateIdentityKeyPair();

  const aliceShared = await deriveSharedAesKey(alice.privateKey, bob.publicKeyJwk);
  const bobShared = await deriveSharedAesKey(bob.privateKey, alice.publicKeyJwk);

  const secretMessage = 'Meet at 6pm — end-to-end encrypted check 🔒';
  const encrypted = await encryptText(aliceShared, secretMessage);

  assert.notEqual(encrypted.ciphertext, secretMessage);
  assert.ok(encrypted.iv.length > 0);

  const decryptedByBob = await decryptText(bobShared, encrypted);
  assert.equal(decryptedByBob, secretMessage);

  const reply = 'Got it! See you then.';
  const encryptedReply = await encryptText(bobShared, reply);
  assert.equal(await decryptText(aliceShared, encryptedReply), reply);
});

test('wrong key cannot decrypt ciphertext', async () => {
  const alice = await generateIdentityKeyPair();
  const bob = await generateIdentityKeyPair();
  const mallory = await generateIdentityKeyPair();

  const aliceBob = await deriveSharedAesKey(alice.privateKey, bob.publicKeyJwk);
  const malloryBob = await deriveSharedAesKey(mallory.privateKey, bob.publicKeyJwk);

  const encrypted = await encryptText(aliceBob, 'Private note');
  await assert.rejects(() => decryptText(malloryBob, encrypted));
});

test('binary media encryption and decryption preserve exact bytes', async () => {
  const original = new Uint8Array([10, 42, 99, 255, 0, 128, 7, 13]);
  const { encryptedBytes, fileKeyBase64, fileIvBase64 } = await encryptBinary(original.buffer);

  assert.ok(encryptedBytes.byteLength > original.byteLength);
  const decrypted = new Uint8Array(
    await decryptBinary(encryptedBytes.slice().buffer, fileKeyBase64, fileIvBase64)
  );
  assert.deepEqual(Array.from(decrypted), Array.from(original));
});

test('safety number is deterministic and symmetric for both participants', async () => {
  const alice = await generateIdentityKeyPair();
  const bob = await generateIdentityKeyPair();

  const snAB = await computeSafetyNumber(alice.publicKeyJwk, bob.publicKeyJwk);
  const snBA = await computeSafetyNumber(bob.publicKeyJwk, alice.publicKeyJwk);

  assert.equal(snAB, snBA);
  assert.match(snAB, /^(\d{5} ){5}\d{5}$/);
});

test('encrypted key backup exports and restores with correct passphrase only', async () => {
  const alice = await generateIdentityKeyPair();
  const backupJson = await exportEncryptedKeyBackup(alice, 'correct horse battery');

  const restored = await importEncryptedKeyBackup(backupJson, 'correct horse battery');
  assert.equal(restored.fingerprint, alice.fingerprint);
  assert.equal(restored.publicKeyJwk, alice.publicKeyJwk);

  await assert.rejects(() => importEncryptedKeyBackup(backupJson, 'wrong-pass'));
});
