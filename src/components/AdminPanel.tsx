import React, { useState, useEffect } from "react";
import { 
  Users, 
  BarChart3, 
  CreditCard, 
  UserPlus, 
  Plus, 
  Trash2, 
  Edit, 
  Check, 
  Activity, 
  TrendingUp, 
  FileText, 
  Lock, 
  ShieldCheck, 
  DollarSign, 
  RefreshCw, 
  X, 
  Search, 
  AlertCircle 
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { authService } from "../lib/authService";

interface UserRecord {
  id: string;
  email: string;
  role: string;
  plan: string;
  created_at: string;
}

interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  period: string;
  features: string[];
}

interface AnalyticsData {
  summary: {
    totalUsers: number;
    totalDocuments: number;
    mrr: number;
    activeSubscribers: number;
    aiSuccessRate: number;
  };
  documentActivity: { date: string; documents: number; aiCalls: number }[];
  plansDistribution: { name: string; value: number }[];
}

export default function AdminPanel() {
  const { t } = useTranslation();
  const [activeSubTab, setActiveSubTab] = useState<"analytics" | "users" | "plans">("analytics");
  const [usersList, setUsersList] = useState<UserRecord[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  
  // Loading & error states
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // User Creation form states
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState("standard");
  const [newUserPlan, setNewUserPlan] = useState("Gratuit");
  const [creatingUser, setCreatingUser] = useState(false);
  const [createUserSuccess, setCreateUserSuccess] = useState<string | null>(null);

  // Plan Management states
  const [showAddPlanModal, setShowAddPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [planName, setPlanName] = useState("");
  const [planPrice, setPlanPrice] = useState(0);
  const [planPeriod, setPlanPeriod] = useState("mois");
  const [planFeatures, setPlanFeatures] = useState<string[]>([]);
  const [newFeatureText, setNewFeatureText] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  // Filters
  const [userSearchTerm, setUserSearchTerm] = useState("");

  const getHeaders = () => {
    const token = authService.getToken();
    return {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    };
  };

  const fetchAnalytics = async () => {
    setLoadingAnalytics(true);
    try {
      const res = await fetch("/api/admin/analytics", { headers: getHeaders() });
      if (!res.ok) throw new Error("Impossible de charger les données d'analyse.");
      const data = await res.json();
      setAnalytics(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await fetch("/api/admin/users", { headers: getHeaders() });
      if (!res.ok) throw new Error("Impossible de charger la liste des utilisateurs.");
      const data = await res.json();
      setUsersList(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchPlans = async () => {
    setLoadingPlans(true);
    try {
      const res = await fetch("/api/admin/plans");
      if (!res.ok) throw new Error("Impossible de charger les forfaits d'abonnement.");
      const data = await res.json();
      setPlans(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingPlans(false);
    }
  };

  useEffect(() => {
    fetchPlans();
    if (activeSubTab === "analytics") {
      fetchAnalytics();
    } else if (activeSubTab === "users") {
      fetchUsers();
    }
  }, [activeSubTab]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserEmail || !newUserPassword) {
      setError("L'adresse email et le mot de passe sont requis.");
      return;
    }

    setCreatingUser(true);
    setCreateUserSuccess(null);
    setError(null);

    try {
      const res = await fetch("/api/admin/create-user", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          email: newUserEmail,
          password: newUserPassword,
          role: newUserRole,
          plan: newUserPlan
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Une erreur est survenue lors de la création.");

      setCreateUserSuccess(`L'utilisateur ${newUserEmail} a été créé et activé avec succès dans Firebase Authentication.`);
      setNewUserEmail("");
      setNewUserPassword("");
      fetchUsers(); // Refresh list
      
      // Auto close after 3s
      setTimeout(() => {
        setShowAddUserModal(false);
        setCreateUserSuccess(null);
      }, 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName) {
      setError("Le nom de forfait est requis.");
      return;
    }

    setSavingPlan(true);
    setError(null);

    try {
      const url = editingPlan 
        ? `/api/admin/plans/${editingPlan.id}` 
        : "/api/admin/plans";
      const method = editingPlan ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: getHeaders(),
        body: JSON.stringify({
          name: planName,
          price: planPrice,
          period: planPeriod,
          features: planFeatures
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur de sauvegarde de forfait.");

      fetchPlans(); // Refresh
      setShowAddPlanModal(false);
      setEditingPlan(null);
      resetPlanForm();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingPlan(false);
    }
  };

  const resetPlanForm = () => {
    setPlanName("");
    setPlanPrice(0);
    setPlanPeriod("mois");
    setPlanFeatures([]);
    setNewFeatureText("");
  };

  const handleDeletePlan = async (id: string) => {
    if (!confirm("Voulez-vous vraiment supprimer ce forfait d'abonnement ?")) return;

    try {
      const res = await fetch(`/api/admin/plans/${id}`, {
        method: "DELETE",
        headers: getHeaders()
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erreur de suppression.");
      }

      fetchPlans();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleEditPlanClick = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setPlanName(plan.name);
    setPlanPrice(plan.price);
    setPlanPeriod(plan.period);
    setPlanFeatures(plan.features || []);
    setShowAddPlanModal(true);
  };

  const addFeatureToken = () => {
    if (!newFeatureText.trim()) return;
    setPlanFeatures([...planFeatures, newFeatureText.trim()]);
    setNewFeatureText("");
  };

  const removeFeatureToken = (index: number) => {
    setPlanFeatures(planFeatures.filter((_, idx) => idx !== index));
  };

  // Filter users
  const filteredUsers = usersList.filter(u => 
    u.email.toLowerCase().includes(userSearchTerm.toLowerCase()) ||
    u.role.toLowerCase().includes(userSearchTerm.toLowerCase()) ||
    u.plan.toLowerCase().includes(userSearchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Admin Title */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 uppercase tracking-tight flex items-center">
            <Lock className="mr-2 text-rose-600" size={24} />
            Console Administration Simplify
          </h2>
          <p className="text-xs text-slate-500 uppercase tracking-wider mt-1">
            Gérez les comptes clients, configurez les forfaits Moneroo et analysez les métriques d'usage.
          </p>
        </div>

        {/* Global actions/Subtabs navigation */}
        <div className="flex space-x-1.5 bg-slate-100 p-1 rounded-sm text-xs font-bold uppercase tracking-wider">
          <button
            onClick={() => setActiveSubTab("analytics")}
            className={`px-3 py-1.5 rounded-xs transition-all flex items-center space-x-1 ${
              activeSubTab === "analytics" 
                ? "bg-white text-slate-950 shadow-xs" 
                : "text-slate-600 hover:text-slate-950"
            }`}
          >
            <BarChart3 size={14} />
            <span>Tableau Analytique</span>
          </button>
          <button
            onClick={() => setActiveSubTab("users")}
            className={`px-3 py-1.5 rounded-xs transition-all flex items-center space-x-1 ${
              activeSubTab === "users" 
                ? "bg-white text-slate-950 shadow-xs" 
                : "text-slate-600 hover:text-slate-950"
            }`}
          >
            <Users size={14} />
            <span>Utilisateurs ({usersList.length || "..."})</span>
          </button>
          <button
            onClick={() => setActiveSubTab("plans")}
            className={`px-3 py-1.5 rounded-xs transition-all flex items-center space-x-1 ${
              activeSubTab === "plans" 
                ? "bg-white text-slate-950 shadow-xs" 
                : "text-slate-600 hover:text-slate-950"
            }`}
          >
            <CreditCard size={14} />
            <span>Tarifs & Plans</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border-l-2 border-rose-600 p-3 text-xs text-rose-700 flex items-start space-x-2 font-medium">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-rose-500 hover:text-rose-700 font-bold">×</button>
        </div>
      )}

      {/* SUBTAB 1: ANALYTICS */}
      {activeSubTab === "analytics" && (
        <div className="space-y-6">
          {loadingAnalytics ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="animate-spin text-rose-600" size={32} />
              <span className="text-xs text-slate-500 font-mono uppercase tracking-widest">Chargement des données analytiques...</span>
            </div>
          ) : analytics ? (
            <>
              {/* Highlights cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 p-5 rounded-sm relative overflow-hidden shadow-xs">
                  <div className="text-slate-400 uppercase text-[9px] font-mono tracking-widest flex items-center justify-between">
                    <span>Utilisateurs Actifs</span>
                    <Users size={14} className="text-rose-600" />
                  </div>
                  <div className="mt-2 text-3xl font-extrabold text-slate-900 tracking-tight">{analytics.summary.totalUsers}</div>
                  <div className="mt-1 flex items-center text-[10px] text-emerald-600 font-bold uppercase">
                    <TrendingUp size={10} className="mr-0.5" />
                    <span>+15% ce mois</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 p-5 rounded-sm relative overflow-hidden shadow-xs">
                  <div className="text-slate-400 uppercase text-[9px] font-mono tracking-widest flex items-center justify-between">
                    <span>Documents Créés</span>
                    <FileText size={14} className="text-blue-600" />
                  </div>
                  <div className="mt-2 text-3xl font-extrabold text-slate-900 tracking-tight">{analytics.summary.totalDocuments}</div>
                  <div className="mt-1 flex items-center text-[10px] text-emerald-600 font-bold uppercase">
                    <TrendingUp size={10} className="mr-0.5" />
                    <span>+8.4% croissance</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 p-5 rounded-sm relative overflow-hidden shadow-xs">
                  <div className="text-slate-400 uppercase text-[9px] font-mono tracking-widest flex items-center justify-between">
                    <span>Revenus (MRR)</span>
                    <DollarSign size={14} className="text-emerald-600" />
                  </div>
                  <div className="mt-2 text-3xl font-extrabold text-slate-900 tracking-tight">
                    {analytics.summary.mrr.toLocaleString()} <span className="text-sm font-semibold text-slate-500">FCFA</span>
                  </div>
                  <div className="mt-1 flex items-center text-[10px] text-slate-500 font-bold uppercase">
                    <span>Basé sur abonnés actifs</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 p-5 rounded-sm relative overflow-hidden shadow-xs">
                  <div className="text-slate-400 uppercase text-[9px] font-mono tracking-widest flex items-center justify-between">
                    <span>Taux de Succès IA</span>
                    <Activity size={14} className="text-violet-600" />
                  </div>
                  <div className="mt-2 text-3xl font-extrabold text-slate-900 tracking-tight">{analytics.summary.aiSuccessRate}%</div>
                  <div className="mt-1 flex items-center text-[10px] text-emerald-600 font-bold uppercase">
                    <span>Disponibilité optimale</span>
                  </div>
                </div>
              </div>

              {/* Dynamic SVGs Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Chart 1: Document activity over 7 days */}
                <div className="bg-white border border-slate-200 p-5 rounded-sm lg:col-span-2 shadow-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                    <h3 className="text-xs font-mono uppercase tracking-widest text-slate-800 flex items-center">
                      <Activity size={14} className="text-rose-600 mr-1.5" />
                      Activité : Documents & IA (7 derniers jours)
                    </h3>
                    <div className="flex items-center space-x-3 text-[10px] font-bold uppercase">
                      <div className="flex items-center">
                        <span className="w-2.5 h-2.5 bg-blue-500 rounded-full mr-1"></span>
                        <span className="text-slate-600">Documents</span>
                      </div>
                      <div className="flex items-center">
                        <span className="w-2.5 h-2.5 bg-violet-500 rounded-full mr-1"></span>
                        <span className="text-slate-600">Appels IA</span>
                      </div>
                    </div>
                  </div>

                  {/* Responsive Custom SVG Line & Bar graph */}
                  <div className="h-64 relative flex items-end">
                    <svg className="w-full h-full" viewBox="0 0 500 200" preserveAspectRatio="none">
                      {/* Grid lines */}
                      <line x1="0" y1="50" x2="500" y2="50" stroke="#f1f5f9" strokeWidth="1" strokeDasharray="3" />
                      <line x1="0" y1="100" x2="500" y2="100" stroke="#f1f5f9" strokeWidth="1" strokeDasharray="3" />
                      <line x1="0" y1="150" x2="500" y2="150" stroke="#f1f5f9" strokeWidth="1" strokeDasharray="3" />

                      {/* Render Bars (Documents) and Line (AI calls) */}
                      {analytics.documentActivity.map((day, idx) => {
                        const x = 35 + idx * 70;
                        const barHeight = day.documents * 12; // scale factor
                        const barY = 170 - barHeight;
                        
                        // Line points calculation
                        const nextDay = analytics.documentActivity[idx + 1];
                        const lineY1 = 170 - (day.aiCalls * 6);
                        const lineY2 = nextDay ? 170 - (nextDay.aiCalls * 6) : lineY1;
                        const nextX = 35 + (idx + 1) * 70;

                        return (
                          <g key={idx}>
                            {/* Bar representing documents created */}
                            <rect 
                              x={x - 12} 
                              y={barY} 
                              width="24" 
                              height={barHeight} 
                              className="fill-blue-500/80 hover:fill-blue-600 transition-colors cursor-pointer" 
                              rx="1"
                            />
                            {/* Line connecting AI usage points */}
                            {idx < 6 && (
                              <line 
                                x1={x} 
                                y1={lineY1} 
                                x2={nextX} 
                                y2={lineY2} 
                                stroke="#8b5cf6" 
                                strokeWidth="3" 
                                strokeLinecap="round"
                              />
                            )}
                            {/* Bullet indicator on the line */}
                            <circle 
                              cx={x} 
                              cy={lineY1} 
                              r="4" 
                              fill="#7c3aed" 
                              stroke="#ffffff" 
                              strokeWidth="1.5" 
                            />
                          </g>
                        );
                      })}
                    </svg>

                    {/* Labels under the chart */}
                    <div className="absolute bottom-0 w-full flex justify-between px-4 text-[9px] font-mono text-slate-400">
                      {analytics.documentActivity.map((day, idx) => (
                        <div key={idx} className="w-[70px] text-center font-bold">{day.date}</div>
                      ))}
                    </div>
                  </div>
                  
                  <div className="mt-4 text-[10px] text-slate-500 text-center font-mono uppercase">
                    Diagramme interactif simulé d'après les rapports d'usage du moteur Simplify.
                  </div>
                </div>

                {/* Chart 2: Plan distribution */}
                <div className="bg-white border border-slate-200 p-5 rounded-sm shadow-xs flex flex-col justify-between">
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-widest text-slate-800 border-b border-slate-100 pb-3 mb-4 flex items-center">
                      <CreditCard size={14} className="text-emerald-600 mr-1.5" />
                      Distribution des Abonnements
                    </h3>
                    
                    {/* Circle diagram in SVG */}
                    <div className="flex items-center justify-center py-6">
                      <svg className="w-36 h-36" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15.915" fill="none" stroke="#f1f5f9" strokeWidth="3" />
                        
                        {/* Gratuit slice (e.g., 60%) */}
                        <circle 
                          cx="18" 
                          cy="18" 
                          r="15.915" 
                          fill="none" 
                          stroke="#94a3b8" 
                          strokeWidth="3.2" 
                          strokeDasharray="60 40" 
                          strokeDashoffset="25" 
                        />
                        {/* Pro slice (e.g., 25%) */}
                        <circle 
                          cx="18" 
                          cy="18" 
                          r="15.915" 
                          fill="none" 
                          stroke="#2563eb" 
                          strokeWidth="3.2" 
                          strokeDasharray="25 75" 
                          strokeDashoffset="165" 
                        />
                        {/* Business slice (e.g., 15%) */}
                        <circle 
                          cx="18" 
                          cy="18" 
                          r="15.915" 
                          fill="none" 
                          stroke="#10b981" 
                          strokeWidth="3.2" 
                          strokeDasharray="15 85" 
                          strokeDashoffset="140" 
                        />
                      </svg>
                    </div>
                  </div>

                  <div className="space-y-2 text-[10px] font-mono uppercase text-slate-600">
                    <div className="flex justify-between items-center bg-slate-50 p-2 border border-slate-150">
                      <span className="flex items-center font-bold">
                        <span className="w-2.5 h-2.5 bg-slate-400 rounded-xs mr-2"></span>
                        Gratuit (60%)
                      </span>
                      <span className="font-extrabold text-slate-900">3 Comptes</span>
                    </div>
                    <div className="flex justify-between items-center bg-slate-50 p-2 border border-slate-150">
                      <span className="flex items-center font-bold text-blue-600">
                        <span className="w-2.5 h-2.5 bg-blue-600 rounded-xs mr-2"></span>
                        Pro (25%)
                      </span>
                      <span className="font-extrabold text-slate-900">1 Compte</span>
                    </div>
                    <div className="flex justify-between items-center bg-slate-50 p-2 border border-slate-150">
                      <span className="flex items-center font-bold text-emerald-600">
                        <span className="w-2.5 h-2.5 bg-emerald-500 rounded-xs mr-2"></span>
                        Business (15%)
                      </span>
                      <span className="font-extrabold text-slate-900">1 Compte</span>
                    </div>
                  </div>
                </div>

              </div>
            </>
          ) : null}
        </div>
      )}

      {/* SUBTAB 2: USERS LIST */}
      {activeSubTab === "users" && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-slate-50 border border-slate-200 p-3 rounded-sm">
            
            {/* Search Bar */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Rechercher par email, rôle, forfait..."
                value={userSearchTerm}
                onChange={(e) => setUserSearchTerm(e.target.value)}
                className="w-full bg-white text-xs text-slate-800 pl-9 pr-4 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
              />
            </div>

            {/* Quick action: Create a user */}
            <button
              onClick={() => {
                setCreateUserSuccess(null);
                setError(null);
                setShowAddUserModal(true);
              }}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1 transition-all border-b border-rose-800 cursor-pointer"
            >
              <UserPlus size={14} />
              <span>Créer un Compte</span>
            </button>
          </div>

          {loadingUsers ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="animate-spin text-rose-600" size={32} />
              <span className="text-xs text-slate-500 font-mono uppercase tracking-widest">Récupération des comptes Firebase...</span>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-sm overflow-hidden bg-white shadow-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-mono uppercase text-slate-500">
                    <th className="p-3 font-extrabold">Identifiant / Email</th>
                    <th className="p-3 font-extrabold">Rôle</th>
                    <th className="p-3 font-extrabold">Abonnement</th>
                    <th className="p-3 font-extrabold">Date de Création</th>
                    <th className="p-3 font-extrabold">Statut Firebase</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredUsers.length > 0 ? (
                    filteredUsers.map((user) => {
                      const isAdmin = user.role === "admin";
                      const isSubscriber = user.plan !== "Gratuit" && user.plan !== "Standard";
                      return (
                        <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="p-3 font-bold text-slate-900 font-mono">
                            {user.email}
                            {isAdmin && (
                              <span className="ml-2 px-1.5 py-0.5 bg-rose-50 text-rose-700 text-[9px] font-extrabold uppercase rounded border border-rose-100">
                                Propriétaire
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide ${
                              isAdmin ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700"
                            }`}>
                              {user.role}
                            </span>
                          </td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide ${
                              isSubscriber ? "bg-emerald-100 text-emerald-850" : "bg-slate-150 text-slate-600"
                            }`}>
                              {user.plan}
                            </span>
                          </td>
                          <td className="p-3 text-slate-500 font-mono text-[11px]">
                            {new Date(user.created_at).toLocaleDateString("fr-FR", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit"
                            })}
                          </td>
                          <td className="p-3">
                            <span className="flex items-center text-[10px] text-emerald-600 font-bold uppercase space-x-1">
                              <ShieldCheck size={14} />
                              <span>Actif</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400 font-mono uppercase text-xs">
                        Aucun utilisateur trouvé correspondant à vos filtres.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: SUBSCRIPTION PLANS */}
      {activeSubTab === "plans" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 p-3 rounded-sm">
            <div className="text-[10px] font-mono uppercase text-slate-500">
              Configurez les prix des forfaits Moneroo de Simplify et leurs fonctionnalités.
            </div>
            
            <button
              onClick={() => {
                setEditingPlan(null);
                resetPlanForm();
                setError(null);
                setShowAddPlanModal(true);
              }}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1 transition-all border-b border-rose-800 cursor-pointer"
            >
              <Plus size={14} />
              <span>Créer un Forfait</span>
            </button>
          </div>

          {loadingPlans ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="animate-spin text-rose-600" size={32} />
              <span className="text-xs text-slate-500 font-mono uppercase tracking-widest">Mise à jour des tarifs...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {plans.map((p) => {
                const isFree = p.price === 0;
                return (
                  <div 
                    key={p.id} 
                    className={`border rounded-sm p-6 flex flex-col shadow-xs bg-white transition-all relative ${
                      p.name === "Pro" ? "border-rose-500 ring-1 ring-rose-200" : "border-slate-200"
                    }`}
                  >
                    {p.name === "Pro" && (
                      <div className="absolute top-0 right-4 -translate-y-1/2 bg-rose-600 text-white px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-widest rounded-full shadow-xs">
                        Populaire
                      </div>
                    )}

                    <div className="mb-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-tight">{p.name}</h4>
                        
                        {/* Plan Actions */}
                        <div className="flex items-center space-x-1">
                          <button
                            onClick={() => handleEditPlanClick(p)}
                            title="Modifier ce forfait"
                            className="p-1 hover:bg-slate-100 text-slate-500 hover:text-slate-950 transition-colors"
                          >
                            <Edit size={12} />
                          </button>
                          <button
                            onClick={() => handleDeletePlan(p.id)}
                            title="Supprimer ce forfait"
                            className="p-1 hover:bg-rose-50 text-rose-500 hover:text-rose-700 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-end mt-2">
                        <span className="text-2xl font-extrabold text-slate-900">
                          {p.price.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-500 mb-0.5 ml-1 font-bold">
                          FCFA / {p.period}
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 space-y-2.5 mb-6">
                      {(p.features || []).map((feature, idx) => (
                        <div key={idx} className="flex items-start space-x-2 text-[11px] text-slate-700">
                          <Check className="text-rose-600 shrink-0 mt-0.5" size={12} />
                          <span>{feature}</span>
                        </div>
                      ))}
                    </div>

                    <div className="py-2 bg-slate-50 text-slate-500 font-bold uppercase tracking-wider rounded-sm text-[10px] text-center border border-slate-200">
                      ID: {p.id}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* USER CREATION MODAL */}
      {showAddUserModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-sm border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4 animate-scaleUp relative">
            
            <button
              onClick={() => setShowAddUserModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center space-x-2 text-rose-600">
              <UserPlus size={20} />
              <h3 className="text-sm font-extrabold uppercase tracking-widest">Nouveau Compte Simplify</h3>
            </div>

            <p className="text-[11px] text-slate-500 uppercase tracking-wider">
              En soumettant ce formulaire, l'utilisateur sera automatiquement enregistré et activé dans la console **Firebase Authentication**.
            </p>

            {createUserSuccess ? (
              <div className="bg-emerald-50 border-l-2 border-emerald-500 p-4 rounded-sm text-emerald-800 text-xs font-medium space-y-1.5">
                <div className="flex items-center space-x-1.5 font-bold">
                  <Check className="text-emerald-600" size={16} />
                  <span>Activation automatique Firebase réussie !</span>
                </div>
                <p>{createUserSuccess}</p>
              </div>
            ) : (
              <form onSubmit={handleCreateUser} className="space-y-4">
                
                {/* Email */}
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Adresse Email</label>
                  <input
                    type="email"
                    required
                    placeholder="exemple@adresse.com"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                </div>

                {/* Password */}
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Mot de Passe</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Minimum 6 caractères"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                </div>

                {/* Role & Plan */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Rôle</label>
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value)}
                      className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                    >
                      <option value="standard">Standard</option>
                      <option value="admin">Administrateur</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Forfait</label>
                    <select
                      value={newUserPlan}
                      onChange={(e) => setNewUserPlan(e.target.value)}
                      className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                    >
                      <option value="Gratuit">Gratuit (Défaut)</option>
                      <option value="Pro">Pro</option>
                      <option value="Business">Business</option>
                    </select>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAddUserModal(false)}
                    className="px-4 py-2 hover:bg-slate-50 text-slate-600 font-bold text-xs uppercase tracking-wider rounded-sm transition-all"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={creatingUser}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1.5 transition-all border-b border-rose-800 cursor-pointer"
                  >
                    {creatingUser && <RefreshCw size={12} className="animate-spin" />}
                    <span>Créer et Activer</span>
                  </button>
                </div>

              </form>
            )}

          </div>
        </div>
      )}

      {/* PLAN ADD / EDIT MODAL */}
      {showAddPlanModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-sm border border-slate-200 shadow-xl max-w-lg w-full p-6 space-y-4 animate-scaleUp relative">
            
            <button
              onClick={() => setShowAddPlanModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center space-x-2 text-rose-600">
              <CreditCard size={20} />
              <h3 className="text-sm font-extrabold uppercase tracking-widest">
                {editingPlan ? "Modifier le Forfait" : "Créer un Forfait d'abonnement"}
              </h3>
            </div>

            <form onSubmit={handleSavePlan} className="space-y-4">
              
              {/* Name */}
              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Nom du Forfait</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Pro, Business, VIP..."
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                />
              </div>

              {/* Price & Period */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Tarif (FCFA)</label>
                  <input
                    type="number"
                    min={0}
                    placeholder="ex: 2500"
                    value={planPrice}
                    onChange={(e) => setPlanPrice(Number(e.target.value))}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Périodicité</label>
                  <select
                    value={planPeriod}
                    onChange={(e) => setPlanPeriod(e.target.value)}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  >
                    <option value="mois">Mensuel</option>
                    <option value="an">Annuel</option>
                  </select>
                </div>
              </div>

              {/* Features Builder */}
              <div className="space-y-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Fonctionnalités Incluses</label>
                
                <div className="flex space-x-1.5">
                  <input
                    type="text"
                    placeholder="ex: OCR et Synthèse Vocale Illimités"
                    value={newFeatureText}
                    onChange={(e) => setNewFeatureText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addFeatureToken(); } }}
                    className="flex-1 bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-250 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                  <button
                    type="button"
                    onClick={addFeatureToken}
                    className="px-3 bg-slate-850 hover:bg-slate-950 text-white rounded-sm text-xs font-bold uppercase"
                  >
                    Ajouter
                  </button>
                </div>

                {/* Features tokens list */}
                <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
                  {planFeatures.map((feat, idx) => (
                    <div key={idx} className="flex items-center justify-between bg-slate-50 border border-slate-250 p-2 text-xs font-medium rounded-sm">
                      <span className="truncate pr-4">{feat}</span>
                      <button
                        type="button"
                        onClick={() => removeFeatureToken(idx)}
                        className="text-rose-500 hover:text-rose-700 font-bold"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {planFeatures.length === 0 && (
                    <p className="text-[10px] text-slate-400 font-mono uppercase text-center py-2">
                      Aucune fonctionnalité ajoutée pour le moment.
                    </p>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddPlanModal(false)}
                  className="px-4 py-2 hover:bg-slate-50 text-slate-600 font-bold text-xs uppercase tracking-wider rounded-sm transition-all"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1.5 transition-all border-b border-rose-800 cursor-pointer"
                >
                  {savingPlan && <RefreshCw size={12} className="animate-spin" />}
                  <span>{editingPlan ? "Sauvegarder" : "Créer le Forfait"}</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

    </div>
  );
}
