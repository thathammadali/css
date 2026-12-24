import { UserAccount } from '../../types';
import { apiFetch, ApiError, JSON_HEADERS, readError } from './client';
import { ListUsersParams, ManagedUserRole } from './types';

export function mapBackendManagedUser(raw: any): UserAccount {
  const role: ManagedUserRole =
    raw.role === 'super_admin' || raw.role === 'admin' ? raw.role : 'student';

  return {
    id: String(raw.id),
    name: raw.full_name || '',
    primaryEmail: raw.primary_email || '',
    secondaryEmail: raw.secondary_email || '',
    role,
    department: raw.department || '',
    rollNumber: raw.roll_number || undefined,
    institutionAffiliation: raw.institution || raw.position_title || undefined,
    status: raw.is_active === false ? 'suspended' : 'active',
    createdAt: raw.created_at || '',
    lastActive: '',
  };
}

export const usersApi = {
  async listUsers(params: ListUsersParams = {}): Promise<UserAccount[]> {
    const qs = new URLSearchParams();
    if (params.q !== undefined && params.q.trim() !== '') {
      qs.set('q', params.q.trim());
    }
    if (params.role) {
      qs.set('role', params.role);
    }
    if (params.limit !== undefined) {
      qs.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      qs.set('offset', String(params.offset));
    }

    const queryString = qs.toString();
    const res = await apiFetch(`/users${queryString ? `?${queryString}` : ''}`);
    if (!res.ok) {
      throw new ApiError(await readError(res), res.status);
    }
    const data = await res.json();
    return Array.isArray(data) ? data.map(mapBackendManagedUser) : [];
  },

  async updateRole(id: string | number, role: ManagedUserRole): Promise<UserAccount> {
    const res = await apiFetch(`/users/${encodeURIComponent(String(id))}/role`, {
      method: 'PATCH',
      headers: JSON_HEADERS,
      body: JSON.stringify({ role }),
    });
    if (!res.ok) {
      throw new ApiError(await readError(res), res.status);
    }
    return mapBackendManagedUser(await res.json());
  },

  async updateStatus(id: string | number, isActive: boolean): Promise<UserAccount> {
    const res = await apiFetch(`/users/${encodeURIComponent(String(id))}/status`, {
      method: 'PATCH',
      headers: JSON_HEADERS,
      body: JSON.stringify({ is_active: isActive }),
    });
    if (!res.ok) {
      throw new ApiError(await readError(res), res.status);
    }
    return mapBackendManagedUser(await res.json());
  },
};
