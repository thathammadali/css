import { jsonRequest } from './client';

/** Session discussion comments & announcements API. Endpoints will be wired in F8 once backend B8 is ready. */
export const commentsApi = {
  async listForSession(sessionId: string): Promise<any[]> {
    const data = await jsonRequest<any[]>('GET', `/sessions/${encodeURIComponent(sessionId)}/comments`);
    return Array.isArray(data) ? data : [];
  },

  async create(sessionId: string, payload: Record<string, unknown>): Promise<any> {
    return jsonRequest('POST', `/sessions/${encodeURIComponent(sessionId)}/comments`, payload);
  },

  async remove(commentId: string): Promise<void> {
    await jsonRequest('DELETE', `/comments/${encodeURIComponent(commentId)}`);
  },
};
