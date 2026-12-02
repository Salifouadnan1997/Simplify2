import React, { useState, useRef, useEffect } from 'react';
import { X, Send, ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Markdown from 'react-markdown';
import SimplifyLogo from './SimplifyLogo';
import {
  SIMPLIFY_TOOLS_KNOWLEDGE,
  SimplifyToolKnowledge,
  ChatbotConversationMemory,
  generateLocalSimplifyReply,
  formatToolFullPresentation,
} from '../lib/simplifyChatbotKnowledge';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  toolId?: string;
  showToolDirectory?: boolean;
}

const MEMORY_STORAGE_KEY = 'simplify_chatbot_memory_v3';
const CONTEXT_STORAGE_KEY = 'simplify_chatbot_context_v3';

const DEFAULT_CONTEXT_MEMORY: ChatbotConversationMemory = {
  lastSelectedToolId: null,
  lastCategoryFilter: null,
  visitedToolIds: [],
  turnCount: 0,
  lastIntent: 'greeting',
};

export default function ChatbotWidget() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  const [contextMemory, setContextMemory] = useState<ChatbotConversationMemory>(() => {
    try {
      const saved = localStorage.getItem(CONTEXT_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_CONTEXT_MEMORY, ...JSON.parse(saved) };
      }
    } catch (_e) {}
    return DEFAULT_CONTEXT_MEMORY;
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.filter(
            (m: ChatMessage) =>
              m &&
              typeof m.text === 'string' &&
              !m.text.startsWith('Désolé, une erreur est survenue') &&
              !m.text.includes('GEMINI_API_KEY')
          );
          if (cleaned.length > 0) return cleaned;
        }
      } catch (_e) {}
    }
    return [
      {
        role: 'model',
        text: t('shell.chatbotWelcome'),
        showToolDirectory: false,
      },
    ];
  });

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const isUserScrollingRef = useRef(false);
  const resumeTimeoutRef = useRef<number | null>(null);

  // Duplicated tool list for seamless infinite auto-rotation + manual scroll
  const rotatingTools = [...SIMPLIFY_TOOLS_KNOWLEDGE, ...SIMPLIFY_TOOLS_KNOWLEDGE];

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  useEffect(() => {
    try {
      localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(messages));
    } catch (_e) {}
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem(CONTEXT_STORAGE_KEY, JSON.stringify(contextMemory));
    } catch (_e) {}
  }, [contextMemory]);

  // Automatic smooth rotation with manual scroll support
  useEffect(() => {
    if (!isOpen) return;
    const container = carouselRef.current;
    if (!container) return;

    let animationFrameId: number;
    let lastTimestamp = performance.now();
    const speedPxPerSecond = 32;

    const step = (now: number) => {
      const dt = (now - lastTimestamp) / 1000;
      lastTimestamp = now;

      if (!isUserScrollingRef.current && container) {
        const halfWidth = container.scrollWidth / 2;
        if (halfWidth > 0) {
          container.scrollLeft += speedPxPerSecond * dt;
          if (container.scrollLeft >= halfWidth) {
            container.scrollLeft -= halfWidth;
          }
        }
      }
      animationFrameId = requestAnimationFrame(step);
    };

    animationFrameId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(animationFrameId);
      if (resumeTimeoutRef.current) {
        window.clearTimeout(resumeTimeoutRef.current);
      }
    };
  }, [isOpen]);

  const pauseAutoScrollTemporarily = () => {
    isUserScrollingRef.current = true;
    if (resumeTimeoutRef.current) {
      window.clearTimeout(resumeTimeoutRef.current);
    }
    resumeTimeoutRef.current = window.setTimeout(() => {
      isUserScrollingRef.current = false;
    }, 2200);
  };

  const handleSelectToolDirectly = (tool: SimplifyToolKnowledge) => {
    const userMsg: ChatMessage = {
      role: 'user',
      text: `${tool.emoji} ${tool.name} : quel est son rôle et quelles sont ses fonctionnalités ?`,
    };

    const nextVisited = contextMemory.visitedToolIds.includes(tool.id)
      ? contextMemory.visitedToolIds
      : [...contextMemory.visitedToolIds, tool.id];

    const updatedMem: ChatbotConversationMemory = {
      ...contextMemory,
      lastSelectedToolId: tool.id,
      visitedToolIds: nextVisited,
      turnCount: contextMemory.turnCount + 1,
      lastIntent: 'tool_detail',
    };

    setContextMemory(updatedMem);
    setMessages((prev) => [
      ...prev,
      userMsg,
      {
        role: 'model',
        text: formatToolFullPresentation(tool),
        toolId: tool.id,
        showToolDirectory: false,
      },
    ]);
  };

  const handleSend = (text: string) => {
    if (!text.trim()) return;

    const cleanText = text.trim();
    const userMsg: ChatMessage = { role: 'user', text: cleanText };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    setTimeout(() => {
      const result = generateLocalSimplifyReply(cleanText, contextMemory);
      setContextMemory(result.updatedMemory);
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: result.text,
          toolId: result.matchedTool?.id,
          showToolDirectory: result.showToolDirectory,
        },
      ]);
      setIsLoading(false);
    }, 150);
  };

  const handleSuggestionClick = (text: string) => {
    handleSend(text);
  };

  const handleBack = () => {
    if (messages.length > 2) {
      setMessages((prev) => {
        const newMessages = [...prev];
        if (newMessages[newMessages.length - 1].role === 'model') {
          newMessages.pop();
        }
        if (newMessages[newMessages.length - 1].role === 'user') {
          newMessages.pop();
        }
        return newMessages;
      });
    } else {
      setMessages([
        {
          role: 'model',
          text: t('shell.chatbotWelcome'),
          showToolDirectory: false,
        },
      ]);
    }
  };

  return (
    <>
      {/* Floating Action Button */}
      <div className="fixed bottom-14 sm:bottom-16 right-4 sm:right-6 z-50 flex flex-col items-end gap-2 group">
        {!isOpen && (
          <>
            <div className="bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none mb-1 mr-1 hidden sm:block">
              {t('shell.chatbotTooltip')}
            </div>
            <button
              onClick={() => setIsOpen(true)}
              className="bg-white border border-slate-200 hover:bg-slate-50 p-2.5 rounded-full shadow-2xl hover:shadow-xl transition-all duration-300 flex items-center justify-center relative hover:scale-110 active:scale-95 cursor-pointer"
              aria-label={t('shell.chatbotOpenAria')}
            >
              <span className="absolute inset-0 rounded-full bg-blue-500/20 animate-ping opacity-75"></span>
              <SimplifyLogo size={36} className="relative z-10" />
            </button>
          </>
        )}
      </div>

      {/* Fullscreen Chat Window */}
      {isOpen && (
        <div className="fixed inset-0 z-[100] w-screen h-[100dvh] bg-white flex flex-col overflow-hidden animate-in fade-in duration-200">
          {/* Header — Always visible at top */}
          <div className="sticky top-0 z-20 bg-gradient-to-r from-blue-600 to-sky-500 px-4 sm:px-6 py-3.5 flex items-center justify-between text-white shrink-0 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <div className="bg-white p-1.5 rounded-full flex items-center justify-center w-9 h-9 shadow-sm shrink-0">
                <SimplifyLogo size={22} />
              </div>
              <h3 className="font-bold text-base sm:text-lg text-white">Assistant Simplify</h3>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {messages.length > 1 && (
                <button
                  onClick={handleBack}
                  title={t('shell.chatbotBackTitle')}
                  className="text-white/90 hover:text-white hover:bg-white/15 p-2 rounded-full transition-colors cursor-pointer"
                >
                  <ArrowLeft size={18} />
                </button>
              )}
              <button
                onClick={() => setIsOpen(false)}
                title={t('common.close')}
                className="text-white/90 hover:text-white hover:bg-white/15 p-2 rounded-full transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-slate-50">
            <div className="max-w-4xl mx-auto w-full space-y-4">
              {messages.map((msg, idx) => (
                <div key={idx} className="space-y-2">
                  <div className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.role === 'model' && (
                      <div className="w-8 h-8 rounded-full bg-white shadow-sm border border-slate-100 flex items-center justify-center shrink-0 mt-1">
                        <SimplifyLogo size={18} />
                      </div>
                    )}
                    <div
                      className={`px-4 py-3 rounded-2xl max-w-[88%] sm:max-w-[78%] text-xs sm:text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-blue-600 text-white rounded-tr-sm'
                          : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm shadow-sm'
                      }`}
                    >
                      <div className="markdown-body [&>h3]:font-extrabold [&>h3]:text-slate-900 [&>h3]:text-sm sm:[&>h3]:text-base [&>h3]:mb-2 [&>h4]:font-bold [&>h4]:text-slate-800 [&>h4]:text-xs sm:[&>h4]:text-sm [&>h4]:mt-3 [&>h4]:mb-1 [&>p]:mb-2 last:[&>p]:mb-0 [&>ul]:list-disc [&>ul]:pl-4 [&>ul]:mb-2 [&>ol]:list-decimal [&>ol]:pl-4 [&>ol]:mb-2 [&>ul>li]:mb-1 [&>ol>li]:mb-1 [&>strong]:font-bold">
                        <Markdown>{msg.text}</Markdown>
                      </div>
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
          </div>

          {/* Initial Suggestions (only when conversation starts, without tool-listing questions) */}
          {!isLoading && messages.length === 1 && (
            <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-t border-slate-200/70 shrink-0">
              <div className="max-w-4xl mx-auto w-full grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSend('Quelles sont les fonctionnalités de Simplify ?')}
                  className="text-left text-xs font-semibold bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50 text-slate-800 p-2.5 rounded-xl transition-colors shadow-2xs cursor-pointer"
                >
                  ✨ Quelles sont les fonctionnalités de Simplify ?
                </button>
                <button
                  type="button"
                  onClick={() => handleSuggestionClick(t('shell.chatbotSuggestionContact'))}
                  className="text-left text-xs bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-slate-600 p-2.5 rounded-xl transition-colors shadow-2xs cursor-pointer"
                >
                  📞 {t('shell.chatbotSuggestionContact')}
                </button>
              </div>
            </div>
          )}

          {/* Aligned Auto-Rotating & Manually Scrollable Tools Strip */}
          <div className="bg-slate-50/90 border-t border-slate-200/80 py-2 shrink-0">
            <div
              ref={carouselRef}
              onTouchStart={pauseAutoScrollTemporarily}
              onTouchMove={pauseAutoScrollTemporarily}
              onMouseDown={pauseAutoScrollTemporarily}
              onWheel={pauseAutoScrollTemporarily}
              onMouseEnter={() => {
                isUserScrollingRef.current = true;
              }}
              onMouseLeave={() => {
                isUserScrollingRef.current = false;
              }}
              className="flex items-center gap-2.5 overflow-x-auto px-4 sm:px-6 scrollbar-none select-none"
            >
              {rotatingTools.map((tool, index) => {
                const isCurrent = contextMemory.lastSelectedToolId === tool.id;
                return (
                  <button
                    key={`${tool.id}-${index}`}
                    type="button"
                    onClick={() => handleSelectToolDirectly(tool)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                      isCurrent
                        ? 'bg-blue-600 border-blue-600 text-white font-bold shadow-xs'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400 hover:bg-blue-50/60 shadow-2xs'
                    }`}
                  >
                    <span className="text-base leading-none shrink-0">{tool.emoji}</span>
                    <span className="font-semibold">{tool.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Input Area */}
          <div className="p-3 sm:px-6 bg-white border-t border-slate-200 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend(input);
              }}
              className="max-w-4xl mx-auto w-full flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t('shell.chatbotInputPlaceholder')}
                className="flex-1 text-sm px-4 py-2.5 bg-slate-100 border-none rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="p-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-full transition-colors flex items-center justify-center shrink-0 cursor-pointer"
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
