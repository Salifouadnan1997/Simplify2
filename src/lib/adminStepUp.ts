/**
 * Client-side helper managing short-lived Admin Step-Up tokens
 * and transparent retry when a sensitive endpoint returns HTTP 428.
 */

const TOKEN_STORAGE_KEY = 'simplify_admin_stepup_token';
const EXPIRES_STORAGE_KEY = 'simplify_admin_stepup_expires';

export interface AdminStepUpPromptRequest {
  code: 'ADMIN_STEP_UP_REQUIRED' | 'ADMIN_2FA_ENROLLMENT_REQUIRED';
  action?: string;
  twoFactorEnrolled: boolean;
  message?: string;
  resolve: (granted: boolean) => void;
}

type PromptListener = (req: AdminStepUpPromptRequest | null) => void;

const listeners = new Set<PromptListener>();
let activePrompt: AdminStepUpPromptRequest | null = null;
let navigateSecurityCallback: (() => void) | null = null;

function notifyListeners(): void {
  for (const listener of listeners) {
    listener(activePrompt);
  }
}

export function subscribeAdminStepUpPrompt(listener: PromptListener): () => void {
  listeners.add(listener);
  listener(activePrompt);
  return () => {
    listeners.delete(listener);
  };
}

export function registerNavigateToSecurityTab(cb: (() => void) | null): void {
  navigateSecurityCallback = cb;
}

export function triggerNavigateToSecurityTab(): void {
  if (navigateSecurityCallback) {
    navigateSecurityCallback();
  }
}

export function getAdminStepUpToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    const expiresRaw = window.sessionStorage.getItem(EXPIRES_STORAGE_KEY);
    if (!token || !expiresRaw) return null;
    const expMs = Date.parse(expiresRaw);
    if (Number.isNaN(expMs) || expMs <= Date.now() + 5000) {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(EXPIRES_STORAGE_KEY);
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export function setAdminStepUpToken(token: string, expiresAt: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    window.sessionStorage.setItem(EXPIRES_STORAGE_KEY, expiresAt);
  } catch {}
}

export function clearAdminStepUpToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem(EXPIRES_STORAGE_KEY);
  } catch {}
}

export function getAdminStepUpHeaders(): Record<string, string> {
  const token = getAdminStepUpToken();
  return token ? { 'X-Admin-StepUp-Token': token } : {};
}

export function requestAdminStepUp(params: {
  code: 'ADMIN_STEP_UP_REQUIRED' | 'ADMIN_2FA_ENROLLMENT_REQUIRED';
  action?: string;
  twoFactorEnrolled: boolean;
  message?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    if (activePrompt) {
      activePrompt.resolve(false);
    }
    activePrompt = {
      ...params,
      resolve: (granted: boolean) => {
        activePrompt = null;
        notifyListeners();
        resolve(granted);
      },
    };
    notifyListeners();
  });
}

export function resolveActiveAdminStepUp(granted: boolean): void {
  if (activePrompt) {
    activePrompt.resolve(granted);
  }
}

/**
 * Performs an admin fetch, injects `X-Admin-StepUp-Token` if active, and
 * automatically triggers the Step-Up modal & retries once upon HTTP 428.
 */
export async function adminFetchWithStepUp(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const buildHeaders = () => {
    const merged = new Headers(init.headers || {});
    const stepHeaders = getAdminStepUpHeaders();
    for (const [k, v] of Object.entries(stepHeaders)) {
      merged.set(k, v);
    }
    return merged;
  };

  let res = await fetch(input, { ...init, headers: buildHeaders() });
  if (res.status !== 428) {
    return res;
  }

  let payload: any = null;
  try {
    payload = await res.clone().json();
  } catch {}

  const code =
    payload?.code === 'ADMIN_2FA_ENROLLMENT_REQUIRED'
      ? 'ADMIN_2FA_ENROLLMENT_REQUIRED'
      : 'ADMIN_STEP_UP_REQUIRED';

  const granted = await requestAdminStepUp({
    code,
    action: payload?.action,
    twoFactorEnrolled: Boolean(payload?.twoFactorEnrolled),
    message: payload?.error,
  });

  if (!granted) {
    return res;
  }

  res = await fetch(input, { ...init, headers: buildHeaders() });
  return res;
}
