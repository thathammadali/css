/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const TUNNEL_STORAGE_KEY = 'sems_api_tunnel_url';
const AUTH_TOKEN_KEY = 'sems_auth_token';
export const JSON_HEADERS = { 'Content-Type': 'application/json' };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Base URL: in-app override (dev tunnel modal only) first, then NEXT_PUBLIC_API_BASE_URL. No hardcoded default. */
export function getApiBaseUrl(): string {
  if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
    const override = localStorage.getItem(TUNNEL_STORAGE_KEY);
    if (override && override.trim()) return override.trim().replace(/\/+$/, '');
  }
  const envUrl = process.env.NEXT_PUBLIC_API_BASE_URL || '';
  return envUrl.trim().replace(/\/+$/, '');
}

export function setApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  if (url && url.trim()) localStorage.setItem(TUNNEL_STORAGE_KEY, url.trim().replace(/\/+$/, ''));
  else localStorage.removeItem(TUNNEL_STORAGE_KEY);
}

/** Cached signed-in user keys. They live in sessionStorage, so closing the tab signs the user out. */
export const SESSION_USER_KEYS = [
  'sems_is_logged_in',
  'sems_active_session',
  'sems_user_email',
  'sems_user_name',
  'sems_user_secondary_email',
  'sems_user_role',
  'sems_auth_backend_connected',
];

const LEGACY_AUTH_KEYS = [AUTH_TOKEN_KEY, ...SESSION_USER_KEYS];

function removeKeys(storage: () => Storage, keys: string[]): void {
  try {
    const target = storage();
    keys.forEach((key) => target.removeItem(key));
  } catch {
    // storage unavailable
  }
}

/** Removes the token and cached user from sessionStorage and from the old localStorage location. */
export function clearStoredSession(): void {
  if (typeof window === 'undefined') return;
  removeKeys(() => sessionStorage, LEGACY_AUTH_KEYS);
  removeKeys(() => localStorage, LEGACY_AUTH_KEYS);
}

// One-time cleanup: anyone signed in through the old localStorage storage is signed out.
if (typeof window !== 'undefined') removeKeys(() => localStorage, LEGACY_AUTH_KEYS);

export function getStoredAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return sessionStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) sessionStorage.setItem(AUTH_TOKEN_KEY, token);
    else sessionStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // storage unavailable
  }
}

export function getPreviewOrigin(): string {
  return typeof window !== 'undefined' && window.location ? window.location.origin : '';
}

const ERROR_FIELD_LABELS: Record<string, string> = {
  full_name: 'Full name',
  primary_email: 'Email',
  secondary_email: 'Secondary email',
  roll_number: 'Roll number',
  phone: 'Phone number',
  department: 'Department',
  institution: 'Institution',
  password: 'Password',
  current_password: 'Current password',
  new_password: 'New password',
  title: 'Title',
  capacity: 'Capacity',
  fee_amount: 'Fee',
  payment_method: 'Payment method',
  account_title: 'Account title',
  account_number: 'Account number',
  payment_instructions: 'Payment instructions',
  registration_deadline: 'Registration deadline',
  reason: 'Reason',
  meeting_links: 'Meeting link',
  meeting_link: 'Meeting link',
  location: 'Location',
  speaker: 'Speaker',
};

/** Turns FastAPI error bodies ({detail: string | [...]}) into one readable string. */
export async function readError(res: Response): Promise<string> {
  const body = await res.json().catch(() => null);
  const d = body?.detail;
  if (Array.isArray(d)) {
    return d
      .map((x: any) => {
        const field = (x.loc || []).filter((part: unknown) => typeof part === 'string').pop() as string | undefined;
        const label = (field && ERROR_FIELD_LABELS[field]) || 'Field';
        const type = String(x.type || '');
        const rawMessage = String(x.msg || '');
        if (rawMessage.startsWith('Value error, ')) return rawMessage.slice('Value error, '.length);
        if (type === 'missing') return `${label} is required.`;
        if (type === 'value_error.email') return 'Enter a valid email address, for example name@gmail.com.';
        if (type === 'string_too_short') return `${label} is too short.`;
        if (type === 'string_too_long') return `${label} is too long.`;
        if (type === 'string_pattern_mismatch') return `${label} has an invalid format.`;
        if (type === 'int_parsing' || type === 'float_parsing') return `${label} must be a number.`;
        if (type === 'greater_than' || type === 'greater_than_equal') return `${label} is below the allowed minimum.`;
        if (type === 'less_than' || type === 'less_than_equal') return `${label} is above the allowed maximum.`;
        if (rawMessage.includes('Field required')) return `${label} is required.`;
        return rawMessage.replace(/^Value error, /, '').replace(/\s*\(type=[^)]+\)/, '') || `${label} is invalid.`;
      })
      .join(' ');
  }
  if (typeof d === 'string') return d;
  return body?.message || `Request failed (${res.status})`;
}

/**
 * Central fetch. Throws if no backend URL is configured (callers treat that as "offline").
 * On a 401 for a request that carried a token, clears the session and fires 'sems:unauthorized' once.
 */
export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) throw new Error('Backend URL is not configured');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  const headers = new Headers(options.headers || {});
  if (!headers.has('ngrok-skip-browser-warning')) headers.set('ngrok-skip-browser-warning', 'true');
  const token = getStoredAuthToken();
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`${baseUrl}${cleanEndpoint}`, { ...options, headers });
  if (res.status === 401 && token && cleanEndpoint !== '/auth/login' && getStoredAuthToken() === token) {
    clearStoredSession();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('sems:unauthorized'));
  }
  return res;
}

export async function jsonRequest<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await apiFetch(path, {
    method,
    headers: JSON_HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(await readError(res), res.status);
  return res.json().catch(() => null) as Promise<T>;
}
