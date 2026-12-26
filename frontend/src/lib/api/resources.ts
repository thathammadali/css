import { apiFetch, ApiError, jsonRequest, readError } from './client';

export interface SessionResourceOut {
  id: number;
  session_id: number;
  title: string;
  kind: 'file' | 'link';
  url: string | null;
  original_filename: string | null;
  created_by: number;
  created_at: string;
}

/** Session resources API (B8). Members (admin, super_admin, CONFIRMED student) only; others get 404/401. */
export const resourcesApi = {
  async listForSession(sessionId: string): Promise<SessionResourceOut[]> {
    const res = await apiFetch(`/sessions/${encodeURIComponent(sessionId)}/resources`);
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    const data = await res.json().catch(() => []);
    return Array.isArray(data) ? data : [];
  },

  async createLink(sessionId: string, payload: { title: string; url: string }): Promise<SessionResourceOut> {
    return jsonRequest<SessionResourceOut>(
      'POST',
      `/sessions/${encodeURIComponent(sessionId)}/resources`,
      payload
    );
  },

  async uploadFile(sessionId: string, title: string, file: File): Promise<SessionResourceOut> {
    const formData = new FormData();
    formData.append('title', title);
    formData.append('file', file);
    // Let the browser set multipart/form-data boundary automatically
    const res = await apiFetch(`/sessions/${encodeURIComponent(sessionId)}/resources`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    return res.json() as Promise<SessionResourceOut>;
  },

  async downloadFile(resourceId: number | string): Promise<Blob> {
    const res = await apiFetch(`/resources/${encodeURIComponent(String(resourceId))}/file`);
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    return res.blob();
  },

  async remove(resourceId: number | string): Promise<void> {
    await jsonRequest('DELETE', `/resources/${encodeURIComponent(String(resourceId))}`);
  },
};
