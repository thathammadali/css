/**
 * Shared types for the client-side FastAPI API layer.
 */

import { UserAccount, PaymentDetails } from '../../types';

export interface AuthLoginResponse {
  success: boolean;
  user?: UserAccount;
  accessToken?: string;
  tokenType?: string;
  isBackendConnected?: boolean;
  error?: string;
}

export interface AuthRegisterParams {
  name: string;
  primaryEmail: string;
  secondaryEmail?: string;
  accountType?: 'student' | 'guest';
  affiliation?: string;
  department?: string;
  rollNumber?: string;
  password?: string;
}

export interface ProfilePatchParams {
  positionTitle?: string;
  rollNumber?: string;
  department?: string;
  phone?: string;
  institution?: string;
}

export interface EventMeta {
  registrationDeadline?: string;
  category?: string;
  organizer?: string;
  description?: string;
  eventCapacity?: number | null;
}

export interface EventFilters {
  category?: string;
  categoryId?: number;
  mode?: 'standalone' | 'multi_session';
  locationType?: 'on_campus' | 'virtual' | 'hybrid';
  isFree?: boolean;
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string;
}

export interface CreateEventInput {
  title: string;
  description?: string;
  category?: string;
  categoryId?: number;
  organizer?: string;
  capacity?: number | null;
  registrationDeadline?: string; // ISO
  locationType?: 'on_campus' | 'virtual' | 'hybrid';
}

export interface CreateSessionInput {
  title: string;
  startsAt: string; // ISO
  endsAt: string; // ISO
  timezone?: string;
  location?: string;
  capacity?: number | null;
  sessionTypeId?: number;
  meetingLink?: string;
  meetingLinks?: { url: string; platform?: string; label?: string; public?: boolean }[];
  speaker?: string;
  feeAmount?: number | string;
  paymentDetails?: PaymentDetails;
}

export type BackendRegistrationStatus =
  | 'PAYMENT_PENDING'
  | 'PAYMENT_REJECTED'
  | 'CONFIRMED'
  | 'CANCELLED';

export type ManagedUserRole = 'student' | 'admin' | 'super_admin';

export interface ListUsersParams {
  q?: string;
  role?: ManagedUserRole | '';
  limit?: number;
  offset?: number;
}

export interface LookupOption {
  id: number;
  name: string;
}
