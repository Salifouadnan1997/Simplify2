import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { authService, UserProfile } from "../lib/authService";
import { ArrowLeft, ShieldCheck, Loader2, Phone, KeyRound, Mail, ArrowRight, Building, Eye, EyeOff, WifiOff, Shield } from "lucide-react";
import SimplifyLogo from "./SimplifyLogo";
import { LanguageSelector } from "./LanguageSelector";
import AdBanner from "./AdBanner";
import { TurnstileWidget } from "./TurnstileWidget";

interface AuthPageProps {
  initialMode?: AuthMode;
  pendingVerificationUser?: UserProfile | null;
  initialVerifyToken?: string | null;
  onVerificationCleared?: () => void;
  onLoginSuccess: (user: UserProfile) => void;
  onBack?: () => void;
  onContinueOffline?: () => void;
}

type AuthMode = "login" | "register" | "forgot" | "verify-email";

export function AuthPage({
  initialMode = "login",
  pendingVerificationUser = null,
  initialVerifyToken = null,
  onVerificationCleared,
  onLoginSuccess,
  onBack,
  onContinueOffline,
}: AuthPageProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<AuthMode>(
    pendingVerificationUser && pendingVerificationUser.emailVerified === false ? "verify-email" : initialMode
  );
  const [email, setEmail] = useState(pendingVerificationUser?.email || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [organization, setOrganization] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [emailConfirmCode, setEmailConfirmCode] = useState("");
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState(pendingVerificationUser?.email || "");
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  
  const [loading, setLoading] = useState(false);
  const [providerLoading, setProviderLoading] = useState<"google" | "phone" | null>(null);
  
  // Phone auth state
  const [showPhoneInput, setShowPhoneInput] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("+229");
  const [verificationCode, setVerificationCode] = useState("");
  const [confirmationResult, setConfirmationResult] = useState<any>(null);

  const [securityConfig, setSecurityConfig] = useState<{
    turnstileEnabled: boolean;
    enforceAll: boolean;
    siteKey: string;
    challengeRequired: boolean;
  }>({
    turnstileEnabled: false,
    enforceAll: false,
    siteKey: "",
    challengeRequired: false,
  });
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetTrigger, setTurnstileResetTrigger] = useState(0);

  useEffect(() => {
    if (pendingVerificationUser && pendingVerificationUser.emailVerified === false) {
      setMode("verify-email");
      setPendingVerifyEmail(pendingVerificationUser.email);
      setEmail(pendingVerificationUser.email);
    } else {
      setMode(initialMode);
    }
  }, [initialMode, pendingVerificationUser]);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = setTimeout(() => setResendCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldownSec]);

  useEffect(() => {
    if (!initialVerifyToken) return;
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await authService.confirmEmail({ token: initialVerifyToken });
        if (!active) return;
        if (res.ok) {
          setSuccessMessage("✅ Adresse e-mail confirmée avec succès ! Redirection vers votre espace...");
          if (res.user && res.user.emailVerified !== false) {
            setTimeout(() => onLoginSuccess(res.user!), 600);
          } else {
            setMode("login");
          }
        } else {
          setError(res.error || "Lien de confirmation invalide ou expiré.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialVerifyToken]);

  useEffect(() => {
    let active = true;
    authService.getSecurityConfig().then((cfg) => {
      if (active) {
        setSecurityConfig({
          turnstileEnabled: cfg.turnstileEnabled,
          enforceAll: cfg.enforceAll,
          siteKey: cfg.siteKey,
          challengeRequired: cfg.challengeRequired,
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    // Initialize reCAPTCHA on mount safely if online
    try {
      if (typeof window !== 'undefined' && navigator.onLine) {
        const container = document.getElementById("recaptcha-container");
        if (container) {
          authService.setupRecaptcha("recaptcha-container");
        }
      }
    } catch (e) {
      console.warn("Recaptcha initialization skipped:", e);
    }
  }, []);

  const shouldShowTurnstile =
    securityConfig.turnstileEnabled &&
    Boolean(securityConfig.siteKey) &&
    (mode === "register" || securityConfig.enforceAll || securityConfig.challengeRequired);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      if (mode === "login") {
        if (shouldShowTurnstile && !turnstileToken) {
          throw new Error("Veuillez valider la vérification anti-robot avant de vous connecter.");
        }
        const session = await authService.login(email, password, turnstileToken || undefined);
        if (session.user.emailVerified === false && session.user.role !== "admin") {
          setPendingVerifyEmail(session.user.email);
          setMode("verify-email");
          setSuccessMessage(
            "📩 Votre adresse e-mail doit être confirmée avant d'accéder à votre espace. Saisissez votre code à 6 chiffres ou renvoyez l'e-mail."
          );
          return;
        }
        const isAdmin = session.user.role === "admin";
        setSuccessMessage(
          isAdmin 
            ? t("auth.adminLoginSuccess")
            : t("auth.loginRedirecting")
        );
        setTimeout(() => {
          onLoginSuccess(session.user);
        }, 500);
      } else if (mode === "register") {
        if (shouldShowTurnstile && !turnstileToken) {
          throw new Error("Veuillez valider la vérification anti-robot avant de créer votre compte.");
        }
        const session = await authService.register(email, password, organization, "standard", turnstileToken || undefined);
        if (session.user.emailVerified === false && session.user.role !== "admin") {
          setPendingVerifyEmail(session.user.email);
          setMode("verify-email");
          setResendCooldownSec(30);
          if (session.verificationEmailSent) {
            setSuccessMessage(
              `📩 Compte créé ! Un e-mail avec un code à 6 chiffres et un lien de confirmation vient d'être envoyé à ${session.user.email}.`
            );
          } else {
            setError(
              session.verificationEmailError ||
                "Votre compte a été créé, mais l'envoi de l'e-mail de confirmation via turboSMTP a échoué. Vérifiez TURBOSMTP_FROM ou cliquez sur « Renvoyer l'e-mail »."
            );
          }
          return;
        }
        setSuccessMessage(t("auth.registerSuccess"));
        setTimeout(() => {
          onLoginSuccess(session.user);
        }, 600);
      } else if (mode === "verify-email") {
        const cleanCode = emailConfirmCode.replace(/\s+/g, "");
        if (!/^\d{6}$/.test(cleanCode)) {
          throw new Error("Saisissez le code de confirmation à 6 chiffres reçu par e-mail.");
        }
        const res = await authService.confirmEmail({ code: cleanCode });
        if (!res.ok) {
          throw new Error(res.error || "Code invalide ou expiré.");
        }
        setSuccessMessage("✅ Adresse e-mail confirmée ! Ouverture de votre espace Simplify...");
        const verifiedUser = res.user || (await authService.getCurrentUser());
        if (verifiedUser) {
          setTimeout(() => {
            onLoginSuccess({ ...verifiedUser, emailVerified: true });
          }, 550);
        }
      } else {
        if (!email) throw new Error(t("auth.enterEmailPrompt"));
        await authService.resetPassword(email);
        setSuccessMessage(t("auth.resetEmailSent"));
        setTimeout(() => {
          setMode("login");
        }, 2500);
      }
    } catch (err: any) {
      if (err?.challengeRequired) {
        setSecurityConfig((prev) => ({ ...prev, challengeRequired: true }));
      }
      if (shouldShowTurnstile || err?.code === "TURNSTILE_REQUIRED") {
        setTurnstileToken("");
        setTurnstileResetTrigger((n) => n + 1);
      }
      if (err.code === "auth/operation-not-allowed") {
        setError(t("auth.errEmailAuthDisabled"));
      } else if (err.code === "auth/email-already-in-use") {
         setError(t("auth.errEmailInUse"));
      } else if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" || err.code === "auth/user-not-found") {
         setError(t("auth.errInvalidCredentials"));
      } else if (err.code === "auth/network-request-failed" || !navigator.onLine) {
         setError(t("auth.errNetworkOffline"));
      } else {
        setError(err.message || t("auth.errLoginGeneric"));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleProviderLogin = async (provider: "google") => {
    setError(null);
    setSuccessMessage(null);
    setProviderLoading(provider);
    
    try {
      const session = await authService.handleProviderLogin(provider);
      setSuccessMessage(t("auth.loginRedirecting"));
      setTimeout(() => {
        onLoginSuccess(session.user);
      }, 600);
    } catch (err: any) {
      console.warn("Login provider error:", err?.code || err?.message);
      if (err?.code === "auth/network-request-failed" || !navigator.onLine) {
        setError(t("auth.errNetworkOrPopup"));
      } else {
        setError(err.message || t("auth.errLoginGeneric"));
      }
    } finally {
      setProviderLoading(null);
    }
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumber || phoneNumber.length < 5) {
      setError(t("auth.errInvalidPhone"));
      return;
    }

    setError(null);
    setProviderLoading("phone");
    try {
      const appVerifier = (window as any).recaptchaVerifier;
      const confirmation = await authService.loginWithPhone(phoneNumber, appVerifier);
      setConfirmationResult(confirmation);
      setSuccessMessage(t("auth.smsCodeSent"));
    } catch (err: any) {
      console.error("Phone auth error:", err);
      setError(err.message || t("auth.errSmsSend"));
    } finally {
      setProviderLoading(null);
    }
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verificationCode || verificationCode.length < 4) {
      setError(t("auth.errSmsCodeLength"));
      return;
    }

    setError(null);
    setProviderLoading("phone");
    try {
      const session = await authService.verifyPhoneCode(confirmationResult, verificationCode);
      setSuccessMessage(t("auth.loginRedirecting"));
      setTimeout(() => {
        onLoginSuccess(session.user);
      }, 600);
    } catch (err: any) {
      console.error("Code verification error:", err);
      setError(t("auth.errSmsCodeInvalid"));
    } finally {
      setProviderLoading(null);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setSuccessMessage(null);
    setResendingEmail(true);
    try {
      const res = await authService.resendVerificationEmail();
      if (res.alreadyVerified) {
        const refreshed = await authService.getCurrentUser();
        if (refreshed) {
          onLoginSuccess({ ...refreshed, emailVerified: true });
          return;
        }
      }
      if (res.ok && res.emailSent) {
        setResendCooldownSec(30);
        setSuccessMessage(`📩 Nouvel e-mail de confirmation envoyé à ${pendingVerifyEmail || email}.`);
      } else {
        setError(res.error || "Impossible d'envoyer l'e-mail de confirmation pour le moment.");
      }
    } finally {
      setResendingEmail(false);
    }
  };

  const handleSwitchAccountFromVerify = async () => {
    setError(null);
    setSuccessMessage(null);
    await authService.logout();
    if (onVerificationCleared) onVerificationCleared();
    setEmailConfirmCode("");
    setMode("login");
  };

  return (
    <div id="auth_page_container" className="min-h-screen bg-white text-slate-900 flex flex-col justify-between relative overflow-hidden">
      <div className="flex-1 flex flex-col justify-center py-6 sm:py-8 px-4 sm:px-6 lg:px-8 relative overflow-y-auto">
        
        {/* Top bar with back button and language selector */}
        <div className="w-full max-w-md mx-auto flex items-center justify-between mb-4">
          {onBack && mode !== "verify-email" ? (
            <button 
              type="button"
              onClick={onBack}
              className="flex items-center h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 shadow-xs text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
            >
              <ArrowLeft size={15} className="mr-1.5" />
              <span>{t("common.back")}</span>
            </button>
          ) : <div />}
          <LanguageSelector variant="compact" />
        </div>

        {/* Logo and Titles */}
        <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
          <div className="flex justify-center items-center gap-3 mb-2">
            <SimplifyLogo size={56} className="w-14 h-14" />
            <div className="flex items-center gap-2">
              <span className="font-sans font-extrabold text-3xl sm:text-4xl tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-sky-500 to-teal-500">
                Simplify
              </span>
              <span className="text-blue-600 text-xs font-bold px-2 py-0.5 bg-blue-50 border border-blue-100 rounded-lg">Pro</span>
            </div>
          </div>
          
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-4 mb-1">
            {mode === "login" && t("auth.loginTitle")}
            {mode === "register" && t("auth.registerTitle")}
            {mode === "forgot" && t("auth.forgotTitle")}
            {mode === "verify-email" && "📩 Confirmez votre adresse e-mail"}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mb-6">
            {mode === "login" && (
              <>{t("auth.newHere")} <button type="button" onClick={() => setMode("register")} className="font-bold text-blue-600 hover:text-blue-500 underline cursor-pointer">{t("auth.createAccountLink")}</button></>
            )}
            {mode === "register" && (
              <>{t("auth.hasAccount")} <button type="button" onClick={() => setMode("login")} className="font-bold text-blue-600 hover:text-blue-500 underline cursor-pointer">{t("auth.signInLink")}</button></>
            )}
            {mode === "forgot" && (
              <>{t("auth.memoryLoss")} <button type="button" onClick={() => setMode("login")} className="font-bold text-blue-600 hover:text-blue-500 underline cursor-pointer">{t("auth.backToLogin")}</button></>
            )}
            {mode === "verify-email" && (
              <>
                Une confirmation est requise pour <strong className="text-slate-700">{pendingVerifyEmail || email}</strong> avant d&apos;accéder à votre espace.
              </>
            )}
          </p>
        </div>

        {/* Main Form Box */}
        <div className="sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-white py-6 px-4 shadow-xl shadow-slate-200/60 rounded-2xl sm:px-8 border border-slate-200 transition-all">
            
            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 text-xs sm:text-sm rounded-xl text-center font-medium animate-in fade-in">
                {error}
              </div>
            )}

            {successMessage && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs sm:text-sm rounded-xl text-center font-medium flex items-center justify-center gap-2 animate-in fade-in">
                <ShieldCheck size={16} />
                <span>{successMessage}</span>
              </div>
            )}

            {mode === "verify-email" ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed space-y-1">
                  <p className="font-bold text-slate-800">🔐 Activation du compte requise</p>
                  <p>
                    Consultez votre boîte de réception (et vos courriers indésirables) puis cliquez sur le lien reçu ou saisissez le code à 6 chiffres ci-dessous.
                  </p>
                </div>

                <div>
                  <label htmlFor="email-confirm-code" className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">
                    🔢 Code de confirmation (6 chiffres)
                  </label>
                  <input
                    id="email-confirm-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={emailConfirmCode}
                    onChange={(e) => setEmailConfirmCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="123456"
                    className="block w-full px-4 py-3 text-center text-xl font-extrabold tracking-[0.45em] border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 placeholder-slate-300"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || emailConfirmCode.length !== 6}
                  className="w-full flex justify-center items-center h-11 px-4 rounded-xl shadow-md text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-all cursor-pointer"
                >
                  {loading ? "⏳ Vérification en cours..." : "✅ Confirmer mon adresse e-mail"}
                </button>

                <div className="pt-2 flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => void handleResendVerification()}
                    disabled={resendingEmail || resendCooldownSec > 0}
                    className="flex-1 py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-50 cursor-pointer"
                  >
                    {resendingEmail
                      ? "⏳ Envoi..."
                      : resendCooldownSec > 0
                        ? `🔄 Renvoyer (${resendCooldownSec}s)`
                        : "🔄 Renvoyer l'e-mail"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSwitchAccountFromVerify()}
                    className="flex-1 py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    🚪 Changer de compte
                  </button>
                </div>
              </form>
            ) : !showPhoneInput ? (
              <>
                {/* Email / Password Form */}
                <form onSubmit={handleSubmit} className="space-y-4 mb-5">
                  <div>
                    <label htmlFor="email" className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                      {t("auth.email")}
                    </label>
                    <div className="mt-1 relative rounded-lg shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                        <Mail size={16} />
                      </div>
                      <input
                        id="email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-slate-900 placeholder-slate-400"
                        placeholder={t("auth.emailPlaceholder")}
                      />
                    </div>
                  </div>

                  {mode !== "forgot" && (
                    <div>
                      <div className="flex items-center justify-between">
                        <label htmlFor="password" className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                          {t("auth.password")}
                        </label>
                        {mode === "login" && (
                          <button
                            type="button"
                            onClick={() => setMode("forgot")}
                            className="text-xs font-semibold text-blue-600 hover:text-blue-500 cursor-pointer"
                          >
                            {t("auth.forgotPassword")}
                          </button>
                        )}
                      </div>
                      <div className="mt-1 relative rounded-lg shadow-2xs">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <KeyRound size={16} />
                        </div>
                        <input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="block w-full pl-10 pr-10 py-2.5 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-slate-900 placeholder-slate-400"
                          placeholder="••••••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                          title={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                          tabIndex={-1}
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  )}

                  {mode === "register" && (
                    <div>
                      <label htmlFor="organization" className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                        {t("auth.company")} <span className="text-slate-400 font-normal lowercase">({t("common.optional")})</span>
                      </label>
                      <div className="mt-1 relative rounded-lg shadow-2xs">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Building size={16} />
                        </div>
                        <input
                          id="organization"
                          type="text"
                          value={organization}
                          onChange={(e) => setOrganization(e.target.value)}
                          className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-slate-900 placeholder-slate-400"
                          placeholder={t("auth.orgPlaceholder")}
                        />
                      </div>
                    </div>
                  )}

                  {shouldShowTurnstile && mode !== "forgot" && (
                    <TurnstileWidget
                      siteKey={securityConfig.siteKey}
                      resetTrigger={turnstileResetTrigger}
                      onVerify={(tok) => setTurnstileToken(tok)}
                      onExpire={() => setTurnstileToken("")}
                      onError={() => setTurnstileToken("")}
                    />
                  )}

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={loading || providerLoading !== null}
                      className="w-full flex justify-center items-center h-10.5 px-4 rounded-xl shadow-md text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-all cursor-pointer"
                    >
                      {loading ? (
                        <Loader2 size={18} className="animate-spin mr-2" />
                      ) : (
                        <>
                          {mode === "login" && t("auth.submitLogin")}
                          {mode === "register" && t("auth.submitRegister")}
                          {mode === "forgot" && t("auth.submitForgot")}
                          <ArrowRight size={16} className="ml-2" />
                        </>
                      )}
                    </button>
                  </div>
                </form>

                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="px-3 bg-white text-slate-400 font-semibold">{t("auth.orContinueWith")}</span>
                  </div>
                </div>

                {/* External Providers */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => handleProviderLogin("google")}
                    disabled={providerLoading !== null || loading}
                    className="w-full flex items-center justify-center gap-2.5 px-4 h-10 border border-slate-300 rounded-xl bg-white text-xs sm:text-sm font-bold text-slate-800 hover:bg-slate-50 shadow-2xs transition-all cursor-pointer"
                  >
                    {providerLoading === "google" ? (
                      <Loader2 size={18} className="animate-spin text-blue-600" />
                    ) : (
                      <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                      </svg>
                    )}
                    <span>{t("auth.googleLogin")}</span>
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
      <div id="recaptcha-container" className="hidden" aria-hidden="true" />
    </div>
  );
}
