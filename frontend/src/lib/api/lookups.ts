import { jsonRequest } from './client';
import { LookupOption } from './types';

/** Categories and session-types lookup tables (/lookups/categories, /lookups/session-types). */
export const lookupsApi = {
  async listCategories(): Promise<LookupOption[]> {
    const data = await jsonRequest<LookupOption[]>('GET', '/lookups/categories');
    return Array.isArray(data) ? data : [];
  },

  async createCategory(name: string): Promise<LookupOption> {
    return jsonRequest<LookupOption>('POST', '/lookups/categories', { name });
  },

  async updateCategory(id: number | string, name: string): Promise<LookupOption> {
    return jsonRequest<LookupOption>('PATCH', `/lookups/categories/${encodeURIComponent(String(id))}`, { name });
  },

  async deleteCategory(id: number | string): Promise<void> {
    await jsonRequest('DELETE', `/lookups/categories/${encodeURIComponent(String(id))}`);
  },

  async listSessionTypes(): Promise<LookupOption[]> {
    const data = await jsonRequest<LookupOption[]>('GET', '/lookups/session-types');
    return Array.isArray(data) ? data : [];
  },

  async createSessionType(name: string): Promise<LookupOption> {
    return jsonRequest<LookupOption>('POST', '/lookups/session-types', { name });
  },

  async updateSessionType(id: number | string, name: string): Promise<LookupOption> {
    return jsonRequest<LookupOption>('PATCH', `/lookups/session-types/${encodeURIComponent(String(id))}`, { name });
  },

  async deleteSessionType(id: number | string): Promise<void> {
    await jsonRequest('DELETE', `/lookups/session-types/${encodeURIComponent(String(id))}`);
  },
};
