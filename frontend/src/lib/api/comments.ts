import { apiFetch, ApiError, jsonRequest, readError } from './client';

export interface SessionPostOut {
  id: number;
  session_id: number;
  user_id: number;
  kind: 'announcement' | 'comment';
  body: string;
  author_full_name: string;
  author_role: string;
  created_at: string;
  edited_at: string | null;
}

/** Session discussion comments & announcements API (B8). Members only; others get 404/401. */
export const commentsApi = {
  async listPosts(
    sessionId: string,
    params?: { kind?: 'announcement' | 'comment'; limit?: number; offset?: number }
  ): Promise<SessionPostOut[]> {
    const qs = new URLSearchParams();
    if (params?.kind) qs.set('kind', params.kind);
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined) qs.set('offset', String(params.offset));
    const query = qs.toString();
    const res = await apiFetch(
      `/sessions/${encodeURIComponent(sessionId)}/posts${query ? `?${query}` : ''}`
    );
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    const data = await res.json().catch(() => []);
    return Array.isArray(data) ? data : [];
  },

  async createComment(sessionId: string, body: string): Promise<SessionPostOut> {
    return jsonRequest<SessionPostOut>(
      'POST',
      `/sessions/${encodeURIComponent(sessionId)}/comments`,
      { body }
    );
  },

  async createAnnouncement(sessionId: string, body: string): Promise<SessionPostOut> {
    return jsonRequest<SessionPostOut>(
      'POST',
      `/sessions/${encodeURIComponent(sessionId)}/announcements`,
      { body }
    );
  },

  async removePost(postId: number | string): Promise<void> {
    await jsonRequest('DELETE', `/posts/${encodeURIComponent(String(postId))}`);
  },
};
