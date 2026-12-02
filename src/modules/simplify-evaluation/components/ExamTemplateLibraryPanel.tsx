import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { extractContentFromFile } from '../../../utils/contentExtractor';
import { evaluationApi } from '../services/evaluationApi';
import type {
  ChapterQuestionQuota,
  DifficultyDistributionMode,
  DocumentAnalysisReport,
  EvaluationDifficulty,
  EvaluationQuestionItem,
  EvaluationQuestionType,
  EvaluationSummary,
  ExamSheetCategory,
  ExamSheetTemplate,
  ExamTemplateSection,
  PrintableExamStyle,
  TemplateEducationLevel,
  TemplateGenerationQualityReport,
  TemplatePedagogicalLevel,
} from '../types/evaluationTypes';
import {
  DIFFICULTY_DISTRIBUTION_META,
  DIFFICULTY_META,
  EDUCATION_LEVEL_LABELS,
  EXAM_SHEET_CATEGORIES,
  PEDAGOGICAL_LEVEL_META,
  PRINTABLE_STYLE_META,
  QUESTION_TYPE_META,
} from '../utils/evaluationConstants';

interface Props {
  onEvaluationCreatedFromTemplate: (
    detail: {
      evaluation: EvaluationSummary;
      questions: EvaluationQuestionItem[];
    },
    qualityReport?: TemplateGenerationQualityReport
  ) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type SubView = 'catalogue' | 'my_templates' | 'builder' | 'use_wizard';

const SUB_VARIANT_KEYS: Array<NonNullable<ExamTemplateSection['subVariant']>> = [
  'standard',
  'justified_true_false',
  'definitions',
  'definition_completion',
  'reading_comprehension',
  'problem_solving',
  'case_study',
];

export const ExamTemplateLibraryPanel: React.FC<Props> = ({
  onEvaluationCreatedFromTemplate,
  onNotify,
}) => {
  const { t } = useTranslation();
  const [subView, setSubView] = useState<SubView>('catalogue');
  const [templates, setTemplates] = useState<ExamSheetTemplate[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedLevel, setSelectedLevel] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [sortBy, setSortBy] = useState<'category' | 'alphabetical' | 'date'>('category');

  // Preview Modal
  const [previewTemplate, setPreviewTemplate] = useState<ExamSheetTemplate | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Custom Template Builder state
  const [editingTemplateId, setEditingTemplateId] = useState<string | undefined>(undefined);
  const [builderName, setBuilderName] = useState('');
  const [builderCode, setBuilderCode] = useState('PERSO-01');
  const [builderCategory, setBuilderCategory] =
    useState<ExamSheetCategory>('category_e_complete_exams');
  const [builderShortDesc, setBuilderShortDesc] = useState('');
  const [builderObjective, setBuilderObjective] = useState('');
  const [builderSubjectsText, setBuilderSubjectsText] = useState(() =>
    t('simplifyEvaluation.templates.defaultSubjects')
  );
  const [builderLevels, setBuilderLevels] = useState<TemplateEducationLevel[]>(['all']);
  const [builderDuration, setBuilderDuration] = useState(60);
  const [builderMaxScore, setBuilderMaxScore] = useState(20);
  const [builderPedLevel, setBuilderPedLevel] =
    useState<TemplatePedagogicalLevel>('intermediate');
  const [builderDiffDist, setBuilderDiffDist] =
    useState<DifficultyDistributionMode>('balanced');
  const [builderInstructions, setBuilderInstructions] = useState(() =>
    t('simplifyEvaluation.templates.defaultInstructions')
  );
  const [builderPrintStyle, setBuilderPrintStyle] =
    useState<PrintableExamStyle>('classic_framed');
  const [builderInstName, setBuilderInstName] = useState('');
  const [builderAcademicYear, setBuilderAcademicYear] = useState('2025-2026');
  const [builderSections, setBuilderSections] = useState<ExamTemplateSection[]>(() => [
    {
      id: 'sec_custom_1',
      position: 0,
      title: t('simplifyEvaluation.templates.defaultSec1Title'),
      instructions: t('simplifyEvaluation.templates.defaultSec1Instr'),
      questionType: 'qcu',
      subVariant: 'standard',
      questionCount: 5,
      pointsPerQuestion: 2,
      totalPoints: 10,
      totalSectionPoints: 10,
      difficulty: 'easy',
    },
    {
      id: 'sec_custom_2',
      position: 1,
      title: t('simplifyEvaluation.templates.defaultSec2Title'),
      instructions: t('simplifyEvaluation.templates.defaultSec2Instr'),
      questionType: 'short_answer',
      subVariant: 'standard',
      questionCount: 5,
      pointsPerQuestion: 2,
      totalPoints: 10,
      totalSectionPoints: 10,
      difficulty: 'medium',
    },
  ]);
  const [savingTemplate, setSavingTemplate] = useState(false);

  // "Use Template" Wizard state
  const [activeTemplate, setActiveTemplate] = useState<ExamSheetTemplate | null>(null);
  const [wizTitle, setWizTitle] = useState('');
  const [wizSubject, setWizSubject] = useState('');
  const [wizClassGroup, setWizClassGroup] = useState('');
  const [wizDuration, setWizDuration] = useState(60);
  const [wizMaxScore, setWizMaxScore] = useState(20);
  const [wizPedLevel, setWizPedLevel] = useState<TemplatePedagogicalLevel>('intermediate');
  const [wizDiffDist, setWizDiffDist] = useState<DifficultyDistributionMode>('balanced');
  const [wizLanguage, setWizLanguage] = useState<'auto' | 'fr' | 'en'>('auto');
  const [wizPrintStyle, setWizPrintStyle] = useState<PrintableExamStyle>('classic_framed');
  const [wizInstName, setWizInstName] = useState('');
  const [wizAcademicYear, setWizAcademicYear] = useState('2025-2026');
  const [wizInstructions, setWizInstructions] = useState('');
  const [wizSections, setWizSections] = useState<ExamTemplateSection[]>([]);

  // Sources & Document Analysis inside Wizard
  const [availableSimplifyDocs, setAvailableSimplifyDocs] = useState<any[]>([]);
  const [availableLearnSources, setAvailableLearnSources] = useState<any[]>([]);
  const [selectedSimplifyDocIds, setSelectedSimplifyDocIds] = useState<string[]>([]);
  const [selectedSourceDocIds, setSelectedSourceDocIds] = useState<string[]>([]);
  const [uploadedDocs, setUploadedDocs] = useState<
    Array<{
      extractedText: string;
      originalFilename: string;
      mimeType: string;
      fileSize: number;
      pageCount: number;
      usedOcr: boolean;
    }>
  >([]);
  const [extractingFile, setExtractingFile] = useState(false);
  const [analyzingDocs, setAnalyzingDocs] = useState(false);
  const [analysisStepLabel, setAnalysisStepLabel] = useState('');
  const [analysisReport, setAnalysisReport] = useState<DocumentAnalysisReport | null>(null);
  const [selectedCompositeIds, setSelectedCompositeIds] = useState<string[]>([]);
  const [usePerChapterQuotas, setUsePerChapterQuotas] = useState(false);
  const [chapterQuotaCounts, setChapterQuotaCounts] = useState<Record<string, number>>({});
  const [generatingEval, setGeneratingEval] = useState(false);
  const [lastGeneratedResult, setLastGeneratedResult] = useState<{
    evaluation: EvaluationSummary;
    questions: EvaluationQuestionItem[];
    qualityReport: TemplateGenerationQualityReport;
  } | null>(null);

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const res = await evaluationApi.listTemplates({
        sortBy,
      });
      setTemplates(res.templates || []);
    } catch (e: any) {
      onNotify(e?.message || t('simplifyEvaluation.templates.loadError'), true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTemplates();
  }, [sortBy]);

  const filteredTemplates = useMemo(() => {
    return templates.filter((tpl) => {
      if (subView === 'my_templates' && tpl.isSystem && !tpl.isFavorite) {
        return false;
      }
      if (onlyFavorites && !tpl.isFavorite) return false;
      if (selectedCategory !== 'all' && tpl.category !== selectedCategory) return false;
      if (
        selectedLevel !== 'all' &&
        !(tpl.educationLevels || [tpl.educationLevel || 'all']).includes('all') &&
        !(tpl.educationLevels || [tpl.educationLevel || 'all']).includes(
          selectedLevel as TemplateEducationLevel
        )
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          tpl.name.toLowerCase().includes(q) ||
          (tpl.shortDescription || tpl.description || '').toLowerCase().includes(q) ||
          (tpl.pedagogicalObjective || tpl.objective || '').toLowerCase().includes(q) ||
          (tpl.code || '').toLowerCase().includes(q) ||
          (tpl.recommendedSubjects || [tpl.recommendedSubject || '']).some((s) =>
            s.toLowerCase().includes(q)
          );
        if (!match) return false;
      }
      return true;
    });
  }, [templates, subView, onlyFavorites, selectedCategory, selectedLevel, searchQuery]);

  const handleToggleFavorite = async (tplId: string) => {
    try {
      const res = await evaluationApi.toggleTemplateFavorite(tplId);
      setTemplates((prev) =>
        prev.map((t) => (t.id === tplId ? { ...t, isFavorite: res.isFavorite } : t))
      );
      if (previewTemplate?.id === tplId) {
        setPreviewTemplate((prev) => (prev ? { ...prev, isFavorite: res.isFavorite } : null));
      }
      onNotify(
        res.isFavorite
          ? t('simplifyEvaluation.templates.favAdded')
          : t('simplifyEvaluation.templates.favRemoved')
      );
    } catch (e: any) {
      onNotify(e?.message || t('simplifyEvaluation.templates.favError'), true);
    }
  };

  const handleDuplicateTemplate = async (tplId: string) => {
    try {
      const res = await evaluationApi.duplicateTemplate(tplId);
      onNotify(t('simplifyEvaluation.templates.duplicatedMsg', { name: res.template.name }));
      await loadTemplates();
      setPreviewTemplate(null);
      setSubView('my_templates');
    } catch (e: any) {
      onNotify(e?.message || t('simplifyEvaluation.templates.duplicateError'), true);
    }
  };

  const handleDeleteCustomTemplate = async (tplId: string) => {
    try {
      await evaluationApi.deleteCustomTemplate(tplId);
      setDeleteConfirmId(null);
      onNotify(t('simplifyEvaluation.templates.deletedMsg'));
      await loadTemplates();
    } catch (e: any) {
      onNotify(e?.message || t('simplifyEvaluation.templates.deleteDeniedError'), true);
    }
  };

  const openCustomBuilderForNew = () => {
    setEditingTemplateId(undefined);
    setBuilderName('');
    setBuilderCode('PERSO-01');
    setBuilderCategory('category_e_complete_exams');
    setBuilderShortDesc('');
    setBuilderObjective('');
    setBuilderSubjectsText(t('simplifyEvaluation.templates.defaultSubjects'));
    setBuilderLevels(['all']);
    setBuilderDuration(60);
    setBuilderMaxScore(20);
    setBuilderPedLevel('intermediate');
    setBuilderDiffDist('balanced');
    setBuilderInstructions(t('simplifyEvaluation.templates.defaultInstructions'));
    setBuilderPrintStyle('classic_framed');
    setBuilderInstName('');
    setBuilderAcademicYear('2025-2026');
    setBuilderSections([
      {
        id: `sec_${Date.now()}_1`,
        position: 0,
        title: t('simplifyEvaluation.templates.defaultSec1Title'),
        instructions: t('simplifyEvaluation.templates.defaultSec1Instr'),
        questionType: 'qcu',
        subVariant: 'standard',
        questionCount: 5,
        pointsPerQuestion: 2,
        totalPoints: 10,
        totalSectionPoints: 10,
        difficulty: 'easy',
      },
      {
        id: `sec_${Date.now()}_2`,
        position: 1,
        title: t('simplifyEvaluation.templates.defaultSec2Title'),
        instructions: t('simplifyEvaluation.templates.defaultSec2Instr'),
        questionType: 'short_answer',
        subVariant: 'standard',
        questionCount: 5,
        pointsPerQuestion: 2,
        totalPoints: 10,
        totalSectionPoints: 10,
        difficulty: 'medium',
      },
    ]);
    setSubView('builder');
  };

  const openCustomBuilderForEdit = (tpl: ExamSheetTemplate) => {
    if (tpl.isSystem) {
      onNotify(t('simplifyEvaluation.templates.systemReadonlyMsg'), true);
      return;
    }
    setEditingTemplateId(tpl.id);
    setBuilderName(tpl.name);
    setBuilderCode(tpl.code || 'PERSO');
    setBuilderCategory(tpl.category);
    setBuilderShortDesc(tpl.shortDescription || tpl.description || '');
    setBuilderObjective(tpl.pedagogicalObjective || tpl.objective || '');
    setBuilderSubjectsText(
      (
        tpl.recommendedSubjects || [
          tpl.recommendedSubject || t('simplifyEvaluation.templates.defaultSubjects'),
        ]
      ).join(', ')
    );
    setBuilderLevels(tpl.educationLevels || [tpl.educationLevel || 'all']);
    setBuilderDuration(tpl.defaultDurationMinutes);
    setBuilderMaxScore(tpl.defaultMaxScore);
    setBuilderPedLevel(tpl.defaultPedagogicalLevel || tpl.defaultDifficulty || 'intermediate');
    setBuilderDiffDist(tpl.defaultDifficultyDistribution || tpl.difficultyDistribution || 'balanced');
    setBuilderInstructions(tpl.generalInstructions);
    setBuilderPrintStyle(tpl.printStyle);
    setBuilderInstName(tpl.headerConfig?.institutionName || '');
    setBuilderAcademicYear(tpl.headerConfig?.academicYear || '2025-2026');
    setBuilderSections(tpl.sections.map((s, idx) => ({ ...s, position: idx })));
    setPreviewTemplate(null);
    setSubView('builder');
  };

  const handleSaveCustomTemplate = async () => {
    if (!builderName.trim()) {
      onNotify(t('simplifyEvaluation.templates.nameRequiredError'), true);
      return;
    }
    if (builderSections.length === 0) {
      onNotify(t('simplifyEvaluation.templates.sectionRequiredError'), true);
      return;
    }
    setSavingTemplate(true);
    try {
      const payload: Partial<ExamSheetTemplate> = {
        name: builderName.trim(),
        code: builderCode.trim() || 'PERSO',
        category: builderCategory,
        shortDescription:
          builderShortDesc.trim() ||
          t('simplifyEvaluation.templates.customShortDescDefault', {
            count: builderSections.length,
          }),
        pedagogicalObjective:
          builderObjective.trim() || t('simplifyEvaluation.templates.customObjectiveDefault'),
        recommendedSubjects: builderSubjectsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        educationLevels: builderLevels.length > 0 ? builderLevels : ['all'],
        defaultDurationMinutes: builderDuration,
        defaultMaxScore: builderMaxScore,
        defaultPedagogicalLevel: builderPedLevel,
        defaultDifficultyDistribution: builderDiffDist,
        generalInstructions: builderInstructions,
        printStyle: builderPrintStyle,
        headerConfig: {
          institutionName: builderInstName.trim(),
          academicYear: builderAcademicYear.trim() || '2025-2026',
          showCandidateBox: true,
          showScoreBox: true,
          showGeneralInstructions: true,
        },
        sections: builderSections.map((s, idx) => {
          const pts = Math.round(s.questionCount * s.pointsPerQuestion * 100) / 100;
          return {
            ...s,
            position: idx,
            totalPoints: pts,
            totalSectionPoints: pts,
          };
        }),
      };

      if (editingTemplateId) {
        await evaluationApi.updateCustomTemplate(editingTemplateId, payload);
        onNotify(t('simplifyEvaluation.templates.updatedMsg'));
      } else {
        await evaluationApi.createCustomTemplate(payload);
        onNotify(t('simplifyEvaluation.templates.createdMsg'));
      }
      await loadTemplates();
      setSubView('my_templates');
    } catch (e: any) {
      onNotify(e?.message || t('simplifyEvaluation.templates.saveError'), true);
    } finally {
      setSavingTemplate(false);
    }
  };

  const openUseTemplateWizard = async (tpl: ExamSheetTemplate) => {
    setPreviewTemplate(null);
    setActiveTemplate(tpl);
    setWizTitle(`${tpl.name}`);
    const firstSubj = (tpl.recommendedSubjects || [tpl.recommendedSubject || ''])[0] || '';
    setWizSubject(
      firstSubj === 'Toutes matières' ||
        firstSubj === t('simplifyEvaluation.templates.defaultSubjects')
        ? ''
        : firstSubj
    );
    setWizClassGroup('');
    setWizDuration(tpl.defaultDurationMinutes);
    setWizMaxScore(tpl.defaultMaxScore);
    setWizPedLevel(tpl.defaultPedagogicalLevel || tpl.defaultDifficulty || 'intermediate');
    setWizDiffDist(tpl.defaultDifficultyDistribution || tpl.difficultyDistribution || 'balanced');
    setWizLanguage('auto');
    setWizPrintStyle(tpl.printStyle || 'classic_framed');
    setWizInstName(tpl.headerConfig?.institutionName || '');
    setWizAcademicYear(tpl.headerConfig?.academicYear || '2025-2026');
    setWizInstructions(tpl.generalInstructions);
    setWizSections(tpl.sections.map((s, idx) => ({ ...s, position: idx })));
    setSelectedSimplifyDocIds([]);
    setSelectedSourceDocIds([]);
    setUploadedDocs([]);
    setAnalysisReport(null);
    setSelectedCompositeIds([]);
    setUsePerChapterQuotas(false);
    setChapterQuotaCounts({});
    setLastGeneratedResult(null);
    setSubView('use_wizard');

    try {
      const sources = await evaluationApi.getCreationSources();
      setAvailableSimplifyDocs(sources.simplifyDocuments || []);
      setAvailableLearnSources(sources.learningSources || []);
    } catch {
      // Non-blocking
    }
  };

  const handleFileUploadInWizard = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtractingFile(true);
    try {
      const extracted = await extractContentFromFile(file);
      const rawText = (extracted.rawText || '').trim();
      if (!rawText || rawText.length < 25) {
        onNotify(t('simplifyEvaluation.templates.fileTooShortError', { name: file.name }), true);
        return;
      }
      setUploadedDocs((prev) => [
        ...prev,
        {
          extractedText: rawText,
          originalFilename: file.name,
          mimeType: file.type || 'text/plain',
          fileSize: file.size,
          pageCount: extracted.summary?.pageCount || 1,
          usedOcr: false,
        },
      ]);
      setAnalysisReport(null);
      onNotify(t('simplifyEvaluation.templates.fileReadyMsg', { name: file.name }));
    } catch (err: any) {
      onNotify(err?.message || t('simplifyEvaluation.templates.fileReadError'), true);
    } finally {
      setExtractingFile(false);
      e.target.value = '';
    }
  };

  const handleAnalyzeDocuments = async () => {
    if (
      selectedSimplifyDocIds.length === 0 &&
      selectedSourceDocIds.length === 0 &&
      uploadedDocs.length === 0
    ) {
      onNotify(t('simplifyEvaluation.templates.selectDocForAnalysisError'), true);
      return;
    }
    setAnalyzingDocs(true);
    setAnalysisStepLabel(t('simplifyEvaluation.templates.step1Reading'));
    try {
      setTimeout(
        () => setAnalysisStepLabel(t('simplifyEvaluation.templates.step2Analyzing')),
        250
      );
      const res = await evaluationApi.analyzeDocumentsForTemplate({
        simplifyDocumentIds: selectedSimplifyDocIds,
        sourceDocumentIds: selectedSourceDocIds,
        uploadedDocuments: uploadedDocs,
      });
      setAnalysisStepLabel(t('simplifyEvaluation.templates.step3Checking'));
      setAnalysisReport(res.report);
      const allCompIds = (res.report.sections || []).map((s) => s.compositeId);
      setSelectedCompositeIds(allCompIds);
      const defaultQuotas: Record<string, number> = {};
      allCompIds.forEach((cid) => {
        defaultQuotas[cid] = 2;
      });
      setChapterQuotaCounts(defaultQuotas);
      onNotify(
        t('simplifyEvaluation.templates.analysisDoneMsg', {
          chapters: res.report.sections.length,
          facts: res.report.totalFactsCount,
        })
      );
    } catch (e: any) {
      onNotify(e?.message || t('simplifyEvaluation.templates.analysisFailError'), true);
    } finally {
      setAnalyzingDocs(false);
      setAnalysisStepLabel('');
    }
  };

  const handleGenerateEvaluationFromWizard = async () => {
    if (!activeTemplate) return;
    if (
      selectedSimplifyDocIds.length === 0 &&
      selectedSourceDocIds.length === 0 &&
      uploadedDocs.length === 0
    ) {
      onNotify(t('simplifyEvaluation.templates.selectDocBeforeGenError'), true);
      return;
    }

    setGeneratingEval(true);
    try {
      const chapterQuotas: ChapterQuestionQuota[] | undefined = usePerChapterQuotas
        ? selectedCompositeIds
            .map((cid) => ({
              compositeId: cid,
              questionCount: Number(chapterQuotaCounts[cid] || 0),
            }))
            .filter((cq) => cq.questionCount > 0)
        : undefined;

      const res = await evaluationApi.generateEvaluationFromTemplate({
        templateId: activeTemplate.id,
        title: wizTitle.trim() || activeTemplate.name,
        subject: wizSubject.trim() || t('simplifyEvaluation.templates.defaultSubjectGeneral'),
        classGroup: wizClassGroup.trim(),
        durationMinutes: wizDuration,
        maxScore: wizMaxScore,
        pedagogicalLevel: wizPedLevel,
        difficultyDistribution: wizDiffDist,
        generalInstructions: wizInstructions,
        printStyle: wizPrintStyle,
        headerConfig: {
          institutionName: wizInstName.trim(),
          academicYear: wizAcademicYear.trim() || '2025-2026',
          showCandidateBox: true,
          showScoreBox: true,
          showGeneralInstructions: true,
        },
        language: wizLanguage,
        sections: wizSections,
        simplifyDocumentIds: selectedSimplifyDocIds,
        sourceDocumentIds: selectedSourceDocIds,
        uploadedDocuments: uploadedDocs,
        selectedCompositeSectionIds:
          selectedCompositeIds.length > 0 ? selectedCompositeIds : undefined,
        chapterQuotas,
        saveAsDraftEvaluation: true,
      });

      if (res.evaluation) {
        setLastGeneratedResult({
          evaluation: res.evaluation,
          questions: res.questions,
          qualityReport: res.qualityReport,
        });
        onNotify(
          t('simplifyEvaluation.templates.evalGeneratedMsg', { count: res.questions.length })
        );
      }
    } catch (e: any) {
      onNotify(e?.message || t('simplifyEvaluation.templates.evalGenerateError'), true);
    } finally {
      setGeneratingEval(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl">📐</span>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {t('simplifyEvaluation.templates.headerTitle')}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {t('simplifyEvaluation.templates.headerSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('catalogue')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              subView === 'catalogue'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t('simplifyEvaluation.templates.tabCatalogue')}
          </button>
          <button
            type="button"
            onClick={() => setSubView('my_templates')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              subView === 'my_templates'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t('simplifyEvaluation.templates.tabMyTemplates')}
          </button>
          <button
            type="button"
            onClick={openCustomBuilderForNew}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              subView === 'builder'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
            }`}
          >
            {t('simplifyEvaluation.templates.tabBuilder')}
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* VIEW 1 & 2: CATALOGUE & MY TEMPLATES                                */}
      {/* =================================================================== */}
      {(subView === 'catalogue' || subView === 'my_templates') && (
        <div className="space-y-4">
          {/* Category pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t('simplifyEvaluation.templates.allCategoriesBtn', { count: templates.length })}
            </button>
            {(Object.keys(EXAM_SHEET_CATEGORIES) as ExamSheetCategory[]).map((catKey) => {
              const cat = EXAM_SHEET_CATEGORIES[catKey];
              const count = templates.filter((t) => t.category === catKey).length;
              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setSelectedCategory(catKey)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    selectedCategory === catKey
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat.emoji}{' '}
                  {t(`simplifyEvaluation.categories.${catKey}.shortLabel`, {
                    defaultValue: cat.shortLabel,
                  })}{' '}
                  ({count})
                </button>
              );
            })}
          </div>

          {/* Search, Level Filter, Favorites toggle, Sort */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('simplifyEvaluation.templates.searchPlaceholder')}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedLevel}
                onChange={(e) => setSelectedLevel(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700"
              >
                <option value="all">{t('simplifyEvaluation.templates.allLevelsOpt')}</option>
                {(Object.keys(EDUCATION_LEVEL_LABELS) as TemplateEducationLevel[])
                  .filter((k) => k !== 'all')
                  .map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {t(`simplifyEvaluation.educationLevels.${lvl}`, {
                        defaultValue: EDUCATION_LEVEL_LABELS[lvl],
                      })}
                    </option>
                  ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700"
              >
                <option value="category">{t('simplifyEvaluation.templates.sortCategory')}</option>
                <option value="alphabetical">{t('simplifyEvaluation.templates.sortAlpha')}</option>
                <option value="date">{t('simplifyEvaluation.templates.sortDate')}</option>
              </select>

              <button
                type="button"
                onClick={() => setOnlyFavorites((v) => !v)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  onlyFavorites
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {onlyFavorites
                  ? t('simplifyEvaluation.templates.onlyFavoritesOn')
                  : t('simplifyEvaluation.templates.onlyFavoritesOff')}
              </button>
            </div>
          </div>

          {/* Template Cards Grid */}
          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              {t('simplifyEvaluation.templates.loading')}
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <div className="text-3xl">📭</div>
              <p className="text-sm font-semibold text-slate-800">
                {t('simplifyEvaluation.templates.emptyTitle')}
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSelectedLevel('all');
                    setSearchQuery('');
                    setOnlyFavorites(false);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                >
                  {t('simplifyEvaluation.templates.resetFiltersBtn')}
                </button>
                <button
                  type="button"
                  onClick={openCustomBuilderForNew}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
                >
                  {t('simplifyEvaluation.templates.tabBuilder')}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredTemplates.map((tpl) => {
                const catMeta = EXAM_SHEET_CATEGORIES[tpl.category];
                const pedLevelKey =
                  tpl.defaultPedagogicalLevel || tpl.defaultDifficulty || 'intermediate';
                const pedMeta = PEDAGOGICAL_LEVEL_META[pedLevelKey];
                const qTotal = tpl.totalQuestions ?? tpl.defaultQuestionCount;
                return (
                  <div
                    key={tpl.id}
                    className="bg-white rounded-2xl border border-slate-200 hover:border-blue-300 shadow-sm hover:shadow-md transition-all flex flex-col justify-between p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {catMeta?.emoji}{' '}
                          {t(`simplifyEvaluation.categories.${tpl.category}.shortLabel`, {
                            defaultValue: catMeta?.shortLabel,
                          })}
                        </span>
                        <div className="flex items-center gap-1">
                          {!tpl.isSystem && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              {t('simplifyEvaluation.templates.customBadge')}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(tpl.id)}
                            title={
                              tpl.isFavorite
                                ? t('simplifyEvaluation.templates.favRemoveTitle')
                                : t('simplifyEvaluation.templates.favAddTitle')
                            }
                            className="p-1 rounded-lg hover:bg-slate-100 text-sm"
                          >
                            {tpl.isFavorite ? '⭐' : '☆'}
                          </button>
                        </div>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 leading-snug">
                        {tpl.name}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                        {tpl.shortDescription || tpl.description}
                      </p>

                      {/* Key Metrics Pills */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-3 text-[11px] text-slate-600">
                        <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 font-medium">
                          {qTotal > 1
                            ? t('simplifyEvaluation.templates.questionsLabelPlural', {
                                count: qTotal,
                              })
                            : t('simplifyEvaluation.templates.questionsLabel', {
                                count: qTotal,
                              })}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 font-medium">
                          ⏱️ {tpl.defaultDurationMinutes} min
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 font-medium">
                          🎯 /{tpl.defaultMaxScore} pts
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-medium">
                          {pedMeta?.emoji}{' '}
                          {t(`simplifyEvaluation.pedLevels.${pedLevelKey}`, {
                            defaultValue: pedMeta?.label,
                          })}
                        </span>
                      </div>

                      {/* Sections mini-list */}
                      <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-500">
                          {tpl.sections.length > 1
                            ? t('simplifyEvaluation.templates.structureHeaderPlural', {
                                count: tpl.sections.length,
                              })
                            : t('simplifyEvaluation.templates.structureHeader', {
                                count: tpl.sections.length,
                              })}
                        </div>
                        {tpl.sections.slice(0, 3).map((sec) => {
                          const qMeta = QUESTION_TYPE_META[sec.questionType];
                          const secPts = sec.totalSectionPoints ?? sec.totalPoints;
                          return (
                            <div
                              key={sec.id}
                              className="flex items-center justify-between text-[11px] text-slate-700 bg-slate-50/80 px-2 py-1 rounded-lg"
                            >
                              <span className="truncate pr-2">
                                {qMeta?.emoji} {sec.title}
                              </span>
                              <span className="font-semibold text-slate-500 shrink-0">
                                {sec.questionCount} {t('simplifyEvaluation.hub.questionsAbbr')} (
                                {secPts} pts)
                              </span>
                            </div>
                          );
                        })}
                        {tpl.sections.length > 3 && (
                          <div className="text-[10px] text-slate-400 italic pl-1">
                            {t('simplifyEvaluation.templates.moreSections', {
                              count: tpl.sections.length - 3,
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Footer Actions */}
                    <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewTemplate(tpl)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                        >
                          {t('simplifyEvaluation.templates.previewBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateTemplate(tpl.id)}
                          title={t('simplifyEvaluation.templates.duplicateTitle')}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                        >
                          📋
                        </button>
                        {!tpl.isSystem && (
                          <>
                            <button
                              type="button"
                              onClick={() => openCustomBuilderForEdit(tpl)}
                              title={t('simplifyEvaluation.templates.editTitle')}
                              className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold"
                            >
                              ✏️
                            </button>
                            {deleteConfirmId === tpl.id ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteCustomTemplate(tpl.id)}
                                className="px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold"
                              >
                                {t('simplifyEvaluation.templates.confirmBtn')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(tpl.id)}
                                title={t('simplifyEvaluation.templates.deleteTitle')}
                                className="px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold"
                              >
                                🗑️
                              </button>
                            )}
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => openUseTemplateWizard(tpl)}
                        className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
                      >
                        {t('simplifyEvaluation.templates.useTemplateBtn')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 3: CUSTOM TEMPLATE BUILDER (CRÉER MA PROPRE FICHE)             */}
      {/* =================================================================== */}
      {subView === 'builder' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {editingTemplateId
                  ? t('simplifyEvaluation.templates.builderEditTitle')
                  : t('simplifyEvaluation.templates.builderNewTitle')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('simplifyEvaluation.templates.builderSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubView('catalogue')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
            >
              {t('simplifyEvaluation.templates.backToCatalogBtn')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('simplifyEvaluation.templates.builderNameLabel')}
              </label>
              <input
                type="text"
                value={builderName}
                onChange={(e) => setBuilderName(e.target.value)}
                placeholder={t('simplifyEvaluation.templates.builderNamePlaceholder')}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('simplifyEvaluation.templates.builderCategoryLabel')}
              </label>
              <select
                value={builderCategory}
                onChange={(e) => setBuilderCategory(e.target.value as ExamSheetCategory)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                {(Object.keys(EXAM_SHEET_CATEGORIES) as ExamSheetCategory[]).map((catKey) => (
                  <option key={catKey} value={catKey}>
                    {EXAM_SHEET_CATEGORIES[catKey].emoji}{' '}
                    {t(`simplifyEvaluation.categories.${catKey}.label`, {
                      defaultValue: EXAM_SHEET_CATEGORIES[catKey].label,
                    })}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('simplifyEvaluation.templates.builderDurationLabel')}
              </label>
              <input
                type="number"
                min={5}
                max={360}
                value={builderDuration}
                onChange={(e) => setBuilderDuration(Math.max(5, Number(e.target.value || 60)))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('simplifyEvaluation.templates.builderMaxScoreLabel')}
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={builderMaxScore}
                onChange={(e) => setBuilderMaxScore(Math.max(1, Number(e.target.value || 20)))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('simplifyEvaluation.templates.builderPrintStyleLabel')}
              </label>
              <select
                value={builderPrintStyle}
                onChange={(e) => setBuilderPrintStyle(e.target.value as PrintableExamStyle)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                {(Object.keys(PRINTABLE_STYLE_META) as PrintableExamStyle[]).map((st) => (
                  <option key={st} value={st}>
                    {PRINTABLE_STYLE_META[st].emoji}{' '}
                    {t(`simplifyEvaluation.printStyles.${st}.label`, {
                      defaultValue: PRINTABLE_STYLE_META[st].label,
                    })}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('simplifyEvaluation.templates.builderShortDescLabel')}
              </label>
              <input
                type="text"
                value={builderShortDesc}
                onChange={(e) => setBuilderShortDesc(e.target.value)}
                placeholder={t('simplifyEvaluation.templates.builderShortDescPlaceholder')}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('simplifyEvaluation.templates.builderSubjectsLabel')}
              </label>
              <input
                type="text"
                value={builderSubjectsText}
                onChange={(e) => setBuilderSubjectsText(e.target.value)}
                placeholder={t('simplifyEvaluation.templates.builderSubjectsPlaceholder')}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('simplifyEvaluation.templates.builderInstructionsLabel')}
              </label>
              <textarea
                rows={2}
                value={builderInstructions}
                onChange={(e) => setBuilderInstructions(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
          </div>

          {/* Sections Builder */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {t('simplifyEvaluation.templates.sectionsHeader', {
                  count: builderSections.length,
                })}
              </h4>
              <button
                type="button"
                onClick={() =>
                  setBuilderSections((prev) => [
                    ...prev,
                    {
                      id: `sec_${Date.now()}_${prev.length + 1}`,
                      position: prev.length,
                      title: t('simplifyEvaluation.templates.newSectionDefaultTitle', {
                        num: prev.length + 1,
                      }),
                      instructions: t('simplifyEvaluation.templates.newSectionDefaultInstr'),
                      questionType: 'qcu',
                      subVariant: 'standard',
                      questionCount: 4,
                      pointsPerQuestion: 1,
                      totalPoints: 4,
                      totalSectionPoints: 4,
                      difficulty: 'medium',
                    },
                  ])
                }
                className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold border border-blue-200"
              >
                {t('simplifyEvaluation.templates.addSectionBtn')}
              </button>
            </div>

            <div className="space-y-3">
              {builderSections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      {t('simplifyEvaluation.templates.sectionNum', { num: idx + 1 })}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          setBuilderSections((prev) => {
                            const copy = [...prev];
                            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                            return copy.map((s, i) => ({ ...s, position: i }));
                          });
                        }}
                        className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs disabled:opacity-40"
                      >
                        ⬆️
                      </button>
                      <button
                        type="button"
                        disabled={idx === builderSections.length - 1}
                        onClick={() => {
                          setBuilderSections((prev) => {
                            const copy = [...prev];
                            [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                            return copy.map((s, i) => ({ ...s, position: i }));
                          });
                        }}
                        className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs disabled:opacity-40"
                      >
                        ⬇️
                      </button>
                      {builderSections.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setBuilderSections((prev) =>
                              prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, position: i }))
                            )
                          }
                          className="px-2 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs"
                        >
                          {t('simplifyEvaluation.templates.deleteSectionBtn')}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('simplifyEvaluation.templates.sectionTitleLabel')}
                      </label>
                      <input
                        type="text"
                        value={sec.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBuilderSections((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, title: val } : s))
                          );
                        }}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('simplifyEvaluation.templates.sectionTypeLabel')}
                      </label>
                      <select
                        value={sec.questionType}
                        onChange={(e) => {
                          const qt = e.target.value as EvaluationQuestionType;
                          setBuilderSections((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, questionType: qt } : s))
                          );
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        {(Object.keys(QUESTION_TYPE_META) as EvaluationQuestionType[]).map(
                          (qt) => (
                            <option key={qt} value={qt}>
                              {QUESTION_TYPE_META[qt].emoji}{' '}
                              {t(`simplifyEvaluation.questionTypes.${qt}.label`, {
                                defaultValue: QUESTION_TYPE_META[qt].label,
                              })}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('simplifyEvaluation.templates.sectionVariantLabel')}
                      </label>
                      <select
                        value={sec.subVariant || 'standard'}
                        onChange={(e) => {
                          const sv = e.target.value as NonNullable<
                            ExamTemplateSection['subVariant']
                          >;
                          setBuilderSections((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, subVariant: sv } : s))
                          );
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        {SUB_VARIANT_KEYS.map((sv) => (
                          <option key={sv} value={sv}>
                            {t(`simplifyEvaluation.subVariants.${sv}`)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('simplifyEvaluation.templates.sectionCountLabel')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={sec.questionCount}
                        onChange={(e) => {
                          const cnt = Math.max(1, Math.min(40, Number(e.target.value || 1)));
                          setBuilderSections((prev) =>
                            prev.map((s, i) => {
                              if (i !== idx) return s;
                              const tot = Math.round(cnt * s.pointsPerQuestion * 100) / 100;
                              return {
                                ...s,
                                questionCount: cnt,
                                totalPoints: tot,
                                totalSectionPoints: tot,
                              };
                            })
                          );
                        }}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('simplifyEvaluation.templates.sectionPointsLabel')}
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min={0.25}
                        max={50}
                        value={sec.pointsPerQuestion}
                        onChange={(e) => {
                          const pts = Math.max(0.25, Number(e.target.value || 1));
                          setBuilderSections((prev) =>
                            prev.map((s, i) => {
                              if (i !== idx) return s;
                              const tot = Math.round(s.questionCount * pts * 100) / 100;
                              return {
                                ...s,
                                pointsPerQuestion: pts,
                                totalPoints: tot,
                                totalSectionPoints: tot,
                              };
                            })
                          );
                        }}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('simplifyEvaluation.templates.sectionDiffLabel')}
                      </label>
                      <select
                        value={sec.difficulty}
                        onChange={(e) => {
                          const df = e.target.value as EvaluationDifficulty;
                          setBuilderSections((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, difficulty: df } : s))
                          );
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        {(Object.keys(DIFFICULTY_META) as EvaluationDifficulty[]).map((df) => (
                          <option key={df} value={df}>
                            {DIFFICULTY_META[df].emoji}{' '}
                            {t(`simplifyEvaluation.difficulties.${df}`, {
                              defaultValue: DIFFICULTY_META[df].label,
                            })}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end">
                      {sec.questionType === 'fill_blank' && (
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pb-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(sec.wordBankEnabled)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setBuilderSections((prev) =>
                                prev.map((s, i) =>
                                  i === idx ? { ...s, wordBankEnabled: checked } : s
                                )
                              );
                            }}
                            className="rounded border-slate-300"
                          />
                          {t('simplifyEvaluation.templates.sectionWordBankCheck')}
                        </label>
                      )}
                    </div>

                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('simplifyEvaluation.templates.sectionInstrLabel')}
                      </label>
                      <input
                        type="text"
                        value={sec.instructions}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBuilderSections((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, instructions: val } : s))
                          );
                        }}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSubView('catalogue')}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
            >
              {t('simplifyEvaluation.templates.cancelBtn')}
            </button>
            <button
              type="button"
              disabled={savingTemplate}
              onClick={handleSaveCustomTemplate}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {savingTemplate
                ? t('simplifyEvaluation.templates.savingTemplateBtn')
                : editingTemplateId
                ? t('simplifyEvaluation.templates.updateTemplateBtn')
                : t('simplifyEvaluation.templates.saveTemplateBtn')}
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 4: USE TEMPLATE WIZARD (CONFIG + DOCUMENT ANALYSIS + GENERATE) */}
      {/* =================================================================== */}
      {subView === 'use_wizard' && activeTemplate && (
        <div className="space-y-5">
          {/* Top Banner */}
          <div className="bg-white rounded-2xl border border-blue-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold">
                  {activeTemplate.code}
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {t('simplifyEvaluation.templates.wizConfigHeading', {
                    name: activeTemplate.name,
                  })}
                </h3>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                {activeTemplate.pedagogicalObjective}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubView('catalogue')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 self-start"
            >
              {t('simplifyEvaluation.templates.changeTemplateBtn')}
            </button>
          </div>

          {/* STEP 1: GENERAL PARAMETERS & SECTIONS CUSTOMIZATION */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>1️⃣</span> {t('simplifyEvaluation.templates.wizStep1Title')}
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizTitleLabel')}
                </label>
                <input
                  type="text"
                  value={wizTitle}
                  onChange={(e) => setWizTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizSubjectLabel')}
                </label>
                <input
                  type="text"
                  value={wizSubject}
                  onChange={(e) => setWizSubject(e.target.value)}
                  placeholder={t('simplifyEvaluation.templates.wizSubjectPlaceholder')}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizClassLabel')}
                </label>
                <input
                  type="text"
                  value={wizClassGroup}
                  onChange={(e) => setWizClassGroup(e.target.value)}
                  placeholder={t('simplifyEvaluation.templates.wizClassPlaceholder')}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizDurationLabel')}
                </label>
                <input
                  type="number"
                  min={5}
                  max={360}
                  value={wizDuration}
                  onChange={(e) => setWizDuration(Math.max(5, Number(e.target.value || 60)))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizMaxScoreLabel')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={wizMaxScore}
                  onChange={(e) => setWizMaxScore(Math.max(1, Number(e.target.value || 20)))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizPedLevelLabel')}
                </label>
                <select
                  value={wizPedLevel}
                  onChange={(e) =>
                    setWizPedLevel(e.target.value as TemplatePedagogicalLevel)
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  {(Object.keys(PEDAGOGICAL_LEVEL_META) as TemplatePedagogicalLevel[]).map(
                    (lvl) => (
                      <option key={lvl} value={lvl}>
                        {PEDAGOGICAL_LEVEL_META[lvl].emoji}{' '}
                        {t(`simplifyEvaluation.pedLevels.${lvl}`, {
                          defaultValue: PEDAGOGICAL_LEVEL_META[lvl].label,
                        })}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizDiffDistLabel')}
                </label>
                <select
                  value={wizDiffDist}
                  onChange={(e) =>
                    setWizDiffDist(e.target.value as DifficultyDistributionMode)
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  {(
                    Object.keys(DIFFICULTY_DISTRIBUTION_META) as DifficultyDistributionMode[]
                  ).map((dm) => (
                    <option key={dm} value={dm}>
                      {t(`simplifyEvaluation.diffDist.${dm}.label`, {
                        defaultValue: DIFFICULTY_DISTRIBUTION_META[dm].label,
                      })}{' '}
                      (
                      {t(`simplifyEvaluation.diffDist.${dm}.breakdown`, {
                        defaultValue: DIFFICULTY_DISTRIBUTION_META[dm].breakdown,
                      })}
                      )
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizLanguageLabel')}
                </label>
                <select
                  value={wizLanguage}
                  onChange={(e) => setWizLanguage(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  <option value="auto">{t('simplifyEvaluation.templates.wizLangAuto')}</option>
                  <option value="fr">{t('simplifyEvaluation.templates.wizLangFr')}</option>
                  <option value="en">{t('simplifyEvaluation.templates.wizLangEn')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizInstLabel')}
                </label>
                <input
                  type="text"
                  value={wizInstName}
                  onChange={(e) => setWizInstName(e.target.value)}
                  placeholder={t('simplifyEvaluation.templates.wizInstPlaceholder')}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizYearLabel')}
                </label>
                <input
                  type="text"
                  value={wizAcademicYear}
                  onChange={(e) => setWizAcademicYear(e.target.value)}
                  placeholder="2025-2026"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizStyleLabel')}
                </label>
                <select
                  value={wizPrintStyle}
                  onChange={(e) => setWizPrintStyle(e.target.value as PrintableExamStyle)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  {(Object.keys(PRINTABLE_STYLE_META) as PrintableExamStyle[]).map((st) => (
                    <option key={st} value={st}>
                      {PRINTABLE_STYLE_META[st].emoji}{' '}
                      {t(`simplifyEvaluation.printStyles.${st}.label`, {
                        defaultValue: PRINTABLE_STYLE_META[st].label,
                      })}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('simplifyEvaluation.templates.wizInstructionsLabel')}
                </label>
                <textarea
                  rows={2}
                  value={wizInstructions}
                  onChange={(e) => setWizInstructions(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>

            {/* Sections adjustment */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-bold text-slate-800">
                {t('simplifyEvaluation.templates.wizStructureSummary', {
                  count: wizSections.reduce((s, sec) => s + sec.questionCount, 0),
                })}
              </div>
              <div className="space-y-2">
                {wizSections.map((sec, sIdx) => {
                  const qMeta = QUESTION_TYPE_META[sec.questionType];
                  return (
                    <div
                      key={sec.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 rounded-xl p-3 border border-slate-200"
                    >
                      <div className="flex-1">
                        <div className="text-xs font-bold text-slate-900">
                          {qMeta?.emoji} {sec.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{sec.instructions}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="text-[11px] text-slate-600 flex items-center gap-1.5">
                          {t('simplifyEvaluation.templates.wizQuestionsInput')}
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={sec.questionCount}
                            onChange={(e) => {
                              const cnt = Math.max(1, Math.min(30, Number(e.target.value || 1)));
                              setWizSections((prev) =>
                                prev.map((item, idx) => {
                                  if (idx !== sIdx) return item;
                                  const tot = Math.round(cnt * item.pointsPerQuestion * 100) / 100;
                                  return {
                                    ...item,
                                    questionCount: cnt,
                                    totalPoints: tot,
                                    totalSectionPoints: tot,
                                  };
                                })
                              );
                            }}
                            className="w-14 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-center"
                          />
                        </label>
                        <label className="text-[11px] text-slate-600 flex items-center gap-1.5">
                          {t('simplifyEvaluation.templates.wizPtsPerQInput')}
                          <input
                            type="number"
                            step="0.25"
                            min={0.25}
                            max={50}
                            value={sec.pointsPerQuestion}
                            onChange={(e) => {
                              const pts = Math.max(0.25, Number(e.target.value || 1));
                              setWizSections((prev) =>
                                prev.map((item, idx) => {
                                  if (idx !== sIdx) return item;
                                  const tot = Math.round(item.questionCount * pts * 100) / 100;
                                  return {
                                    ...item,
                                    pointsPerQuestion: pts,
                                    totalPoints: tot,
                                    totalSectionPoints: tot,
                                  };
                                })
                              );
                            }}
                            className="w-16 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-center"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* STEP 2: DOCUMENT SELECTION & ANALYSIS */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>2️⃣</span> {t('simplifyEvaluation.templates.wizStep2Title')}
                </h4>
                <p className="text-xs text-slate-500">
                  {t('simplifyEvaluation.templates.wizStep2Subtitle')}
                </p>
              </div>

              <label className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer self-start">
                {extractingFile
                  ? t('simplifyEvaluation.templates.extractingFileBtn')
                  : t('simplifyEvaluation.templates.uploadCourseFileBtn')}
                <input
                  type="file"
                  accept=".pdf,.docx,.pptx,.txt,.md"
                  onChange={handleFileUploadInWizard}
                  className="hidden"
                />
              </label>
            </div>

            {/* Multi-select document lists */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Simplify Documents */}
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/50">
                <div className="text-xs font-bold text-slate-700 mb-2">
                  {t('simplifyEvaluation.templates.mySimplifyDocsTitle', {
                    count: availableSimplifyDocs.length,
                  })}
                </div>
                {availableSimplifyDocs.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    {t('simplifyEvaluation.templates.noSimplifyDocs')}
                  </p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {availableSimplifyDocs.map((doc) => {
                      const checked = selectedSimplifyDocIds.includes(String(doc.id));
                      return (
                        <label
                          key={doc.id}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                            checked
                              ? 'bg-blue-50 border-blue-300 text-blue-900 font-semibold'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setSelectedSimplifyDocIds((prev) =>
                                isChecked
                                  ? [...prev, String(doc.id)]
                                  : prev.filter((id) => id !== String(doc.id))
                              );
                            }}
                            className="rounded border-slate-300"
                          />
                          <span className="truncate">{doc.title || doc.originalFilename}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Learning Sources + Uploaded */}
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/50">
                <div className="text-xs font-bold text-slate-700 mb-2">
                  {t('simplifyEvaluation.templates.sourcesFilesTitle', {
                    count: availableLearnSources.length + uploadedDocs.length,
                  })}
                </div>
                {availableLearnSources.length === 0 && uploadedDocs.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    {t('simplifyEvaluation.templates.noSourcesFiles')}
                  </p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {uploadedDocs.map((up, idx) => (
                      <div
                        key={`up_${idx}`}
                        className="flex items-center justify-between p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold"
                      >
                        <span className="truncate">
                          📄 {up.originalFilename} ({t('simplifyEvaluation.templates.importedTag')})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedDocs((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-red-600 hover:underline ml-2"
                        >
                          {t('simplifyEvaluation.templates.removeBtn')}
                        </button>
                      </div>
                    ))}
                    {availableLearnSources.map((src) => {
                      const checked = selectedSourceDocIds.includes(String(src.id));
                      return (
                        <label
                          key={src.id}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                            checked
                              ? 'bg-blue-50 border-blue-300 text-blue-900 font-semibold'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setSelectedSourceDocIds((prev) =>
                                isChecked
                                  ? [...prev, String(src.id)]
                                  : prev.filter((id) => id !== String(src.id))
                              );
                            }}
                            className="rounded border-slate-300"
                          />
                          <span className="truncate">{src.originalFilename}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="text-xs text-slate-600">
                {analyzingDocs && (
                  <span className="font-semibold text-blue-700">⏳ {analysisStepLabel}</span>
                )}
              </div>
              <button
                type="button"
                disabled={analyzingDocs}
                onClick={handleAnalyzeDocuments}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm disabled:opacity-50"
              >
                {analyzingDocs
                  ? t('simplifyEvaluation.templates.analyzingBtn')
                  : t('simplifyEvaluation.templates.analyzeDocsBtn')}
              </button>
            </div>

            {/* ANALYSIS REPORT PANEL */}
            {analysisReport && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900">
                    {t('simplifyEvaluation.templates.diagnosticTitle', {
                      words: analysisReport.totalWordCount,
                      facts: analysisReport.totalFactsCount,
                    })}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      {t('simplifyEvaluation.templates.diagDefs')}{' '}
                      <b>{analysisReport.extractedCounts.definitions}</b>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      {t('simplifyEvaluation.templates.diagDates')}{' '}
                      <b>{analysisReport.extractedCounts.dates}</b>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      {t('simplifyEvaluation.templates.diagNumbers')}{' '}
                      <b>{analysisReport.extractedCounts.numbers}</b>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      {t('simplifyEvaluation.templates.diagEnums')}{' '}
                      <b>{analysisReport.extractedCounts.enumerations}</b>
                    </span>
                  </div>
                </div>

                {analysisReport.warnings.length > 0 && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900 space-y-1">
                    {analysisReport.warnings.map((w, idx) => (
                      <div key={idx}>⚠️ {w}</div>
                    ))}
                  </div>
                )}

                {/* Chapter selection & optional per-chapter quota */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      {t('simplifyEvaluation.templates.detectedChaptersTitle', {
                        count: analysisReport.sections.length,
                      })}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={usePerChapterQuotas}
                        onChange={(e) => setUsePerChapterQuotas(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      {t('simplifyEvaluation.templates.perChapterQuotaCheck')}
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {analysisReport.sections.map((sec) => {
                      const isChecked = selectedCompositeIds.includes(sec.compositeId);
                      return (
                        <div
                          key={sec.compositeId}
                          className={`flex items-center justify-between gap-2 p-2 rounded-lg border text-xs ${
                            isChecked
                              ? 'bg-white border-blue-300'
                              : 'bg-slate-50 border-slate-200 opacity-60'
                          }`}
                        >
                          <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const c = e.target.checked;
                                setSelectedCompositeIds((prev) =>
                                  c
                                    ? [...prev, sec.compositeId]
                                    : prev.filter((id) => id !== sec.compositeId)
                                );
                              }}
                              className="rounded border-slate-300"
                            />
                            <div className="truncate">
                              <div className="font-semibold text-slate-800 truncate">
                                {sec.heading}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {t('simplifyEvaluation.templates.chapterFactsSentences', {
                                  facts: sec.factCount,
                                  sentences: sec.sentenceCount,
                                })}
                              </div>
                            </div>
                          </label>

                          {usePerChapterQuotas && isChecked && (
                            <input
                              type="number"
                              min={1}
                              max={25}
                              value={chapterQuotaCounts[sec.compositeId] ?? 2}
                              onChange={(e) =>
                                setChapterQuotaCounts((prev) => ({
                                  ...prev,
                                  [sec.compositeId]: Math.max(1, Number(e.target.value || 1)),
                                }))
                              }
                              className="w-14 px-2 py-1 rounded border border-slate-200 text-xs font-bold text-center"
                              title={t('simplifyEvaluation.templates.chapterQuotaInputTitle')}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* STEP 3: GENERATE & QUALITY REPORT */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>3️⃣</span> {t('simplifyEvaluation.templates.wizStep3Title')}
                </h4>
                <p className="text-xs text-slate-500">
                  {t('simplifyEvaluation.templates.wizStep3Subtitle')}
                </p>
              </div>

              <button
                type="button"
                disabled={generatingEval}
                onClick={handleGenerateEvaluationFromWizard}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
              >
                {generatingEval
                  ? t('simplifyEvaluation.templates.generatingEvalBtn')
                  : t('simplifyEvaluation.templates.generateEvalBtn')}
              </button>
            </div>

            {lastGeneratedResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-emerald-950">
                      {t('simplifyEvaluation.templates.generatedSuccessTitle', {
                        title: lastGeneratedResult.evaluation.title,
                      })}
                    </div>
                    <div className="text-xs text-emerald-800 mt-0.5">
                      {t('simplifyEvaluation.templates.generatedQualityStats', {
                        gen: lastGeneratedResult.qualityReport.generatedQuestionCount,
                        req: lastGeneratedResult.qualityReport.requestedQuestionCount,
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        evaluationApi.downloadPrintableExamSubjectPdf(
                          lastGeneratedResult.evaluation.id,
                          {
                            style: wizPrintStyle,
                            institutionName: wizInstName,
                            academicYear: wizAcademicYear,
                          }
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-bold"
                    >
                      {t('simplifyEvaluation.templates.downloadExamA4Btn')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        evaluationApi.downloadPrintableAnswerKeyPdf(
                          lastGeneratedResult.evaluation.id
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-emerald-800 border border-emerald-200 text-xs font-bold"
                    >
                      {t('simplifyEvaluation.templates.downloadAnswerKeyBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onEvaluationCreatedFromTemplate(
                          {
                            evaluation: lastGeneratedResult.evaluation,
                            questions: lastGeneratedResult.questions,
                          },
                          lastGeneratedResult.qualityReport
                        )
                      }
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                    >
                      {t('simplifyEvaluation.templates.openInEditorBtn')}
                    </button>
                  </div>
                </div>

                {lastGeneratedResult.qualityReport.warnings.length > 0 && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
                    <div className="font-bold">
                      {t('simplifyEvaluation.templates.adaptationReportTitle')}
                    </div>
                    {lastGeneratedResult.qualityReport.warnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: TEMPLATE PREVIEW (APERÇU DÉTAILLÉ D'UNE FICHE)               */}
      {/* =================================================================== */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-bold text-blue-600">
                  {EXAM_SHEET_CATEGORIES[previewTemplate.category]?.emoji}{' '}
                  {t(`simplifyEvaluation.categories.${previewTemplate.category}.label`, {
                    defaultValue: EXAM_SHEET_CATEGORIES[previewTemplate.category]?.label,
                  })}{' '}
                  ({previewTemplate.code})
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  {previewTemplate.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <p className="font-medium text-slate-800">
                {previewTemplate.shortDescription || previewTemplate.description}
              </p>
              <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-100">
                <span className="font-bold text-blue-900">
                  {t('simplifyEvaluation.templates.pedagogicalObjectivePrefix')}
                </span>
                <span className="text-blue-950">
                  {previewTemplate.pedagogicalObjective || previewTemplate.objective}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500">
                    {t('simplifyEvaluation.templates.previewStatQuestions')}
                  </div>
                  <div className="font-bold text-sm text-slate-900">
                    {previewTemplate.totalQuestions ?? previewTemplate.defaultQuestionCount}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500">
                    {t('simplifyEvaluation.templates.previewStatDuration')}
                  </div>
                  <div className="font-bold text-sm text-slate-900">
                    {previewTemplate.defaultDurationMinutes} min
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500">
                    {t('simplifyEvaluation.templates.previewStatScale')}
                  </div>
                  <div className="font-bold text-sm text-slate-900">
                    /{previewTemplate.defaultMaxScore} pts
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500">
                    {t('simplifyEvaluation.templates.previewStatPdfStyle')}
                  </div>
                  <div className="font-bold text-xs text-slate-900">
                    {t(`simplifyEvaluation.printStyles.${previewTemplate.printStyle}.label`, {
                      defaultValue: PRINTABLE_STYLE_META[previewTemplate.printStyle]?.label,
                    })}
                  </div>
                </div>
              </div>

              <div>
                <div className="font-bold text-slate-900 mb-1.5">
                  {t('simplifyEvaluation.templates.previewSectionsHeader', {
                    count: previewTemplate.sections.length,
                  })}
                </div>
                <div className="space-y-2">
                  {previewTemplate.sections.map((sec) => {
                    const qm = QUESTION_TYPE_META[sec.questionType];
                    return (
                      <div
                        key={sec.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1"
                      >
                        <div className="flex items-center justify-between font-bold text-slate-900">
                          <span>
                            {qm?.emoji} {sec.title}
                          </span>
                          <span className="text-blue-700">
                            {sec.questionCount} {t('simplifyEvaluation.hub.questionsAbbr')} ×{' '}
                            {sec.pointsPerQuestion} {t('simplifyEvaluation.bank.pointUnit')} ={' '}
                            {sec.totalSectionPoints ?? sec.totalPoints} pts
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">{sec.instructions}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-bold text-slate-800 mb-0.5">
                  {t('simplifyEvaluation.templates.previewGeneralInstructionsHeader')}
                </div>
                <div className="text-slate-600">{previewTemplate.generalInstructions}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(previewTemplate.id)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                >
                  {previewTemplate.isFavorite
                    ? t('simplifyEvaluation.templates.previewFavActive')
                    : t('simplifyEvaluation.templates.previewFavAdd')}
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicateTemplate(previewTemplate.id)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                >
                  {t('simplifyEvaluation.templates.previewDuplicateCustomizeBtn')}
                </button>
              </div>

              <button
                type="button"
                onClick={() => openUseTemplateWizard(previewTemplate)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
              >
                {t('simplifyEvaluation.templates.previewUseBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
