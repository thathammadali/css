'use client';

import React, { useState } from 'react';
import {
  MessageSquare,
  Megaphone,
  Send,
  Trash2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { DashboardRole } from '../../types';
import { commentsApi, SessionPostOut } from '../../lib/api';

export interface SessionCommentsSectionProps {
  sessionId: string;
  posts: SessionPostOut[];
  currentRole: DashboardRole;
  currentUserId?: number | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SessionCommentsSection: React.FC<SessionCommentsSectionProps> = ({
  sessionId,
  posts,
  currentRole,
  currentUserId,
  isLoading,
  error,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentRole === 'admin' || currentRole === 'super_admin';
  const [body, setBody] = useState('');
  const [postKind, setPostKind] = useState<'comment' | 'announcement'>('comment');
  const [isPosting, setIsPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const announcements = posts.filter((p) => p.kind === 'announcement');
  const comments = posts.filter((p) => p.kind === 'comment');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 2000) {
      setPostError('Message must be between 1 and 2,000 characters.');
      return;
    }
    setPostError(null);
    setIsPosting(true);
    try {
      if (isAdmin && postKind === 'announcement') {
        await commentsApi.createAnnouncement(sessionId, trimmed);
        onNotify('Announcement posted.');
      } else {
        await commentsApi.createComment(sessionId, trimmed);
        onNotify('Comment posted.');
      }
      setBody('');
      await onRefresh();
    } catch (err: any) {
      const msg =
        err?.status === 429
          ? "You're posting too fast, try again in a minute."
          : err?.message || 'Failed to post message.';
      setPostError(msg);
      onNotify(msg);
    } finally {
      setIsPosting(false);
    }
  };

  const handleDelete = async (post: SessionPostOut) => {
    setDeletingId(post.id);
    try {
      await commentsApi.removePost(post.id);
      onNotify('Post deleted.');
      await onRefresh();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to delete post.');
    } finally {
      setDeletingId(null);
    }
  };

  const renderPost = (post: SessionPostOut) => {
    const isAnnouncement = post.kind === 'announcement';
    const canDelete = isAdmin || (currentUserId != null && post.user_id === currentUserId);
    const createdLabel = post.created_at
      ? new Date(post.created_at).toLocaleString()
      : '';

    return (
      <article
        key={post.id}
        className={`p-4 rounded-xl border space-y-2 ${
          isAnnouncement
            ? 'bg-[var(--accent-10)] border-[var(--accent-30)]'
            : 'bg-white/[0.03] border-white/[0.10]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {isAnnouncement && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--primary-accent)] text-white text-[10px] font-semibold">
                <Megaphone className="w-3 h-3" />
                <span>Announcement</span>
              </span>
            )}
            <span className="text-xs font-semibold text-white truncate">
              {post.author_full_name}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.08] text-[var(--text-secondary)] capitalize">
              {post.author_role.replace('_', ' ')}
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] font-mono">
              {createdLabel}
            </span>
          </div>

          {canDelete && (
            <button
              type="button"
              disabled={deletingId === post.id}
              onClick={() => handleDelete(post)}
              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer shrink-0 disabled:opacity-50"
              aria-label="Delete post"
              title="Delete post"
            >
              {deletingId === post.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        {/* Plain text only: React escapes HTML automatically */}
        <p className="text-xs sm:text-sm text-white/90 whitespace-pre-wrap break-words leading-relaxed">
          {post.body}
        </p>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h4 className="font-poppins font-medium text-sm text-white">Discussion & Announcements</h4>
        <p className="text-xs text-[var(--text-secondary)]">
          Ask questions, share updates, and read official announcements. Plain text only.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.12] space-y-3"
      >
        {isAdmin && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPostKind('comment')}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                postKind === 'comment'
                  ? 'bg-white/[0.15] text-white'
                  : 'text-[var(--text-secondary)] hover:text-white'
              }`}
            >
              Comment
            </button>
            <button
              type="button"
              onClick={() => setPostKind('announcement')}
              className={`px-3 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                postKind === 'announcement'
                  ? 'bg-[var(--primary-accent)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-white'
              }`}
            >
              <Megaphone className="w-3 h-3" />
              <span>Announcement</span>
            </button>
          </div>
        )}

        {postError && (
          <div role="alert" className="p-2.5 rounded-lg bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{postError}</span>
          </div>
        )}

        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={2000}
          rows={3}
          placeholder={
            isAdmin && postKind === 'announcement'
              ? 'Write an announcement for all confirmed session members...'
              : 'Write a comment or question...'
          }
          className="w-full p-3 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
        />

        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[var(--text-secondary)] font-mono">
            {body.length} / 2000
          </span>
          <button
            type="submit"
            disabled={isPosting || !body.trim()}
            className="px-4 py-2 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isPosting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{isAdmin && postKind === 'announcement' ? 'Post Announcement' : 'Post Comment'}</span>
          </button>
        </div>
      </form>

      {isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading discussion...</span>
        </div>
      ) : error ? (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : posts.length === 0 ? (
        <div className="py-8 text-center rounded-xl bg-white/[0.02] border border-white/[0.08]">
          <MessageSquare className="w-7 h-7 text-white/30 mx-auto mb-2" />
          <p className="text-xs text-[var(--text-secondary)]">
            No announcements or comments yet. Start the discussion above.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {announcements.length > 0 && (
            <div className="space-y-2.5">
              <h5 className="text-[11px] uppercase tracking-wider font-semibold text-[var(--primary-accent)]">
                Pinned Announcements ({announcements.length})
              </h5>
              {announcements.map(renderPost)}
            </div>
          )}

          {comments.length > 0 && (
            <div className="space-y-2.5">
              <h5 className="text-[11px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
                Comments ({comments.length})
              </h5>
              {comments.map(renderPost)}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
