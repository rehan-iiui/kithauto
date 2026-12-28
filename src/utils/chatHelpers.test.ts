import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getChatId,
  normalizeName,
  validateDisplayName,
  validateEmail,
  validatePassword,
  getInitials,
  formatCallDuration,
  formatFileSize,
  shouldNotifyUser,
  truncatePreview,
} from './chatHelpers';

test('getChatId is deterministic regardless of participant order', () => {
  assert.equal(getChatId('uid_b', 'uid_a'), 'uid_a_uid_b');
  assert.equal(getChatId('uid_a', 'uid_b'), 'uid_a_uid_b');
});

test('normalizeName trims, collapses spaces, and lowercases', () => {
  assert.equal(normalizeName('  Aarav   Sharma  '), 'aarav sharma');
});

test('form validators catch empty and malformed values', () => {
  assert.ok(validateDisplayName(''));
  assert.ok(validateDisplayName('A'));
  assert.equal(validateDisplayName('Maya Lin'), null);

  assert.ok(validateEmail(''));
  assert.ok(validateEmail('not-an-email'));
  assert.equal(validateEmail('maya@example.com'), null);

  assert.ok(validatePassword('12345'));
  assert.equal(validatePassword('123456'), null);
});

test('getInitials handles single and multi-word names', () => {
  assert.equal(getInitials('Rehan'), 'RE');
  assert.equal(getInitials('Maya Lin Chen'), 'MC');
  assert.equal(getInitials(''), '?');
});

test('formatCallDuration and formatFileSize format cleanly', () => {
  assert.equal(formatCallDuration(0), '00:00');
  assert.equal(formatCallDuration(125), '02:05');
  assert.equal(formatCallDuration(3661), '1:01:01');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
});

test('shouldNotifyUser triggers when tab hidden, unfocused, or on another chat', () => {
  assert.equal(
    shouldNotifyUser({
      senderId: 'bob',
      currentUid: 'alice',
      activeChatId: 'alice_bob',
      incomingChatId: 'alice_bob',
      documentHidden: true,
      windowFocused: true,
      notificationsEnabled: true,
    }),
    true
  );
  assert.equal(
    shouldNotifyUser({
      senderId: 'bob',
      currentUid: 'alice',
      activeChatId: 'alice_bob',
      incomingChatId: 'alice_bob',
      documentHidden: false,
      windowFocused: false,
      notificationsEnabled: true,
    }),
    true
  );
  assert.equal(
    shouldNotifyUser({
      senderId: 'bob',
      currentUid: 'alice',
      activeChatId: 'alice_carol',
      incomingChatId: 'alice_bob',
      documentHidden: false,
      windowFocused: true,
      notificationsEnabled: true,
    }),
    true
  );
  assert.equal(
    shouldNotifyUser({
      senderId: 'bob',
      currentUid: 'alice',
      activeChatId: 'alice_bob',
      incomingChatId: 'alice_bob',
      documentHidden: false,
      windowFocused: true,
      notificationsEnabled: true,
    }),
    false
  );
  assert.equal(
    shouldNotifyUser({
      senderId: 'alice',
      currentUid: 'alice',
      activeChatId: null,
      incomingChatId: 'alice_bob',
      documentHidden: true,
      windowFocused: false,
      notificationsEnabled: true,
    }),
    false
  );
});

test('truncatePreview collapses newlines and truncates cleanly', () => {
  const out = truncatePreview('Hello\nworld this is a very long encrypted message preview', 20);
  assert.ok(out.length <= 20);
  assert.ok(out.endsWith('…'));
});
