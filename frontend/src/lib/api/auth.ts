import { UserAccount, DashboardRole } from '../../types';
import { DEMO_MODE } from '../../config';
import { userService } from '../../services/userService';
import {
  apiFetch,
  getApiBaseUrl,
  JSON_HEADERS,
  jsonRequest,
  readError,
  setStoredAuthToken,
} from './client';
import { AuthLoginResponse, AuthRegisterParams, ProfilePatchParams } from './types';

export function mapBackendUser(me: any): UserAccount {
  return {
    id: String(me.id),
    name: me.full_name,
    primaryEmail: me.primary_email,
    secondaryEmail: me.secondary_email || '',
    role: me.role as DashboardRole,
    department: me.department || '',
    rollNumber: me.roll_number || undefined,
    institutionAffiliation: me.institution || me.position_title || '',
    status: me.is_active === false ? 'suspended' : 'active',
    createdAt: me.created_at || new Date().toISOString(),
    lastActive: 'Just now',
  };
}

export const authApi = {
  /** POST /auth/login (form-urlencoded) then GET /auth/me. */
  async login(email: string, password: string): Promise<AuthLoginResponse> {
    const normalizedEmail = email.trim().toLowerCase();
    let res: Response | null = null;
    try {
      const form = new URLSearchParams();
      form.append('username', normalizedEmail);
      form.append('password', password);
      res = await apiFetch('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
    } catch {
      res = null;
    }

    if (res) {
      if (!res.ok) return { success: false, error: await readError(res), isBackendConnected: true };
      const data = await res.json().catch(() => null);
      if (!data?.access_token) {
        return { success: false, error: 'Invalid server response.', isBackendConnected: true };
      }
      const token = data.access_token as string;
      setStoredAuthToken(token);
      const meRes = await apiFetch('/auth/me', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
      if (!meRes || !meRes.ok) {
        setStoredAuthToken(null);
        return {
          success: false,
          error: meRes ? await readError(meRes) : 'Could not load your profile.',
          isBackendConnected: true,
        };
      }
      const me = await meRes.json();
      return {
        success: true,
        user: mapBackendUser(me),
        accessToken: token,
        tokenType: data.token_type || 'bearer',
        isBackendConnected: true,
      };
    }

    setStoredAuthToken(null);
    if (process.env.NODE_ENV === 'production' || !DEMO_MODE) {
      return { success: false, error: 'Cannot reach the server. Please try again in a moment.' };
    }
    const localAuth = userService.authenticate(normalizedEmail, password);
    if (localAuth.success && localAuth.user) {
      return { success: true, user: localAuth.user, isBackendConnected: false };
    }
    return {
      success: false,
      error: localAuth.error || 'Unable to reach the backend. Check that it is running and the URL is set.',
    };
  },

  /** POST /auth/signup (JSON), then login for the token, then PATCH /auth/me for roll number / department (students). */
  async register(
    params: AuthRegisterParams
  ): Promise<{ success: boolean; user?: UserAccount; isBackendConnected?: boolean; error?: string }> {
    const normalizedEmail = params.primaryEmail.trim().toLowerCase();
    let res: Response | null = null;
    try {
      res = await apiFetch('/auth/signup', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          full_name: params.name.trim(),
          primary_email: normalizedEmail,
          password: params.password,
          secondary_email: params.secondaryEmail?.trim() || null,
          position_title: params.affiliation?.trim() || 'Student',
        }),
      });
    } catch {
      res = null;
    }

    if (res) {
      if (!res.ok) return { success: false, error: await readError(res), isBackendConnected: true };
      const signedIn = await authApi.login(normalizedEmail, params.password || '');
      if (!signedIn.success || !signedIn.user) {
        return {
          success: false,
          error: 'Your account was created, but we could not sign you in. Please sign in.',
          isBackendConnected: true,
        };
      }
      let user = signedIn.user;
      const rollNumber = params.rollNumber?.trim();
      const department = params.department?.trim();
      if (params.accountType !== 'guest' && (rollNumber || department)) {
        try {
          user = await authApi.updateProfile({
            ...(rollNumber ? { rollNumber } : {}),
            ...(department ? { department } : {}),
          });
        } catch {
          user = signedIn.user;
        }
      }
      return { success: true, user, isBackendConnected: true };
    }

    if (process.env.NODE_ENV === 'production' || !DEMO_MODE) {
      return { success: false, error: 'Cannot reach the server. Please try again in a moment.' };
    }
    const registered = userService.registerUser(params);
    return { success: true, user: registered, isBackendConnected: false };
  },

  /** GET /auth/me */
  async me(): Promise<UserAccount> {
    return mapBackendUser(await jsonRequest('GET', '/auth/me'));
  },

  /** PATCH /auth/me */
  async updateProfile(patch: ProfilePatchParams): Promise<UserAccount> {
    const body: Record<string, string> = {};
    if (patch.positionTitle !== undefined) body.position_title = patch.positionTitle;
    if (patch.rollNumber !== undefined) body.roll_number = patch.rollNumber;
    if (patch.department !== undefined) body.department = patch.department;
    if (patch.phone !== undefined) body.phone = patch.phone;
    if (patch.institution !== undefined) body.institution = patch.institution;
    return mapBackendUser(await jsonRequest('PATCH', '/auth/me', body));
  },

  /** PATCH /auth/me/password. A wrong current password is a 400, so it never triggers the 401 sign-out. */
  async changePassword(currentPassword: string, newPassword: string): Promise<string> {
    const data = await jsonRequest('PATCH', '/auth/me/password', {
      current_password: currentPassword,
      new_password: newPassword,
    });
    return data?.message || 'Password updated';
  },

  async checkHealth(): Promise<{ ok: boolean; statusText: string; url: string }> {
    const url = getApiBaseUrl();
    if (!url) return { ok: false, statusText: 'No backend URL configured (using local mock data)', url: '' };
    try {
      const res = await apiFetch('/health');
      return { ok: res.ok, statusText: res.ok ? 'Connected' : `Unexpected response (${res.status})`, url };
    } catch (e: any) {
      return { ok: false, statusText: `Connection failed: ${e?.message || 'Network error'}`, url };
    }
  },

  logout(): void {
    setStoredAuthToken(null);
  },
};
