/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import React, { useState, useMemo } from 'react';
import { 
  BarChart3, 
  HelpCircle, 
  CheckCircle2, 
  AlertCircle, 
  TrendingUp, 
  TrendingDown, 
  PieChart, 
  Layers, 
  Search,
  Filter,
  ArrowRight,
  Info,
  Check,
  X
} from 'lucide-react';
import { AssessmentTest, CadetSubmission, Question, QuestionFormat, BloomsLevel } from '../types';
import { MathRenderer } from './MathRenderer';

interface ItemAnalysisViewProps {
  submissions: CadetSubmission[];
  tests: AssessmentTest[];
  currentTestId: string;
  onSelectTest: (testId: string) => void;
}

export const ItemAnalysisView: React.FC<ItemAnalysisViewProps> = ({
  submissions,
  tests,
  currentTestId,
  onSelectTest
}) => {
  const [formatFilter, setFormatFilter] = useState<'all' | QuestionFormat>('all');
  const [bloomFilter, setBloomFilter] = useState<'all' | BloomsLevel>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);

  // Active test to analyze
  const activeTest = useMemo(() => {
    if (currentTestId && currentTestId !== 'all') {
      return tests.find(t => t.id === currentTestId) || null;
    }
    return tests.length > 0 ? tests[0] : null;
  }, [tests, currentTestId]);

  // Submissions strictly for the active test
  const testSubmissions = useMemo(() => {
    if (!activeTest) return [];
    return submissions.filter(s => s.testId === activeTest.id);
  }, [submissions, activeTest]);

  // Upper and lower groups for Discrimination Index calculation (top 27% and bottom 27%)
  const { upperSubmissions, lowerSubmissions } = useMemo(() => {
    if (testSubmissions.length < 3) {
      return { upperSubmissions: [], lowerSubmissions: [] };
    }
    const sorted = [...testSubmissions].sort((a, b) => b.totalScore - a.totalScore);
    const groupSize = Math.max(1, Math.round(sorted.length * 0.27));
    const upper = sorted.slice(0, groupSize);
    const lower = sorted.slice(sorted.length - groupSize);
    return { upperSubmissions: upper, lowerSubmissions: lower };
  }, [testSubmissions]);

  // Comprehensive psychometric analysis per question
  const itemMetrics = useMemo(() => {
    if (!activeTest || !activeTest.questions) return [];

    const totalSubs = testSubmissions.length;

    return activeTest.questions.map((q, idx) => {
      let correctCount = 0;
      let totalAttempted = 0;
      const optionCounts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
      let totalScoreAwarded = 0;

      testSubmissions.forEach(sub => {
        const rawAns = (sub.responses?.[q.id] || '').trim();
        if (rawAns) totalAttempted++;

        if (q.format === 'mcq') {
          const letter = rawAns.toUpperCase();
          if (optionCounts[letter] !== undefined) {
            optionCounts[letter]++;
          } else if (q.options && q.options.length > 0) {
            // Check if cadet answer matched text
            const optIdx = q.options.findIndex(opt => opt.trim().toLowerCase() === rawAns.toLowerCase());
            if (optIdx !== -1) {
              const mappedLetter = String.fromCharCode(65 + optIdx);
              optionCounts[mappedLetter] = (optionCounts[mappedLetter] || 0) + 1;
            }
          }

          // Check if correct
          let isCorrect = letter === (q.correctAnswer || '').trim().toUpperCase();
          if (!isCorrect && q.options) {
            const optIdx = q.options.findIndex(opt => opt.trim().toLowerCase() === (q.correctAnswer || '').trim().toLowerCase());
            if (optIdx !== -1 && letter === String.fromCharCode(65 + optIdx)) {
              isCorrect = true;
            }
          }
          if (isCorrect) correctCount++;
        } else if (q.format === 'identification') {
          const score = sub.identificationScores?.[q.id] !== undefined 
            ? sub.identificationScores[q.id] 
            : (rawAns && q.correctAnswer && rawAns.toLowerCase() === q.correctAnswer.toLowerCase() ? q.points : 0);
          totalScoreAwarded += score;
          if (score > 0) correctCount++;
        } else if (q.format === 'essay') {
          const score = sub.essayScores?.[q.id] || 0;
          totalScoreAwarded += score;
          if (score >= (q.points * 0.75)) correctCount++;
        }
      });

      // Difficulty Index (p-value): percentage correct
      const difficultyPct = totalSubs > 0 
        ? Math.round((correctCount / totalSubs) * 100) 
        : 0;

      // Discrimination Index (D): p(upper) - p(lower)
      let discriminationIndex: number | null = null;
      if (upperSubmissions.length > 0 && lowerSubmissions.length > 0) {
        let upperCorrect = 0;
        let lowerCorrect = 0;

        upperSubmissions.forEach(sub => {
          const raw = (sub.responses?.[q.id] || '').trim().toUpperCase();
          if (q.format === 'mcq') {
            if (raw === (q.correctAnswer || '').trim().toUpperCase()) upperCorrect++;
          } else if (q.format === 'identification') {
            if ((sub.identificationScores?.[q.id] || 0) > 0) upperCorrect++;
          } else {
            if ((sub.essayScores?.[q.id] || 0) >= q.points * 0.75) upperCorrect++;
          }
        });

        lowerSubmissions.forEach(sub => {
          const raw = (sub.responses?.[q.id] || '').trim().toUpperCase();
          if (q.format === 'mcq') {
            if (raw === (q.correctAnswer || '').trim().toUpperCase()) lowerCorrect++;
          } else if (q.format === 'identification') {
            if ((sub.identificationScores?.[q.id] || 0) > 0) lowerCorrect++;
          } else {
            if ((sub.essayScores?.[q.id] || 0) >= q.points * 0.75) lowerCorrect++;
          }
        });

        const pUpper = upperCorrect / upperSubmissions.length;
        const pLower = lowerCorrect / lowerSubmissions.length;
        discriminationIndex = Math.round((pUpper - pLower) * 100) / 100;
      }

      // Mean score for non-MCQ
      const meanScore = totalSubs > 0 ? Math.round((totalScoreAwarded / totalSubs) * 10) / 10 : 0;

      return {
        question: q,
        index: idx + 1,
        totalAttempted,
        correctCount,
        difficultyPct,
        discriminationIndex,
        meanScore,
        optionCounts
      };
    });
  }, [activeTest, testSubmissions, upperSubmissions, lowerSubmissions]);

  // Overall Test Statistics
  const avgDifficulty = itemMetrics.length > 0
    ? Math.round(itemMetrics.reduce((acc, m) => acc + m.difficultyPct, 0) / itemMetrics.length)
    : 0;

  const easiestItem = useMemo(() => {
    if (itemMetrics.length === 0) return null;
    return [...itemMetrics].sort((a, b) => b.difficultyPct - a.difficultyPct)[0];
  }, [itemMetrics]);

  const hardestItem = useMemo(() => {
    if (itemMetrics.length === 0) return null;
    return [...itemMetrics].sort((a, b) => a.difficultyPct - b.difficultyPct)[0];
  }, [itemMetrics]);

  // Filtered item list for display
  const filteredMetrics = useMemo(() => {
    return itemMetrics.filter(m => {
      if (formatFilter !== 'all' && m.question.format !== formatFilter) return false;
      if (bloomFilter !== 'all' && m.question.bloomLevel !== bloomFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const textMatch = m.question.stem.toLowerCase().includes(q);
        const numMatch = m.index.toString() === q;
        if (!textMatch && !numMatch) return false;
      }
      return true;
    });
  }, [itemMetrics, formatFilter, bloomFilter, searchQuery]);

  const getDifficultyLabel = (pct: number) => {
    if (pct >= 75) return { label: 'Easy / High mastery', color: 'text-emerald-700' };
    if (pct >= 40) return { label: 'Optimal / Moderate', color: 'text-ocean-700' };
    return { label: 'Difficult / Review needed', color: 'text-rose-600' };
  };

  const getDiscriminationLabel = (d: number | null) => {
    if (d === null) return { label: 'Need ≥ 3 submissions', color: 'text-slate-500' };
    if (d >= 0.40) return { label: `Very good (D = ${d})`, color: 'text-emerald-700' };
    if (d >= 0.20) return { label: `Good (D = ${d})`, color: 'text-ocean-700' };
    if (d >= 0.0) return { label: `Marginal (D = ${d})`, color: 'text-amber-700' };
    return { label: `Review item (D = ${d})`, color: 'text-rose-600' };
  };

  if (!activeTest) {
    return (
      <div className="bg-white p-12 text-center rounded-2xl border border-ocean-200/80 shadow-xs space-y-2">
        <HelpCircle className="w-7 h-7 text-ocean-400 mx-auto" />
        <h3 className="text-base font-semibold text-ocean-950">No assessment selected</h3>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Select a published assessment from the dropdown above to view psychometric item analysis.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Test Selector Notice if in 'all' view */}
      {currentTestId === 'all' && (
        <div className="bg-ocean-50/80 border border-ocean-200 px-4 py-3 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-ocean-900">
            <Info className="w-4 h-4 text-ocean-600 shrink-0" />
            <span>
              Showing item diagnostics for{' '}
              <strong className="font-semibold text-ocean-950">{activeTest.title}</strong> ({activeTest.accessCode})
            </span>
          </div>
          {tests.length > 1 && (
            <select
              value={activeTest.id}
              onChange={(e) => onSelectTest(e.target.value)}
              className="h-8 bg-white border border-ocean-200 rounded-lg px-2.5 text-xs text-ocean-950 focus:outline-none focus:border-ocean-600"
            >
              {tests.map(t => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Hairline-Divided Overview Analytics Metrics */}
      <div className="bg-white rounded-2xl border border-ocean-200/80 shadow-xs grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-ocean-100 overflow-hidden">
        <div className="p-5">
          <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-ocean-500" />
            Total items
          </span>
          <p className="text-2xl sm:text-3xl font-semibold text-ocean-950 font-mono tabular-nums mt-1.5">
            {itemMetrics.length}
          </p>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            {activeTest.questions.filter(q => q.format === 'mcq').length} MCQ ·{' '}
            {activeTest.questions.filter(q => q.format === 'identification').length} Ident ·{' '}
            {activeTest.questions.filter(q => q.format === 'essay').length} Essay
          </p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
            <PieChart className="w-3.5 h-3.5 text-ocean-500" />
            Mean difficulty
          </span>
          <p className="text-2xl sm:text-3xl font-semibold text-ocean-950 font-mono tabular-nums mt-1.5">
            {avgDifficulty}%
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Cohort mastery rate</p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            Highest mastery
          </span>
          <p className="text-2xl sm:text-3xl font-semibold text-emerald-700 font-mono tabular-nums mt-1.5">
            {easiestItem ? `Q${easiestItem.index}` : '—'}
          </p>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            {easiestItem ? `${easiestItem.difficultyPct}% correct` : 'No data'}
          </p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
            <TrendingDown className="w-3.5 h-3.5 text-rose-500" />
            Most challenging
          </span>
          <p className="text-2xl sm:text-3xl font-semibold text-rose-600 font-mono tabular-nums mt-1.5">
            {hardestItem ? `Q${hardestItem.index}` : '—'}
          </p>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            {hardestItem ? `${hardestItem.difficultyPct}% correct` : 'No data'}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-2xl border border-ocean-200/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-ocean-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search question stem or number..."
            className="w-full h-10 pl-9 pr-3.5 text-sm bg-ocean-50/50 border border-ocean-200 rounded-lg text-ocean-950 placeholder:text-slate-400 focus:bg-white focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-500/15"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value as 'all' | QuestionFormat)}
            className="h-9 bg-white border border-ocean-200 rounded-lg px-3 text-xs text-ocean-950 focus:border-ocean-600 focus:outline-none"
          >
            <option value="all">All formats</option>
            <option value="mcq">Multiple Choice</option>
            <option value="identification">Identification</option>
            <option value="essay">Essay</option>
          </select>

          <select
            value={bloomFilter}
            onChange={(e) => setBloomFilter(e.target.value as 'all' | BloomsLevel)}
            className="h-9 bg-white border border-ocean-200 rounded-lg px-3 text-xs text-ocean-950 focus:border-ocean-600 focus:outline-none"
          >
            <option value="all">All Bloom&apos;s levels</option>
            <option value="remembering">Remembering</option>
            <option value="understanding">Understanding</option>
            <option value="applying">Applying</option>
            <option value="analyzing">Analyzing</option>
            <option value="evaluating">Evaluating</option>
            <option value="creating">Creating</option>
          </select>
        </div>
      </div>

      {/* Question Item Cards */}
      <div className="space-y-3">
        {filteredMetrics.length === 0 ? (
          <div className="bg-white p-10 text-center rounded-2xl border border-ocean-200/80 shadow-xs text-sm text-slate-400">
            No assessment items match the selected filter criteria.
          </div>
        ) : (
          filteredMetrics.map((item) => {
            const { question, index, difficultyPct, discriminationIndex, optionCounts, totalAttempted, correctCount } = item;
            const diffInfo = getDifficultyLabel(difficultyPct);
            const discInfo = getDiscriminationLabel(discriminationIndex);
            const isExpanded = selectedQuestionId === question.id;

            return (
              <div
                key={question.id}
                className="bg-white rounded-2xl border border-ocean-200/80 shadow-xs overflow-hidden transition-colors"
              >
                {/* Item Header */}
                <div
                  onClick={() => setSelectedQuestionId(prev => prev === question.id ? null : question.id)}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:bg-ocean-50/40 transition-colors"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-ocean-950 tabular-nums">
                        Q{index}
                      </span>
                      <span>·</span>
                      <span className="uppercase font-mono text-[11px]">{question.format}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {question.points} {question.points === 1 ? 'pt' : 'pts'}
                      </span>
                      <span>·</span>
                      <span className="capitalize">{question.bloomLevel}</span>
                    </div>

                    <div className="text-sm text-ocean-950 leading-relaxed line-clamp-2">
                      <MathRenderer content={question.stem} />
                    </div>
                  </div>

                  {/* Psychometric Quick Summary */}
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Difficulty</div>
                      <div className="text-base font-mono tabular-nums font-semibold text-ocean-950">
                        {difficultyPct}%
                      </div>
                    </div>

                    <div className="w-20 bg-ocean-100 h-1.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          difficultyPct >= 75 ? 'bg-emerald-500' : difficultyPct >= 40 ? 'bg-ocean-600' : 'bg-rose-500'
                        }`}
                        style={{ width: `${difficultyPct}%` }}
                      />
                    </div>

                    <span className="text-xs text-ocean-500">
                      {isExpanded ? '▲' : '▼'}
                    </span>
                  </div>
                </div>

                {/* Expanded Details & Distractor Analysis */}
                {isExpanded && (
                  <div className="p-5 sm:p-6 bg-ocean-50/50 border-t border-ocean-100 space-y-5">
                    {/* Full Question Stem */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-ocean-900/75">
                        Full question statement
                      </div>
                      <div className="p-4 bg-white rounded-xl border border-ocean-200/80 text-sm text-ocean-950 leading-relaxed">
                        <MathRenderer content={question.stem} />
                      </div>
                    </div>

                    {/* Psychometric Diagnostics Grid */}
                    <div className="bg-white rounded-xl border border-ocean-200/80 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-ocean-100 overflow-hidden">
                      <div className="p-4 space-y-1">
                        <span className="text-xs text-slate-500">Difficulty index</span>
                        <div className="flex items-baseline gap-2">
                          <span className="text-base font-mono tabular-nums font-semibold text-ocean-950">
                            {difficultyPct}%
                          </span>
                          <span className={`text-xs font-medium ${diffInfo.color}`}>
                            {diffInfo.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 font-mono tabular-nums">
                          {correctCount} of {testSubmissions.length} correct
                        </p>
                      </div>

                      <div className="p-4 space-y-1">
                        <span className="text-xs text-slate-500">Discrimination (D)</span>
                        <div className={`text-sm font-medium ${discInfo.color}`}>
                          {discInfo.label}
                        </div>
                        <p className="text-xs text-slate-400">
                          Upper vs. lower 27% cohort
                        </p>
                      </div>

                      <div className="p-4 space-y-1">
                        <span className="text-xs text-slate-500">Response rate</span>
                        <div className="text-base font-mono tabular-nums font-semibold text-ocean-950">
                          {testSubmissions.length > 0 ? Math.round((totalAttempted / testSubmissions.length) * 100) : 0}%
                        </div>
                        <p className="text-xs text-slate-400 font-mono tabular-nums">
                          {totalAttempted} attempts logged
                        </p>
                      </div>
                    </div>

                    {/* Format-Specific Diagnostics */}
                    {question.format === 'mcq' && question.options && (
                      <div className="space-y-2.5">
                        <div className="text-xs font-medium text-ocean-900">
                          Option &amp; distractor frequency
                        </div>

                        <div className="space-y-2">
                          {question.options.map((opt, optIdx) => {
                            const letter = String.fromCharCode(65 + optIdx);
                            const isCorrectKey =
                              letter === (question.correctAnswer || '').trim().toUpperCase() ||
                              opt.trim().toLowerCase() === (question.correctAnswer || '').trim().toLowerCase();
                            const count = optionCounts[letter] || 0;
                            const pct = testSubmissions.length > 0 ? Math.round((count / testSubmissions.length) * 100) : 0;
                            const isPopularDistractor = !isCorrectKey && pct >= 25;

                            return (
                              <div
                                key={optIdx}
                                className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                                  isCorrectKey
                                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950 font-medium'
                                    : isPopularDistractor
                                    ? 'bg-rose-50/60 border-rose-200 text-ocean-950'
                                    : 'bg-white border-ocean-200/80 text-slate-700'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                                  <span
                                    className={`w-6 h-6 rounded-md flex items-center justify-center font-mono font-semibold text-xs shrink-0 ${
                                      isCorrectKey
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-ocean-100/80 text-ocean-800'
                                    }`}
                                  >
                                    {letter}
                                  </span>
                                  <span className="truncate">
                                    <MathRenderer content={opt} />
                                  </span>
                                  {isCorrectKey && (
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0">
                                      <Check className="w-3.5 h-3.5" /> Key
                                    </span>
                                  )}
                                  {isPopularDistractor && (
                                    <span className="text-xs font-medium text-rose-600 shrink-0">
                                      Common misconception ({pct}%)
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-3 shrink-0 text-right font-mono tabular-nums">
                                  <span className="text-slate-500 text-xs">
                                    {count} ({pct}%)
                                  </span>
                                  <div className="w-16 bg-ocean-100 h-1.5 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        isCorrectKey ? 'bg-emerald-500' : isPopularDistractor ? 'bg-rose-500' : 'bg-ocean-500'
                                      }`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {question.format === 'identification' && (
                      <div className="p-4 bg-white rounded-xl border border-ocean-200/80 space-y-2 text-xs">
                        <span className="font-medium text-slate-500 block">
                          Official reference answer
                        </span>
                        <div className="text-emerald-800 font-mono font-semibold bg-emerald-50/70 px-3 py-2 rounded-lg border border-emerald-200">
                          {question.correctAnswer || 'Instructor evaluation criterion'}
                        </div>
                        {question.explanation && (
                          <div className="text-slate-500 mt-1">
                            Explanation: {question.explanation}
                          </div>
                        )}
                      </div>
                    )}

                    {question.format === 'essay' && (
                      <div className="p-4 bg-white rounded-xl border border-ocean-200/80 space-y-2 text-xs">
                        <span className="font-medium text-slate-500 block">
                          Evaluation rubric
                        </span>
                        <div className="text-slate-700 bg-ocean-50/60 p-3 rounded-lg border border-ocean-200/70 leading-relaxed">
                          {question.rubrics && question.rubrics.length > 0
                            ? question.rubrics.join(' · ')
                            : 'Instructor assigns scores based on analytical depth, regulatory citations, and procedural clarity.'}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
