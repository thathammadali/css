/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RegistrationClosedReason, SessionItem } from '../types';

export interface SessionCapacityInfo {
  totalSeats: number | null;
  enrolledCount: number;
  seatsRemaining: number | null;
  isCapacityFull: boolean;
  registrationOpen: boolean;
  closedReason: RegistrationClosedReason | null;
  displayStatus: 'available' | 'low_seats' | 'full';
  capacityLabel: string;
}

export function getRegistrationClosedMessage(reason?: RegistrationClosedReason | null): string {
  switch (reason) {
    case 'full':
      return 'This session is full.';
    case 'deadline_passed':
      return 'The registration deadline has passed.';
    case 'session_ended':
      return 'This session has ended.';
    case 'event_finished':
    case 'event_not_published':
    default:
      return 'Registration is closed.';
  }
}

/**
 * Reads seat and registration status strictly from the backend B7 fields.
 * Never computes "full", "seats_remaining", or "closed" on the client.
 */
export function getSessionCapacity(session: SessionItem | null | undefined): SessionCapacityInfo {
  if (!session) {
    return {
      totalSeats: null,
      enrolledCount: 0,
      seatsRemaining: null,
      isCapacityFull: false,
      registrationOpen: true,
      closedReason: null,
      displayStatus: 'available',
      capacityLabel: 'Unlimited',
    };
  }

  const enrolledCount = Number(session.registered_count ?? 0);
  const totalSeats =
    session.capacityNumber !== undefined
      ? session.capacityNumber
      : session.totalSeats !== undefined
      ? session.totalSeats
      : null;
  const seatsRemaining =
    session.seats_remaining !== undefined
      ? session.seats_remaining
      : session.seatsRemaining !== undefined
      ? session.seatsRemaining
      : null;
  const isCapacityFull = Boolean(session.is_full);
  const registrationOpen =
    session.registration_open !== undefined ? Boolean(session.registration_open) : !isCapacityFull;
  const closedReason = session.registration_closed_reason ?? null;

  let displayStatus: 'available' | 'low_seats' | 'full' = 'available';
  if (isCapacityFull) {
    displayStatus = 'full';
  } else if (seatsRemaining !== null && seatsRemaining <= 10) {
    displayStatus = 'low_seats';
  }

  const capacityLabel =
    totalSeats !== null ? `${enrolledCount} / ${totalSeats} seats` : `${enrolledCount} registered · Unlimited`;

  return {
    totalSeats,
    enrolledCount,
    seatsRemaining,
    isCapacityFull,
    registrationOpen,
    closedReason,
    displayStatus,
    capacityLabel,
  };
}
