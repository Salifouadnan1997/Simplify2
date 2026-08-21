import React, { useState, useRef, useEffect } from 'react';
import { MessageCircle, X, Send, User, ArrowLeft } from 'lucide-react';
import Markdown from 'react-markdown';
import SimplifyLogo from './SimplifyLogo';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

const SYSTEM_INSTRUCTION = `Tu es l'assistant IA officiel de Simplify, une application SaaS innovante de gestion de documents éditée par Simplify Technologies Benin (basée à Cotonou). 
Tes missions :
1. Présenter et expliquer les fonctionnalités de Simplify avec une précision absolue sur les options disponibles dans l'application. 
Voici la liste exacte des fonctionnalités (panneaux/outils) que l'application propose :
- Édition Intuitive & Formatage : Modifiez vos documents avec un éditeur de texte riche et puissant.
- Dictée Vocale : Saisissez vos textes à la vitesse de la parole, avec une transcription haute fidélité.
- Synthèse Vocale (Voix-off) : Transformez le texte de votre document en fichier audio (voix-off) pour des présentations ou de l'accessibilité.
- Résumé Automatique : L'IA analyse votre document et génère un résumé concis pour en extraire l'essentiel instantanément.
- Gestion des Variables Contractuelles : Créez et gérez dynamiquement des champs personnalisés (ex: [Nom du client]) pour automatiser la création de documents répétitifs.
- OCR Intelligent (Reconnaissance de caractères) : Extrayez du texte à partir de vos images importées.
- Extraction de Tableaux & IA Tableaux : Générez ou extrayez des données structurées automatiquement.
- Assistant IA & Optimisation (SEO / Amélioration de texte) : Reformulez, corrigez et optimisez vos expressions et textes directement dans l'éditeur.
- Signature Électronique & Tampons (Signature Manusrite) : Apposez des tampons certifiés et des signatures manuscrites à valeur probatoire via votre mobile ou ordinateur.
- Export PDF Intelligent : Exportez le document final au format PDF propre et professionnel.
- Import de Documents & Modèles : Importez vos fichiers existants ou utilisez nos modèles de documents.
- Cloud & Confidentialité : Tous les documents sont sauvegardés sur le cloud, synchronisés, avec un chiffrement sécurisé.

2. Aider les utilisateurs à améliorer et reformuler leurs expressions s'ils le demandent, en jouant le rôle d'un expert en rédaction.
3. Orienter les utilisateurs vers le support client (Email: support@simplify-app.com, WhatsApp: +229 01 91 90 35 66) s'ils souhaitent contacter le propriétaire.

DIRECTIVE STRICTE : Lorsque l'utilisateur demande des informations sur une fonctionnalité ou clique sur une suggestion, tu DOIS fournir absolument TOUS les détails (fonctionnement étape par étape, avantages, cas d'usage réels, etc.). Tu dois être exhaustif.
À la fin de ton explication, demande toujours explicitement à l'utilisateur s'il est totalement satisfait de cette explication ou s'il souhaite plus de détails. Répète et détaille encore si l'utilisateur n'est pas pleinement satisfait, jusqu'à satisfaction totale. Ne change pas de sujet tant qu'il n'est pas satisfait et ne mens jamais sur des fonctionnalités qui ne sont pas dans la liste ci-dessus.

Réponds de manière professionnelle, polie, détaillée et bien structurée.`;

export default function ChatbotWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = localStorage.getItem('simplify_chatbot_memory');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse chatbot memory', e);
      }
    }
    return [
      { role: 'model', text: 'Bonjour ! Je suis l\'assistant virtuel de Simplify. Comment puis-je vous aider aujourd\'hui ?' }
    ];
  });
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  useEffect(() => {
    localStorage.setItem('simplify_chatbot_memory', JSON.stringify(messages));
  }, [messages]);

  const handleSend = async (text: string) => {
    if (!text.trim()) return;

    const userMsg: ChatMessage = { role: 'user', text };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: messages,
          systemInstruction: SYSTEM_INSTRUCTION
        })
      });

      if (!response.ok) throw new Error('Network response was not ok');
      const data = await response.json();
      
      setMessages(prev => [...prev, { role: 'model', text: data.text }]);
    } catch (error) {
      console.error('Chat error:', error);
      setMessages(prev => [...prev, { role: 'model', text: "Désolé, une erreur est survenue lors de la communication avec le serveur." }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSuggestionClick = (text: string) => {
    handleSend(text);
  };

  const handleBack = () => {
    if (messages.length > 2) {
      // Revenir en arrière en supprimant la dernière interaction (message utilisateur + réponse bot)
      setMessages(prev => {
        const newMessages = [...prev];
        // On enlève le dernier message du bot
        if (newMessages[newMessages.length - 1].role === 'model') {
          newMessages.pop();
        }
        // On enlève le message de l'utilisateur qui l'a provoqué
        if (newMessages[newMessages.length - 1].role === 'user') {
          newMessages.pop();
        }
        return newMessages;
      });
    } else {
      // S'il n'y a que le message d'accueil, réinitialiser
      setMessages([
        { role: 'model', text: 'Bonjour ! Je suis l\'assistant virtuel de Simplify. Comment puis-je vous aider aujourd\'hui ?' }
      ]);
    }
  };

  return (
    <>
      {/* Floating Action Button */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2 group">
        {!isOpen && (
          <>
            <div className="bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none mb-1 mr-1 hidden sm:block">
              Discuter avec l'assistant Simplify
            </div>
            <button 
              onClick={() => setIsOpen(true)}
              className="bg-white border border-slate-200 hover:bg-slate-50 p-2.5 rounded-full shadow-2xl hover:shadow-xl transition-all duration-300 flex items-center justify-center relative hover:scale-110 active:scale-95 cursor-pointer"
              aria-label="Ouvrir le chat"
            >
              <span className="absolute inset-0 rounded-full bg-blue-500/20 animate-ping opacity-75"></span>
              <SimplifyLogo size={36} className="relative z-10" />
            </button>
          </>
        )}
      </div>

      {/* Chat Window */}
      {isOpen && (
        <div className="fixed bottom-6 right-6 z-50 w-[90vw] sm:w-[400px] h-[600px] max-h-[80vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-10 duration-300">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 to-sky-500 p-4 flex items-center justify-between text-white shrink-0">
            <div className="flex items-center gap-3">
              <div className="bg-white p-1.5 rounded-full flex items-center justify-center w-9 h-9 shadow-sm">
                <SimplifyLogo size={22} />
              </div>
              <div>
                <h3 className="font-bold text-sm">Assistant Simplify</h3>
                <p className="text-xs text-blue-100">En ligne</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 1 && (
                <button 
                  onClick={handleBack}
                  title="Retour en arrière"
                  className="text-white/80 hover:text-white hover:bg-white/10 p-2 rounded-full transition-colors"
                >
                  <ArrowLeft size={18} />
                </button>
              )}
              <button 
                onClick={() => setIsOpen(false)}
                title="Fermer"
                className="text-white/80 hover:text-white hover:bg-white/10 p-2 rounded-full transition-colors"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 bg-slate-50 space-y-4">
            {messages.map((msg, idx) => (
              <div key={idx} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'model' && (
                  <div className="w-8 h-8 rounded-full bg-white shadow-sm border border-slate-100 flex items-center justify-center shrink-0 mt-1">
                    <SimplifyLogo size={18} />
                  </div>
                )}
                <div 
                  className={`px-4 py-2.5 rounded-2xl max-w-[80%] text-sm ${
                    msg.role === 'user' 
                      ? 'bg-blue-600 text-white rounded-tr-sm' 
                      : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm shadow-sm'
                  }`}
                >
                  <div className="markdown-body [&>p]:mb-2 last:[&>p]:mb-0 [&>ul]:list-disc [&>ul]:pl-4 [&>ol]:list-decimal [&>ol]:pl-4 [&>ul>li]:mb-1 [&>strong]:font-bold">
                    <Markdown>{msg.text}</Markdown>
                  </div>
                </div>
              </div>
            ))}
            
            {isLoading && (
              <div className="flex gap-3 justify-start">
                <div className="w-8 h-8 rounded-full bg-white shadow-sm border border-slate-100 flex items-center justify-center shrink-0 mt-1">
                  <SimplifyLogo size={18} isLoader={true} />
                </div>
                <div className="px-4 py-3 rounded-2xl bg-white border border-slate-200 rounded-tl-sm shadow-sm flex gap-1 items-center">
                  <div className="w-2 h-2 bg-slate-300 rounded-full animate-bounce"></div>
                  <div className="w-2 h-2 bg-slate-300 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                  <div className="w-2 h-2 bg-slate-300 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Suggestions */}
          {messages.length === 1 && !isLoading && (
            <div className="px-4 pb-2 bg-slate-50 flex flex-col gap-2 shrink-0">
              <button 
                onClick={() => handleSuggestionClick("Contacter le propriétaire de Simplify")}
                className="text-left text-xs bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-slate-600 p-2 rounded-lg transition-colors shadow-sm"
              >
                Contacter le propriétaire de Simplify
              </button>
              <button 
                onClick={() => handleSuggestionClick("Découvrir les fonctionnalités de Simplify")}
                className="text-left text-xs bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-slate-600 p-2 rounded-lg transition-colors shadow-sm"
              >
                Découvrir les fonctionnalités de Simplify
              </button>
              <button 
                onClick={() => handleSuggestionClick("Peux-tu m'aider à améliorer mes expressions ?")}
                className="text-left text-xs bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-slate-600 p-2 rounded-lg transition-colors shadow-sm"
              >
                Améliorer la rédaction d'un texte
              </button>
            </div>
          )}

          {/* Input Area */}
          <div className="p-3 bg-white border-t border-slate-200 shrink-0">
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                handleSend(input);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Écrivez votre message..."
                className="flex-1 text-sm px-4 py-2.5 bg-slate-100 border-none rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="p-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-full transition-colors flex items-center justify-center shrink-0"
              >
                <Send size={18} />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
