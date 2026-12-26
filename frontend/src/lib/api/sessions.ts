import {
  BackendSessionStatus,
  PaymentDetails,
  RegistrationClosedReason,
  SessionItem,
  SessionStatus,
} from '../../types';
import { apiFetch, jsonRequest } from './client';
import { CreateSessionInput, EventMeta } from './types';

function fmtDate(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function fmtTime(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.slice(11, 16);
  }
}

function sessionPaymentDetails(raw: any): PaymentDetails | undefined {
  if (!raw.account_title && !raw.account_number) return undefined;
  return {
    method: raw.payment_method ?? undefined,
    accountTitle: raw.account_title ?? undefined,
    accountNumber: raw.account_number ?? undefined,
    instructions: raw.payment_instructions ?? undefined,
  };
}

/** Backend session -> SessionItem. Uses B7 server-computed seat and status fields directly. */
export function mapBackendSession(
  raw: any,
  defaultEventId?: string,
  defaultEventTitle?: string,
  meta?: EventMeta
): SessionItem {
  const startsAt: string | undefined = raw.starts_at ?? raw.start_time ?? raw.startTime;
  const endsAt: string | undefined = raw.ends_at ?? raw.end_time ?? raw.endTime;
  const tz: string = raw.timezone || 'Asia/Karachi';
  const registered = Number(raw.registered_count ?? 0);
  const sessionFee = Number(raw.fee_amount ?? 0);

  const hasCapacity = raw.capacity !== null && raw.capacity !== undefined && Number.isFinite(Number(raw.capacity));
  const capacityNumber: number | null = hasCapacity ? Number(raw.capacity) : null;
  const seatsRemaining: number | null =
    raw.seats_remaining === null || raw.seats_remaining === undefined
      ? null
      : Number(raw.seats_remaining);
  const isFull = Boolean(raw.is_full);
  const registrationOpen =
    raw.registration_open !== undefined ? Boolean(raw.registration_open) : !isFull;
  const registrationClosedReason: RegistrationClosedReason | null =
    raw.registration_closed_reason ?? null;
  const backendStatus: BackendSessionStatus =
    raw.status === 'live' || raw.status === 'concluded' ? raw.status : 'upcoming';

  const rawLinks = Array.isArray(raw.meeting_links)
    ? raw.meeting_links.filter((link: any) => link && typeof link.url === 'string')
    : [];
  const meetingLink =
    raw.meeting_link ?? rawLinks.find((link: any) => link.public !== false)?.url ?? rawLinks[0]?.url ?? null;

  const status: SessionStatus = !registrationOpen
    ? 'closed'
    : seatsRemaining !== null && seatsRemaining <= 3
    ? 'closing_soon'
    : 'open';

  const deliveryStatus: 'UPCOMING' | 'LIVE' | 'COMPLETED' =
    backendStatus === 'live' ? 'LIVE' : backendStatus === 'concluded' ? 'COMPLETED' : 'UPCOMING';

  return {
    id: String(raw.id),
    eventId: String(raw.event_id ?? defaultEventId ?? ''),
    parentEventTitle: defaultEventTitle,
    title: raw.title || 'Untitled Session',
    society: meta?.organizer || 'Computer Science Society',
    date: startsAt ? fmtDate(startsAt, tz) : '',
    time: startsAt && endsAt ? `${fmtTime(startsAt, tz)} - ${fmtTime(endsAt, tz)}` : '',
    startTime: startsAt,
    endTime: endsAt,
    location: raw.location || 'TBA',
    meetingUrl: meetingLink || undefined,
    meeting_link: meetingLink,
    meeting_links: rawLinks,
    speaker: raw.speaker ?? null,
    registered_count: registered,
    capacityNumber,
    seats_remaining: seatsRemaining,
    is_full: isFull,
    registration_open: registrationOpen,
    registration_closed_reason: registrationClosedReason,
    backendStatus,
    status,
    capacity:
      capacityNumber !== null ? `${registered} / ${capacityNumber} seats` : `${registered} registered`,
    totalSeats: capacityNumber ?? undefined,
    seatsRemaining: seatsRemaining ?? undefined,
    timezone: tz,
    isOnline: Boolean(meetingLink) || rawLinks.length > 0,
    category: meta?.category,
    sessionTypeId: raw.session_type?.id ?? raw.session_type_id ?? null,
    sessionTypeName: raw.session_type?.name ?? null,
    description: raw.description || meta?.description || '',
    registrationRequired: true,
    registrationDeadline: meta?.registrationDeadline,
    isPaid: sessionFee > 0,
    amount: sessionFee,
    paymentDetails: sessionPaymentDetails(raw),
    deliveryStatus,
    resources: [],
    tasks: [],
    comments: [],
  } as SessionItem;
}

export const sessionsApi = {
  async listForEvent(eventId: string, eventTitle?: string, meta?: EventMeta): Promise<SessionItem[]> {
    const res = await apiFetch(`/events/${encodeURIComponent(eventId)}/sessions`);
    if (!res.ok) return [];
    const raw = await res.json().catch(() => []);
    return Array.isArray(raw) ? raw.map((s) => mapBackendSession(s, eventId, eventTitle, meta)) : [];
  },

  async createSession(eventId: string, input: CreateSessionInput): Promise<SessionItem> {
    const raw = await jsonRequest('POST', `/events/${encodeURIComponent(eventId)}/sessions`, {
      title: input.title,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      timezone: input.timezone || 'Asia/Karachi',
      location: input.location || null,
      capacity: input.capacity || null,
      ...(input.sessionTypeId !== undefined ? { session_type_id: input.sessionTypeId } : {}),
      meeting_link: input.meetingLink || null,
      meeting_links: input.meetingLinks && input.meetingLinks.length ? input.meetingLinks : undefined,
      speaker: input.speaker || null,
      fee_amount: String(input.feeAmount ?? 0),
      payment_method: input.paymentDetails?.method || null,
      account_title: input.paymentDetails?.accountTitle || null,
      account_number: input.paymentDetails?.accountNumber || null,
      payment_instructions: input.paymentDetails?.instructions || null,
    });
    return mapBackendSession(raw, eventId);
  },

  async updateSession(eventId: string, sessionId: string, patch: Record<string, unknown>): Promise<SessionItem> {
    const requestPatch = { ...patch };
    if (requestPatch.meeting_links === undefined) delete requestPatch.meeting_links;
    const raw = await jsonRequest(
      'PATCH',
      `/events/${encodeURIComponent(eventId)}/sessions/${encodeURIComponent(sessionId)}`,
      requestPatch
    );
    return mapBackendSession(raw, eventId);
  },

  /** super_admin only. 409 if the session has registrations or belongs to a standalone event. */
  async deleteSession(sessionId: string): Promise<void> {
    await jsonRequest('DELETE', `/sessions/${encodeURIComponent(sessionId)}`);
  },
};
