import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import { TestQuestion } from '../../types';
import { ALL_CLASSES } from '../../constants/academic';
import {
  Database,
  Sparkles,
  Plus,
  Trash2,
  Search,
  Check,
  X,
  AlertCircle,
  Loader2,
  BookOpen,
} from 'lucide-react';

interface QuestionBankModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSubject?: string;
  defaultClass?: string;
  selectionMode?: boolean;
  onImportQuestions?: (questions: TestQuestion[]) => void;
}

interface BankItem {
  id: string;
  subject: string;
  chapter: string;
  class_name: string;
  difficulty: 'easy' | 'medium' | 'hard';
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  positive_marks: number;
  negative_marks: number;
  explanation?: string;
  created_by_name?: string;
  created_at?: string;
}

export const QuestionBankModal: React.FC<QuestionBankModalProps> = ({
  isOpen,
  onClose,
  defaultSubject = 'Physics',
  defaultClass = 'Class 12',
  selectionMode = false,
  onImportQuestions,
}) => {
  const [items, setItems] = useState<BankItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<'browse' | 'add' | 'ai'>('browse');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [filterSubject, setFilterSubject] = useState('All');
  const [filterDifficulty, setFilterDifficulty] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Manual Add State
  const [newSubject, setNewSubject] = useState(defaultSubject || 'Physics');
  const [newClass, setNewClass] = useState(defaultClass || 'All Classes');
  const [newChapter, setNewChapter] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [newQuestionText, setNewQuestionText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctOpt, setCorrectOpt] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [posMarks, setPosMarks] = useState(4);
  const [negMarks, setNegMarks] = useState(1);
  const [explanation, setExplanation] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  // AI Generator State
  const [aiTopic, setAiTopic] = useState('');
  const [aiSubject, setAiSubject] = useState(defaultSubject || 'Physics');
  const [aiClass, setAiClass] = useState(defaultClass || 'Class 12');
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [aiCount, setAiCount] = useState(5);
  const [aiGenerating, setAiGenerating] = useState(false);

  const loadBank = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.teacher.getQuestionBank({
        subject: filterSubject !== 'All' ? filterSubject : undefined,
        difficulty: filterDifficulty !== 'All' ? filterDifficulty : undefined,
        search: searchQuery.trim() || undefined,
      });
      setItems(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to load Question Bank.' });
    } finally {
      setLoading(false);
    }
  }, [filterSubject, filterDifficulty, searchQuery]);

  useEffect(() => {
    if (isOpen) {
      loadBank();
      setBanner(null);
      setSelectedIds({});
    }
  }, [isOpen, loadBank]);

  if (!isOpen) return null;

  const selectedList = items.filter((item) => selectedIds[item.id]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleImportSelected = () => {
    if (!onImportQuestions || selectedList.length === 0) return;
    const mapped: TestQuestion[] = selectedList.map((item) => ({
      section: item.subject || defaultSubject,
      question_type: 'mcq',
      question_text: item.question_text,
      option_a: item.option_a,
      option_b: item.option_b,
      option_c: item.option_c,
      option_d: item.option_d,
      correct_option: item.correct_option,
      marks: item.positive_marks || 4,
      positive_marks: item.positive_marks || 4,
      negative_marks: item.negative_marks ?? 1,
      explanation: item.explanation || '',
    }));
    onImportQuestions(mapped);
    onClose();
  };

  const handleAddManualQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText.trim() || !optA.trim() || !optB.trim()) {
      setBanner({ type: 'error', text: 'Question statement, Option A, and Option B are required.' });
      return;
    }

    setSavingManual(true);
    setBanner(null);
    try {
      await api.teacher.addQuestionBankItems({
        subject: newSubject.trim() || 'General',
        chapter: newChapter.trim() || 'General',
        class_name: newClass,
        difficulty: newDifficulty,
        question_text: newQuestionText.trim(),
        option_a: optA.trim(),
        option_b: optB.trim(),
        option_c: optC.trim() || 'None of these',
        option_d: optD.trim() || 'All of these',
        correct_option: correctOpt,
        positive_marks: Number(posMarks) || 4,
        negative_marks: Number(negMarks) || 0,
        explanation: explanation.trim(),
      });
      setNewQuestionText('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setExplanation('');
      setBanner({ type: 'success', text: 'Question saved to Question Bank.' });
      setActiveTab('browse');
      await loadBank();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Unable to save question.' });
    } finally {
      setSavingManual(false);
    }
  };

  const handleAiGenerateToBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiTopic.trim()) {
      setBanner({ type: 'error', text: 'Please enter a chapter or topic for AI generation.' });
      return;
    }
    setAiGenerating(true);
    setBanner(null);
    try {
      const res = await api.teacher.aiGenerateTestQuestions({
        topic: aiTopic.trim(),
        subject: aiSubject,
        class_name: aiClass,
        difficulty: aiDifficulty,
        count: aiCount,
        positive_marks: 4,
        negative_marks: 1,
        save_to_bank: true,
      });
      setBanner({
        type: 'success',
        text: `Generated and saved ${res.saved_to_bank_count || res.questions.length} MCQs into Question Bank.`,
      });
      setAiTopic('');
      setActiveTab('browse');
      await loadBank();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'AI question generation failed.' });
    } finally {
      setAiGenerating(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await api.teacher.deleteQuestionBankItem(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Delete failed.' });
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {selectionMode ? 'Import from School Question Bank' : 'School Question Bank & AI MCQ Studio'}
              </h2>
              <p className="text-xs text-slate-500">
                Build reusable chapter-wise questions or generate aligned MCQs using AI.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-slate-200/70 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'browse' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Browse ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('add')}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'add' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                + Add MCQ
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ai')}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors cursor-pointer ${
                  activeTab === 'ai' ? 'bg-indigo-600 text-white shadow-xs' : 'text-indigo-700 hover:bg-indigo-50'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Generate</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Status Banner */}
        {banner && (
          <div
            className={`mx-5 mt-4 px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{banner.text}</span>
            </div>
            <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {activeTab === 'browse' && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="sm:col-span-2 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search question statement or chapter..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <select
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="All">All Subjects</option>
                  <option value="Physics">Physics</option>
                  <option value="Chemistry">Chemistry</option>
                  <option value="Mathematics">Mathematics</option>
                  <option value="Biology">Biology</option>
                  <option value="Science">Science</option>
                  <option value="English">English</option>
                  <option value="Social Science">Social Science</option>
                </select>
                <select
                  value={filterDifficulty}
                  onChange={(e) => setFilterDifficulty(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="All">All Difficulties</option>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              {loading ? (
                <div className="py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading Question Bank...</span>
                </div>
              ) : items.length === 0 ? (
                <div className="py-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-2">
                  <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
                  <h4 className="text-sm font-bold text-slate-800">No Questions in Bank Yet</h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Add MCQs manually or use AI Generate to build your school question repository.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {items.map((item) => {
                    const isChecked = !!selectedIds[item.id];
                    return (
                      <div
                        key={item.id}
                        className={`p-4 rounded-xl border transition-all ${
                          isChecked ? 'bg-indigo-50/50 border-indigo-300' : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 flex-1">
                            {selectionMode && (
                              <button
                                type="button"
                                onClick={() => toggleSelect(item.id)}
                                className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                                  isChecked
                                    ? 'bg-indigo-600 border-indigo-600 text-white'
                                    : 'bg-white border-slate-300 text-transparent hover:border-indigo-400'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <div className="space-y-2 flex-1">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                <span className="font-bold text-indigo-700">{item.subject}</span>
                                <span>•</span>
                                <span className="font-medium text-slate-700">{item.chapter}</span>
                                <span>•</span>
                                <span>{item.class_name}</span>
                                <span>•</span>
                                <span className="uppercase font-semibold">{item.difficulty}</span>
                                <span>•</span>
                                <span className="font-mono">+{item.positive_marks} / -{item.negative_marks}</span>
                              </div>

                              <p className="text-xs sm:text-sm font-semibold text-slate-900 whitespace-pre-wrap">
                                {item.question_text}
                              </p>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                                {(['A', 'B', 'C', 'D'] as const).map((k) => {
                                  const optVal = (item as any)[`option_${k.toLowerCase()}`];
                                  const isAns = item.correct_option === k;
                                  return (
                                    <div
                                      key={k}
                                      className={`px-2.5 py-1.5 rounded-lg border ${
                                        isAns
                                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold'
                                          : 'bg-slate-50 border-slate-200 text-slate-700'
                                      }`}
                                    >
                                      <span className="font-bold mr-1.5">{k}.</span>
                                      {optVal}
                                    </div>
                                  );
                                })}
                              </div>

                              {item.explanation && (
                                <p className="text-[11px] text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">
                                  <strong className="text-slate-800">Solution:</strong> {item.explanation}
                                </p>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item.id)}
                            title="Delete from bank"
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'add' && (
            <form onSubmit={handleAddManualQuestion} className="space-y-4 max-w-3xl mx-auto">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Subject *</label>
                  <input
                    type="text"
                    required
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    placeholder="e.g. Physics"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Chapter / Topic</label>
                  <input
                    type="text"
                    value={newChapter}
                    onChange={(e) => setNewChapter(e.target.value)}
                    placeholder="e.g. Electrostatics"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Class</label>
                  <select
                    value={newClass}
                    onChange={(e) => setNewClass(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  >
                    <option value="All Classes">All Classes</option>
                    {ALL_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Difficulty</label>
                  <select
                    value={newDifficulty}
                    onChange={(e) => setNewDifficulty(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Question Statement *</label>
                <textarea
                  required
                  rows={3}
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  placeholder="Enter MCQ statement..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { key: 'A' as const, val: optA, set: setOptA, req: true },
                  { key: 'B' as const, val: optB, set: setOptB, req: true },
                  { key: 'C' as const, val: optC, set: setOptC, req: false },
                  { key: 'D' as const, val: optD, set: setOptD, req: false },
                ].map((opt) => (
                  <div key={opt.key} className="flex items-center gap-2 border border-slate-200 rounded-xl p-2 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => setCorrectOpt(opt.key)}
                      className={`w-7 h-7 rounded-lg text-xs font-bold shrink-0 cursor-pointer ${
                        correctOpt === opt.key ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-300 text-slate-700'
                      }`}
                    >
                      {opt.key}
                    </button>
                    <input
                      type="text"
                      required={opt.req}
                      value={opt.val}
                      onChange={(e) => opt.set(e.target.value)}
                      placeholder={`Option ${opt.key}`}
                      className="flex-1 bg-transparent text-xs focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Positive Marks</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={posMarks}
                    onChange={(e) => setPosMarks(Number(e.target.value) || 4)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Negative Marks</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={negMarks}
                    onChange={(e) => setNegMarks(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Correct Option</label>
                  <div className="px-3 py-2 text-xs font-bold bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800">
                    Option {correctOpt}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Solution Explanation</label>
                <textarea
                  rows={2}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Step-by-step explanation shown after test submission..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingManual}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{savingManual ? 'Saving...' : 'Save Question to Bank'}</span>
                </button>
              </div>
            </form>
          )}

          {activeTab === 'ai' && (
            <form onSubmit={handleAiGenerateToBank} className="space-y-4 max-w-2xl mx-auto bg-slate-50 p-5 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 text-indigo-900">
                <Sparkles className="w-5 h-5 text-indigo-600" />
                <h3 className="text-sm font-bold">AI Chapter-Wise MCQ Generator</h3>
              </div>
              <p className="text-xs text-slate-600">
                Generate exam-grade MCQs with 4 options, correct answer key, and explanations directly into your Question Bank.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Subject *</label>
                  <input
                    type="text"
                    required
                    value={aiSubject}
                    onChange={(e) => setAiSubject(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target Class</label>
                  <select
                    value={aiClass}
                    onChange={(e) => setAiClass(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  >
                    <option value="All Classes">All Classes</option>
                    {ALL_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Chapter / Specific Topic *</label>
                <input
                  type="text"
                  required
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder="e.g. Electromagnetic Induction & Lenz Law"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Difficulty</label>
                  <select
                    value={aiDifficulty}
                    onChange={(e) => setAiDifficulty(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  >
                    <option value="easy">Easy (Foundation)</option>
                    <option value="medium">Medium (Board / JEE Main)</option>
                    <option value="hard">Hard (Competitive / Advanced)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Number of Questions</label>
                  <select
                    value={aiCount}
                    onChange={(e) => setAiCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  >
                    <option value={3}>3 Questions</option>
                    <option value={5}>5 Questions</option>
                    <option value={10}>10 Questions</option>
                    <option value={15}>15 Questions</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={aiGenerating}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  {aiGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{aiGenerating ? 'Generating MCQs...' : 'Generate & Save to Bank'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer when in selection mode */}
        {selectionMode && activeTab === 'browse' && (
          <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
            <span className="text-xs font-medium text-slate-600">
              {selectedList.length} question{selectedList.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleImportSelected}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Import {selectedList.length > 0 ? `(${selectedList.length})` : ''} into Test
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
