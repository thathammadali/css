import { EventItem, EventStatus, SessionItem } from '../../types';
import { DEMO_MODE } from '../../config';
import { INITIAL_EVENTS } from '../../data/mockEvents';
import { apiFetch, jsonRequest } from './client';
import { mapBackendSession, sessionsApi } from './sessions';
import { CreateEventInput, CreateSessionInput, EventFilters, EventMeta } from './types';

/** Backend event (+ its sessions) -> EventItem. DRAFT is shown as PENDING_APPROVAL (super admin publishes). */
export function mapBackendEvent(raw: any, rawSessions: any[] = []): EventItem {
  const eventId = String(raw.id);
  const title: string = raw.title || 'Untitled Event';
  const meta: EventMeta = {
    registrationDeadline: raw.registration_deadline ?? undefined,
    category: raw.category ?? undefined,
    organizer: raw.organizer ?? undefined,
    description: raw.description ?? undefined,
    eventCapacity: raw.capacity ?? null,
  };
  return {
    id: eventId,
    title,
    description: raw.description || '',
    category: raw.category || 'General',
    categoryId: raw.category_id ?? null,
    mode: raw.mode === 'standalone' ? 'standalone' : 'multi_session',
    organizer: raw.organizer || 'Computer Science Society',
    status: (raw.status === 'DRAFT' ? 'PENDING_APPROVAL' : raw.status) as EventStatus,
    sessions: rawSessions.map((s) => mapBackendSession(s, eventId, title, meta)),
    registrationDeadline: raw.registration_deadline || '',
    createdBy: String(raw.created_by ?? ''),
    createdByName: raw.created_by_name ?? null,
    createdAt: raw.created_at || new Date().toISOString(),
  } as EventItem;
}

export const eventsApi = {
  /** Live data, or null if the backend is unreachable / not configured. */
  async fetchLive(filters?: EventFilters): Promise<EventItem[] | null> {
    try {
      const qs = new URLSearchParams();
      if (filters?.category) qs.set('category', filters.category);
      if (filters?.categoryId !== undefined) qs.set('category_id', String(filters.categoryId));
      if (filters?.mode) qs.set('mode', filters.mode);
      if (filters?.locationType) qs.set('location_type', filters.locationType);
      if (filters?.isFree !== undefined) qs.set('is_free', String(filters.isFree));
      if (filters?.dateFrom) qs.set('date_from', filters.dateFrom);
      if (filters?.dateTo) qs.set('date_to', filters.dateTo);
      const res = await apiFetch(`/events${qs.toString() ? `?${qs.toString()}` : ''}`);
      if (!res.ok) return null;
      const list = await res.json().catch(() => null);
      if (!Array.isArray(list)) return null;
      return await Promise.all(
        list.map(async (e: any) => {
          try {
            const sr = await apiFetch(`/events/${e.id}/sessions`);
            const sessions = sr.ok ? await sr.json() : [];
            return mapBackendEvent(e, Array.isArray(sessions) ? sessions : []);
          } catch {
            return mapBackendEvent(e, []);
          }
        })
      );
    } catch {
      return null;
    }
  },

  /** Live events; mock data only in DEV+DEMO_MODE. Production never falls back to mock data. */
  async getEvents(filters?: EventFilters): Promise<EventItem[]> {
    const live = await this.fetchLive(filters);
    if (live) return live;
    if (process.env.NODE_ENV !== 'production' && DEMO_MODE) {
      try {
        const stored = localStorage.getItem('sems_events_data');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore
      }
      return INITIAL_EVENTS;
    }
    throw new Error('Cannot reach the server. Please check your connection and try again.');
  },

  async getEventById(eventId: string): Promise<EventItem | null> {
    try {
      const res = await apiFetch(`/events/${encodeURIComponent(eventId)}`);
      if (res.ok) {
        const raw = await res.json();
        const sr = await apiFetch(`/events/${encodeURIComponent(eventId)}/sessions`);
        const sessions = sr.ok ? await sr.json() : [];
        return mapBackendEvent(raw, Array.isArray(sessions) ? sessions : []);
      }
      if (res.status === 404) return null;
    } catch {
      // offline
    }
    const all = await this.getEvents();
    return all.find((e) => e.id === eventId) || null;
  },

  async getEventSessions(eventId: string): Promise<SessionItem[]> {
    return (await this.getEventById(eventId))?.sessions ?? [];
  },

  async createEvent(input: CreateEventInput): Promise<EventItem> {
    const raw = await jsonRequest('POST', '/events', {
      title: input.title,
      description: input.description || null,
      ...(input.categoryId !== undefined && input.categoryId !== null
        ? { category_id: input.categoryId }
        : input.category
        ? { category: input.category }
        : {}),
      organizer: input.organizer || 'Computer Science Society',
      capacity: input.capacity || null,
      registration_deadline: input.registrationDeadline || null,
      location_type: input.locationType || null,
    });
    return mapBackendEvent(raw, []);
  },

  async createStandaloneEvent(payload: {
    event: Record<string, unknown>;
    session: Record<string, unknown>;
  }): Promise<EventItem> {
    const raw = await jsonRequest('POST', '/events/standalone', payload);
    const sessions = raw?.session ? [raw.session] : Array.isArray(raw?.sessions) ? raw.sessions : [];
    return mapBackendEvent(raw?.event ?? raw, sessions);
  },

  async updateEvent(eventId: string, patch: Record<string, unknown>): Promise<EventItem> {
    const raw = await jsonRequest('PATCH', `/events/${encodeURIComponent(eventId)}`, patch);
    return mapBackendEvent(raw, []);
  },

  /** super_admin only. */
  async publishEvent(eventId: string): Promise<EventItem> {
    const raw = await jsonRequest('POST', `/events/${encodeURIComponent(eventId)}/publish`);
    return mapBackendEvent(raw, []);
  },

  /** super_admin only. 409 if the event has registrations. */
  async deleteEvent(eventId: string): Promise<void> {
    await jsonRequest('DELETE', `/events/${encodeURIComponent(eventId)}`);
  },

  /** super_admin only. Published events only. */
  async finishEvent(eventId: string): Promise<EventItem> {
    const raw = await jsonRequest('PATCH', `/events/${encodeURIComponent(eventId)}/finish`);
    return mapBackendEvent(raw, []);
  },

  /** super_admin only. Finished events only. */
  async reopenEvent(eventId: string): Promise<EventItem> {
    const raw = await jsonRequest('PATCH', `/events/${encodeURIComponent(eventId)}/reopen`);
    return mapBackendEvent(raw, []);
  },

  // Delegated session helpers (kept on eventsApi for backward compatibility)
  createSession(eventId: string, input: CreateSessionInput): Promise<SessionItem> {
    return sessionsApi.createSession(eventId, input);
  },

  updateSession(eventId: string, sessionId: string, patch: Record<string, unknown>): Promise<SessionItem> {
    return sessionsApi.updateSession(eventId, sessionId, patch);
  },

  deleteSession(sessionId: string): Promise<void> {
    return sessionsApi.deleteSession(sessionId);
  },
};
