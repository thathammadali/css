import { jsonRequest } from './client';

/** Event registration form schema API (/events/{id}/form). */
export const formsApi = {
  async getEventForm(eventId: string): Promise<any> {
    return jsonRequest('GET', `/events/${encodeURIComponent(eventId)}/form`);
  },

  async saveEventForm(eventId: string, payload: Record<string, unknown>): Promise<any> {
    return jsonRequest('PUT', `/events/${encodeURIComponent(eventId)}/form`, payload);
  },
};
