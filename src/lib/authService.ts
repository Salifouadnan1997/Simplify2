import { auth } from "./firebase";
import {
  signOut,
  signInWithPopup,
  GoogleAuthProvider,
  OAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
} from "@firebase/auth";

export interface SavedSignature {
  id: string;
  name: string;
  image: string; // Base64
}

export interface UserProfile {
  subscription?: any;
  id: string;
  email: string;
  phoneNumber?: string;
  role: "standard" | "admin";
  emailVerified?: boolean;
  organization?: string;
  language?: string;
  savedSignatures?: SavedSignature[];
  created_at?: string;
  updated_at?: string;
}

export interface AuthSession {
  token: string;
  user: UserProfile;
  verificationEmailSent?: boolean;
  verificationEmailError?: string | null;
}

const TOKEN_KEY = "saisie_pro_token";
const USER_KEY = "saisie_pro_user";

function isJwtTokenExpired(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp === "number" && payload.exp * 1000 <= Date.now() + 5000) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function isDisallowedClientToken(token?: string | null): boolean {
  const clean = String(token || "").trim();
  if (!clean) return true;
  return (
    clean === "null" ||
    clean === "undefined" ||
    clean.startsWith("mock-") ||
    clean.startsWith("test_") ||
    clean.startsWith("test-") ||
    clean.startsWith("temp-") ||
    clean.startsWith("guest-") ||
    clean.startsWith("local-token-") ||
    clean.startsWith("session-token-")
  );
}

export function requestSessionReauth(reason?: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("simplify-auth-reauth-required", {
      detail: { reason: reason || "Votre session a expiré. Veuillez vous reconnecter." },
    })
  );
}

// Authoritative admin privilege is determined exclusively by the server/PostgreSQL role.
export function isAdminIdentity(
  _email?: string | null,
  _uid?: string | null,
  role?: string | null
): boolean {
  if (role === "admin") return true;
  return false;
}

function normalizeUserProfile(profile: UserProfile): UserProfile {
  const cleanEmail = String(profile.email || "").trim().toLowerCase();
  const resolvedRole: "standard" | "admin" =
    profile.role === "admin" ? "admin" : "standard";
  return {
    ...profile,
    email: cleanEmail,
    role: resolvedRole,
  };
}

function clearStoredSessionKeys(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem("simplify_user");
  } catch {}
}

async function syncProfileWithServer(
  token: string,
  baseProfile: UserProfile,
  options?: { deferWelcome?: boolean }
): Promise<UserProfile> {
  const normalizedBase = normalizeUserProfile(baseProfile);
  try {
    const query = options?.deferWelcome ? "?deferWelcome=1" : "";
    const response = await fetch(`/api/auth/me${query}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
      },
    });

    if (response.ok) {
      const data = await response.json();
      if (data.user) {
        const merged = normalizeUserProfile({
          ...normalizedBase,
          id: String(data.user.uid || normalizedBase.id),
          email: data.user.email || normalizedBase.email,
          role: data.user.role === "admin" ? "admin" : "standard",
          emailVerified:
            typeof data.user.emailVerified === "boolean"
              ? data.user.emailVerified
              : normalizedBase.emailVerified,
          organization: data.user.organization || normalizedBase.organization || "",
          savedSignatures: data.user.savedSignatures || normalizedBase.savedSignatures || [],
          subscription: data.subscription || normalizedBase.subscription,
        });
        if (data.subscription && data.subscription.plan) {
          try {
            localStorage.setItem("simplify_plan", data.subscription.plan);
          } catch {}
        }
        return merged;
      }
    }
  } catch (e) {
    console.warn("syncProfileWithServer warning:", e);
  }
  return normalizedBase;
}

export interface AuthSecurityConfig {
  turnstileEnabled: boolean;
  enforceAll: boolean;
  siteKey: string;
  challengeRequired: boolean;
  locked?: boolean;
}

export const authService = {
  async getSecurityConfig(): Promise<AuthSecurityConfig> {
    const envSiteKey =
      typeof import.meta !== "undefined"
        ? String((import.meta as any).env?.VITE_TURNSTILE_SITE_KEY || "").trim()
        : "";
    try {
      const res = await fetch("/api/auth/security-config", {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      });
      if (res.ok) {
        const json = await res.json();
        return {
          turnstileEnabled: Boolean(json.turnstileEnabled),
          enforceAll: Boolean(json.enforceAll),
          siteKey: String(json.siteKey || envSiteKey || "").trim(),
          challengeRequired: Boolean(json.challengeRequired),
          locked: Boolean(json.locked),
        };
      }
    } catch {}
    return {
      turnstileEnabled: false,
      enforceAll: false,
      siteKey: envSiteKey,
      challengeRequired: false,
      locked: false,
    };
  },

  async checkLoginGuard(turnstileToken?: string): Promise<{
    ok: boolean;
    challengeRequired?: boolean;
    code?: string;
    error?: string;
  }> {
    try {
      const res = await fetch("/api/auth/login-guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        return {
          ok: false,
          challengeRequired: Boolean(json.challengeRequired),
          code: json.code,
          error: json.error || "Vérification de sécurité requise.",
        };
      }
      return {
        ok: true,
        challengeRequired: Boolean(json.challengeRequired),
      };
    } catch {
      return { ok: true };
    }
  },

  async reportLoginOutcome(
    success: boolean,
    bearerToken?: string
  ): Promise<{ challengeRequired?: boolean; locked?: boolean }> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (bearerToken) {
        headers["Authorization"] = `Bearer ${bearerToken}`;
      }
      const res = await fetch("/api/auth/login-outcome", {
        method: "POST",
        headers,
        body: JSON.stringify({ success }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        return {
          challengeRequired: Boolean(json.challengeRequired),
          locked: Boolean(json.locked),
        };
      }
    } catch {}
    return {};
  },

  async resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  },

  async register(
    email: string,
    password: string,
    organization = "",
    _role = "standard",
    turnstileToken?: string
  ): Promise<AuthSession> {
    const cleanEmail = email.trim().toLowerCase();
    const guard = await this.checkLoginGuard(turnstileToken);
    if (!guard.ok) {
      const guardErr: any = new Error(guard.error || "Vérification de sécurité requise.");
      guardErr.code = guard.code || "TURNSTILE_REQUIRED";
      guardErr.challengeRequired = Boolean(guard.challengeRequired);
      throw guardErr;
    }

    const userCred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    const token = await userCred.user.getIdToken(true);

    // Role and verification status are always adjudicated server-side.
    const initialProfile: UserProfile = {
      id: userCred.user.uid,
      email: (userCred.user.email || cleanEmail).trim().toLowerCase(),
      role: "standard",
      emailVerified: false,
      organization: organization || "",
      savedSignatures: [],
    };

    const syncedProfile = await syncProfileWithServer(token, initialProfile, {
      deferWelcome: true,
    });

    let verificationEmailSent = false;
    let verificationEmailError: string | null = null;
    let finalVerified =
      syncedProfile.role === "admin" || syncedProfile.emailVerified === true;

    if (!finalVerified) {
      try {
        const verifRes = await fetch("/api/auth/register-verification", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`,
          },
          body: JSON.stringify({
            turnstileToken: turnstileToken || undefined,
          }),
        });
        const verifJson = await verifRes.json().catch(() => ({}));
        if (verifRes.ok && verifJson.ok) {
          if (verifJson.emailVerified === true) {
            finalVerified = true;
          } else {
            verificationEmailSent = Boolean(verifJson.emailSent);
            verificationEmailError = verifJson.emailError || null;
          }
        } else {
          verificationEmailError =
            verifJson.error || "Impossible d'envoyer l'e-mail de confirmation.";
        }
      } catch {
        verificationEmailError =
          "Erreur réseau lors de l'envoi de l'e-mail de confirmation.";
      }
    }

    const gatedProfile: UserProfile = {
      ...syncedProfile,
      emailVerified: finalVerified,
    };
    await this.setSession(token, gatedProfile);
    return {
      token,
      user: gatedProfile,
      verificationEmailSent,
      verificationEmailError,
    };
  },

  async confirmEmail(params: { code?: string; token?: string }): Promise<{
    ok: boolean;
    email?: string;
    user?: UserProfile | null;
    error?: string;
  }> {
    const bearer = (await this.getFreshToken()) || this.getToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (bearer) {
      headers["Authorization"] = `Bearer ${bearer}`;
    }

    const res = await fetch("/api/auth/confirm-email", {
      method: "POST",
      headers,
      body: JSON.stringify({
        code: params.code ? String(params.code).trim() : undefined,
        token: params.token ? String(params.token).trim() : undefined,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        error: json.error || "Impossible de confirmer l'adresse e-mail.",
      };
    }

    let refreshedUser = this.getCachedUser();
    if (bearer) {
      const updated = await this.getCurrentUser();
      if (updated) refreshedUser = updated;
    } else if (refreshedUser && (!json.email || refreshedUser.email === json.email)) {
      refreshedUser = normalizeUserProfile({ ...refreshedUser, emailVerified: true });
      localStorage.setItem(USER_KEY, JSON.stringify(refreshedUser));
    }

    if (bearer && refreshedUser && refreshedUser.emailVerified !== false) {
      void fetch("/api/email/login-notice", {
        method: "POST",
        headers: { Authorization: `Bearer ${bearer}` },
      }).catch(() => {});
    }

    return {
      ok: true,
      email: json.email,
      user: refreshedUser,
    };
  },

  async resendVerificationEmail(): Promise<{
    ok: boolean;
    emailSent?: boolean;
    alreadyVerified?: boolean;
    error?: string;
  }> {
    const bearer = (await this.getFreshToken()) || this.getToken();
    if (!bearer) {
      return {
        ok: false,
        error: "Session expirée. Reconnectez-vous pour renvoyer l'e-mail.",
      };
    }
    const res = await fetch("/api/auth/resend-verification", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${bearer}`,
      },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        error: json.error || "Échec du renvoi de l'e-mail de confirmation.",
      };
    }
    return {
      ok: true,
      emailSent: Boolean(json.emailSent),
      alreadyVerified: Boolean(json.alreadyVerified),
      error: json.emailError || undefined,
    };
  },

  async login(email: string, password: string, turnstileToken?: string): Promise<AuthSession> {
    const cleanEmail = email.trim().toLowerCase();
    const guard = await this.checkLoginGuard(turnstileToken);
    if (!guard.ok) {
      const guardErr: any = new Error(guard.error || "Vérification de sécurité requise.");
      guardErr.code = guard.code || "TURNSTILE_REQUIRED";
      guardErr.challengeRequired = Boolean(guard.challengeRequired);
      throw guardErr;
    }

    let userCred: any;
    try {
      userCred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (fbErr: any) {
      const outcome = await this.reportLoginOutcome(false);
      if (outcome.challengeRequired) {
        fbErr.challengeRequired = true;
      }
      throw fbErr;
    }

    const token = await userCred.user.getIdToken(true);
    void this.reportLoginOutcome(true, token);

    const resolvedEmail = (userCred.user.email || cleanEmail).trim().toLowerCase();
    const initialProfile: UserProfile = {
      id: userCred.user.uid,
      email: resolvedEmail,
      role: "standard",
      organization: "",
      savedSignatures: [],
    };

    const syncedProfile = await syncProfileWithServer(token, initialProfile);
    await this.setSession(token, syncedProfile);
    if (syncedProfile.emailVerified !== false) {
      void fetch("/api/email/login-notice", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    return { token, user: syncedProfile };
  },

  async setSession(token: string, user: UserProfile) {
    if (isDisallowedClientToken(token)) {
      throw new Error("Jeton d'authentification invalide.");
    }
    const normalized = normalizeUserProfile(user);
    localStorage.removeItem("simplify_explicit_logout");
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(normalized));
    try {
      localStorage.setItem(
        "simplify_user",
        JSON.stringify({ uid: normalized.id, email: normalized.email, role: normalized.role })
      );
      if (Array.isArray(normalized.savedSignatures)) {
        localStorage.setItem(
          "saisie_intelligente_signatures",
          JSON.stringify(normalized.savedSignatures)
        );
      }
      const { syncSocketUserRoom } = await import("./socketClient");
      syncSocketUserRoom(normalized.email, token);
    } catch {}
  },

  getCachedUser(): UserProfile | null {
    if (typeof window === "undefined") return null;
    if (localStorage.getItem("simplify_explicit_logout") === "1") {
      return null;
    }
    try {
      const existingToken = localStorage.getItem(TOKEN_KEY);
      if (existingToken && isDisallowedClientToken(existingToken)) {
        localStorage.removeItem(TOKEN_KEY);
      }

      const cachedUserStr = localStorage.getItem(USER_KEY);
      if (cachedUserStr) {
        const parsed = JSON.parse(cachedUserStr);
        if (parsed && parsed.email) {
          return normalizeUserProfile(parsed);
        }
      }
      const simplifyUserStr = localStorage.getItem("simplify_user");
      if (simplifyUserStr) {
        const parsed = JSON.parse(simplifyUserStr);
        if (parsed && parsed.email) {
          const restored = normalizeUserProfile({
            id: String(parsed.uid || parsed.id || ""),
            email: String(parsed.email).trim().toLowerCase(),
            role: parsed.role === "admin" ? "admin" : "standard",
            organization: "",
            savedSignatures: [],
          });
          localStorage.setItem(USER_KEY, JSON.stringify(restored));
          return restored;
        }
      }
    } catch {}
    return null;
  },

  async handleProviderLogin(providerType: "google" | "apple"): Promise<AuthSession> {
    try {
      const provider =
        providerType === "google"
          ? new GoogleAuthProvider()
          : new OAuthProvider("apple.com");

      if (providerType === "google") {
        (provider as GoogleAuthProvider).addScope("email");
        (provider as GoogleAuthProvider).addScope("profile");
      }

      const userCred = await signInWithPopup(auth, provider);
      const token = await userCred.user.getIdToken(true);

      const email = (userCred.user.email || "").trim().toLowerCase();

      const initialProfile: UserProfile = {
        id: userCred.user.uid,
        email,
        role: "standard",
        organization: "",
        savedSignatures: [],
      };

      const syncedProfile = await syncProfileWithServer(token, initialProfile);
      await this.setSession(token, syncedProfile);
      if (syncedProfile.emailVerified !== false) {
        void fetch("/api/email/login-notice", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
      return { token, user: syncedProfile };
    } catch (err: any) {
      if (
        err.code === "auth/popup-closed-by-user" ||
        err.code === "auth/cancelled-popup-request"
      ) {
        throw new Error(
          "Connexion Google annulée. Veuillez réessayer ou utiliser votre adresse email et mot de passe."
        );
      }
      if (err.code === "auth/popup-blocked") {
        throw new Error(
          "La fenêtre Google a été bloquée par votre navigateur. Autorisez les pop-ups ou utilisez votre email et mot de passe."
        );
      }
      if (
        err.code === "auth/unauthorized-domain" ||
        err.code === "auth/operation-not-supported-in-this-environment"
      ) {
        throw new Error(
          "La connexion Google n'est pas autorisée sur ce domaine. Veuillez utiliser votre adresse email et mot de passe."
        );
      }
      throw err;
    }
  },

  setupRecaptcha(elementId: string) {
    if ((window as any).recaptchaVerifier) {
      try {
        (window as any).recaptchaVerifier.clear();
      } catch {}
      (window as any).recaptchaVerifier = undefined;
    }

    (window as any).recaptchaVerifier = new RecaptchaVerifier(auth, elementId, {
      size: "invisible",
    });

    return (window as any).recaptchaVerifier;
  },

  async loginWithPhone(phoneNumber: string, appVerifier?: any): Promise<any> {
    const cleanNumber = String(phoneNumber || "").replace(/[^0-9+]/g, "");
    if (!cleanNumber || cleanNumber.length < 6) {
      throw new Error("Numéro de téléphone invalide.");
    }

    let verifier = appVerifier || (typeof window !== "undefined" ? (window as any).recaptchaVerifier : null);
    if (!verifier && typeof document !== "undefined" && document.getElementById("recaptcha-container")) {
      verifier = this.setupRecaptcha("recaptcha-container");
    }
    if (!verifier) {
      throw new Error("Vérification reCAPTCHA requise pour l'authentification par SMS.");
    }

    return await signInWithPhoneNumber(auth, cleanNumber, verifier);
  },

  async verifyPhoneCode(confirmationResult: any, code: string): Promise<AuthSession> {
    if (!confirmationResult || typeof confirmationResult.confirm !== "function") {
      throw new Error("Session de vérification SMS expirée. Veuillez redemander un code.");
    }
    const userCred = await confirmationResult.confirm(String(code || "").trim());
    const token = await userCred.user.getIdToken(true);

    const initialProfile: UserProfile = {
      id: userCred.user.uid,
      email: (userCred.user.email || "").trim().toLowerCase(),
      phoneNumber: userCred.user.phoneNumber || "",
      role: "standard",
      organization: "",
      savedSignatures: [],
    };

    const syncedProfile = await syncProfileWithServer(token, initialProfile);
    await this.setSession(token, syncedProfile);
    return { token, user: syncedProfile };
  },

  async getCurrentUser(): Promise<UserProfile | null> {
    if (
      typeof import.meta !== "undefined" &&
      String((import.meta as any).env?.VITE_SIMPLIFY_STAGING_ISOLATED || "")
        .trim()
        .toLowerCase() === "true"
    ) {
      return null;
    }
    if (typeof window !== "undefined" && localStorage.getItem("simplify_explicit_logout") === "1") {
      return null;
    }

    const cachedUser = this.getCachedUser();
    let token = await this.getFreshToken();

    if (!token) {
      // If the user has a valid cached session and has not explicitly logged out,
      // never force-logout or redirect to the landing page when Firebase Auth IndexedDB
      // is still warming up or offline.
      if (cachedUser) {
        return cachedUser;
      }
      return null;
    }

    const fetchMeWithToken = async (bearerToken: string) => {
      return fetch("/api/auth/me", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${bearerToken}`,
        },
      });
    };

    try {
      let response = await fetchMeWithToken(token);

      // Refresh Firebase ID token if rejected as expired (401)
      if (response.status === 401) {
        try {
          const refreshedToken = await this.getFreshToken(true);
          if (refreshedToken && refreshedToken !== token) {
            token = refreshedToken;
            localStorage.setItem(TOKEN_KEY, refreshedToken);
            response = await fetchMeWithToken(refreshedToken);
          }
        } catch {}
      }

      if (response.ok) {
        const data = await response.json();
        const rawUser = data.user as UserProfile;
        const userProfile = normalizeUserProfile({
          ...rawUser,
          subscription: data.subscription,
        });
        localStorage.setItem(USER_KEY, JSON.stringify(userProfile));
        try {
          localStorage.setItem(
            "simplify_user",
            JSON.stringify({
              uid: userProfile.id,
              email: userProfile.email,
              role: userProfile.role,
            })
          );
          if (data.syncState) {
            const { dispatchUserSyncUpdate } = await import("./userSyncService");
            dispatchUserSyncUpdate(data.syncState);
          } else if (Array.isArray(userProfile.savedSignatures)) {
            localStorage.setItem(
              "saisie_intelligente_signatures",
              JSON.stringify(userProfile.savedSignatures)
            );
          }
          const { syncSocketUserRoom } = await import("./socketClient");
          syncSocketUserRoom(userProfile.email, token);
        } catch {}
        if (data.subscription && data.subscription.plan) {
          localStorage.setItem("simplify_plan", data.subscription.plan);
        }
        return userProfile;
      }

      // Preserve the user's active local session if cachedUser exists and the user did not explicitly log out.
      // Only clear if there is no cachedUser at all.
      if (cachedUser) {
        return cachedUser;
      }

      if (response.status === 401 || response.status === 403) {
        clearStoredSessionKeys();
        return null;
      }

      return cachedUser;
    } catch {
      return cachedUser;
    }
  },

  async updateProfile(updates: {
    email?: string;
    organization?: string;
    role?: string;
    savedSignatures?: SavedSignature[];
  }): Promise<UserProfile> {
    const token = await this.getFreshToken();
    if (!token) throw new Error("Vous devez être connecté pour modifier votre profil.");

    const userProfile = JSON.parse(localStorage.getItem(USER_KEY) || "{}");
    const { role: _ignoredClientRole, ...safeUpdates } = updates;
    const updatedUser = normalizeUserProfile({ ...userProfile, ...safeUpdates });
    localStorage.setItem(USER_KEY, JSON.stringify(updatedUser));
    await this.setSession(token, updatedUser);

    if (updates.savedSignatures !== undefined) {
      try {
        const { pushUserSyncState } = await import("./userSyncService");
        await pushUserSyncState({ savedSignatures: updates.savedSignatures }, token);
      } catch (err) {
        console.warn("Could not sync savedSignatures to server:", err);
      }
    }

    return updatedUser as UserProfile;
  },

  async logout(): Promise<void> {
    try {
      const existingToken = this.getToken();
      const cached = this.getCachedUser();
      if (existingToken && cached?.emailVerified !== false) {
        void fetch("/api/email/logout-notice", {
          method: "POST",
          headers: { Authorization: `Bearer ${existingToken}` },
          keepalive: true,
        }).catch(() => {});
      }
    } catch {}

    localStorage.setItem("simplify_explicit_logout", "1");
    clearStoredSessionKeys();
    localStorage.removeItem("saisie_intelligente_docs");
    localStorage.removeItem("simplify_ai_projects");
    localStorage.removeItem("saisie_intelligente_plan");
    localStorage.removeItem("simplify_plan");
    localStorage.removeItem("simplify_last_session");
    localStorage.removeItem("simplify_default_view");

    try {
      const { clearLocalUserToolState } = await import("./userSyncService");
      clearLocalUserToolState();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("simplify-auth-logout"));
      }
    } catch {}

    try {
      const localforage = (await import("localforage")).default;
      await localforage.clear();
    } catch (e) {
      console.warn("Storage purge error on logout:", e);
    }

    try {
      await signOut(auth);
    } catch {}
  },

  isAuthenticated(): boolean {
    return !!this.getCachedUser();
  },

  getToken(): string | null {
    if (typeof window === "undefined") return null;
    if (localStorage.getItem("simplify_explicit_logout") === "1") return null;
    const existing = localStorage.getItem(TOKEN_KEY);
    if (!existing) return null;
    if (isDisallowedClientToken(existing) || isJwtTokenExpired(existing)) {
      localStorage.removeItem(TOKEN_KEY);
      return null;
    }
    return existing;
  },

  async getFreshToken(forceRefresh = false): Promise<string | null> {
    if (
      typeof import.meta !== "undefined" &&
      String((import.meta as any).env?.VITE_SIMPLIFY_STAGING_ISOLATED || "")
        .trim()
        .toLowerCase() === "true"
    ) {
      return null;
    }
    if (typeof window !== "undefined" && localStorage.getItem("simplify_explicit_logout") === "1") {
      return null;
    }
    try {
      if ((auth as any).authStateReady) {
        try {
          await (auth as any).authStateReady();
        } catch {}
      }
      let user = auth.currentUser;
      if (!user && typeof (auth as any).onAuthStateChanged === "function" && this.getCachedUser()) {
        user = await new Promise<any>((resolve) => {
          let settled = false;
          const timer = setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve(auth.currentUser || null);
            }
          }, 2500);
          try {
            const unsub = (auth as any).onAuthStateChanged((fbUser: any) => {
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                try {
                  unsub();
                } catch {}
                resolve(fbUser || null);
              }
            });
          } catch {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve(auth.currentUser || null);
            }
          }
        });
      }
      if (user) {
        try {
          const token = await user.getIdToken(forceRefresh);
          if (token && !isDisallowedClientToken(token)) {
            localStorage.setItem(TOKEN_KEY, token);
            return token;
          }
        } catch (err) {
          console.warn("Could not fetch fresh Firebase token:", err);
        }
      }
    } catch (e) {
      console.warn("Error in getFreshToken:", e);
    }
    return this.getToken();
  },
};
