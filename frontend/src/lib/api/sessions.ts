import { PaymentDetails, SessionItem, SessionStatus } from '../../types';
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

/** Backend session -> SessionItem. meeting_link is null unless admin or CONFIRMED registrant. */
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
  const cap = raw.capacity ?? meta?.eventCapacity ?? null;
  const numericCapacity = Number(cap);
  const totalSeats = Number.isFinite(numericCapacity) && numericCapacity > 0 ? numericCapacity : undefined;
  const seatsRemaining = totalSeats !== undefined ? Math.max(totalSeats - registered, 0) : undefined;
  const rawLinks = Array.isArray(raw.meeting_links)
    ? raw.meeting_links.filter((link: any) => link && typeof link.url === 'string')
    : [];
  const meetingLink =
    raw.meeting_link ?? rawLinks.find((link: any) => link.public !== false)?.url ?? rawLinks[0]?.url ?? null;

  const now = Date.now();
  const startMs = startsAt ? new Date(startsAt).getTime() : NaN;
  const endMs = endsAt ? new Date(endsAt).getTime() : NaN;
  const deadlineMs = meta?.registrationDeadline ? new Date(meta.registrationDeadline).getTime() : NaN;

  let status: SessionStatus = 'open';
  if (!isNaN(endMs) && now > endMs) status = 'closed';
  else if (!isNaN(deadlineMs) && now > deadlineMs) status = 'closed';
  else if (seatsRemaining === 0) status = 'closed';
  else if (
    (seatsRemaining !== undefined && seatsRemaining <= 3) ||
    (!isNaN(deadlineMs) && deadlineMs - now < 24 * 3600 * 1000)
  ) {
    status = 'closing_soon';
  }

  let deliveryStatus: 'UPCOMING' | 'LIVE' | 'COMPLETED' = 'UPCOMING';
  if (!isNaN(endMs) && now > endMs) deliveryStatus = 'COMPLETED';
  else if (!isNaN(startMs) && now >= startMs) deliveryStatus = 'LIVE';

  return {
    id: String(raw.id),
    eventId: String(raw.event_id ?? defaultEventId ?? ''),
    parentEventTitle: defaultEventTitle,
    title: raw.title || 'Untitled Session',
    society: meta?.organizer || 'Campus Society',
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
    status,
    capacity:
      totalSeats !== undefined ? `${registered} / ${totalSeats} slots filled` : `${registered} registered`,
    totalSeats,
    seatsRemaining,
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
