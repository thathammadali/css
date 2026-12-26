import { apiFetch, ApiError, jsonRequest, readError } from './client';

export interface SessionAssignmentOut {
  id: number;
  session_id: number;
  title: string;
  description: string | null;
  deadline: string;
  created_at: string;
}

export interface AssignmentSubmissionOut {
  id: number;
  assignment_id: number;
  user_id?: number;
  student_name?: string;
  student_email?: string;
  file_name?: string | null;
  note?: string | null;
  submitted_at?: string;
  created_at?: string;
  [key: string]: any;
}

/** Assignments / Tasks API (B8). Members only; others get 404/401. */
export const assignmentsApi = {
  async listForSession(sessionId: string): Promise<SessionAssignmentOut[]> {
    const res = await apiFetch(`/sessions/${encodeURIComponent(sessionId)}/assignments`);
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    const data = await res.json().catch(() => []);
    return Array.isArray(data) ? data : [];
  },

  async getById(assignmentId: number | string): Promise<SessionAssignmentOut> {
    return jsonRequest<SessionAssignmentOut>('GET', `/assignments/${encodeURIComponent(String(assignmentId))}`);
  },

  async create(
    sessionId: string,
    payload: { title: string; description?: string | null; deadline: string }
  ): Promise<SessionAssignmentOut> {
    return jsonRequest<SessionAssignmentOut>(
      'POST',
      `/sessions/${encodeURIComponent(sessionId)}/assignments`,
      payload
    );
  },

  async update(
    assignmentId: number | string,
    patch: { title?: string; description?: string | null; deadline?: string }
  ): Promise<SessionAssignmentOut> {
    return jsonRequest<SessionAssignmentOut>(
      'PATCH',
      `/assignments/${encodeURIComponent(String(assignmentId))}`,
      patch
    );
  },

  async remove(assignmentId: number | string): Promise<void> {
    await jsonRequest('DELETE', `/assignments/${encodeURIComponent(String(assignmentId))}`);
  },

  async submit(assignmentId: number | string, formData: FormData): Promise<AssignmentSubmissionOut> {
    const res = await apiFetch(`/assignments/${encodeURIComponent(String(assignmentId))}/submit`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    return res.json().catch(() => ({} as AssignmentSubmissionOut));
  },

  async listSubmissions(assignmentId: number | string): Promise<AssignmentSubmissionOut[]> {
    const data = await jsonRequest<AssignmentSubmissionOut[]>(
      'GET',
      `/assignments/${encodeURIComponent(String(assignmentId))}/submissions`
    );
    return Array.isArray(data) ? data : [];
  },

  async downloadSubmissionFile(submissionId: number | string): Promise<Blob> {
    const res = await apiFetch(`/assignments/submissions/${encodeURIComponent(String(submissionId))}/file`);
    if (!res.ok) throw new ApiError(await readError(res), res.status);
    return res.blob();
  },
};
