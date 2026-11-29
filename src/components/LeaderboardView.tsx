import React, { useState, useMemo } from 'react';
import { 
  Trophy, 
  Medal, 
  Award, 
  ShieldAlert, 
  ShieldCheck, 
  Search, 
  Clock, 
  Eye, 
  TrendingUp, 
  Users, 
  CheckCircle2, 
  XCircle,
  Filter,
  ArrowUpDown
} from 'lucide-react';
import { CadetSubmission, AssessmentTest } from '../types';

interface LeaderboardViewProps {
  submissions: CadetSubmission[];
  tests: AssessmentTest[];
  currentTestId: string;
  onReviewSubmission: (sub: CadetSubmission) => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  submissions,
  tests,
  currentTestId,
  onReviewSubmission
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'score' | 'time' | 'violations'>('score');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Available unique sections
  const sections = useMemo(() => {
    const set = new Set<string>();
    submissions.forEach(s => {
      if (s.section) set.add(s.section);
    });
    return Array.from(set).sort();
  }, [submissions]);

  // Ranked & Filtered submissions
  const rankedSubmissions = useMemo(() => {
    let list = [...submissions];

    // Filter by test
    if (currentTestId !== 'all') {
      list = list.filter(s => s.testId === currentTestId);
    }

    // Filter by section
    if (sectionFilter !== 'all') {
      list = list.filter(s => s.section === sectionFilter);
    }

    // Filter by search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(s => 
        s.cadetName.toLowerCase().includes(q) || 
        s.cadetId.toLowerCase().includes(q) ||
        (s.section && s.section.toLowerCase().includes(q))
      );
    }

    // Sort
    list.sort((a, b) => {
      if (sortBy === 'score') {
        if (b.percentage !== a.percentage) {
          return sortOrder === 'desc' ? b.percentage - a.percentage : a.percentage - b.percentage;
        }
        // Tie-breaker: totalScore
        if (b.totalScore !== a.totalScore) {
          return sortOrder === 'desc' ? b.totalScore - a.totalScore : a.totalScore - b.totalScore;
        }
        // Second tie-breaker: fewest violations
        return a.violationCount - b.violationCount;
      } else if (sortBy === 'violations') {
        return sortOrder === 'desc' ? b.violationCount - a.violationCount : a.violationCount - b.violationCount;
      } else if (sortBy === 'time') {
        const timeA = new Date(a.submittedAt).getTime() - new Date(a.startedAt).getTime();
        const timeB = new Date(b.submittedAt).getTime() - new Date(b.startedAt).getTime();
        return sortOrder === 'desc' ? timeB - timeA : timeA - timeB;
      }
      return 0;
    });

    return list;
  }, [submissions, currentTestId, sectionFilter, searchQuery, sortBy, sortOrder]);

  // Statistics for the leaderboard
  const topScore = rankedSubmissions.length > 0 ? Math.max(...rankedSubmissions.map(s => s.percentage)) : 0;
  const averageScore = rankedSubmissions.length > 0
    ? Math.round(rankedSubmissions.reduce((acc, s) => acc + s.percentage, 0) / rankedSubmissions.length)
    : 0;
  const distinctionCount = rankedSubmissions.filter(s => s.percentage >= 90).length;
  const cleanIntegrityCount = rankedSubmissions.filter(s => s.violationCount === 0).length;

  const getRankBadge = (index: number) => {
    if (index === 0) {
      return (
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-amber-100 text-amber-800 border-2 border-amber-400 font-mono font-bold text-sm shadow-xs">
          <Trophy className="w-4 h-4 text-amber-600" />
        </span>
      );
    }
    if (index === 1) {
      return (
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-slate-200 text-slate-800 border-2 border-slate-400 font-mono font-bold text-sm shadow-xs">
          <Medal className="w-4 h-4 text-slate-600" />
        </span>
      );
    }
    if (index === 2) {
      return (
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-amber-50 text-amber-900 border-2 border-amber-600/50 font-mono font-bold text-sm shadow-xs">
          <Award className="w-4 h-4 text-amber-700" />
        </span>
      );
    }
    return (
      <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-mono font-bold text-xs border border-slate-200">
        #{index + 1}
      </span>
    );
  };

  const getDurationText = (startedAt: string, submittedAt: string) => {
    try {
      const diffMs = new Date(submittedAt).getTime() - new Date(startedAt).getTime();
      if (isNaN(diffMs) || diffMs <= 0) return '—';
      const mins = Math.floor(diffMs / 60000);
      const secs = Math.floor((diffMs % 60000) / 1000);
      return `${mins}m ${secs}s`;
    } catch {
      return '—';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Benchmarks */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            Top Cohort Score
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-amber-600 font-mono">
            {topScore}%
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            Highest individual result
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-blue-500" />
            Mean Cohort Score
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-blue-600 font-mono">
            {averageScore}%
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            Average across {rankedSubmissions.length} cadets
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-emerald-500" />
            Academic Distinction
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-emerald-600 font-mono">
            {distinctionCount}
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            Cadets scoring ≥ 90%
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
            Flawless Integrity
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-indigo-600 font-mono">
            {rankedSubmissions.length > 0 ? Math.round((cleanIntegrityCount / rankedSubmissions.length) * 100) : 0}%
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            {cleanIntegrityCount} of {rankedSubmissions.length} zero violations
          </p>
        </div>
      </div>

      {/* Podium for Top 3 Performers (if at least 3 submissions) */}
      {rankedSubmissions.length >= 3 && (
        <div className="bg-gradient-to-b from-slate-900 to-slate-950 text-white p-6 rounded-lg border border-slate-800 shadow-sm">
          <div className="text-center mb-6">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
              Cadet Honor Roll
            </span>
            <h2 className="text-lg font-bold tracking-tight text-white mt-0.5">
              Top Academic Performers Podium
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl mx-auto items-end">
            {/* 2nd Place */}
            <div className="order-2 md:order-1 bg-slate-800/80 border border-slate-700 rounded-lg p-4 text-center space-y-2 flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-slate-700 border-2 border-slate-400 flex items-center justify-center text-slate-200 font-bold font-mono">
                2
              </div>
              <p className="text-sm font-bold text-white truncate max-w-full">
                {rankedSubmissions[1].cadetName}
              </p>
              <p className="text-xs font-mono text-slate-400">
                {rankedSubmissions[1].cadetId} • {rankedSubmissions[1].section}
              </p>
              <div className="text-xl font-bold font-mono text-slate-200">
                {rankedSubmissions[1].percentage}%
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-700 text-slate-300">
                {rankedSubmissions[1].totalScore} / {rankedSubmissions[1].maxScore} pts
              </span>
            </div>

            {/* 1st Place (Center & Elevated) */}
            <div className="order-1 md:order-2 bg-slate-800 border-2 border-amber-500 rounded-lg p-5 text-center space-y-2.5 flex flex-col items-center shadow-lg relative transform md:-translate-y-2">
              <div className="absolute -top-3 bg-amber-500 text-slate-950 text-[10px] font-mono font-bold uppercase px-2.5 py-0.5 rounded-full tracking-wider flex items-center gap-1">
                <Trophy className="w-3 h-3" /> Class Valedictorian
              </div>
              <div className="w-14 h-14 rounded-full bg-amber-500/20 border-2 border-amber-400 flex items-center justify-center text-amber-300 font-bold font-mono text-lg mt-1">
                1
              </div>
              <p className="text-base font-bold text-white truncate max-w-full">
                {rankedSubmissions[0].cadetName}
              </p>
              <p className="text-xs font-mono text-slate-300">
                {rankedSubmissions[0].cadetId} • {rankedSubmissions[0].section}
              </p>
              <div className="text-3xl font-extrabold font-mono text-amber-400">
                {rankedSubmissions[0].percentage}%
              </div>
              <span className="text-xs font-mono px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 font-bold">
                {rankedSubmissions[0].totalScore} / {rankedSubmissions[0].maxScore} pts
              </span>
            </div>

            {/* 3rd Place */}
            <div className="order-3 bg-slate-800/80 border border-slate-700 rounded-lg p-4 text-center space-y-2 flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-slate-700 border-2 border-amber-700/60 flex items-center justify-center text-amber-200 font-bold font-mono">
                3
              </div>
              <p className="text-sm font-bold text-white truncate max-w-full">
                {rankedSubmissions[2].cadetName}
              </p>
              <p className="text-xs font-mono text-slate-400">
                {rankedSubmissions[2].cadetId} • {rankedSubmissions[2].section}
              </p>
              <div className="text-xl font-bold font-mono text-amber-200">
                {rankedSubmissions[2].percentage}%
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-700 text-slate-300">
                {rankedSubmissions[2].totalScore} / {rankedSubmissions[2].maxScore} pts
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="bg-white p-4 rounded-md border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ranked cadet or service ID..."
            className="w-full pl-9 pr-4 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto text-xs font-mono">
          {sections.length > 1 && (
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Section:</span>
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-xs font-mono font-medium text-slate-800 focus:outline-none focus:border-blue-500"
              >
                <option value="all">All Sections</option>
                {sections.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-xs font-mono font-medium text-slate-800 focus:outline-none focus:border-blue-500"
            >
              <option value="score">Rank by Score</option>
              <option value="violations">Sort by Violations</option>
              <option value="time">Sort by Duration</option>
            </select>
            <button
              type="button"
              onClick={() => setSortOrder(prev => prev === 'desc' ? 'asc' : 'desc')}
              className="p-1.5 border border-slate-200 rounded bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
              title={`Order: ${sortOrder.toUpperCase()}`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Leaderboard Table */}
      <div className="bg-white rounded-md border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="py-3 px-4 font-mono font-bold text-[11px] uppercase tracking-wider text-center w-16">
                  Rank
                </th>
                <th className="py-3 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">
                  Cadet Official Roster
                </th>
                <th className="py-3 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">
                  Section
                </th>
                <th className="py-3 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">
                  Time Taken
                </th>
                <th className="py-3 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">
                  Score & Percentile
                </th>
                <th className="py-3 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">
                  Integrity Audit
                </th>
                <th className="py-3 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">
                  Outcome
                </th>
                <th className="py-3 px-4 text-right font-mono font-bold text-[11px] uppercase tracking-wider">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono">
              {rankedSubmissions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No submissions recorded yet for this assessment leaderboard.
                  </td>
                </tr>
              ) : (
                rankedSubmissions.map((sub, idx) => {
                  const duration = getDurationText(sub.startedAt, sub.submittedAt);
                  const isTop3 = idx < 3;
                  const isDistinction = sub.percentage >= 90;
                  const isPassed = sub.passed;

                  return (
                    <tr 
                      key={sub.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        idx === 0 ? 'bg-amber-50/40' : idx === 1 ? 'bg-slate-50/50' : idx === 2 ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      {/* Rank */}
                      <td className="py-3 px-4 text-center">
                        {getRankBadge(idx)}
                      </td>

                      {/* Cadet */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 text-xs">
                          {sub.cadetName}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {sub.cadetId}
                        </div>
                      </td>

                      {/* Section */}
                      <td className="py-3 px-4 text-slate-700">
                        <span className="px-2 py-0.5 bg-slate-100 rounded text-[11px] font-medium border border-slate-200">
                          {sub.section || 'Platoon N/A'}
                        </span>
                      </td>

                      {/* Duration */}
                      <td className="py-3 px-4 text-slate-600 text-[11px]">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {duration}
                        </span>
                      </td>

                      {/* Score */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className={`text-sm font-bold ${
                            isDistinction ? 'text-amber-600' : isPassed ? 'text-emerald-600' : 'text-rose-600'
                          }`}>
                            {sub.percentage}%
                          </span>
                          <span className="text-[11px] text-slate-400">
                            ({sub.totalScore}/{sub.maxScore} pts)
                          </span>
                        </div>
                        {/* Visual mini-bar */}
                        <div className="w-28 bg-slate-200 h-1.5 rounded-full overflow-hidden mt-1">
                          <div 
                            className={`h-full rounded-full ${
                              isDistinction ? 'bg-amber-500' : isPassed ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, sub.percentage))}%` }}
                          />
                        </div>
                      </td>

                      {/* Integrity */}
                      <td className="py-3 px-4">
                        {sub.violationCount === 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            <ShieldCheck className="w-3 h-3" />
                            Clean
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                            <ShieldAlert className="w-3 h-3" />
                            {sub.violationCount} {sub.violationCount === 1 ? 'Strike' : 'Strikes'}
                          </span>
                        )}
                      </td>

                      {/* Status / Outcome */}
                      <td className="py-3 px-4">
                        {isDistinction ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                            <Award className="w-3 h-3 text-amber-600" />
                            Distinction
                          </span>
                        ) : isPassed ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Passed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-800 bg-rose-100 px-2 py-0.5 rounded border border-rose-300">
                            <XCircle className="w-3 h-3 text-rose-600" />
                            Deficient
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onReviewSubmission(sub)}
                          className="px-2.5 py-1 text-[11px] font-mono font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Review</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
