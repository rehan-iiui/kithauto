import { useEffect, useState } from 'react';
import { Check, MessageSquare, Search, UserPlus, X } from 'lucide-react';
import { searchPublicProfilesByName, subscribeStore } from '../lib/localStore';
import type { FriendRequest, PublicProfile } from '../types/app';
import { Avatar } from './Avatar';

interface AddFriendModalProps {
  myProfile: PublicProfile;
  friendRequests: FriendRequest[];
  existingChatPeerIds: Set<string>;
  onClose: () => void;
  onSendRequest: (peer: PublicProfile) => Promise<void>;
  onAcceptRequest: (req: FriendRequest) => Promise<void>;
  onDeclineRequest: (req: FriendRequest) => Promise<void>;
  onStartChat: (peer: PublicProfile) => Promise<void>;
}

export function AddFriendModal({
  myProfile,
  friendRequests,
  existingChatPeerIds,
  onClose,
  onSendRequest,
  onAcceptRequest,
  onDeclineRequest,
  onStartChat,
}: AddFriendModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingIncoming = friendRequests.filter(
    (r) => r.toUid === myProfile.uid && r.status === 'pending'
  );
  const sentPendingSet = new Set(
    friendRequests
      .filter((r) => r.fromUid === myProfile.uid && r.status === 'pending')
      .map((r) => r.toUid)
  );
  const acceptedPeerSet = new Set(
    friendRequests
      .filter((r) => r.status === 'accepted')
      .map((r) => (r.fromUid === myProfile.uid ? r.toUid : r.fromUid))
  );

  // Debounced normalized display-name search kept intact
  useEffect(() => {
    const runSearch = () => {
      setLoading(true);
      setError(null);
      try {
        const list = searchPublicProfilesByName(
          searchTerm,
          myProfile.uid,
          searchTerm.trim() ? 20 : 12
        );
        setResults(list);
      } catch {
        setError('Could not search people right now. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    const timer = window.setTimeout(runSearch, 180);
    const unsub = subscribeStore(runSearch);

    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [searchTerm, myProfile.uid]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-friend-title"
        className="flex max-h-[86vh] w-full max-w-lg flex-col rounded-2xl bg-white dark:bg-[#131D1A] border border-black/8 dark:border-white/10 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-black/8 dark:border-white/10 px-5 py-4">
          <div>
            <h2 id="add-friend-title" className="font-display text-lg font-semibold text-[#111917] dark:text-[#ECF1EF]">
              Add a friend by name
            </h2>
            <p className="text-xs text-[#546560] dark:text-[#9EB0AA]">
              Search anyone using Kith and connect securely.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add friend dialog"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#5F6F69] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pt-4 pb-3 border-b border-black/6 dark:border-white/8">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B7C76]" />
            <input
              type="text"
              autoFocus
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Type a friend's name…"
              aria-label="Search friends by name"
              className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F6F7F5] dark:bg-[#0D1512] pl-10 pr-4 text-sm text-[#111917] dark:text-[#ECF1EF] placeholder:text-[#7D8E88] focus:border-[#0F3D34] dark:focus:border-[#5FA08E] focus:outline-none focus:ring-2 focus:ring-[#0F3D34]/15"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-5">
          {pendingIncoming.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-[#546560] dark:text-[#9EB0AA] mb-2">
                Incoming friend requests ({pendingIncoming.length})
              </h3>
              <div className="divide-y divide-black/6 dark:divide-white/8">
                {pendingIncoming.map((req) => (
                  <div key={req.id} className="flex items-center gap-3 py-2.5">
                    <Avatar name={req.fromName} photoURL={req.fromPhotoURL} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[#111917] dark:text-[#ECF1EF] truncate">
                        {req.fromName}
                      </p>
                      <p className="text-xs text-[#6B7C76] dark:text-[#849690]">
                        Wants to connect on Kith
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyUid === req.id}
                        onClick={async () => {
                          setBusyUid(req.id);
                          try {
                            await onAcceptRequest(req);
                          } finally {
                            setBusyUid(null);
                          }
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#0F3D34] px-3 text-xs font-medium text-white hover:bg-[#164F44] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyUid === req.id}
                        onClick={async () => {
                          setBusyUid(req.id);
                          try {
                            await onDeclineRequest(req);
                          } finally {
                            setBusyUid(null);
                          }
                        }}
                        className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-[#6B7C76] hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className="text-xs font-semibold text-[#546560] dark:text-[#9EB0AA] mb-2">
              {searchTerm.trim() ? 'Matching people' : 'People on Kith'}
            </h3>

            {error && (
              <p role="alert" className="py-3 text-xs text-[#B42318] dark:text-[#F97066]">
                {error}
              </p>
            )}

            {loading ? (
              <div className="py-8 text-center text-sm text-[#6B7C76] dark:text-[#849690]">
                Searching…
              </div>
            ) : results.length === 0 ? (
              <div className="py-8 text-center text-sm text-[#6B7C76] dark:text-[#849690]">
                {searchTerm.trim()
                  ? `No discoverable account found matching "${searchTerm.trim()}".`
                  : 'No other discoverable accounts yet. Invite a friend to join Kith.'}
              </div>
            ) : (
              <div className="divide-y divide-black/6 dark:divide-white/8">
                {results.map((person) => {
                  const isFriend = acceptedPeerSet.has(person.uid) || existingChatPeerIds.has(person.uid);
                  const requestSent = sentPendingSet.has(person.uid);

                  return (
                    <div key={person.uid} className="flex items-center gap-3 py-3">
                      <Avatar
                        name={person.displayName}
                        photoURL={person.photoURL}
                        size="md"
                        showOnline
                        isOnline={person.isOnline}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#111917] dark:text-[#ECF1EF] truncate">
                          {person.displayName}
                        </p>
                        <p className="text-xs text-[#6B7C76] dark:text-[#849690] truncate">
                          {person.bio || 'Available on Kith'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyUid === person.uid}
                          onClick={async () => {
                            setBusyUid(person.uid);
                            try {
                              await onStartChat(person);
                              onClose();
                            } finally {
                              setBusyUid(null);
                            }
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F3D34] px-3 text-xs font-medium text-white hover:bg-[#164F44] disabled:opacity-50 whitespace-nowrap"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>Message</span>
                        </button>
                        {!isFriend && (
                          <button
                            type="button"
                            disabled={requestSent || busyUid === person.uid}
                            onClick={async () => {
                              setBusyUid(person.uid);
                              try {
                                await onSendRequest(person);
                              } finally {
                                setBusyUid(null);
                              }
                            }}
                            aria-label={requestSent ? 'Request sent' : `Add ${person.displayName} as friend`}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-black/12 dark:border-white/15 px-2.5 text-xs font-medium text-[#22302C] dark:text-[#D5E1DD] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-55 whitespace-nowrap"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>{requestSent ? 'Sent' : 'Add'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
