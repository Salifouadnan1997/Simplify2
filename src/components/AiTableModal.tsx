import React, { useState } from "react";
import { X, Sparkles, Upload, Loader2, FileText, AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { authService } from "../lib/authService";

interface AiTableModalProps {
  onClose: () => void;
  onSuccess: (tableData: any) => void;
}

function normalizeExtractedTableData(payload: any): {
  headers: string[];
  rows: string[][];
  styles: { themeColor: string; headerBg: string; textColor: string; borderColor: string };
} {
  const defaultStyles = {
    themeColor: "#4f46e5",
    headerBg: "#f1f5f9",
    textColor: "#1e293b",
    borderColor: "#e2e8f0",
  };

  // Already structured { headers, rows }
  if (payload?.table && Array.isArray(payload.table.headers) && Array.isArray(payload.table.rows)) {
    return {
      headers: payload.table.headers.map((h: any) => String(h ?? "")),
      rows: payload.table.rows.map((r: any) =>
        Array.isArray(r) ? r.map((c: any) => String(c ?? "")) : [String(r ?? "")]
      ),
      styles: payload.table.styles || defaultStyles,
    };
  }

  const rawList = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];

  if (rawList.length > 0 && typeof rawList[0] === "object" && !Array.isArray(rawList[0])) {
    const headerSet = new Set<string>();
    for (const item of rawList) {
      if (item && typeof item === "object") {
        Object.keys(item).forEach((k) => headerSet.add(String(k)));
      }
    }
    const headers = Array.from(headerSet);
    if (headers.length > 0) {
      const rows = rawList.map((item: any) =>
        headers.map((h) => {
          const v = item?.[h];
          if (v === null || v === undefined) return "";
          return typeof v === "object" ? JSON.stringify(v) : String(v);
        })
      );
      return { headers, rows, styles: defaultStyles };
    }
  }

  if (rawList.length > 0 && Array.isArray(rawList[0])) {
    const headers = rawList[0].map((c: any) => String(c ?? ""));
    const rows = rawList.slice(1).map((r: any[]) => r.map((c: any) => String(c ?? "")));
    return { headers, rows, styles: defaultStyles };
  }

  throw new Error("Aucun tableau structuré n'a pu être extrait de ce contenu.");
}

export default function AiTableModal({ onClose, onSuccess }: AiTableModalProps) {
  const { t } = useTranslation();
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const handleGenerate = async () => {
    if (!inputText.trim()) return;
    setIsLoading(true);
    setError(null);
    try {
      const token = await authService.getFreshToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const response = await fetch("/api/gemini/extract-table", {
        method: "POST",
        headers,
        body: JSON.stringify({ text: inputText })
      });

      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        throw new Error("Connexion requise : veuillez vous connecter pour générer un tableau par IA.");
      }
      if (response.status === 402) {
        throw new Error("Crédits API insuffisants pour générer ce tableau.");
      }
      if (response.status === 429) {
        throw new Error(data.error || "Quota mensuel atteint pour votre abonnement.");
      }
      if (!response.ok || data.error) {
        throw new Error(data.error || t('aiTableModal.errFailed'));
      }

      const normalizedTable = normalizeExtractedTableData(data);
      onSuccess(normalizedTable);
      onClose();
    } catch (err: any) {
      setError(err.message || t('aiTableModal.errGeneric'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === "string") {
        setInputText(text);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-indigo-50/50">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">{t('aiTableModal.title')}</h2>
              <p className="text-xs text-slate-500">{t('aiTableModal.subtitle')}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="p-6 flex-1 overflow-y-auto space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-700">{t('aiTableModal.dataLabel')}</label>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={t('aiTableModal.dataPlaceholder')}
              className="w-full h-48 p-4 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all resize-none"
            />
          </div>
          
          <div className="flex items-center space-x-3">
            <label className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-all">
              <Upload className="w-4 h-4 text-slate-500" />
              <span className="text-sm font-medium text-slate-600">{t('aiTableModal.importFileBtn')}</span>
              <input type="file" accept=".csv,.txt" className="hidden" onChange={handleFileUpload} />
            </label>
            <div className="text-xs text-slate-400">{t('aiTableModal.importFileHint')}</div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-100 rounded-lg flex items-start space-x-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <p className="text-xs font-medium text-red-600">{error}</p>
            </div>
          )}
        </div>
        
        <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end space-x-3">
          <button
            onClick={onClose}
            className="px-5 py-2.5 text-sm font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors"
          >
            {t('aiTableModal.cancel')}
          </button>
          <button
            onClick={handleGenerate}
            disabled={!inputText.trim() || isLoading}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2 shadow-sm shadow-indigo-600/20"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('aiTableModal.analyzing')}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>{t('aiTableModal.generateBtn')}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
