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
    if (pct >= 75) return { label: 'Easy / High Mastery', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    if (pct >= 40) return { label: 'Optimal / Moderate', color: 'text-blue-700 bg-blue-50 border-blue-200' };
    return { label: 'Difficult / Remediation Needed', color: 'text-rose-700 bg-rose-50 border-rose-200' };
  };

  const getDiscriminationLabel = (d: number | null) => {
    if (d === null) return { label: 'Need ≥ 3 Submissions', color: 'text-slate-500 bg-slate-100 border-slate-200' };
    if (d >= 0.40) return { label: `Very Good (D = ${d})`, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    if (d >= 0.20) return { label: `Good (D = ${d})`, color: 'text-blue-700 bg-blue-50 border-blue-200' };
    if (d >= 0.0) return { label: `Marginal (D = ${d})`, color: 'text-amber-700 bg-amber-50 border-amber-200' };
    return { label: `Defective/Review (D = ${d})`, color: 'text-rose-700 bg-rose-50 border-rose-200' };
  };

  if (!activeTest) {
    return (
      <div className="bg-white p-12 text-center rounded-md border border-slate-200 shadow-xs space-y-3 font-mono">
        <HelpCircle className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="text-base font-bold text-slate-700">No Assessment Selected</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Please select a published assessment from the dropdown above to view psychometric item analysis and question diagnostics.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Test Selector Warning if in 'all' view */}
      {currentTestId === 'all' && (
        <div className="bg-amber-50 border border-amber-200 p-4 rounded-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs font-mono">
          <div className="flex items-center gap-2 text-amber-800">
            <Info className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Currently displaying item diagnostics for: <strong>{activeTest.title}</strong> ({activeTest.accessCode})
            </span>
          </div>
          {tests.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-amber-700 text-[11px] uppercase font-bold">Switch Assessment:</span>
              <select
                value={activeTest.id}
                onChange={(e) => onSelectTest(e.target.value)}
                className="bg-white border border-amber-300 rounded px-2 py-1 text-xs text-slate-800 focus:outline-none focus:border-amber-500"
              >
                {tests.map(t => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Overview Analytics Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-blue-500" />
            Total Exam Items
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 font-mono">
            {itemMetrics.length}
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            {activeTest.questions.filter(q => q.format === 'mcq').length} MCQ • {activeTest.questions.filter(q => q.format === 'identification').length} Ident • {activeTest.questions.filter(q => q.format === 'essay').length} Essay
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <PieChart className="w-3.5 h-3.5 text-indigo-500" />
            Mean Item Difficulty
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-indigo-600 font-mono">
            {avgDifficulty}%
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            Overall cohort mastery rate
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            Highest Mastery Item
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-emerald-600 font-mono">
            {easiestItem ? `Q#${easiestItem.index}` : '—'}
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            {easiestItem ? `${easiestItem.difficultyPct}% correct responses` : 'No data'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <TrendingDown className="w-3.5 h-3.5 text-rose-500" />
            Most Challenging Item
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-rose-600 font-mono">
            {hardestItem ? `Q#${hardestItem.index}` : '—'}
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            {hardestItem ? `${hardestItem.difficultyPct}% correct responses` : 'No data'}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-md border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4 font-mono text-xs">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search question stem or number..."
            className="w-full pl-9 pr-4 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Format:</span>
            <select
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Formats</option>
              <option value="mcq">Multiple Choice</option>
              <option value="identification">Identification</option>
              <option value="essay">Bloom's Essay</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Bloom's Level:</span>
            <select
              value={bloomFilter}
              onChange={(e) => setBloomFilter(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Cognitive Levels</option>
              <option value="remembering">Remembering</option>
              <option value="understanding">Understanding</option>
              <option value="applying">Applying</option>
              <option value="analyzing">Analyzing</option>
              <option value="evaluating">Evaluating</option>
              <option value="creating">Creating</option>
            </select>
          </div>
        </div>
      </div>

      {/* Question Item Cards */}
      <div className="space-y-4">
        {filteredMetrics.length === 0 ? (
          <div className="bg-white p-10 text-center rounded-md border border-slate-200 shadow-xs font-mono text-xs text-slate-400">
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
                className="bg-white rounded-md border border-slate-200 shadow-xs overflow-hidden transition-all"
              >
                {/* Item Header */}
                <div 
                  onClick={() => setSelectedQuestionId(prev => prev === question.id ? null : question.id)}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded bg-slate-900 text-white font-mono font-bold text-xs">
                        Item #{index}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] uppercase font-bold border border-slate-200">
                        {question.format.toUpperCase()} • {question.points} {question.points === 1 ? 'pt' : 'pts'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono text-[11px] uppercase font-bold border border-blue-200">
                        Bloom: {question.bloomLevel}
                      </span>
                    </div>

                    {/* Question Text */}
                    <div className="text-sm font-medium text-slate-900 leading-relaxed line-clamp-2">
                      <MathRenderer content={question.stem} />
                    </div>
                  </div>

                  {/* Psychometric Quick Badges */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-mono font-bold text-slate-500 uppercase tracking-wider">
                        Difficulty (p)
                      </div>
                      <div className="text-lg font-mono font-bold text-slate-900">
                        {difficultyPct}%
                      </div>
                    </div>

                    <div className="w-20 bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full ${
                          difficultyPct >= 75 ? 'bg-emerald-500' : difficultyPct >= 40 ? 'bg-blue-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${difficultyPct}%` }}
                      />
                    </div>

                    <span className="text-xs font-mono text-slate-400">
                      {isExpanded ? '▲' : '▼'}
                    </span>
                  </div>
                </div>

                {/* Expanded Details & Distractor Analysis */}
                {isExpanded && (
                  <div className="p-4 sm:p-6 bg-slate-50/60 border-t border-slate-200 space-y-6">
                    {/* Full Question Stem with Math Rendering */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-mono font-bold uppercase tracking-wider text-slate-500">
                        Full Question Statement:
                      </div>
                      <div className="p-3.5 bg-white rounded border border-slate-200 text-sm text-slate-800 leading-relaxed">
                        <MathRenderer content={question.stem} />
                      </div>
                    </div>

                    {/* Psychometric Diagnostics Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
                      <div className="bg-white p-3.5 rounded border border-slate-200 space-y-1">
                        <span className="text-[10px] text-slate-500 uppercase font-bold">Difficulty Index:</span>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold text-slate-900">{difficultyPct}%</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${diffInfo.color}`}>
                            {diffInfo.label}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          {correctCount} of {testSubmissions.length} cadets answered correctly
                        </p>
                      </div>

                      <div className="bg-white p-3.5 rounded border border-slate-200 space-y-1">
                        <span className="text-[10px] text-slate-500 uppercase font-bold">Discrimination Index (D):</span>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${discInfo.color}`}>
                            {discInfo.label}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Calculated comparing upper & lower 27% cohort
                        </p>
                      </div>

                      <div className="bg-white p-3.5 rounded border border-slate-200 space-y-1">
                        <span className="text-[10px] text-slate-500 uppercase font-bold">Response Rate:</span>
                        <div className="text-base font-bold text-slate-900">
                          {testSubmissions.length > 0 ? Math.round((totalAttempted / testSubmissions.length) * 100) : 0}%
                        </div>
                        <p className="text-[10px] text-slate-400">
                          {totalAttempted} attempts logged across cadets
                        </p>
                      </div>
                    </div>

                    {/* Format-Specific Diagnostics */}
                    {question.format === 'mcq' && question.options && (
                      <div className="space-y-3 font-mono">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                          <span>Option & Distractor Frequency Analysis:</span>
                          <span className="text-[10px] text-slate-400 font-normal">
                            (Green border identifies verified correct key)
                          </span>
                        </div>

                        <div className="space-y-2">
                          {question.options.map((opt, optIdx) => {
                            const letter = String.fromCharCode(65 + optIdx);
                            const isCorrectKey = letter === (question.correctAnswer || '').trim().toUpperCase() ||
                              opt.trim().toLowerCase() === (question.correctAnswer || '').trim().toLowerCase();
                            const count = optionCounts[letter] || 0;
                            const pct = testSubmissions.length > 0 ? Math.round((count / testSubmissions.length) * 100) : 0;
                            const isPopularDistractor = !isCorrectKey && pct >= 25;

                            return (
                              <div 
                                key={optIdx}
                                className={`p-3 rounded border flex items-center justify-between gap-3 text-xs transition-colors ${
                                  isCorrectKey 
                                    ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-semibold' 
                                    : isPopularDistractor
                                    ? 'bg-rose-50/60 border-rose-300 text-slate-800'
                                    : 'bg-white border-slate-200 text-slate-700'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                                  <span className={`w-6 h-6 rounded flex items-center justify-center font-bold text-xs shrink-0 ${
                                    isCorrectKey 
                                      ? 'bg-emerald-600 text-white' 
                                      : 'bg-slate-200 text-slate-700'
                                  }`}>
                                    {letter}
                                  </span>
                                  <span className="truncate">
                                    <MathRenderer content={opt} />
                                  </span>
                                  {isCorrectKey && (
                                    <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded ml-2">
                                      <Check className="w-3 h-3" /> Correct Key
                                    </span>
                                  )}
                                  {isPopularDistractor && (
                                    <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded ml-2">
                                      Frequent Misconception ({pct}%)
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-3 shrink-0 text-right">
                                  <span className="text-slate-500 text-xs">
                                    {count} {count === 1 ? 'cadet' : 'cadets'} ({pct}%)
                                  </span>
                                  <div className="w-16 bg-slate-200 h-2 rounded-full overflow-hidden">
                                    <div 
                                      className={`h-full ${isCorrectKey ? 'bg-emerald-500' : isPopularDistractor ? 'bg-rose-500' : 'bg-slate-400'}`}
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
                      <div className="p-3.5 bg-white rounded border border-slate-200 space-y-2 text-xs font-mono">
                        <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                          Official Reference Answer:
                        </span>
                        <div className="text-emerald-700 font-bold bg-emerald-50 p-2 rounded border border-emerald-200">
                          {question.correctAnswer || 'Instructor evaluation criterion'}
                        </div>
                        {question.explanation && (
                          <div className="text-slate-500 text-[11px] mt-1">
                            Key / Explanation: {question.explanation}
                          </div>
                        )}
                      </div>
                    )}

                    {question.format === 'essay' && (
                      <div className="p-3.5 bg-white rounded border border-slate-200 space-y-2 text-xs font-mono">
                        <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                          Bloom’s Taxonomy Evaluation Rubric:
                        </span>
                        <div className="text-slate-700 bg-slate-50 p-2.5 rounded border border-slate-200 leading-relaxed">
                          {question.rubrics && question.rubrics.length > 0 
                            ? question.rubrics.join(' • ') 
                            : 'Instructor assigns scores based on analytical depth, maritime regulatory citations, and procedural clarity.'}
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
