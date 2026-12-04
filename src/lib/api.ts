import type {
  AuthPolicyInfo,
  DashboardSummary,
  FamilySettings,
  HealthStatus,
  MediaAsset,
  Person,
  SecurityAuditLog,
  Story,
  TreeDataset,
  TreeLayoutState,
  UserProfile,
} from '../types/genealogy';

let inMemoryToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  inMemoryToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryToken;
}

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ArchivoFamiliar',
        },
        credentials: 'include',
      });
      if (!res.ok) {
        inMemoryToken = null;
        return null;
      }
      const data = await res.json();
      inMemoryToken = data.accessToken || null;
      return inMemoryToken;
    } catch {
      inMemoryToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { skipAuthRefresh, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});
  headers.set('X-Requested-With', 'ArchivoFamiliar');

  const isFormData = typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type') && fetchOptions.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  let response = await fetch(path, {
    ...fetchOptions,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith('/api/auth/')) {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      response = await fetch(path, {
        ...fetchOptions,
        headers,
        credentials: 'include',
      });
    }
  }

  if (!response.ok) {
    let message = 'Ocurrió un error al procesar la solicitud.';
    let code: string | undefined;
    try {
      const errBody = await response.json();
      if (typeof errBody?.error === 'string') {
        message = errBody.error;
      }
      if (typeof errBody?.code === 'string') {
        code = errBody.code;
      }
    } catch {
      // ignore non-json error
    }
    throw new ApiError(message, response.status, code);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return (await response.text()) as unknown as T;
}

export const api = {
  getHealth: () => apiRequest<HealthStatus>('/api/health', { skipAuthRefresh: true }),
  getAuthPolicy: () => apiRequest<AuthPolicyInfo>('/api/auth/policy', { skipAuthRefresh: true }),
  getSchemaSql: () => apiRequest<string>('/api/schema-sql', { skipAuthRefresh: true }),

  login: (email: string, password: string) =>
    apiRequest<{
      accessToken: string;
      user: { id: string; email: string };
      profile: UserProfile;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      skipAuthRefresh: true,
    }),

  getSession: () =>
    apiRequest<{
      authenticated: boolean;
      accessToken?: string;
      user?: { id: string; email: string };
      profile?: UserProfile;
    }>('/api/auth/session', { skipAuthRefresh: true }),

  refreshSession: () =>
    apiRequest<{
      accessToken: string;
      user: { id: string; email: string };
      profile: UserProfile;
    }>('/api/auth/refresh', { method: 'POST', skipAuthRefresh: true }),

  logout: (reason: 'manual' | 'idle' = 'manual') =>
    apiRequest<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ reason }),
      skipAuthRefresh: true,
    }),

  getMe: () =>
    apiRequest<{
      user: { id: string; email: string };
      profile: UserProfile;
      settings: FamilySettings | null;
    }>('/api/auth/me'),

  getDashboard: () => apiRequest<DashboardSummary>('/api/dashboard'),
  getTree: () => apiRequest<TreeDataset>('/api/tree'),
  saveTreeLayout: (layout: TreeLayoutState) =>
    apiRequest<{ ok: boolean; treeLayout: TreeLayoutState }>('/api/tree/layout', {
      method: 'PUT',
      body: JSON.stringify(layout),
    }),

  getPersonDossier: (id: string) =>
    apiRequest<{
      person: Person;
      parents: Array<{ relation: { id: string; relation_role: string }; person: Person }>;
      children: Array<{ relation: { id: string; relation_role: string }; person: Person }>;
      unions: Array<{
        union: {
          id: string;
          union_type: string;
          status: string;
          start_date: string | null;
          end_date: string | null;
          location: string | null;
          notes: string;
        };
        partner: Person;
      }>;
      siblings: Array<{
        person: Person;
        source: 'derived' | 'explicit';
        relationId?: string;
        siblingType?: string;
      }>;
      stories: Story[];
      media: MediaAsset[];
    }>(`/api/persons/${id}`),

  createPerson: (payload: Record<string, unknown>) =>
    apiRequest<Person>('/api/persons', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePerson: (id: string, payload: Record<string, unknown>) =>
    apiRequest<Person>(`/api/persons/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  uploadPersonAvatar: (id: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<Person>(`/api/persons/${id}/avatar`, {
      method: 'POST',
      body: formData,
    });
  },

  deletePerson: (id: string, permanent = false) =>
    apiRequest<{ ok: boolean }>(`/api/persons/${id}${permanent ? '?permanent=true' : ''}`, {
      method: 'DELETE',
    }),

  restorePerson: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/persons/${id}/restore`, { method: 'POST' }),

  createParentChild: (payload: { parent_id: string; child_id: string; relation_role: string }) =>
    apiRequest('/api/relations/parent-child', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateParentChild: (id: string, payload: { relation_role: string }) =>
    apiRequest(`/api/relations/parent-child/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteParentChild: (id: string) =>
    apiRequest(`/api/relations/parent-child/${id}`, { method: 'DELETE' }),

  createUnion: (payload: Record<string, unknown>) =>
    apiRequest('/api/relations/union', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUnion: (id: string, payload: Record<string, unknown>) =>
    apiRequest(`/api/relations/union/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteUnion: (id: string) => apiRequest(`/api/relations/union/${id}`, { method: 'DELETE' }),

  createSibling: (payload: { person_a_id: string; person_b_id: string; sibling_type: string }) =>
    apiRequest('/api/relations/sibling', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSibling: (id: string, payload: { sibling_type: string }) =>
    apiRequest(`/api/relations/sibling/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSibling: (id: string) => apiRequest(`/api/relations/sibling/${id}`, { method: 'DELETE' }),

  getStories: () => apiRequest<Story[]>('/api/stories'),

  createStory: (payload: Record<string, unknown>) =>
    apiRequest<Story>('/api/stories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStory: (id: string, payload: Record<string, unknown>) =>
    apiRequest<Story>(`/api/stories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteStory: (id: string, permanent = false) =>
    apiRequest(`/api/stories/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' }),

  restoreStory: (id: string) => apiRequest(`/api/stories/${id}/restore`, { method: 'POST' }),

  getMedia: () => apiRequest<MediaAsset[]>('/api/media'),

  uploadMedia: (formData: FormData) =>
    apiRequest<MediaAsset>('/api/media/upload', {
      method: 'POST',
      body: formData,
    }),

  deleteMedia: (id: string, permanent = false) =>
    apiRequest(`/api/media/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' }),

  restoreMedia: (id: string) => apiRequest(`/api/media/${id}/restore`, { method: 'POST' }),

  loadSampleData: () => apiRequest<{ ok: boolean }>('/api/sample/load', { method: 'POST' }),
  clearSampleData: () => apiRequest<{ ok: boolean }>('/api/sample', { method: 'DELETE' }),

  getTrash: () =>
    apiRequest<{ persons: Person[]; stories: Story[]; media: MediaAsset[] }>('/api/trash'),

  getAdminUsers: () => apiRequest<UserProfile[]>('/api/admin/users'),
  updateAdminUser: (id: string, payload: Partial<UserProfile>) =>
    apiRequest<UserProfile>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateAdminAccount: (payload: {
    full_name: string;
    email: string;
    current_password: string;
    new_password?: string;
    confirm_password?: string;
  }) =>
    apiRequest<{
      accessToken: string;
      user: { id: string; email: string };
      profile: UserProfile;
      changedFields: string[];
    }>('/api/admin/account', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getAuditLogs: (eventType?: string) =>
    apiRequest<SecurityAuditLog[]>(
      `/api/admin/audit-logs${eventType ? `?event_type=${encodeURIComponent(eventType)}` : ''}`
    ),

  updateSettings: (payload: Partial<FamilySettings>) =>
    apiRequest<FamilySettings>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  exportBackup: () => apiRequest<Record<string, unknown>>('/api/backup/export'),
  restoreBackup: (payload: Record<string, unknown>) =>
    apiRequest<{ ok: boolean; restoredPersons: number; restoredStories: number }>(
      '/api/backup/restore',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
};
