import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { jsPDF } from 'jspdf';
import { generateLocalQrCodeSvg, playQuizAnswerSound } from '../utils/learningEngine';
import { sanitizeSvgMarkup } from '../lib/sanitizeHtml';

interface PublicQuizQuestion {
  id: string;
  position: number;
  questionType: 'mcq' | 'mcq_multiple' | 'true_false' | 'short_answer';
  prompt: string;
  hint?: string;
  sourceReference?: string;
  explanation?: string;
  correctAnswerText?: string;
  options: Array<{
    id: string;
    position: number;
    optionText: string;
    isCorrect?: boolean;
  }>;
}

interface LeaderboardEntry {
  participantName: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  durationSeconds: number;
  completedAt: string;
}

interface PublicQuizData {
  id: string;
  slug: string;
  title: string;
  description: string;
  difficulty: 'easy' | 'medium' | 'hard';
  answerMode?: 'evaluation' | 'demonstration';
  timeLimitMinutes: number | null;
  shuffleQuestions: boolean;
  showExplanations: boolean;
  showLeaderboard: boolean;
  versionNumber: number;
  questionCount: number;
  participationsCount: number;
  questions: PublicQuizQuestion[];
  leaderboard: LeaderboardEntry[];
}

interface SubmissionResult {
  sessionId: string;
  score: number;
  totalQuestions: number;
  correctCount?: number;
  wrongCount?: number;
  skippedCount?: number;
  percentage: number;
  durationSeconds: number;
  isDemo?: boolean;
  appreciation: string;
  corrections: Array<{
    questionId: string;
    prompt: string;
    questionType: 'mcq' | 'mcq_multiple' | 'true_false' | 'short_answer';
    isCorrect: boolean;
    isSkipped?: boolean;
    userAnswerText: string;
    correctAnswerText: string;
    explanation: string;
    sourceReference: string;
  }>;
  leaderboard: LeaderboardEntry[];
}

interface PublicQuizViewProps {
  slug: string;
  onCreateOwnQuiz: (quizId?: string, sessionId?: string) => void;
}

export const PublicQuizView: React.FC<PublicQuizViewProps> = ({ slug, onCreateOwnQuiz }) => {
  const { t, i18n } = useTranslation();
  const [quiz, setQuiz] = useState<PublicQuizData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [step, setStep] = useState<'welcome' | 'playing' | 'result' | 'review'>('welcome');
  const [participantName, setParticipantName] = useState<string>('');
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<
    Record<
      string,
      { selectedOptionId?: string; selectedOptionIds?: string[]; submittedText?: string }
    >
  >({});
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [startedAtMs, setStartedAtMs] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isRetryAttempt, setIsRetryAttempt] = useState<boolean>(false);
  const [submissionResult, setSubmissionResult] = useState<SubmissionResult | null>(null);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'incorrect' | 'correct'>('all');
  const [copiedShare, setCopiedShare] = useState<boolean>(false);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [userAnswerModeOverride, setUserAnswerModeOverride] = useState<'interactive' | 'auto' | null>(null);
  const [checkedFeedbackMap, setCheckedFeedbackMap] = useState<
    Record<
      string,
      {
        isCorrect: boolean;
        correctOptionIds: string[];
        correctAnswerText: string;
        explanation: string;
      }
    >
  >({});

  useEffect(() => {
    const fetchQuiz = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/public/quiz/${encodeURIComponent(slug)}`);
        const data = await res.json();
        if (!res.ok || !data.success || !data.quiz) {
          setError(data.error || t('publicQuiz.notFoundError'));
        } else {
          setQuiz(data.quiz);
        }
      } catch (_e) {
        setError(t('publicQuiz.loadNetworkError'));
      } finally {
        setLoading(false);
      }
    };
    fetchQuiz();
  }, [slug]);

  // Countdown timer when quiz has a time limit
  useEffect(() => {
    if (step !== 'playing' || remainingSeconds === null) return;
    if (remainingSeconds <= 0) {
      handleSubmitQuiz();
      return;
    }
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, remainingSeconds]);

  const handleStartQuiz = (asRetry = false) => {
    if (!quiz) return;
    // Strictly start with zero pre-selected answers
    setAnswers({});
    setCheckedFeedbackMap({});
    setRevealedHints({});
    setCurrentIndex(0);
    setStartedAtMs(Date.now());
    setIsRetryAttempt(asRetry);
    if (quiz.timeLimitMinutes && quiz.timeLimitMinutes > 0) {
      setRemainingSeconds(quiz.timeLimitMinutes * 60);
    } else {
      setRemainingSeconds(null);
    }
    setStep('playing');
  };

  const triggerInstantQuestionCheck = async (
    questionId: string,
    payload: { selectedOptionId?: string; selectedOptionIds?: string[]; submittedText?: string }
  ) => {
    try {
      const res = await fetch(`/api/public/quiz/${encodeURIComponent(slug)}/check-answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, ...payload }),
      });
      const data = await res.json();
      if (data.success) {
        setCheckedFeedbackMap((prev) => ({
          ...prev,
          [questionId]: {
            isCorrect: Boolean(data.isCorrect),
            correctOptionIds: Array.isArray(data.correctOptionIds) ? data.correctOptionIds : [],
            correctAnswerText: data.correctAnswerText || '',
            explanation: data.explanation || '',
          },
        }));
        if (soundEnabled) {
          playQuizAnswerSound(Boolean(data.isCorrect));
        }
      }
    } catch (_e) {}
  };

  const handleSkipCurrentQuestion = () => {
    if (!quiz || !currentQuestion) return;
    // Clear any answer on the current question and advance or submit
    setAnswers((prev) => {
      const copy = { ...prev };
      delete copy[currentQuestion.id];
      return copy;
    });
    if (currentIndex < quiz.questions.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      handleSubmitQuiz();
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quiz || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    const elapsedSeconds = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
    try {
      const res = await fetch(`/api/public/quiz/${encodeURIComponent(slug)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantName: participantName.trim() || undefined,
          durationSeconds: elapsedSeconds,
          isRetry: isRetryAttempt,
          isDemo: quiz.answerMode === 'demonstration',
          answers,
        }),
      });
      const data = await res.json();
      if (data.success && data.result) {
        setSubmissionResult(data.result);
        setStep('result');
      } else {
        setError(data.error || t('publicQuiz.submitValidationError'));
      }
    } catch (_e) {
      setError(t('publicQuiz.submitNetworkError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConversionClick = () => {
    if (quiz) {
      fetch(`/api/public/quiz/${encodeURIComponent(slug)}/conversion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quizId: quiz.id,
          sessionId: submissionResult?.sessionId || null,
          eventType: 'cta_clicked',
        }),
      }).catch(() => {});
    }
    onCreateOwnQuiz(quiz?.id, submissionResult?.sessionId);
  };

  const handleDownloadPublicCertificatePdf = () => {
    if (!quiz || !submissionResult) return;
    try {
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const w = doc.internal.pageSize.getWidth();
      const h = doc.internal.pageSize.getHeight();

      doc.setFillColor(248, 250, 252);
      doc.rect(0, 0, w, h, 'F');
      doc.setDrawColor(30, 58, 138);
      doc.setLineWidth(2);
      doc.roundedRect(12, 12, w - 24, h - 24, 4, 4, 'S');
      doc.setDrawColor(199, 210, 254);
      doc.setLineWidth(0.6);
      doc.roundedRect(16, 16, w - 32, h - 32, 3, 3, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(37, 99, 235);
      doc.text(t('publicQuiz.pdfHeader'), w / 2, 36, {
        align: 'center',
      });

      doc.setFontSize(26);
      doc.setTextColor(15, 23, 42);
      doc.text(t('publicQuiz.pdfTitle'), w / 2, 54, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(12);
      doc.setTextColor(71, 85, 105);
      doc.text(t('publicQuiz.pdfAwardedTo'), w / 2, 72, { align: 'center' });

      const recipient = participantName.trim() || t('publicQuiz.pdfDefaultRecipient');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.setTextColor(30, 58, 138);
      doc.text(recipient, w / 2, 85, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(12);
      doc.setTextColor(71, 85, 105);
      doc.text(t('publicQuiz.pdfForParticipation'), w / 2, 102, {
        align: 'center',
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(15, 23, 42);
      const quizLines = doc.splitTextToSize(quiz.title, w - 60);
      doc.text(quizLines.slice(0, 2), w / 2, 114, { align: 'center' });

      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(16, 185, 129);
      doc.roundedRect(w / 2 - 48, 128, 96, 22, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(6, 95, 70);
      doc.text(
        t('publicQuiz.pdfScoreLine', {
          score: submissionResult.score,
          total: submissionResult.totalQuestions,
          percentage: submissionResult.percentage,
        }),
        w / 2,
        142,
        { align: 'center' }
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      const pdfDateLocale = i18n.language === 'ar' ? 'en-US' : i18n.language || 'fr';
      doc.text(
        t('publicQuiz.pdfIssuedLine', {
          date: new Date().toLocaleDateString(pdfDateLocale),
          seconds: submissionResult.durationSeconds,
        }),
        w / 2,
        175,
        { align: 'center' }
      );

      doc.save(`${t('publicQuiz.pdfFilenamePrefix')}-${quiz.slug || 'quiz'}.pdf`);
    } catch (_e) {
      // Ignore PDF client errors silently
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="text-4xl animate-bounce mb-3">🎯</div>
        <p className="text-sm font-bold text-slate-700">{t('publicQuiz.loading')}</p>
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-8 space-y-4 shadow-sm">
          <div className="text-4xl">😕</div>
          <h1 className="text-xl font-extrabold text-slate-900">{t('publicQuiz.unavailableTitle')}</h1>
          <p className="text-sm text-slate-600">{error}</p>
          <button
            type="button"
            onClick={() => onCreateOwnQuiz()}
            className="w-full py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm cursor-pointer"
          >
            {t('publicQuiz.createOwnSpaceBtn')}
          </button>
        </div>
      </div>
    );
  }

  const isDemoMode =
    userAnswerModeOverride !== null
      ? userAnswerModeOverride === 'auto'
      : false;
  const currentQuestion = quiz.questions[currentIndex];
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;
  const currentFeedback = currentQuestion ? checkedFeedbackMap[currentQuestion.id] : undefined;
  const isCurrentAnswered = Boolean(
    currentAnswer?.selectedOptionId ||
      (currentAnswer?.selectedOptionIds && currentAnswer.selectedOptionIds.length > 0) ||
      (currentAnswer?.submittedText || '').trim()
  );

  const totalCorrect =
    submissionResult?.correctCount ?? submissionResult?.score ?? 0;
  const totalSkipped =
    submissionResult?.skippedCount ??
    (submissionResult?.corrections || []).filter((c) => c.isSkipped).length;
  const totalWrong =
    submissionResult?.wrongCount ??
    Math.max(0, (submissionResult?.totalQuestions || 0) - totalCorrect - totalSkipped);

  const filteredCorrections = (submissionResult?.corrections || []).filter((c) => {
    if (reviewFilter === 'incorrect') return !c.isCorrect;
    if (reviewFilter === 'correct') return c.isCorrect;
    return true;
  });

  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-900 flex flex-col justify-between py-4 px-3 sm:px-6 font-sans">
      <div className="w-full max-w-2xl mx-auto space-y-4 my-auto">
        {/* Top Compact Bar */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 text-xs font-extrabold text-blue-700 shadow-2xs">
              <span>{t('publicQuiz.brandBadge')}</span>
            </span>
            <button
              type="button"
              onClick={() =>
                setUserAnswerModeOverride(isDemoMode ? 'interactive' : 'auto')
              }
              className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border cursor-pointer transition-all ${
                isDemoMode
                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {isDemoMode ? t('publicQuiz.modeAutoLabel') : t('publicQuiz.modeInteractiveLabel')}
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
            >
              {soundEnabled ? t('publicQuiz.soundOn') : t('publicQuiz.soundOff')}
            </button>
          </div>
          {step === 'playing' && remainingSeconds !== null && (
            <span
              className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                remainingSeconds < 30
                  ? 'bg-rose-100 text-rose-800 animate-pulse'
                  : 'bg-amber-100 text-amber-900'
              }`}
            >
              ⏱️ {Math.floor(remainingSeconds / 60)}:
              {String(remainingSeconds % 60).padStart(2, '0')}
            </span>
          )}
        </div>

        {/* ================================================================
            STEP 1: WELCOME SCREEN
           ================================================================ */}
        {step === 'welcome' && (
          <div className="bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-blue-600 uppercase tracking-wider">
                <span>
                  {isDemoMode
                    ? t('publicQuiz.welcomeBadgeDemo')
                    : t('publicQuiz.welcomeBadgeEval')}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
                {quiz.title}
              </h1>
              {quiz.description && (
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  {quiz.description}
                </p>
              )}
            </div>

            {isDemoMode && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 space-y-1">
                <div className="font-extrabold">{t('publicQuiz.demoBannerTitle')}</div>
                <p>
                  {t('publicQuiz.demoBannerDesc')}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-center">
                <div className="text-xs text-slate-500 font-semibold">{t('publicQuiz.statQuestions')}</div>
                <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                  {quiz.questionCount}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-center">
                <div className="text-xs text-slate-500 font-semibold">{t('publicQuiz.statDuration')}</div>
                <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                  {quiz.timeLimitMinutes
                    ? `${quiz.timeLimitMinutes} ${t('publicQuiz.minAbbr')}`
                    : `~${Math.max(2, Math.ceil(quiz.questionCount * 0.5))} ${t('publicQuiz.minAbbr')}`}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-center">
                <div className="text-xs text-slate-500 font-semibold">{t('publicQuiz.statAccess')}</div>
                <div className="text-sm font-extrabold text-emerald-700 mt-1">
                  {t('publicQuiz.statNoAccount')}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                {t('publicQuiz.nameLabel')}
              </label>
              <input
                type="text"
                value={participantName}
                onChange={(e) => setParticipantName(e.target.value)}
                placeholder={t('publicQuiz.namePlaceholder')}
                className="w-full px-4 py-3 rounded-2xl border border-slate-300 bg-slate-50 text-sm focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <button
              type="button"
              onClick={() => handleStartQuiz(false)}
              className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-99 text-white font-extrabold text-base shadow-md transition-all cursor-pointer"
            >
              {t('publicQuiz.startBtn')}
            </button>
          </div>
        )}

        {/* ================================================================
            STEP 2: QUESTION-BY-QUESTION PROGRESSION
           ================================================================ */}
        {step === 'playing' && currentQuestion && (
          <div className="bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            {/* Progress Header & Quick Question Stepper */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-extrabold text-slate-500">
                <span>
                  {t('publicQuiz.questionProgress', {
                    current: currentIndex + 1,
                    total: quiz.questions.length,
                  })}
                </span>
                <span>
                  {t('publicQuiz.answeredProgress', {
                    answered: Object.keys(answers).length,
                    total: quiz.questions.length,
                  })}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-300 rounded-full"
                  style={{
                    width: `${((currentIndex + 1) / quiz.questions.length) * 100}%`,
                  }}
                />
              </div>
              {/* Question pills so participant can jump back to modify any answer before final submit */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5">
                {quiz.questions.map((qItem, qIdx) => {
                  const ans = answers[qItem.id];
                  const hasAns = Boolean(
                    ans?.selectedOptionId ||
                      (ans?.selectedOptionIds && ans.selectedOptionIds.length > 0) ||
                      (ans?.submittedText || '').trim()
                  );
                  const isCurrent = qIdx === currentIndex;
                  return (
                    <button
                      key={qItem.id}
                      type="button"
                      onClick={() => setCurrentIndex(qIdx)}
                      className={`w-7 h-7 rounded-xl text-[11px] font-extrabold shrink-0 transition-all cursor-pointer ${
                        isCurrent
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : hasAns
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                      }`}
                    >
                      {qIdx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Question Statement */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {currentQuestion.questionType === 'mcq_multiple' && (
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                    {t('publicQuiz.multiChoiceBadge')}
                  </span>
                )}
                {currentQuestion.questionType === 'true_false' && (
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold">
                    {t('publicQuiz.trueFalseBadge')}
                  </span>
                )}
                {currentQuestion.sourceReference && (
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                    📄 {currentQuestion.sourceReference}
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
                {currentQuestion.prompt}
              </h2>
            </div>

            {/* Pedagogical Hint Button (Section 6.D) */}
            {currentQuestion.hint && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    setRevealedHints((prev) => ({
                      ...prev,
                      [currentQuestion.id]: !prev[currentQuestion.id],
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold transition-colors cursor-pointer"
                >
                  <span>
                    💡 {revealedHints[currentQuestion.id] ? t('publicQuiz.hideHint') : t('publicQuiz.needHint')}
                  </span>
                </button>
                {revealedHints[currentQuestion.id] && (
                  <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                    💡 {currentQuestion.hint}
                  </div>
                )}
              </div>
            )}

            {/* Answer Choices or Input */}
            {currentQuestion.questionType === 'short_answer' ? (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={currentAnswer?.submittedText || ''}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [currentQuestion.id]: { submittedText: e.target.value },
                      }))
                    }
                    placeholder={t('publicQuiz.shortAnswerPlaceholder')}
                    className="flex-1 px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-blue-600 text-sm font-semibold focus:outline-none"
                  />
                  {!isDemoMode && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerInstantQuestionCheck(currentQuestion.id, {
                          submittedText: currentAnswer?.submittedText || '',
                        })
                      }
                      className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      {t('publicQuiz.checkBtn')}
                    </button>
                  )}
                </div>
                {currentFeedback && !isDemoMode && (
                  <div
                    className={`p-3 rounded-xl border-2 text-xs font-extrabold flex items-center justify-between ${
                      currentFeedback.isCorrect
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-rose-600 text-white border-rose-600'
                    }`}
                  >
                    <span>
                      {currentFeedback.isCorrect
                        ? t('publicQuiz.correctAnswerExcl')
                        : t('publicQuiz.wrongAnswerExpected', {
                            expected: currentFeedback.correctAnswerText,
                          })}
                    </span>
                  </div>
                )}
                {isDemoMode && currentQuestion.correctAnswerText && (
                  <div className="p-3 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">
                    {t('publicQuiz.demoCorrectAnswer', {
                      expected: currentQuestion.correctAnswerText,
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {currentQuestion.options.map((opt, idx) => {
                  const isMulti = currentQuestion.questionType === 'mcq_multiple';
                  const isSelected = isMulti
                    ? (currentAnswer?.selectedOptionIds || []).includes(opt.id)
                    : currentAnswer?.selectedOptionId === opt.id;
                  const isKnownCorrect =
                    (isDemoMode && Boolean(opt.isCorrect)) ||
                    Boolean(currentFeedback?.correctOptionIds?.includes(opt.id));
                  const isClickedCorrect = isSelected && isKnownCorrect;
                  const isClickedWrong =
                    isSelected && Boolean(currentFeedback) && !isKnownCorrect;
                  const letter = String.fromCharCode(65 + idx);
                  return (
                    <button
                      key={opt.id || `pub-opt-${idx}`}
                      type="button"
                      onClick={() => {
                        if (isMulti) {
                          const existing = answers[currentQuestion.id]?.selectedOptionIds || [];
                          const next = existing.includes(opt.id)
                            ? existing.filter((id) => id !== opt.id)
                            : [...existing, opt.id];
                          setAnswers((prev) => ({
                            ...prev,
                            [currentQuestion.id]: { selectedOptionIds: next },
                          }));
                          triggerInstantQuestionCheck(currentQuestion.id, {
                            selectedOptionIds: next,
                          });
                        } else {
                          setAnswers((prev) => ({
                            ...prev,
                            [currentQuestion.id]: { selectedOptionId: opt.id },
                          }));
                          triggerInstantQuestionCheck(currentQuestion.id, {
                            selectedOptionId: opt.id,
                          });
                        }
                      }}
                      className={`w-full text-left p-3.5 rounded-2xl border-2 transition-all flex items-center justify-between gap-3 cursor-pointer ${
                        isClickedCorrect
                          ? 'bg-emerald-600 border-emerald-600 text-white font-extrabold shadow-xs'
                          : isClickedWrong
                          ? 'bg-rose-600 border-rose-600 text-white font-extrabold shadow-xs'
                          : isKnownCorrect && (isDemoMode || currentFeedback)
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-extrabold'
                          : isSelected
                          ? 'border-blue-600 bg-blue-50 text-blue-950 font-bold'
                          : 'border-slate-200 hover:border-blue-300 bg-slate-50/60 text-slate-800 font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                            isClickedCorrect
                              ? 'bg-white text-emerald-700'
                              : isClickedWrong
                              ? 'bg-white text-rose-700'
                              : isKnownCorrect && (isDemoMode || currentFeedback)
                              ? 'bg-emerald-600 text-white'
                              : isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-white border border-slate-300 text-slate-700'
                          }`}
                        >
                          {isClickedCorrect ? '✓' : isClickedWrong ? '✕' : letter}
                        </span>
                        <span className="text-xs sm:text-sm leading-snug">{opt.optionText}</span>
                      </div>
                      {isClickedCorrect && (
                        <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-extrabold shrink-0">
                          {t('publicQuiz.badgeCorrect')}
                        </span>
                      )}
                      {isClickedWrong && (
                        <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-extrabold shrink-0">
                          {t('publicQuiz.badgeWrong')}
                        </span>
                      )}
                      {!isSelected && isKnownCorrect && (isDemoMode || currentFeedback) && (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold shrink-0">
                          {t('publicQuiz.badgeCorrect')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Explanation shown after user clicks or in Auto mode */}
            {(isDemoMode || currentFeedback) &&
              (currentFeedback?.explanation || currentQuestion.explanation) && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 leading-relaxed">
                  📖 <span className="font-bold">{t('publicQuiz.explanationLabel')}</span>{' '}
                  {currentFeedback?.explanation || currentQuestion.explanation}
                </div>
              )}

            {/* Navigation Buttons: Précédent, Passer, Suivant / Valider */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold text-slate-700 cursor-pointer"
              >
                {t('publicQuiz.prevBtn')}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSkipCurrentQuestion}
                  className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  {t('publicQuiz.skipBtn')}
                </button>

                {currentIndex < quiz.questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((i) => i + 1)}
                    className="px-6 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm cursor-pointer"
                  >
                    {t('publicQuiz.nextBtn')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleSubmitQuiz}
                    className="px-6 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-extrabold text-sm shadow-sm cursor-pointer"
                  >
                    {isSubmitting ? t('publicQuiz.submittingBtn') : t('publicQuiz.submitBtn')}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            STEP 3: RESULTS DASHBOARD & VIRAL CONVERSION LOOP (Section 6.E)
           ================================================================ */}
        {step === 'result' && submissionResult && (
          <div className="space-y-6">
            {/* Score Hero Card */}
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 text-center space-y-5 shadow-sm">
              <div className="text-4xl">
                {submissionResult.percentage >= 80
                  ? '🏆'
                  : submissionResult.percentage >= 50
                  ? '👏'
                  : '💪'}
              </div>
              <div className="space-y-1.5">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                  {t('publicQuiz.scoreHeading', {
                    score: submissionResult.score,
                    total: submissionResult.totalQuestions,
                    percentage: submissionResult.percentage,
                  })}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 max-w-md mx-auto">
                  {submissionResult.appreciation}
                </p>
              </div>

              {/* Detailed Breakdown Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[11px] font-bold text-emerald-700 uppercase">
                    {t('publicQuiz.metricCorrect')}
                  </div>
                  <div className="text-xl font-extrabold text-emerald-900 mt-0.5">
                    {totalCorrect}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200">
                  <div className="text-[11px] font-bold text-rose-700 uppercase">
                    {t('publicQuiz.metricWrong')}
                  </div>
                  <div className="text-xl font-extrabold text-rose-900 mt-0.5">
                    {totalWrong}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                  <div className="text-[11px] font-bold text-amber-800 uppercase">
                    {t('publicQuiz.metricSkipped')}
                  </div>
                  <div className="text-xl font-extrabold text-amber-900 mt-0.5">
                    {totalSkipped}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-bold text-slate-500 uppercase">
                    {t('publicQuiz.metricTime')}
                  </div>
                  <div className="text-xl font-extrabold text-slate-900 mt-0.5">
                    {submissionResult.durationSeconds}s
                  </div>
                </div>
              </div>

              {/* Primary Post-Quiz Actions */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setReviewFilter('all');
                    setStep('review');
                  }}
                  className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold shadow-2xs cursor-pointer"
                >
                  {t('publicQuiz.reviewBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => handleStartQuiz(true)}
                  className="px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-extrabold cursor-pointer"
                >
                  {t('publicQuiz.retryBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(shareUrl);
                    setCopiedShare(true);
                    setTimeout(() => setCopiedShare(false), 2500);
                  }}
                  className="px-4 py-3 rounded-2xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold cursor-pointer"
                >
                  {copiedShare ? t('publicQuiz.linkCopied') : t('publicQuiz.copyLink')}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPublicCertificatePdf}
                  className="px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-2xs cursor-pointer"
                >
                  {t('publicQuiz.certPdfBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  {t('publicQuiz.qrCodeBtn')}
                </button>
              </div>
            </div>

            {/* Viral Conversion Banner: Visitor -> Creator */}
            <div className="bg-slate-900 text-white rounded-3xl p-6 sm:p-7 space-y-3 shadow-md border border-slate-800">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-bold">
                <span>{t('publicQuiz.viralBadge')}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold">
                {t('publicQuiz.viralTitle')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {t('publicQuiz.viralDesc')}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleConversionClick}
                  className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-sm shadow-sm transition-all cursor-pointer"
                >
                  {t('publicQuiz.createOwnSpaceBtn')}
                </button>
              </div>
            </div>

            {/* Optional Top 5 Leaderboard */}
            {quiz.showLeaderboard &&
              submissionResult.leaderboard &&
              submissionResult.leaderboard.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-3 shadow-2xs">
                  <h3 className="text-base font-extrabold text-slate-900">
                    {t('publicQuiz.leaderboardTitle')}
                  </h3>
                  <div className="space-y-2">
                    {submissionResult.leaderboard.map((entry, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs sm:text-sm"
                      >
                        <div className="flex items-center gap-2.5 font-bold">
                          <span>
                            {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                          </span>
                          <span>{entry.participantName}</span>
                        </div>
                        <div className="text-xs font-extrabold text-blue-700">
                          {entry.score}/{entry.totalQuestions} ({Math.round(entry.percentage)}%) •{' '}
                          {entry.durationSeconds}s
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </div>
        )}

        {/* ================================================================
            STEP 4: DEDICATED REVIEW ANSWERS VIEW
           ================================================================ */}
        {step === 'review' && submissionResult && (
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  {t('publicQuiz.reviewTitle')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('publicQuiz.reviewSubtitle')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep('result')}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  {t('publicQuiz.backToSummaryBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => handleStartQuiz(true)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white cursor-pointer"
                >
                  {t('publicQuiz.retryBtn')}
                </button>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setReviewFilter('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  reviewFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t('publicQuiz.filterAll', { count: submissionResult.corrections.length })}
              </button>
              <button
                type="button"
                onClick={() => setReviewFilter('incorrect')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  reviewFilter === 'incorrect'
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
                }`}
              >
                {t('publicQuiz.filterIncorrect', { count: totalWrong + totalSkipped })}
              </button>
              <button
                type="button"
                onClick={() => setReviewFilter('correct')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  reviewFilter === 'correct'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {t('publicQuiz.filterCorrect', { count: totalCorrect })}
              </button>
            </div>

            <div className="space-y-3">
              {filteredCorrections.map((c, idx) => (
                <div
                  key={c.questionId}
                  className={`p-4 rounded-2xl border space-y-2.5 ${
                    c.isCorrect
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : c.isSkipped
                      ? 'bg-amber-50/60 border-amber-200'
                      : 'bg-rose-50/50 border-rose-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">
                      {idx + 1}. {c.prompt}
                    </span>
                    <span className="text-xs font-extrabold shrink-0">
                      {c.isCorrect
                        ? t('publicQuiz.statusCorrect')
                        : c.isSkipped
                        ? t('publicQuiz.statusSkipped')
                        : t('publicQuiz.statusIncorrect')}
                    </span>
                  </div>

                  <div className="text-xs space-y-1">
                    <div>
                      <span className="font-semibold text-slate-600">{t('publicQuiz.yourAnswerLabel')}</span>
                      <span
                        className={
                          c.isCorrect
                            ? 'font-bold text-emerald-800'
                            : c.isSkipped
                            ? 'font-bold text-amber-800'
                            : 'font-bold text-rose-800'
                        }
                      >
                        {c.userAnswerText}
                      </span>
                    </div>
                    {!c.isCorrect && (
                      <div>
                        <span className="font-semibold text-slate-600">{t('publicQuiz.correctAnswerLabel')}</span>
                        <span className="font-bold text-emerald-800">{c.correctAnswerText}</span>
                      </div>
                    )}
                  </div>

                  {c.explanation && (
                    <p className="text-xs text-slate-700 bg-white/90 p-3 rounded-xl border border-slate-200/80 leading-relaxed">
                      💡 <span className="font-bold">{t('publicQuiz.explanationLabel')}</span> {c.explanation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* QR Code Share Modal */}
        {showQrModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 text-center shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900">{t('publicQuiz.qrModalTitle')}</h3>
                <button
                  type="button"
                  onClick={() => setShowQrModal(false)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold"
                >
                  ✖
                </button>
              </div>
              <div
                className="mx-auto w-48 h-48 p-3 rounded-2xl border border-slate-200 bg-white flex items-center justify-center"
                dangerouslySetInnerHTML={{
                  __html: sanitizeSvgMarkup(generateLocalQrCodeSvg(shareUrl, 176)),
                }}
              />
              <p className="text-xs text-slate-500 break-all">{shareUrl}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PublicQuizView;
