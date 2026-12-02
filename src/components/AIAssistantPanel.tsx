import React, { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { showErrorToast } from './ErrorToast';
import { handleMonetizationError } from '../utils/errorHandler';
import { 
  Send, Bot, User, Loader2, Sparkles, AlertCircle, Mic, Square, FileText, CheckCircle,
  FolderOpen, Search, Plus, Trash2, Edit2, Copy, ArrowRight, Clock, Brain, MessageSquare, Check
} from "lucide-react";
import { checkQuota, incrementUsage } from "../lib/quotaService";
import { syncAiProjects } from "../lib/syncService";
import { authService } from "../lib/authService";

export interface Message {
  id: string;
  role: "user" | "model";
  text: string;
}

export interface ChatProject {
  id: string;
  name: string;
  messages: Message[];
  updatedAt: number;
}

interface AIAssistantPanelProps {
  documentContent: string;
  onReplaceContent?: (html: string) => void;
  onInsertContent?: (html: string) => void;
  onCreateNewDocument?: (title: string, html: string, charsPerPage?: number, coverImage?: string) => void;
  onBack?: () => void;
}

export default function AIAssistantPanel({ documentContent, onReplaceContent, onInsertContent, onCreateNewDocument, onBack }: AIAssistantPanelProps) {
  const { t } = useTranslation();
  const defaultWelcomeMessage: Message = { 
    id: "1", 
    role: "model", 
    text: t("ai.welcomeMessage", "Bonjour ! Je suis Simplify, votre assistant IA. Comment puis-je vous aider avec vos documents aujourd'hui ?") 
  };

  const [activeTab, setActiveTab] = useState<"chat" | "generate" | "projects">(() => {
    try {
      const saved = localStorage.getItem("simplify_last_active_ai_tab");
      if (saved === "chat" || saved === "generate" || saved === "projects") return saved;
    } catch {}
    return "chat";
  });
  const [projects, setProjects] = useState<ChatProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    try {
      return localStorage.getItem("simplify_last_active_ai_project") || "";
    } catch {
      return "";
    }
  });
  const [messages, setMessages] = useState<Message[]>([defaultWelcomeMessage]);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectName, setEditingProjectName] = useState("");

  const [input, setInput] = useState("");
  const [generateInput, setGenerateInput] = useState("");
  const [charsPerPageInput, setCharsPerPageInput] = useState<string>("");
  const [documentTitle, setDocumentTitle] = useState("");
  const [adoptDocumentStyle, setAdoptDocumentStyle] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [generatingMode, setGeneratingMode] = useState<"create" | "insert" | "replace" | null>(null);
  const [useHighThinking, setUseHighThinking] = useState(false);
  const [generationSuccess, setGenerationSuccess] = useState(false);
  const [clickedAction, setClickedAction] = useState<"create" | "insert" | "replace" | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // Audio recording state
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem("simplify_last_active_ai_tab", activeTab);
    } catch {}
  }, [activeTab]);

  useEffect(() => {
    if (activeProjectId) {
      try {
        localStorage.setItem("simplify_last_active_ai_project", activeProjectId);
      } catch {}
    }
  }, [activeProjectId]);

  useEffect(() => {
    const initProjects = async () => {
      let local: any[] = [];
      const savedProjects = localStorage.getItem("simplify_ai_projects");
      if (savedProjects) {
        try {
          local = JSON.parse(savedProjects) || [];
        } catch (e) {}
      }
      if (local.length === 0) {
        local = [{ id: Date.now().toString(), name: t("ai.newProject"), messages: [defaultWelcomeMessage], updatedAt: Date.now() }];
      }

      const lastSavedProjectId = localStorage.getItem("simplify_last_active_ai_project");
      const synced = await syncAiProjects(local);
      const list = synced && synced.length > 0 ? synced : local;
      setProjects(list);
      const targetProject = (lastSavedProjectId && list.find((p: ChatProject) => p.id === lastSavedProjectId)) || list[0];
      if (targetProject) {
        setActiveProjectId(targetProject.id);
        setMessages(targetProject.messages);
      }
    };
    initProjects();
  }, []);

  useEffect(() => {
    if (activeProjectId) {
      setProjects(prevProjects => {
        if (prevProjects.length === 0) return prevProjects;
        const currentProject = prevProjects.find(p => p.id === activeProjectId);
        if (currentProject && JSON.stringify(currentProject.messages) === JSON.stringify(messages)) {
           return prevProjects; // no change
        }
        const updated = prevProjects.map(p => 
          p.id === activeProjectId ? { ...p, messages, updatedAt: Date.now() } : p
        );
        localStorage.setItem("simplify_ai_projects", JSON.stringify(updated));
        syncAiProjects(updated).catch(console.warn);
        return updated;
      });
    }
  }, [messages, activeProjectId]);

  useEffect(() => {
    if (activeTab === "chat") {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, activeTab]);

  const handleCreateNewProject = () => {
    const newProject: ChatProject = { 
      id: Date.now().toString(), 
      name: "Projet " + (projects.length + 1), 
      messages: [defaultWelcomeMessage], 
      updatedAt: Date.now() 
    };
    const newProjects = [newProject, ...projects];
    setProjects(newProjects);
    setActiveProjectId(newProject.id);
    setMessages(newProject.messages);
    localStorage.setItem("simplify_ai_projects", JSON.stringify(newProjects));
    syncAiProjects(newProjects).catch(console.warn);
  };
  
  const handleSelectProject = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    if (id === "__VIEW_ALL__") {
      setActiveTab("projects");
      return;
    }
    setActiveProjectId(id);
    const p = projects.find(p => p.id === id);
    if (p) {
      setMessages(p.messages);
    }
  };

  const handleRenameProject = (id: string, newName: string) => {
    if (!newName.trim()) return;
    const updated = projects.map(p => p.id === id ? { ...p, name: newName.trim(), updatedAt: Date.now() } : p);
    setProjects(updated);
    localStorage.setItem("simplify_ai_projects", JSON.stringify(updated));
    syncAiProjects(updated).catch(console.warn);
    setEditingProjectId(null);
  };

  const handleDuplicateProject = (id: string) => {
    const p = projects.find(item => item.id === id);
    if (!p) return;
    const dupProject: ChatProject = {
      id: Date.now().toString(),
      name: `${p.name} (Copie)`,
      messages: [...p.messages],
      updatedAt: Date.now()
    };
    const updated = [dupProject, ...projects];
    setProjects(updated);
    localStorage.setItem("simplify_ai_projects", JSON.stringify(updated));
    syncAiProjects(updated).catch(console.warn);
  };

  const handleDeleteProject = (id: string) => {
    const updated = projects.filter(p => p.id !== id);
    if (updated.length === 0) {
      const defaultP: ChatProject = { id: Date.now().toString(), name: "Nouveau Projet 1", messages: [defaultWelcomeMessage], updatedAt: Date.now() };
      setProjects([defaultP]);
      setActiveProjectId(defaultP.id);
      setMessages(defaultP.messages);
      localStorage.setItem("simplify_ai_projects", JSON.stringify([defaultP]));
      syncAiProjects([defaultP]).catch(console.warn);
    } else {
      setProjects(updated);
      localStorage.setItem("simplify_ai_projects", JSON.stringify(updated));
      syncAiProjects(updated).catch(console.warn);
      if (activeProjectId === id) {
        setActiveProjectId(updated[0].id);
        setMessages(updated[0].messages);
      }
    }
  };

  const handleResumeProject = (id: string) => {
    setActiveProjectId(id);
    const p = projects.find(item => item.id === id);
    if (p) {
      setMessages(p.messages);
    }
    setActiveTab("chat");
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  const filteredProjects = projects.filter(p => 
    p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.messages.some(m => m.text.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const activeProject = projects.find(p => p.id === activeProjectId);

  const isGenerating = generatingMode !== null;

  const handleGenerateDocument = async (actionMode: "replace" | "insert" | "create") => {
    setClickedAction(actionMode);
    setTimeout(() => setClickedAction(null), 600);

    if (!generateInput.trim()) {
      showErrorToast("Veuillez saisir une description de document à rédiger.");
      return;
    }
    if (isGenerating) return;
    
    if (actionMode === "create" && !documentTitle.trim()) {
      showErrorToast("Veuillez entrer un titre pour le nouveau document.");
      return;
    }

    const quota = await checkQuota('assistant');
    if (!quota.allowed) {
      window.dispatchEvent(new CustomEvent('upgradeRequested'));
      return;
    }

    setGeneratingMode(actionMode);
    setGenerationSuccess(false);

    try {
      const model = useHighThinking ? "gemini-pro-latest" : "gemini-flash-latest";
      const fullPrompt = actionMode === "insert" && documentContent.trim().length > 0 
         ? `Voici le document actuel de l'utilisateur (pour le contexte) :\n\n${documentContent}\n\n---\nLa tâche est de continuer ou d'insérer du nouveau contenu. Demande de l'utilisateur : ${generateInput}`
         : generateInput;

      const response = await fetch("/api/gemini/generate-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: fullPrompt,
          model,
          useHighThinking
        })
      });

      if (!response.ok) {
        let errData: any = {};
        try {
          errData = await response.json();
        } catch(e) {}
        
        if (errData.code === 'INSUFFICIENT_API_CREDITS' || errData.code === 'QUOTA_EXCEEDED' || errData.code === 'SUBSCRIPTION_REQUIRED') {
          handleMonetizationError(errData);
          setGeneratingMode(null);
          setIsLoading(false);
          return;
        }
        throw new Error(errData.error || "Erreur de connexion au chatbot");
      }

      const data = await response.json();
      await incrementUsage('assistant');
      
      if (data.html) {
        let finalHtml = data.html;
        if (actionMode === "insert" && adoptDocumentStyle) {
          finalHtml = finalHtml.replace(/ style="[^"]*"/gi, "");
          finalHtml = finalHtml.replace(/ style='[^']*'/gi, "");
        }
        if (actionMode === "create" && onCreateNewDocument) {
          onCreateNewDocument(documentTitle, finalHtml, charsPerPageInput ? parseInt(charsPerPageInput) : undefined);
        } else if (actionMode === "replace" && onReplaceContent) {
           onReplaceContent(finalHtml);
        } else if (actionMode === "insert" && onInsertContent) {
           onInsertContent(finalHtml);
        }
        setGenerationSuccess(true);
        setTimeout(() => setGenerationSuccess(false), 3000);
      }
    } catch (error: any) {
      console.error(error);
      showErrorToast(error.message || "Désolé, une erreur est survenue lors de la génération du document.");
    } finally {
      setGeneratingMode(null);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (!input.trim() || isLoading) return;

    const quota = await checkQuota('assistant');
    if (!quota.allowed) {
      window.dispatchEvent(new CustomEvent('upgradeRequested'));
      return;
    }

    const userText = input.trim();
    setInput("");
    
    // Auto-rename project if still using a default name
    if (activeProject && (activeProject.name.startsWith("Projet ") || activeProject.name === "Nouveau projet" || activeProject.name === t("ai.newProject"))) {
      const autoName = userText.length > 30 ? userText.substring(0, 30) + "..." : userText;
      const updatedProjects = projects.map(p => p.id === activeProjectId ? { ...p, name: autoName } : p);
      setProjects(updatedProjects);
      localStorage.setItem("simplify_ai_projects", JSON.stringify(updatedProjects));
      syncAiProjects(updatedProjects).catch(console.warn);
    }

    const newMessage: Message = { id: Date.now().toString(), role: "user", text: userText };
    setMessages(prev => [...prev, newMessage]);
    setIsLoading(true);

    try {
      const model = useHighThinking ? "gemini-pro-latest" : "gemini-flash-latest";
      const systemInstruction = "Vous êtes un assistant de rédaction professionnel. Utilisez le contexte du document pour aider l'utilisateur. Contexte actuel: " + documentContent;
      const token = authService.getToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      
      const response = await fetch("/api/gemini/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: userText,
          history: messages.filter(m => m.id !== "1").map(m => ({ role: m.role, text: m.text })),
          model,
          systemInstruction,
          useHighThinking
        })
      });

      if (!response.ok) {
        let errData: any = {};
        try {
          errData = await response.json();
        } catch(e) {}
        
        if (errData.code === 'INSUFFICIENT_API_CREDITS' || errData.code === 'QUOTA_EXCEEDED' || errData.code === 'SUBSCRIPTION_REQUIRED') {
          handleMonetizationError(errData);
          setIsLoading(false);
          return;
        }
        const serverError = errData.error || "Erreur de connexion au chatbot";
        setMessages(prev => [...prev, { id: Date.now().toString(), role: "model", text: serverError }]);
        return;
      }

      const data = await response.json();
      await incrementUsage('assistant');
      setMessages(prev => [...prev, { id: Date.now().toString(), role: "model", text: data.text || data.reply || "" }]);
    } catch (error: any) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: "model", text: "Désolé, une erreur est survenue lors de la communication avec le serveur AI : " + (error?.message || "Erreur réseau") }]);
    } finally {
      setIsLoading(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64Audio = reader.result as string;
          setIsLoading(true);
          try {
            const response = await fetch("/api/gemini/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ audioData: base64Audio, mimeType: "audio/webm" })
            });
            const data = await response.json();
            if (!response.ok) {
              throw new Error(data.error || data.message || "Erreur serveur inconnue");
            }
            if (data.text) {
              if (activeTab === "chat") {
                setInput(prev => prev + (prev ? " " : "") + data.text);
              } else {
                setGenerateInput(prev => prev + (prev ? " " : "") + data.text);
              }
            }
          } catch (error: any) {
            console.error("Transcription error", error);
            showErrorToast("Erreur de transcription vocale via le serveur: " + error.message);
          } finally {
            setIsLoading(false);
          }
        };
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err: any) {
      console.error("Error accessing mic", err);
      showErrorToast("Impossible d'accéder au microphone: " + err.message + ". Veuillez vérifier les permissions de votre navigateur.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 rounded-lg border border-slate-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-slate-200 bg-white flex flex-col space-y-3">
        <div className="flex justify-between items-center">
          <div className="flex items-center space-x-2">
            {onBack && (
              <button 
                onClick={onBack}
                className="lg:hidden p-1 mr-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors"
                title={t("common.backToDocument")}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
              </button>
            )}
            <Bot className="text-blue-600" size={20} />
            <h2 className="font-bold text-slate-800">Assistant Simplify</h2>
          </div>
          <div className="flex items-center space-x-2 text-xs">
            <label className="flex items-center space-x-1 cursor-pointer">
              <input 
                type="checkbox" 
                checked={useHighThinking} 
                onChange={(e) => setUseHighThinking(e.target.checked)}
                className="rounded text-blue-600 focus:ring-blue-500"
              />
              <span className="text-slate-600 font-medium">Pensée Profonde</span>
            </label>
          </div>
        </div>
        
        {/* Project Selector Bar */}
        <div className="flex items-center space-x-2">
          <select 
            value={activeProjectId} 
            onChange={handleSelectProject}
            className="flex-1 text-xs border border-slate-300 rounded p-1.5 focus:ring-1 focus:ring-blue-500 bg-slate-50 text-slate-700 font-medium truncate"
          >
            {projects.map(p => (
              <option key={p.id} value={p.id}>📁 {p.name}</option>
            ))}
            <option value="__VIEW_ALL__">🔍 Voir tous les projets ({projects.length})...</option>
          </select>
          <button 
            onClick={handleCreateNewProject}
            className="p-1.5 bg-blue-100 text-blue-700 rounded hover:bg-blue-200 transition-colors flex items-center space-x-1 text-xs font-semibold shrink-0"
            title={t("common.newChatProject")}
          >
            <Plus size={15} />
            <span className="hidden sm:inline">Nouveau</span>
          </button>
        </div>

        {/* Navigation Tabs — separated cleanly with gap and horizontal scroll if needed */}
        <div className="flex items-center gap-2.5 overflow-x-auto scrollbar-none py-1">
          <button 
            type="button"
            data-active={activeTab === "chat" ? "true" : "false"}
            onClick={() => setActiveTab("chat")}
            className={`flex-1 min-w-fit px-3 py-1.5 text-xs font-bold rounded-lg border flex justify-center items-center space-x-1.5 transition-all shrink-0 ${activeTab === "chat" ? "active bg-slate-900 text-white border-slate-900 shadow-xs" : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"}`}
          >
            <Sparkles size={14} />
            <span>{t("common.aiChat")}</span>
          </button>
          <button 
            type="button"
            data-active={activeTab === "generate" ? "true" : "false"}
            onClick={() => setActiveTab("generate")}
            className={`flex-1 min-w-fit px-3 py-1.5 text-xs font-bold rounded-lg border flex justify-center items-center space-x-1.5 transition-all shrink-0 ${activeTab === "generate" ? "active bg-slate-900 text-white border-slate-900 shadow-xs" : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"}`}
          >
            <FileText size={14} />
            <span>{t("common.write")}</span>
          </button>
          <button 
            type="button"
            data-active={activeTab === "projects" ? "true" : "false"}
            onClick={() => setActiveTab("projects")}
            className={`flex-1 min-w-fit px-3 py-1.5 text-xs font-bold rounded-lg border flex justify-center items-center space-x-1.5 transition-all shrink-0 ${activeTab === "projects" ? "active bg-slate-900 text-white border-slate-900 shadow-xs" : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"}`}
          >
            <FolderOpen size={14} />
            <span>Mes Projets ({projects.length})</span>
          </button>
        </div>
      </div>

      {activeTab === "projects" ? (
        /* Projects Manager & AI Memory View */
        <div className="flex-1 flex flex-col p-4 overflow-y-auto bg-slate-50">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg p-4 mb-4 shadow-sm">
            <div className="flex items-center space-x-2 mb-1">
              <Brain size={20} className="text-blue-200 shrink-0" />
              <h3 className="font-bold text-base">Mémoire & Projets IA</h3>
            </div>
            <p className="text-xs text-blue-100 leading-relaxed">
              L'IA Simplify garde automatiquement tous vos projets et échanges en mémoire. Sélectionnez un projet pour reprendre immédiatement là où vous vous êtes arrêté.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("common.searchProjectsPlaceholder")}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white outline-none"
              />
            </div>
            <button
              onClick={() => {
                handleCreateNewProject();
                setActiveTab("chat");
              }}
              className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors shrink-0 shadow-sm"
            >
              <Plus size={16} />
              <span>{t("common.newProject")}</span>
            </button>
          </div>

          <div className="flex-1 space-y-3">
            {filteredProjects.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-lg p-8 text-center text-slate-500">
                <FolderOpen size={36} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-medium">Aucun projet trouvé</p>
                <p className="text-xs text-slate-400 mt-1">
                  {searchQuery ? "Aucun projet ne correspond à votre recherche." : "Créez votre premier projet pour commencer à enregistrer vos travaux avec l'IA."}
                </p>
              </div>
            ) : (
              filteredProjects.map((proj) => {
                const isActive = proj.id === activeProjectId;
                const isEditing = editingProjectId === proj.id;
                const lastMsg = proj.messages[proj.messages.length - 1];

                return (
                  <div 
                    key={proj.id}
                    className={`bg-white border rounded-lg p-3.5 shadow-sm transition-all ${
                      isActive ? "border-blue-500 ring-1 ring-blue-500/20" : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      {isEditing ? (
                        <div className="flex items-center space-x-1 flex-1">
                          <input
                            type="text"
                            value={editingProjectName}
                            onChange={(e) => setEditingProjectName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleRenameProject(proj.id, editingProjectName);
                            }}
                            className="flex-1 text-xs border border-blue-400 rounded px-2 py-1 outline-none font-bold text-slate-800"
                            autoFocus
                          />
                          <button
                            onClick={() => handleRenameProject(proj.id, editingProjectName)}
                            className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                            title={t("common.save")}
                          >
                            <Check size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center space-x-2 flex-1 min-w-0">
                          <h4 className="font-bold text-sm text-slate-800 truncate">{proj.name}</h4>
                          {isActive && (
                            <span className="bg-blue-100 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">
                              Actif
                            </span>
                          )}
                          <button
                            onClick={() => {
                              setEditingProjectId(proj.id);
                              setEditingProjectName(proj.name);
                            }}
                            className="text-slate-400 hover:text-slate-600 p-1 rounded shrink-0"
                            title={t("common.renameProject")}
                          >
                            <Edit2 size={13} />
                          </button>
                        </div>
                      )}

                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          onClick={() => handleDuplicateProject(proj.id)}
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                          title={t("common.duplicateProject")}
                        >
                          <Copy size={14} />
                        </button>
                        <button
                          onClick={() => handleDeleteProject(proj.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          title={t("common.deleteProject")}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center space-x-4 text-xs text-slate-500 mb-2.5">
                      <div className="flex items-center space-x-1">
                        <Clock size={12} />
                        <span>{formatDate(proj.updatedAt)}</span>
                      </div>
                      <div className="flex items-center space-x-1">
                        <MessageSquare size={12} />
                        <span>{proj.messages.length} message(s)</span>
                      </div>
                    </div>

                    {lastMsg && (
                      <div className="bg-slate-50 border border-slate-100 rounded p-2 text-xs text-slate-600 mb-3 line-clamp-2">
                        <span className="font-semibold text-slate-700">{lastMsg.role === "user" ? "Vous : " : "Simplify : "}</span>
                        {lastMsg.text}
                      </div>
                    )}

                    <button
                      onClick={() => handleResumeProject(proj.id)}
                      className={`w-full py-2 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition-all ${
                        isActive
                          ? "bg-blue-600 text-white shadow hover:bg-blue-700"
                          : "bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-200"
                      }`}
                    >
                      <ArrowRight size={14} />
                      <span>{isActive ? "Continuer ce projet (En cours)" : "Reprendre ce projet"}</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : activeTab === "chat" ? (
        <>
          {/* Active Project Banner */}
          {activeProject && (
            <div className="bg-slate-100 border-b border-slate-200 px-3 py-1.5 flex items-center justify-between text-xs">
              <div className="flex items-center space-x-2 text-slate-700 font-medium truncate">
                <Brain size={13} className="text-blue-600 shrink-0" />
                <span className="truncate">Projet: <strong className="text-slate-900">{activeProject.name}</strong></span>
                <span className="bg-emerald-100 text-emerald-700 text-[9px] px-1.5 py-0.2 rounded font-bold uppercase shrink-0">Mémoire active</span>
              </div>
              <button 
                onClick={() => setActiveTab("projects")} 
                className="text-blue-600 hover:text-blue-800 text-[11px] font-bold shrink-0 ml-2"
              >
                Changer projet ({projects.length})
              </button>
            </div>
          )}

          {/* Chat History */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-lg p-3 ${msg.role === "user" ? "bg-blue-600 text-white" : "bg-white border border-slate-200 text-slate-800"}`}>
                  <div className="flex items-center space-x-2 mb-1 opacity-80 text-xs">
                    {msg.role === "user" ? <User size={12} /> : <Bot size={12} />}
                    <span>{msg.role === "user" ? "Vous" : "Simplify"}</span>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{msg.text}</p>
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-200 rounded-lg p-3 flex items-center space-x-2 text-slate-500">
                  <Loader2 size={16} className="animate-spin" />
                  <span className="text-sm">Simplify réfléchit...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="p-3 bg-white border-t border-slate-200">
            <form onSubmit={handleSendMessage} className="flex items-end space-x-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={t("common.askQuestionPlaceholder")}
                className="flex-1 max-h-32 min-h-[40px] text-sm p-2 border border-slate-300 rounded-md focus:ring-1 focus:ring-blue-500 outline-none resize-y"
              />
              
              <button type="submit" disabled={!input.trim() || isLoading} className="p-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
              >
                <Send size={18} />
              </button>
            </form>
          </div>
        </>
      ) : (
        <div className="flex-1 flex flex-col p-4 overflow-y-auto bg-slate-50">
          <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 mb-4 text-sm text-blue-800 flex items-start space-x-3">
            <Sparkles size={20} className="text-blue-500 shrink-0 mt-0.5" />
            <p>
              <strong>Rédacteur de documents IA.</strong><br/>
              Décrivez en détail le document que vous souhaitez générer (ex: "Rédige un bail commercial pour un local de 50m2 à Paris avec dépôt de garantie de 2 mois"). L'IA générera le document complet et remplacera le contenu actuel de l'éditeur.
            </p>
          </div>

          <div className="flex-1 flex flex-col">
            
            <div className="flex gap-3 mb-4">
              <div className="flex-1">
                <label className="text-xs font-bold text-slate-700 mb-2 uppercase block">Nom du document</label>
                <input 
                  type="text"
                  value={documentTitle}
                  onChange={(e) => setDocumentTitle(e.target.value)}
                  placeholder={t("common.documentTitlePlaceholder")}
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm text-slate-700 bg-white pointer-events-auto cursor-text relative z-50"
                />
              </div>
              <div className="w-[120px]">
                <label className="text-xs font-bold text-slate-700 mb-2 uppercase block whitespace-nowrap overflow-hidden text-ellipsis" title={t("common.maxCharsPerPage")}>Max Car./Page</label>
                <input 
                  type="number"
                  value={charsPerPageInput}
                  onChange={(e) => setCharsPerPageInput(e.target.value)}
                  placeholder="2500"
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm text-slate-700 bg-white pointer-events-auto cursor-text relative z-50"
                />
              </div>
            </div>

            <label className="text-xs font-bold text-slate-700 mb-2 uppercase">Votre description</label>
            <div className="relative flex-1 min-h-[150px]">
              <textarea
                value={generateInput}
                onChange={(e) => setGenerateInput(e.target.value)}
                placeholder={t("common.aiWritePromptPlaceholder")}
                className="w-full h-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none text-sm text-slate-700 bg-white pointer-events-auto cursor-text relative z-50"
              />
            </div>
          </div>

          {/* Style Toggle */}
          <div className="mt-2 flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="flex flex-col">
              <span className="text-sm font-bold text-slate-700">Adopter le style actuel</span>
              <span className="text-xs text-slate-500">Insérer sans le formatage d'origine</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input 
                type="checkbox" 
                className="sr-only peer" 
                checked={adoptDocumentStyle}
                onChange={(e) => setAdoptDocumentStyle(e.target.checked)}
              />
              <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
            </label>
          </div>
          <div className="mt-4 flex flex-col space-y-2">
            <button
              onClick={() => handleGenerateDocument("create")}
              disabled={isGenerating || isRecording || !generateInput.trim()}
              className={`w-full py-2.5 rounded-lg font-bold text-sm flex items-center justify-center space-x-2 transition-all duration-200 ${
                clickedAction === "create" ? "rotate-animation" : ""
              } ${
                generatingMode !== null 
                  ? generatingMode === "create"
                    ? "bg-emerald-100 text-emerald-600 cursor-not-allowed border border-emerald-200"
                    : "bg-slate-100 text-slate-400 cursor-not-allowed"
                  : !generateInput.trim()
                    ? "bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-200"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-md active:scale-[0.98] cursor-pointer"
              }`}
            >
              {generatingMode === "create" ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{t("common.generating")}</span>
                </>
              ) : generationSuccess ? (
                <>
                  <CheckCircle size={16} />
                  <span>{t("common.newDocumentCreated")}</span>
                </>
              ) : (
                <>
                  <FileText size={16} />
                  <span>{t("common.newDocumentNameSave")}</span>
                </>
              )}
            </button>
            
            <button
              onClick={() => handleGenerateDocument("insert")}
              disabled={isGenerating || isRecording || !generateInput.trim()}
              className={`w-full py-2.5 rounded-lg font-bold text-sm flex items-center justify-center space-x-2 transition-all duration-200 ${
                clickedAction === "insert" ? "rotate-animation" : ""
              } ${
                generatingMode !== null 
                  ? generatingMode === "insert"
                    ? "bg-emerald-100 text-emerald-600 cursor-not-allowed border border-emerald-200"
                    : "bg-slate-100 text-slate-400 cursor-not-allowed"
                  : !generateInput.trim()
                    ? "bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-200"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-md active:scale-[0.98] cursor-pointer"
              }`}
            >
              {generatingMode === "insert" ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{t("common.generating")}</span>
                </>
              ) : generationSuccess ? (
                <>
                  <CheckCircle size={16} />
                  <span>{t("common.added")}</span>
                </>
              ) : (
                <>
                  <FileText size={16} />
                  <span>{t("common.appendToCurrentDocument")}</span>
                </>
              )}
            </button>
            
            <button
              onClick={() => handleGenerateDocument("replace")}
              disabled={isGenerating || isRecording || !generateInput.trim()}
              className={`w-full py-2.5 rounded-lg font-bold text-sm flex items-center justify-center space-x-2 transition-all duration-200 ${
                clickedAction === "replace" ? "rotate-animation" : ""
              } ${
                generatingMode !== null 
                  ? generatingMode === "replace"
                    ? "bg-emerald-100 text-emerald-600 cursor-not-allowed border border-emerald-200"
                    : "bg-slate-100 text-slate-400 cursor-not-allowed"
                  : !generateInput.trim()
                    ? "bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-200"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-md active:scale-[0.98] cursor-pointer"
              }`}
            >
              {generatingMode === "replace" ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{t("common.generating")}</span>
                </>
              ) : generationSuccess ? (
                <>
                  <CheckCircle size={16} />
                  <span>{t("common.replaced")}</span>
                </>
              ) : (
                <>
                  <AlertCircle size={16} />
                  <span>{t("common.overwriteDocumentNew")}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
