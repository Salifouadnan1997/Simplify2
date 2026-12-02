import React, { useState, useEffect } from "react";
import { motion } from "motion/react";
import { useTranslation } from "react-i18next";
import { authService, UserProfile as UserProfileType } from "../lib/authService";
import { User, Building, Shield, LogOut, Check, Save, Loader2, Info, ListFilter, FileText, Star, MessageSquare, Globe, LayoutDashboard, Settings } from "lucide-react";
import { LanguageSelector } from "./LanguageSelector";
import { UserDashboard } from "./UserDashboard";
import { TranslationHistoryPanel } from "./TranslationHistoryPanel";
import { formatDate, formatNumber } from "../i18n";

interface UserProfileProps {
  user: UserProfileType;
  onUpdateSuccess: (updatedUser: UserProfileType) => void;
  onLogout: () => void;
  onOpenPricing?: () => void;
  onOpenTranslationHistoryItem?: (historyId: string, targetLang?: string) => void;
}

interface Review {
  id: string;
  name: string;
  role: string;
  avatar: string;
  text: string;
  rating: number;
  date: string;
  userEmail: string;
  isBlocked?: boolean;
}

export function UserProfile({ user, onUpdateSuccess, onLogout, onOpenPricing, onOpenTranslationHistoryItem }: UserProfileProps) {
  const { t, i18n } = useTranslation();
  const [activeMainTab, setActiveMainTab] = useState<'dashboard' | 'history' | 'account' | 'testimonials' | 'admin'>('dashboard');
  const [email, setEmail] = useState(user.email);
  const [organization, setOrganization] = useState(user.organization || "");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Review states
  const [rating, setRating] = useState(5);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [comment, setComment] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState(false);
  const [userReviews, setUserReviews] = useState<Review[]>([]);
  const [allGlobalReviews, setAllGlobalReviews] = useState<Review[]>([]);

  // Sync state if user prop changes
  useEffect(() => {
    setEmail(user.email);
    setOrganization(user.organization || "");
    loadUserReviews();
    if (user.role === "admin") {
      loadAllGlobalReviews();
    }
  }, [user]);

  const loadAllGlobalReviews = () => {
    try {
      const saved = localStorage.getItem("simplify_user_testimonials");
      if (saved) {
        setAllGlobalReviews(JSON.parse(saved));
      } else {
        setAllGlobalReviews([]);
      }
    } catch (e) {
      console.error("Failed to load global reviews", e);
    }
  };

  const loadUserReviews = () => {
    try {
      const saved = localStorage.getItem("simplify_user_testimonials");
      if (saved) {
        const parsed: Review[] = JSON.parse(saved);
        // Filtrer par utilisateur actuel pour afficher son historique personnel
        setUserReviews(parsed.filter(r => r.userEmail === user.email));
      }
    } catch (e) {
      console.error("Failed to load reviews", e);
    }
  };

  const toggleBlockReview = (reviewId: string) => {
    try {
      const saved = localStorage.getItem("simplify_user_testimonials");
      if (saved) {
        const parsed: Review[] = JSON.parse(saved);
        const updated = parsed.map(r => {
          if (r.id === reviewId) {
            return { ...r, isBlocked: !r.isBlocked };
          }
          return r;
        });
        localStorage.setItem("simplify_user_testimonials", JSON.stringify(updated));
        loadUserReviews();
        loadAllGlobalReviews();
      }
    } catch (e) {
      console.error("Failed to toggle block review", e);
    }
  };

  const handleReviewSubmit = () => {
    if (!comment.trim()) return;

    try {
      const saved = localStorage.getItem("simplify_user_testimonials");
      let allReviews: Review[] = [];
      if (saved) {
        allReviews = JSON.parse(saved);
      }

      const autoBlockLow = localStorage.getItem("simplify_auto_block_low_ratings") === "true";

      const newReview: Review = {
        id: Date.now().toString(),
        name: user.email.split('@')[0], // Nom basé sur l'email
        role: user.organization ? t("profile.memberOf", { org: user.organization }) : t("profile.simplifyUser"),
        avatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=120&h=120", // Default avatar
        text: comment,
        rating: rating,
        date: new Date().toISOString(),
        userEmail: user.email,
        isBlocked: autoBlockLow && rating < 4 ? true : false
      };

      allReviews.unshift(newReview); // Ajouter au début
      localStorage.setItem("simplify_user_testimonials", JSON.stringify(allReviews));
      
      setComment("");
      setRating(5);
      setReviewSuccess(true);
      loadUserReviews();
      if (user.role === "admin") {
        loadAllGlobalReviews();
      }

      setTimeout(() => setReviewSuccess(false), 5000);
    } catch (e) {
      console.error("Failed to save review", e);
    }
  };

  const handleDeleteReview = (id: string) => {
    try {
      const saved = localStorage.getItem("simplify_user_testimonials");
      if (saved) {
        const parsed: Review[] = JSON.parse(saved);
        const filtered = parsed.filter(r => r.id !== id);
        localStorage.setItem("simplify_user_testimonials", JSON.stringify(filtered));
        loadUserReviews();
        if (user.role === "admin") {
          loadAllGlobalReviews();
        }
      }
    } catch (e) {
      console.error("Failed to delete review", e);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setSuccess(false);
    setError(null);

    try {
      const updated = await authService.updateProfile({
        email,
        organization
      });
      setSuccess(true);
      onUpdateSuccess(updated);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err: any) {
      setError(err.message || t("profile.updateFailed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto flex flex-col justify-between min-h-[calc(100vh-140px)]">
      <div id="user_profile_panel" className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 flex-1">
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
            <User size={22} />
          </div>
          <div>
            <h3 className="font-sans font-bold text-lg text-slate-900">{t("profile.personalSpaceTitle")}</h3>
            <p className="text-xs text-slate-500">{user.email} &bull; {user.organization || t("profile.simplifyAccount")}</p>
          </div>
        </div>
        
        <button
          id="logout_btn"
          type="button"
          onClick={onLogout}
          className="flex items-center gap-1.5 px-3 h-9 border border-black bg-white hover:bg-black text-black hover:text-white rounded-xs text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
        >
          <LogOut size={14} />
          {t("profile.logout")}
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 mb-6 p-1.5 bg-[#f0f6ff] border border-blue-200/80 rounded-xl overflow-x-auto button-section">
        <button
          type="button"
          onClick={() => setActiveMainTab('dashboard')}
          className={`flex items-center gap-2 px-3.5 h-9 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap border border-black/20 shadow-[0_1px_3px_rgba(0,0,0,0.08)] ${
            activeMainTab === 'dashboard'
              ? 'bg-black text-white'
              : 'bg-white text-black hover:bg-black hover:text-white'
          }`}
        >
          <LayoutDashboard size={14} />
          {t("profile.tabDashboard")}
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab('history')}
          className={`flex items-center gap-2 px-3.5 h-9 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap border border-black/20 shadow-[0_1px_3px_rgba(0,0,0,0.08)] ${
            activeMainTab === 'history'
              ? 'bg-black text-white'
              : 'bg-white text-black hover:bg-black hover:text-white'
          }`}
        >
          <span>📚</span>
          <span>{t("profile.tabHistory")}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab('account')}
          className={`flex items-center gap-2 px-3.5 h-9 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap border border-black/20 shadow-[0_1px_3px_rgba(0,0,0,0.08)] ${
            activeMainTab === 'account'
              ? 'bg-black text-white'
              : 'bg-white text-black hover:bg-black hover:text-white'
          }`}
        >
          <Settings size={14} />
          {t("profile.tabAccount")}
        </button>
      </div>

      {activeMainTab === 'dashboard' && (
        <UserDashboard onOpenPricing={onOpenPricing} />
      )}

      {activeMainTab === 'history' && (
        <TranslationHistoryPanel
          currentUser={user}
          onSelectHistoryItem={(historyId, targetLang) => {
            onOpenTranslationHistoryItem?.(historyId, targetLang);
          }}
        />
      )}

      {activeMainTab === 'account' && (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Left column: Role Status and security Policies */}
        <div className="md:col-span-1 space-y-4">
          <div className="p-4 bg-slate-50 border border-slate-100 rounded-xl flex flex-col items-center text-center">
            <div className={`p-3 rounded-full mb-3 ${user.role === "admin" ? "bg-amber-50 text-amber-600" : "bg-blue-50 text-blue-600"}`}>
              <Shield size={24} />
            </div>
            <span className="font-sans font-semibold text-sm text-slate-900">{user.email}</span>
            
            <div className="mt-2">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                user.role === "admin" 
                  ? "bg-amber-100 text-amber-800" 
                  : "bg-blue-100 text-blue-800"
              }`}>
                {user.role === "admin" ? t("profile.roleAdmin") : t("profile.roleStandard")}
              </span>
            </div>
            
            <span className="text-[10px] text-slate-400 mt-2 block">
              {t("profile.idPrefix", { id: `${String(user.id || "").substring(0, 15)}...` })}
            </span>
          </div>

          <div className="p-4 bg-blue-50/50 border border-blue-100/50 rounded-xl">
            <h4 className="text-xs font-bold text-blue-800 uppercase tracking-wide mb-2 flex items-center gap-1">
              <Shield size={12} /> {t("profile.permissionsTitle")}
            </h4>
            <ul className="space-y-1.5 text-[10px] text-slate-600 leading-relaxed">
              <li className="flex items-start gap-1">
                <Check size={12} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                <span>{t("profile.permCreateEdit")}</span>
              </li>
              <li className="flex items-start gap-1">
                <Check size={12} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                <span>{t("profile.permSignatures")}</span>
              </li>
              {user.role === "admin" ? (
                <>
                  <li className="flex items-start gap-1">
                    <Check size={12} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                    <span className="font-semibold text-amber-800">{t("profile.permAdminAudit")}</span>
                  </li>
                  <li className="flex items-start gap-1">
                    <Check size={12} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                    <span className="font-semibold text-amber-800">{t("profile.permBucketSupervision")}</span>
                  </li>
                </>
              ) : (
                <li className="flex items-start gap-1 text-slate-400">
                  <span className="w-1.5 h-1.5 bg-slate-300 rounded-full mt-1.5 flex-shrink-0" />
                  <span>{t("profile.permRlsIsolation")}</span>
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Right column: Language Preferences & Edit Form */}
        <div className="md:col-span-2 space-y-6">
          
          {/* Language Selection Card */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <div className="flex items-center gap-2 mb-3">
              <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                {t("profile.languageTitle")}
              </h4>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              {t("profile.chooseLanguage")}
            </p>
            <LanguageSelector variant="pills" />
          </div>

          <form onSubmit={handleUpdate} className="space-y-4">
            {error && (
              <div className="p-3 bg-red-50 border border-red-100 rounded-xl text-xs text-red-600">
                {error}
              </div>
            )}

            {success && (
              <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-xs text-emerald-700 flex items-center gap-1.5">
                <Check size={14} />
                {t("profile.updateSuccess")}
              </div>
            )}

            <div>
              <label htmlFor="profile_email" className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                {t("profile.emailLabel")}
              </label>
              <div className="relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User size={14} />
                </div>
                <input
                  id="profile_email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-xs text-slate-900 bg-slate-50 focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="profile_org" className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                {t("profile.organizationLabel")}
              </label>
              <div className="relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Building size={14} />
                </div>
                <input
                  id="profile_org"
                  type="text"
                  placeholder={t("profile.organizationPlaceholder")}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="block w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-xs text-slate-900 bg-slate-50 focus:bg-white"
                />
              </div>
            </div>

            <div className="pt-2 p-2 bg-[#f0f6ff] border border-blue-200/80 rounded-xs button-section">
              <button
                id="save_profile_btn"
                type="submit"
                disabled={loading}
                className="flex items-center justify-center gap-2 w-full sm:w-auto px-4 h-9 border border-black rounded-xs shadow-[0_1px_3px_rgba(0,0,0,0.12)] text-xs font-bold text-black bg-white hover:bg-black hover:text-white focus:outline-none disabled:opacity-50 transition-colors cursor-pointer"
              >
                {loading ? (
                  <Loader2 size={14} className="animate-spin text-black" />
                ) : (
                  <Save size={14} />
                )}
                {t("profile.saveChanges")}
              </button>
            </div>
          </form>

          {/* Section Témoignage & Avis Utilisateur */}
          <div className="mt-8 border-t border-slate-100 pt-6">
            <div className="flex items-center gap-2 mb-3">
              <div className="p-1 bg-amber-50 text-amber-500 rounded-lg">
                <Star size={16} className="fill-amber-400 text-amber-400" />
              </div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">{t("profile.reviewSectionTitle")}</h4>
            </div>

            <div className="bg-slate-50/70 p-5 border border-slate-100 rounded-2xl space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed">
                {t("profile.reviewIntro")}
              </p>

              {reviewSuccess && (
                <motion.div 
                  initial={{ opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-xs text-emerald-700 flex items-center gap-2"
                >
                  <Check size={14} className="text-emerald-500 flex-shrink-0" />
                  <span>{t("profile.reviewThankYou")}</span>
                </motion.div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    {t("profile.reviewRatingLabel")}
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((starValue) => (
                      <button
                        key={starValue}
                        type="button"
                        onClick={() => setRating(starValue)}
                        onMouseEnter={() => setHoveredRating(starValue)}
                        onMouseLeave={() => setHoveredRating(0)}
                        className="transition-transform hover:scale-115 active:scale-95 cursor-pointer focus:outline-none p-0.5"
                      >
                        <Star
                          size={24}
                          className={`transition-colors duration-150 ${
                            starValue <= (hoveredRating || rating)
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-300"
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-xs font-bold text-slate-600 ml-2">
                      {t("profile.reviewRatingOfFive", { rating: formatNumber(rating, i18n.language), max: formatNumber(5, i18n.language) })}
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="review_comment" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {t("profile.reviewCommentLabel")}
                  </label>
                  <textarea
                    id="review_comment"
                    rows={3}
                    required
                    placeholder={t("profile.reviewCommentPlaceholder")}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="block w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-xs text-slate-900 bg-white placeholder-slate-400"
                  />
                </div>

                <div className="pt-1 p-2 bg-[#f0f6ff] border border-blue-200/80 rounded-xs button-section">
                  <button
                    type="button"
                    onClick={handleReviewSubmit}
                    disabled={!comment.trim()}
                    className="flex items-center justify-center gap-2 px-4 h-9 bg-white text-black border border-black hover:bg-black hover:text-white rounded-xs text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <MessageSquare size={13} />
                    {t("profile.reviewSubmit")}
                  </button>
                </div>
              </div>

              {/* Vos avis publiés */}
              {userReviews.length > 0 && (
                <div className="mt-4 pt-4 border-t border-slate-200/60">
                  <h5 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                    {t("profile.reviewPublishedTitle")}
                  </h5>
                  <div className="space-y-2">
                    {userReviews.map((rev) => (
                      <div key={rev.id} className="bg-white p-3 border border-slate-100 rounded-xl relative group">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                size={12}
                                className={s <= rev.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}
                              />
                            ))}
                          </div>
                          <span className="text-[9px] text-slate-400 font-medium">
                            {formatDate(rev.date, i18n.language, { day: 'numeric', month: 'long', year: 'numeric' })}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed italic">"{rev.text}"</p>
                        
                        <div className="mt-2 flex items-center justify-between text-[9px] text-slate-400">
                          <span>{t("profile.reviewSignedBy", { name: rev.name, role: rev.role })}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteReview(rev.id)}
                            className="text-red-500 hover:text-red-700 transition-colors font-semibold cursor-pointer"
                          >
                            {t("common.delete")}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Special Administrative View Section */}
          {user.role === "admin" && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-6 border-t border-slate-100 pt-6"
            >
              <div className="flex items-center gap-2 mb-3">
                <div className="p-1 bg-amber-50 text-amber-600 rounded">
                  <Shield size={14} />
                </div>
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">{t("profile.adminAuditTitle")}</h4>
              </div>

              <div className="bg-slate-50 p-4 border border-slate-100 rounded-xl space-y-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500 pb-2 border-b border-slate-200">
                  <span>{t("profile.adminAuditOrgLabel")}</span>
                  <span className="font-semibold text-amber-700">{t("profile.adminAuditAccess")}</span>
                </div>

                <div className="space-y-2 max-h-36 overflow-y-auto">
                  <div className="flex items-start justify-between text-[10px] bg-white p-2 border border-slate-100 rounded-lg">
                    <div className="flex items-center gap-2">
                      <FileText size={12} className="text-slate-400" />
                      <div>
                        <span className="font-semibold text-slate-800">{t("profile.adminAuditSample1Title")}</span>
                        <span className="block text-[9px] text-slate-400">{t("profile.adminAuditSampleBy", { email: "salifouadnan1997@gmail.com" })}</span>
                      </div>
                    </div>
                    <span className="text-emerald-600 font-medium">{t("profile.adminAuditStatusOcr")}</span>
                  </div>

                  <div className="flex items-start justify-between text-[10px] bg-white p-2 border border-slate-100 rounded-lg">
                    <div className="flex items-center gap-2">
                      <FileText size={12} className="text-slate-400" />
                      <div>
                        <span className="font-semibold text-slate-800">{t("profile.adminAuditSample2Title")}</span>
                        <span className="block text-[9px] text-slate-400">{t("profile.adminAuditSampleBy", { email: "test@simplify.app" })}</span>
                      </div>
                    </div>
                    <span className="text-emerald-600 font-medium">{t("profile.adminAuditStatusSandbox")}</span>
                  </div>

                  <div className="flex items-start justify-between text-[10px] bg-white p-2 border border-slate-100 rounded-lg">
                    <div className="flex items-center gap-2">
                      <FileText size={12} className="text-slate-400" />
                      <div>
                        <span className="font-semibold text-slate-800">{t("profile.adminAuditSample3Title")}</span>
                        <span className="block text-[9px] text-slate-400">{t("profile.adminAuditSample3Sub")}</span>
                      </div>
                    </div>
                    <span className="text-blue-600 font-medium">{t("profile.adminAuditStatusImported")}</span>
                  </div>
                </div>

                {/* Modération des Témoignages & Avis */}
                <div className="mt-4 border-t border-slate-200/60 pt-3 space-y-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pb-1">
                    <span className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">{t("profile.adminModerationTitle")}</span>
                    <span className="font-semibold text-amber-700">{t("profile.adminModerationBadge")}</span>
                  </div>

                  <div className="flex items-center justify-between bg-amber-50/50 p-2.5 rounded-lg border border-amber-100/60 text-[11px] text-amber-800">
                    <div className="flex items-center gap-2">
                      <Star size={14} className="fill-amber-400 text-amber-400" />
                      <span>{t("profile.adminAutoBlockLabel")}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const currentAutoBlock = localStorage.getItem("simplify_auto_block_low_ratings") === "true";
                        localStorage.setItem("simplify_auto_block_low_ratings", (!currentAutoBlock).toString());
                        // If enabled, automatically block existing low ratings
                        if (!currentAutoBlock) {
                          const saved = localStorage.getItem("simplify_user_testimonials");
                          if (saved) {
                            const parsed: Review[] = JSON.parse(saved);
                            const updated = parsed.map(r => r.rating < 4 ? { ...r, isBlocked: true } : r);
                            localStorage.setItem("simplify_user_testimonials", JSON.stringify(updated));
                          }
                        }
                        loadUserReviews();
                        loadAllGlobalReviews();
                      }}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                        localStorage.getItem("simplify_auto_block_low_ratings") === "true"
                          ? "bg-amber-600 text-white hover:bg-amber-700"
                          : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                      }`}
                    >
                      {localStorage.getItem("simplify_auto_block_low_ratings") === "true" ? t("profile.enabled") : t("profile.disabled")}
                    </button>
                  </div>

                  {allGlobalReviews.length === 0 ? (
                    <p className="text-center text-[10px] text-slate-400 py-3 italic">
                      {t("profile.adminNoReviews")}
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {allGlobalReviews.map((rev) => (
                        <div 
                          key={`admin-rev-${rev.id}`} 
                          className={`p-3 rounded-lg border text-xs transition-colors ${
                            rev.isBlocked 
                              ? "bg-red-50/40 border-red-100 text-slate-500" 
                              : "bg-white border-slate-100 text-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[11px] text-slate-900">{rev.name}</span>
                              <span className="text-[9px] text-slate-400">({rev.userEmail})</span>
                            </div>
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  size={10}
                                  className={s <= rev.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}
                                />
                              ))}
                            </div>
                          </div>

                          <p className={`text-[11px] leading-relaxed italic my-1 ${rev.isBlocked ? "line-through text-slate-400" : "text-slate-600"}`}>
                            "{rev.text}"
                          </p>

                          <div className="mt-2 flex items-center justify-between text-[9px] border-t border-slate-100/60 pt-1.5">
                            <span className="text-slate-400">
                              {formatDate(rev.date, i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                            </span>
                            
                            <div className="flex items-center gap-2">
                              {rev.isBlocked ? (
                                <span className="text-red-500 font-bold uppercase tracking-wider text-[8px] bg-red-50 px-1.5 py-0.5 rounded border border-red-100">
                                  {t("profile.reviewHiddenBadge")}
                                </span>
                              ) : null}
                              
                              <button
                                type="button"
                                onClick={() => toggleBlockReview(rev.id)}
                                className={`px-2 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                                  rev.isBlocked
                                    ? "text-emerald-600 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100/60 border border-emerald-100"
                                    : "text-red-600 hover:text-red-800 bg-red-50 hover:bg-red-100/60 border border-red-100"
                                }`}
                              >
                                {rev.isBlocked ? t("profile.unblockReview") : t("profile.blockReview")}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-[10px] text-amber-700 bg-amber-50 p-2.5 rounded-lg border border-amber-100">
                  <Info size={12} className="flex-shrink-0" />
                  <span>{t("profile.adminRlsNotice")}</span>
                </div>
              </div>
            </motion.div>
          )}
        </div>
      </div>
      )}
      </div>
    </div>
  );
}
