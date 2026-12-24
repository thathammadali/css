import { apiFetch, ApiError, jsonRequest, readError } from './client';

/** Session resources API (file or link). Endpoints will be wired in F8 once backend B8 is ready. */
export const resourcesApi = {
  async listForSession(sessionId: string): Promise<any[]> {
    const data = await jsonRequest<any[]>('GET', `/sessions/${encodeURIComponent(sessionId)}/resources`);
    return Array.isArray(data) ? data : [];
  },

  async createLink(sessionId: string, payload: Record<string, unknown>): Promise<any> {
    return jsonRequest('POST', `/sessions/${encodeURIComponent(sessionId)}/resources`, payload);
  },

  async uploadFile(sessionId: string, formData: FormData): Promise<any> {
    const res = await apiFetch(`/sessions/${encodeURIComponent(sessionId)}/resources`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    return res.json().catch(() => null);
  },

  async remove(resourceId: string): Promise<void> {
    await jsonRequest('DELETE', `/resources/${encodeURIComponent(resourceId)}`);
  },
};
