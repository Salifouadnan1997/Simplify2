export interface UserToolSyncState {
  savedSignatures: Array<{ id: string; name: string; image: string }>;
  favoriteTemplates: string[];
  recentTemplates: string[];
  customTemplates: any[];
  customBlocks: any[];
  updatedAt: number;
}

export const USER_SYNC_UPDATED_EVENT = 'simplify-user-sync-updated';

const EMPTY_STATE: UserToolSyncState = {
  savedSignatures: [],
  favoriteTemplates: [],
  recentTemplates: [],
  customTemplates: [],
  customBlocks: [],
  updatedAt: 0,
};

function resolveCurrentToken(): string | null {
  if (typeof window === 'undefined') return null;
  const tok = localStorage.getItem('saisie_pro_token') || localStorage.getItem('token');
  return tok && tok !== 'null' && tok !== 'undefined' ? tok : null;
}

function writeLocalMirror(state: Partial<UserToolSyncState>) {
  if (typeof window === 'undefined') return;
  try {
    if (Array.isArray(state.savedSignatures)) {
      localStorage.setItem('saisie_intelligente_signatures', JSON.stringify(state.savedSignatures));
      const rawUser = localStorage.getItem('saisie_pro_user');
      if (rawUser) {
        try {
          const parsedUser = JSON.parse(rawUser);
          localStorage.setItem(
            'saisie_pro_user',
            JSON.stringify({ ...parsedUser, savedSignatures: state.savedSignatures })
          );
        } catch {}
      }
    }
    if (Array.isArray(state.favoriteTemplates)) {
      localStorage.setItem('favorite_templates', JSON.stringify(state.favoriteTemplates));
    }
    if (Array.isArray(state.recentTemplates)) {
      localStorage.setItem('recent_templates_v2', JSON.stringify(state.recentTemplates));
    }
    if (Array.isArray(state.customTemplates)) {
      localStorage.setItem('custom_templates', JSON.stringify(state.customTemplates));
    }
    if (Array.isArray(state.customBlocks)) {
      localStorage.setItem('custom_blocks', JSON.stringify(state.customBlocks));
    }
  } catch (e) {
    console.warn('writeLocalMirror quota warning:', e);
  }
}

export function readLocalUserToolState(): UserToolSyncState {
  if (typeof window === 'undefined') return { ...EMPTY_STATE };
  const readJson = <T,>(key: string, fallback: T): T => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };
  return {
    savedSignatures: readJson('saisie_intelligente_signatures', []),
    favoriteTemplates: readJson('favorite_templates', []),
    recentTemplates: readJson('recent_templates_v2', []),
    customTemplates: readJson('custom_templates', []),
    customBlocks: readJson('custom_blocks', []),
    updatedAt: 0,
  };
}

export function dispatchUserSyncUpdate(state: UserToolSyncState) {
  if (typeof window === 'undefined') return;
  writeLocalMirror(state);
  window.dispatchEvent(new CustomEvent(USER_SYNC_UPDATED_EVENT, { detail: state }));
}

export async function fetchAndApplyUserSyncState(tokenOverride?: string | null): Promise<UserToolSyncState | null> {
  const token = tokenOverride || resolveCurrentToken();
  if (!token) return null;

  try {
    const res = await fetch('/api/user/sync-state', {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success || !data?.state) return null;

    const cloud = data.state as UserToolSyncState;
    const local = readLocalUserToolState();

    // If cloud has never been initialized (updatedAt === 0) while device already has items, migrate local items up
    const hasLocalData =
      local.savedSignatures.length > 0 ||
      local.favoriteTemplates.length > 0 ||
      local.recentTemplates.length > 0 ||
      local.customTemplates.length > 0 ||
      local.customBlocks.length > 0;

    if ((!cloud.updatedAt || cloud.updatedAt === 0) && hasLocalData) {
      return await pushUserSyncState(local, token);
    }

    dispatchUserSyncUpdate(cloud);
    return cloud;
  } catch (e) {
    console.warn('fetchAndApplyUserSyncState warning:', e);
    return null;
  }
}

export async function pushUserSyncState(
  partial: Partial<UserToolSyncState>,
  tokenOverride?: string | null
): Promise<UserToolSyncState | null> {
  // Always keep local mirror up to date immediately
  writeLocalMirror(partial);

  const token = tokenOverride || resolveCurrentToken();
  if (!token) return null;

  try {
    const res = await fetch('/api/user/sync-state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(partial),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.success && data?.state) {
      dispatchUserSyncUpdate(data.state);
      return data.state;
    }
  } catch (e) {
    console.warn('pushUserSyncState warning:', e);
  }
  return null;
}

export function clearLocalUserToolState(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('saisie_intelligente_signatures');
    localStorage.removeItem('favorite_templates');
    localStorage.removeItem('recent_templates_v2');
    localStorage.removeItem('custom_templates');
    localStorage.removeItem('custom_blocks');
  } catch {}
}
