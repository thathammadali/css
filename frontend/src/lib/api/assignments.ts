import { apiFetch, ApiError, jsonRequest, readError } from './client';

/** Assignments API (list, create, submit, submissions). */
export const assignmentsApi = {
  async listForSession(sessionId: string): Promise<any[]> {
    const data = await jsonRequest<any[]>('GET', `/sessions/${encodeURIComponent(sessionId)}/assignments`);
    return Array.isArray(data) ? data : [];
  },

  async create(sessionId: string, payload: Record<string, unknown>): Promise<any> {
    return jsonRequest('POST', `/sessions/${encodeURIComponent(sessionId)}/assignments`, payload);
  },

  async submit(assignmentId: string, formData: FormData): Promise<any> {
    const res = await apiFetch(`/assignments/${encodeURIComponent(assignmentId)}/submit`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    return res.json().catch(() => null);
  },

  async listSubmissions(assignmentId: string): Promise<any[]> {
    const data = await jsonRequest<any[]>('GET', `/assignments/${encodeURIComponent(assignmentId)}/submissions`);
    return Array.isArray(data) ? data : [];
  },
};
