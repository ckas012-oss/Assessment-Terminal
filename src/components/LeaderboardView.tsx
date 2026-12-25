/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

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
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
          <Trophy className="w-3.5 h-3.5" />
        </span>
      );
    }
    if (index === 1) {
      return (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-ocean-50 text-ocean-700 border border-ocean-200">
          <Medal className="w-3.5 h-3.5" />
        </span>
      );
    }
    if (index === 2) {
      return (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
          <Award className="w-3.5 h-3.5" />
        </span>
      );
    }
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 text-slate-500 font-mono tabular-nums text-xs font-medium">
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
      {/* Hairline-Divided Benchmarks Strip */}
      <div className="bg-white rounded-2xl border border-ocean-200/80 shadow-xs grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-ocean-100 overflow-hidden">
        <div className="p-5">
          <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            Top score
          </span>
          <p className="text-2xl sm:text-3xl font-semibold text-ocean-950 font-mono tabular-nums mt-1.5">
            {topScore}%
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Highest individual result</p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-ocean-500" />
            Mean score
          </span>
          <p className="text-2xl sm:text-3xl font-semibold text-ocean-950 font-mono tabular-nums mt-1.5">
            {averageScore}%
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            Across {rankedSubmissions.length} cadets
          </p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-emerald-600" />
            Distinction
          </span>
          <p className="text-2xl sm:text-3xl font-semibold text-emerald-700 font-mono tabular-nums mt-1.5">
            {distinctionCount}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Scoring 90% or higher</p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-ocean-600" />
            Clean integrity
          </span>
          <p className="text-2xl sm:text-3xl font-semibold text-ocean-950 font-mono tabular-nums mt-1.5">
            {rankedSubmissions.length > 0 ? Math.round((cleanIntegrityCount / rankedSubmissions.length) * 100) : 0}%
          </p>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            {cleanIntegrityCount} of {rankedSubmissions.length} zero strikes
          </p>
        </div>
      </div>

      {/* Light Minimalist Honor Roll Podium */}
      {rankedSubmissions.length >= 3 && (
        <div className="bg-white p-6 sm:p-7 rounded-2xl border border-ocean-200/80 shadow-xs">
          <div className="text-center mb-6">
            <span className="text-xs font-medium text-ocean-600">Cadet honor roll</span>
            <h2 className="text-lg font-semibold tracking-tight text-ocean-950 mt-0.5">
              Top academic performers
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl mx-auto items-end">
            {/* 2nd Place */}
            <div className="order-2 md:order-1 bg-ocean-50/60 border border-ocean-200/80 rounded-xl p-5 text-center space-y-2 flex flex-col items-center">
              <div className="w-9 h-9 rounded-full bg-white border border-ocean-200 flex items-center justify-center text-ocean-800 font-semibold font-mono text-sm">
                2
              </div>
              <p className="text-sm font-semibold text-ocean-950 truncate max-w-full">
                {rankedSubmissions[1].cadetName}
              </p>
              <p className="text-xs font-mono text-slate-500">
                {rankedSubmissions[1].cadetId} · {rankedSubmissions[1].section}
              </p>
              <div className="text-2xl font-semibold font-mono tabular-nums text-ocean-950 pt-1">
                {rankedSubmissions[1].percentage}%
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {rankedSubmissions[1].totalScore} / {rankedSubmissions[1].maxScore} pts
              </span>
            </div>

            {/* 1st Place */}
            <div className="order-1 md:order-2 bg-ocean-900 border border-ocean-800 rounded-xl p-6 text-center space-y-2 flex flex-col items-center text-white">
              <div className="inline-flex items-center gap-1 text-xs font-medium text-amber-300">
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                <span>Top performer</span>
              </div>
              <div className="w-11 h-11 rounded-full bg-ocean-800 border border-ocean-600 flex items-center justify-center text-white font-semibold font-mono text-base">
                1
              </div>
              <p className="text-base font-semibold text-white truncate max-w-full">
                {rankedSubmissions[0].cadetName}
              </p>
              <p className="text-xs font-mono text-ocean-200">
                {rankedSubmissions[0].cadetId} · {rankedSubmissions[0].section}
              </p>
              <div className="text-3xl font-semibold font-mono tabular-nums text-white pt-1">
                {rankedSubmissions[0].percentage}%
              </div>
              <span className="text-xs font-mono tabular-nums text-ocean-200 font-medium">
                {rankedSubmissions[0].totalScore} / {rankedSubmissions[0].maxScore} pts
              </span>
            </div>

            {/* 3rd Place */}
            <div className="order-3 bg-ocean-50/60 border border-ocean-200/80 rounded-xl p-5 text-center space-y-2 flex flex-col items-center">
              <div className="w-9 h-9 rounded-full bg-white border border-ocean-200 flex items-center justify-center text-ocean-800 font-semibold font-mono text-sm">
                3
              </div>
              <p className="text-sm font-semibold text-ocean-950 truncate max-w-full">
                {rankedSubmissions[2].cadetName}
              </p>
              <p className="text-xs font-mono text-slate-500">
                {rankedSubmissions[2].cadetId} · {rankedSubmissions[2].section}
              </p>
              <div className="text-2xl font-semibold font-mono tabular-nums text-ocean-950 pt-1">
                {rankedSubmissions[2].percentage}%
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {rankedSubmissions[2].totalScore} / {rankedSubmissions[2].maxScore} pts
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Leaderboard Table Card with Integrated Filter Bar */}
      <div className="bg-white rounded-2xl border border-ocean-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-ocean-100 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-ocean-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ranked cadet or service ID..."
              className="w-full h-10 pl-9 pr-3.5 text-sm bg-ocean-50/50 border border-ocean-200 rounded-lg text-ocean-950 placeholder:text-slate-400 focus:bg-white focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-500/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {sections.length > 1 && (
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="h-9 bg-white border border-ocean-200 rounded-lg px-3 text-xs text-ocean-950 focus:border-ocean-600 focus:outline-none"
              >
                <option value="all">All sections</option>
                {sections.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'score' | 'time' | 'violations')}
                className="h-9 bg-white border border-ocean-200 rounded-lg px-3 text-xs text-ocean-950 focus:border-ocean-600 focus:outline-none"
              >
                <option value="score">Sort by score</option>
                <option value="violations">Sort by violations</option>
                <option value="time">Sort by duration</option>
              </select>
              <button
                type="button"
                onClick={() => setSortOrder(prev => prev === 'desc' ? 'asc' : 'desc')}
                className="h-9 w-9 border border-ocean-200 rounded-lg bg-white hover:bg-ocean-50 text-ocean-700 inline-flex items-center justify-center cursor-pointer transition-colors"
                title={`Order: ${sortOrder.toUpperCase()}`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-ocean-50/70 border-b border-ocean-200/80 text-ocean-900/70">
                <th className="py-3 px-4 font-medium text-xs text-center w-16">Rank</th>
                <th className="py-3 px-4 font-medium text-xs">Cadet</th>
                <th className="py-3 px-4 font-medium text-xs">Section</th>
                <th className="py-3 px-4 font-medium text-xs">Duration</th>
                <th className="py-3 px-4 font-medium text-xs">Score</th>
                <th className="py-3 px-4 font-medium text-xs">Integrity</th>
                <th className="py-3 px-4 font-medium text-xs">Outcome</th>
                <th className="py-3 px-4 text-right font-medium text-xs">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ocean-100">
              {rankedSubmissions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-slate-400">
                    No submissions recorded yet for this leaderboard.
                  </td>
                </tr>
              ) : (
                rankedSubmissions.map((sub, idx) => {
                  const duration = getDurationText(sub.startedAt, sub.submittedAt);
                  const isDistinction = sub.percentage >= 90;
                  const isPassed = sub.passed;

                  return (
                    <tr
                      key={sub.id}
                      className={`hover:bg-ocean-50/50 transition-colors ${
                        idx === 0 ? 'bg-ocean-50/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 text-center">{getRankBadge(idx)}</td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-ocean-950">{sub.cadetName}</div>
                        <div className="font-mono text-xs text-slate-500">{sub.cadetId}</div>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-700">
                        {sub.section || 'General Deck'}
                      </td>

                      <td className="py-3.5 px-4 text-slate-600 font-mono tabular-nums text-xs">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-ocean-400" />
                          {duration}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span
                            className={`text-sm font-semibold ${
                              isDistinction ? 'text-amber-700' : isPassed ? 'text-ocean-950' : 'text-rose-600'
                            }`}
                          >
                            {sub.percentage}%
                          </span>
                          <span className="text-xs text-slate-400">
                            ({sub.totalScore}/{sub.maxScore})
                          </span>
                        </div>
                        <div className="w-24 bg-ocean-100 h-1.5 rounded-full overflow-hidden mt-1.5">
                          <div
                            className={`h-full rounded-full ${
                              isDistinction ? 'bg-amber-500' : isPassed ? 'bg-ocean-600' : 'bg-rose-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, sub.percentage))}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs">
                        {sub.violationCount === 0 ? (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                            Clean
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-rose-600 font-mono tabular-nums">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            {sub.violationCount} {sub.violationCount === 1 ? 'strike' : 'strikes'}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-xs">
                        {isDistinction ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                            <Award className="w-3.5 h-3.5" />
                            Distinction
                          </span>
                        ) : isPassed ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Passed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-rose-600">
                            <XCircle className="w-3.5 h-3.5" />
                            Deficient
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onReviewSubmission(sub)}
                          className="h-8 px-3 text-xs font-medium text-ocean-900 bg-white hover:bg-ocean-50 border border-ocean-200 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5 text-ocean-600" />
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
