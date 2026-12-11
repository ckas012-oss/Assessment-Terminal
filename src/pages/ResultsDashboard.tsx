import React, { useState, useEffect } from 'react';
import { 
  BarChart3, 
  Search, 
  Filter, 
  Download, 
  ExternalLink, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  Clock, 
  Eye, 
  RefreshCw, 
  BookOpen, 
  Award, 
  User, 
  ShieldAlert,
  Edit3,
  Save,
  ChevronDown,
  Trash2,
  Copy,
  Check,
  Trophy,
  PieChart
} from 'lucide-react';
import { AssessmentTest, CadetSubmission, Question, InstructorSession } from '../types';
import { assessmentApi } from '../services/api';
import { sampleTests, sampleSubmissions } from '../data/sampleTests';
import { exportSessionResultPdf } from '../utils/pdfExport';
import { buildAssessmentPath, getPublicUrl } from '../utils/url';
import { MathRenderer } from '../components/MathRenderer';
import { LeaderboardView } from '../components/LeaderboardView';
import { ItemAnalysisView } from '../components/ItemAnalysisView';

interface ResultsDashboardProps {
  selectedTestId?: string;
  onNavigateToInstructor: () => void;
  onNavigateToAssessment: (testId?: string) => void;
  instructorSession?: InstructorSession | null;
}

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  selectedTestId,
  onNavigateToInstructor,
  onNavigateToAssessment,
  instructorSession
}) => {
  const [tests, setTests] = useState<AssessmentTest[]>([]);
  const [currentTestId, setCurrentTestId] = useState<string>(selectedTestId || 'all');
  const [submissions, setSubmissions] = useState<CadetSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'auto_submitted_violation'>('all');
  const [dashboardView, setDashboardView] = useState<'submissions' | 'leaderboard' | 'item_analysis'>('submissions');

  // Selected Submission for Detailed Review & Manual Grading Drawer
  const [reviewingSubmission, setReviewingSubmission] = useState<CadetSubmission | null>(null);
  const [reviewTest, setReviewTest] = useState<AssessmentTest | null>(null);
  const [identDraftScores, setIdentDraftScores] = useState<Record<string, number>>({});
  const [identDraftFeedback, setIdentDraftFeedback] = useState<Record<string, string>>({});
  const [essayDraftScores, setEssayDraftScores] = useState<Record<string, number>>({});
  const [essayDraftFeedback, setEssayDraftFeedback] = useState<Record<string, string>>({});
  const [isSavingGrade, setIsSavingGrade] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [submissionToDelete, setSubmissionToDelete] = useState<CadetSubmission | null>(null);
  const [isDeletingSubmission, setIsDeletingSubmission] = useState(false);
  const [activeReviewTab, setActiveReviewTab] = useState<'responses' | 'proctoring'>('responses');
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyLink = () => {
    if (!currentTestId || currentTestId === 'all') return;
    const test = tests.find(t => t.id === currentTestId);
    if (!test) return;
    
    const url = getPublicUrl(buildAssessmentPath(test));
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Reset/clear results history scoped to instructor
  const handleResetHistory = async () => {
    const isAll = !currentTestId || currentTestId === 'all';
    const msg = isAll
      ? 'Are you sure you want to reset your cadet results history across your assessments? This will permanently clear your submission logs and reset cohort benchmarks.'
      : 'Are you sure you want to reset results for this specific assessment? This will permanently clear its submission logs.';

    if (!window.confirm(msg)) {
      return;
    }
    setIsResetting(true);
    try {
      await assessmentApi.resetSubmissions(isAll ? 'all' : currentTestId, instructorSession?.email);
      setSubmissions([]);
      setReviewingSubmission(null);
      await loadData();
    } catch (err) {
      console.warn('Error resetting submissions:', err);
    } finally {
      setIsResetting(false);
    }
  };

  // Delete an individual cadet submission record
  const handleConfirmDeleteSubmission = async () => {
    if (!submissionToDelete) return;
    setIsDeletingSubmission(true);
    try {
      await assessmentApi.deleteSubmission(submissionToDelete.id);
      setSubmissions(prev => prev.filter(s => s.id !== submissionToDelete.id));
      if (reviewingSubmission?.id === submissionToDelete.id) {
        setReviewingSubmission(null);
      }
      setSubmissionToDelete(null);
    } catch (err) {
      console.warn('Error deleting submission:', err);
    } finally {
      setIsDeletingSubmission(false);
    }
  };

  // Load all tests and submissions strictly for the current instructor
  const loadData = async () => {
    setLoading(true);
    try {
      const allTests = await assessmentApi.getTests(instructorSession?.email);
      setTests(allTests);

      // Verify currentTestId is valid for this instructor
      let targetId = currentTestId;
      if (currentTestId !== 'all' && !allTests.some(t => t.id === currentTestId)) {
        targetId = allTests.length > 0 ? allTests[0].id : 'all';
        setCurrentTestId(targetId);
      }

      const allSubs = await assessmentApi.getSubmissions(targetId, instructorSession?.email);
      
      const instructorTestIds = new Set(allTests.map(t => t.id));
      const mySubs = allSubs.filter(s => {
        if (instructorSession?.email) {
          const cleanEmail = instructorSession.email.trim().toLowerCase();
          if (s.instructorId) {
            return s.instructorId.trim().toLowerCase() === cleanEmail;
          }
          return s.testId && instructorTestIds.has(s.testId);
        }
        return true;
      });
      setSubmissions(mySubs);
    } catch (err) {
      console.warn('Error loading dashboard:', err);
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentTestId, instructorSession?.email]);

  // Update current test when prop changes
  useEffect(() => {
    if (selectedTestId) {
      setCurrentTestId(selectedTestId);
    }
  }, [selectedTestId]);

  // Active test object
  const activeTest = tests.find(t => t.id === currentTestId) || (tests.length > 0 ? tests[0] : null);

  // Filter submissions
  const filteredSubmissions = submissions.filter(sub => {
    if (currentTestId !== 'all' && sub.testId !== currentTestId) {
      return false;
    }
    if (statusFilter !== 'all' && sub.status !== statusFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = sub.cadetName.toLowerCase().includes(q);
      const matchId = sub.cadetId.toLowerCase().includes(q);
      const matchSection = (sub.section || '').toLowerCase().includes(q);
      if (!matchName && !matchId && !matchSection) return false;
    }
    return true;
  });

  // Calculate cohort statistics
  const totalSubs = filteredSubmissions.length;
  const passedCount = filteredSubmissions.filter(s => s.passed).length;
  const passRate = totalSubs > 0 ? Math.round((passedCount / totalSubs) * 100) : 0;
  const avgScore = totalSubs > 0 
    ? Math.round(filteredSubmissions.reduce((acc, s) => acc + s.percentage, 0) / totalSubs) 
    : 0;
  const totalViolations = filteredSubmissions.reduce((acc, s) => acc + s.violationCount, 0);

  // Open Cadet Review Modal
  const openReviewModal = async (sub: CadetSubmission) => {
    setReviewingSubmission(sub);
    setIdentDraftScores(sub.identificationScores || {});
    setIdentDraftFeedback(sub.identificationFeedback || {});
    setEssayDraftScores(sub.essayScores || {});
    setEssayDraftFeedback(sub.essayFeedback || {});
    setActiveReviewTab('responses');

    const loadedTest = await assessmentApi.getTestById(sub.testId);
    setReviewTest(loadedTest || activeTest);
  };

  // Save manual identification and essay grades
  const handleSaveGrade = async () => {
    if (!reviewingSubmission) return;
    setIsSavingGrade(true);

    try {
      const updated = await assessmentApi.gradeSubmission(
        reviewingSubmission.id,
        {
          identificationScores: identDraftScores,
          identificationFeedback: identDraftFeedback,
          essayScores: essayDraftScores,
          essayFeedback: essayDraftFeedback
        }
      );

      if (updated) {
        setReviewingSubmission(updated);
        // update in list
        setSubmissions(prev => prev.map(s => s.id === updated.id ? updated : s));
        alert('Cadet identification and essay marks updated successfully.');
      } else {
        alert('Grade saved locally.');
      }
    } catch (err: any) {
      alert('Error updating grade: ' + err.message);
    } finally {
      setIsSavingGrade(false);
    }
  };

  // Export Individual Session Result as PDF
  const handleDownloadSessionPdf = (sub?: CadetSubmission) => {
    const targetSub = sub || reviewingSubmission || (filteredSubmissions.length > 0 ? filteredSubmissions[0] : null);
    if (!targetSub) {
      alert('No assessment session available to generate PDF.');
      return;
    }
    const parentTest = tests.find(t => t.id === targetSub.testId) || reviewTest || activeTest || sampleTests[0];
    exportSessionResultPdf(targetSub, parentTest);
  };

  const buildCsvString = () => {
    const headers = ['Cadet Name', 'Cadet ID', 'Section', 'Submission Time', 'Status', 'Violations', 'Score', 'Max Score', 'Percentage', 'Result'];
    const rows = filteredSubmissions.map(s => [
      `"${s.cadetName}"`,
      `"${s.cadetId}"`,
      `"${s.section}"`,
      `"${new Date(s.submittedAt).toLocaleString()}"`,
      `"${s.status}"`,
      s.violationCount,
      s.totalScore,
      s.maxScore,
      `${s.percentage}%`,
      s.passed ? 'PASSED' : 'FAILED'
    ]);
    return [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  };

  // Export CSV
  const handleExportCsv = () => {
    if (filteredSubmissions.length === 0) {
      alert('No submission records to export.');
      return;
    }

    const csvContent = 'data:text/csv;charset=utf-8,' + buildCsvString();
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `CadetEval_Results_${currentTestId}_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-4 bg-blue-600"></span>
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-blue-600">
              Instructor Results Dashboard
            </span>
            <span className="text-xs text-slate-400 font-mono">results.html</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-800 tracking-tight mt-1">
            Cadet Assessment Performance & Submission Logs
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-mono mt-0.5">
            Monitor real-time cadet submissions, verify lockdown proctoring integrity, and review Bloom’s Taxonomy essay scores.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadData}
            className="p-2 border border-slate-200 rounded bg-white hover:bg-slate-50 text-slate-700 transition-colors shadow-xs cursor-pointer"
            title="Refresh submissions"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            id="export-session-pdf-button"
            onClick={() => {
              if (filteredSubmissions.length === 0) {
                alert('No submission session records available for export.');
                return;
              }
              handleDownloadSessionPdf(filteredSubmissions[0]);
            }}
            className="px-4 py-2 border border-blue-300 bg-blue-50/70 hover:bg-blue-100/70 text-blue-900 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 rounded shadow-xs transition-colors cursor-pointer"
            title="Download session result transcript as PDF"
          >
            <Download className="w-4 h-4 text-blue-700" />
            <span>Download Session PDF</span>
          </button>

          <button
            onClick={handleExportCsv}
            className="px-4 py-2 border border-slate-200 rounded bg-white hover:bg-slate-50 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={handleResetHistory}
            disabled={isResetting}
            className="px-4 py-2 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-mono font-bold uppercase tracking-wider rounded flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            title="Reset and clear all cadet submission results history"
          >
            <Trash2 className="w-4 h-4 text-rose-600" />
            <span>{isResetting ? 'Resetting...' : 'Reset Results'}</span>
          </button>

          <button
            onClick={onNavigateToInstructor}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span>New Assessment</span>
          </button>
        </div>
      </div>

      {/* Test Selector Dropdown */}
      <div className="bg-white p-4 rounded-md border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <span className="text-xs font-mono font-bold text-slate-700 uppercase tracking-wider whitespace-nowrap">
            Selected Assessment:
          </span>
          <select
            value={currentTestId}
            onChange={(e) => setCurrentTestId(e.target.value)}
            className="w-full sm:w-80 text-sm font-mono font-semibold bg-slate-50 border border-slate-200 rounded p-2 text-slate-900 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Cohort Assessments ({tests.length} Registered)</option>
            {tests.map(t => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.accessCode})
              </option>
            ))}
          </select>
        </div>

        {activeTest && currentTestId !== 'all' && (
          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
            <span className="bg-slate-100 px-2.5 py-1 rounded text-slate-800 font-bold border border-slate-200">
              Access Code: {activeTest.accessCode}
            </span>
            <button
              onClick={handleCopyLink}
              className="text-slate-600 hover:text-slate-800 font-bold flex items-center gap-1 border-l border-slate-300 pl-2 ml-1 cursor-pointer transition-colors"
              title="Copy Assessment Portal Link"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span className={copiedLink ? "text-emerald-600" : ""}>{copiedLink ? 'Copied Link' : 'Copy Link'}</span>
            </button>
            <button
              onClick={() => onNavigateToAssessment(activeTest.id)}
              className="text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 border-l border-slate-300 pl-2 ml-1 cursor-pointer transition-colors"
            >
              <span>Open Portal</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Navigation View Tabs */}
      <div className="flex border-b border-slate-200 bg-white px-2 pt-2 rounded-t-md shadow-xs">
        <button
          type="button"
          onClick={() => setDashboardView('submissions')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
            dashboardView === 'submissions'
              ? 'border-blue-600 text-blue-600 bg-blue-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Cadet Submissions ({submissions.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setDashboardView('leaderboard')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
            dashboardView === 'leaderboard'
              ? 'border-amber-600 text-amber-600 bg-amber-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Trophy className="w-4 h-4 text-amber-500" />
          <span>Cadet Leaderboard</span>
        </button>

        <button
          type="button"
          onClick={() => setDashboardView('item_analysis')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
            dashboardView === 'item_analysis'
              ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <PieChart className="w-4 h-4 text-indigo-500" />
          <span>Item Analysis & Psychometrics</span>
        </button>
      </div>

      {dashboardView === 'leaderboard' && (
        <LeaderboardView
          submissions={filteredSubmissions}
          tests={tests}
          currentTestId={currentTestId}
          onReviewSubmission={(sub) => openReviewModal(sub)}
        />
      )}

      {dashboardView === 'item_analysis' && (
        <ItemAnalysisView
          submissions={submissions}
          tests={tests}
          currentTestId={currentTestId}
          onSelectTest={(tId) => setCurrentTestId(tId)}
        />
      )}

      {dashboardView === 'submissions' && (
        <>
          {/* Cohort Summary Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
            Total Submissions
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 font-mono">
            {totalSubs}
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            Cadets evaluated in this batch
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
            Passing Rate
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-emerald-600 font-mono">
            {passRate}%
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            {passedCount} of {totalSubs} met threshold
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
            Average Score
          </span>
          <p className="text-2xl sm:text-3xl font-bold text-blue-600 font-mono">
            {avgScore}%
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            Mean cohort performance
          </p>
        </div>

        <div className="bg-white p-5 rounded-md border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
            Lockdown Violations
          </span>
          <p className={`text-2xl sm:text-3xl font-bold font-mono ${
            totalViolations > 0 ? 'text-rose-600' : 'text-slate-900'
          }`}>
            {totalViolations}
          </p>
          <p className="text-[11px] text-slate-400 font-mono">
            Tab switches or fullscreen exits
          </p>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white p-4 rounded-md border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search cadet name, rank, or service ID..."
            className="w-full pl-9 pr-4 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto text-xs font-mono">
          <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">Status:</span>
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              statusFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All ({submissions.length})
          </button>
          <button
            onClick={() => setStatusFilter('completed')}
            className={`px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              statusFilter === 'completed' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Completed
          </button>
          <button
            onClick={() => setStatusFilter('auto_submitted_violation')}
            className={`px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              statusFilter === 'auto_submitted_violation' ? 'bg-rose-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Violation Submissions
          </button>
        </div>
      </div>

      {/* Submissions Table */}
      <div className="bg-white rounded-md border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="py-3.5 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">Cadet Information</th>
                <th className="py-3.5 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">Section / Platoon</th>
                <th className="py-3.5 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">Submission Time</th>
                <th className="py-3.5 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">Completion Status</th>
                <th className="py-3.5 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">Security Audit</th>
                <th className="py-3.5 px-4 font-mono font-bold text-[11px] uppercase tracking-wider">Score / Grade</th>
                <th className="py-3.5 px-4 text-right font-mono font-bold text-[11px] uppercase tracking-wider">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSubmissions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400 font-mono">
                    No cadet submissions found matching the query.
                  </td>
                </tr>
              ) : (
                filteredSubmissions.map((sub) => {
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Cadet Name & ID */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 text-sm">
                          {sub.cadetName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {sub.cadetId}
                        </div>
                      </td>

                      {/* Section */}
                      <td className="py-3.5 px-4 text-slate-700 font-medium">
                        {sub.section || 'General Deck'}
                      </td>

                      {/* Submission Timestamp */}
                      <td className="py-3.5 px-4 text-slate-600 font-mono">
                        <div>{new Date(sub.submittedAt).toLocaleDateString()}</div>
                        <div className="text-[11px] text-slate-400">
                          {new Date(sub.submittedAt).toLocaleTimeString()}
                        </div>
                      </td>

                      {/* Completion Status */}
                      <td className="py-3.5 px-4">
                        {sub.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Completed
                          </span>
                        ) : sub.status === 'auto_submitted_violation' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-rose-50 text-rose-800 border border-rose-300">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            Auto-Terminated (Violation)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-300">
                            Under Review
                          </span>
                        )}
                      </td>

                      {/* Security Audit */}
                      <td className="py-3.5 px-4">
                        {sub.violationCount === 0 ? (
                          <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            0 Infractions (Clean)
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                            {sub.violationCount} Infractions
                          </span>
                        )}
                      </td>

                      {/* Score & Result */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 font-mono text-sm">
                            {sub.totalScore}/{sub.maxScore}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider ${
                            sub.passed ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
                          }`}>
                            {sub.percentage}% • {sub.passed ? 'PASS' : 'FAIL'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          MCQ: {sub.mcqScore} | Ident: {sub.identificationScore} | Essay: {(Object.values(sub.essayScores || {}) as number[]).reduce((a: number, b: number) => a + (Number(b) || 0), 0)}
                        </div>
                      </td>

                      {/* Action */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const parentTest = tests.find(t => t.id === sub.testId) || activeTest || sampleTests[0];
                              exportSessionResultPdf(sub, parentTest);
                            }}
                            className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-700 rounded text-xs font-mono font-bold uppercase tracking-wider transition-colors shadow-2xs cursor-pointer inline-flex items-center gap-1"
                            title={`Download ${sub.cadetName}'s Session Result as PDF`}
                          >
                            <Download className="w-3.5 h-3.5 text-blue-600" />
                            <span className="hidden sm:inline">PDF</span>
                          </button>

                          <button
                            onClick={() => openReviewModal(sub)}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-mono font-bold uppercase tracking-wider transition-colors shadow-xs cursor-pointer inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Review & Grade</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSubmissionToDelete(sub)}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded text-xs font-mono font-bold uppercase tracking-wider transition-colors shadow-2xs cursor-pointer inline-flex items-center gap-1"
                            title={`Delete ${sub.cadetName}'s submission result`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )}

      {/* Detailed Cadet Response Review & Essay Grading Drawer / Modal */}
      {reviewingSubmission && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-md max-w-4xl w-full max-h-[92vh] flex flex-col shadow-lg border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-5 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-slate-800 text-blue-400 border border-slate-700">
                    Receipt: {reviewingSubmission.id}
                  </span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                    reviewingSubmission.passed ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-rose-950 text-rose-400 border border-rose-800'
                  }`}>
                    {reviewingSubmission.percentage}% • {reviewingSubmission.passed ? 'PASSED' : 'FAILED'}
                  </span>
                </div>
                <h3 className="text-xl font-bold mt-1 text-slate-100">
                  {reviewingSubmission.cadetName} ({reviewingSubmission.cadetId})
                </h3>
                <p className="text-xs text-slate-400 font-mono">
                  {reviewingSubmission.section} • Submitted {new Date(reviewingSubmission.submittedAt).toLocaleString()}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  id="modal-download-transcript-button"
                  onClick={() => {
                    if (reviewingSubmission) {
                      const parentTest = reviewTest || tests.find(t => t.id === reviewingSubmission.testId) || sampleTests[0];
                      exportSessionResultPdf(reviewingSubmission, parentTest);
                    }
                  }}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded text-xs font-mono font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="Download session result transcript as PDF"
                >
                  <Download className="w-3.5 h-3.5 text-blue-400" />
                  <span>Download PDF</span>
                </button>

                <button
                  onClick={() => setReviewingSubmission(null)}
                  className="w-8 h-8 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors cursor-pointer text-sm font-bold"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Tab navigation within modal */}
            <div className="flex items-center gap-4 px-6 border-b border-slate-200 bg-slate-50 text-xs font-mono font-bold uppercase tracking-wider text-slate-600">
              <button
                onClick={() => setActiveReviewTab('responses')}
                className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeReviewTab === 'responses'
                    ? 'border-blue-600 text-blue-800'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>Responses & Bloom's Rubrics</span>
              </button>

              <button
                onClick={() => setActiveReviewTab('proctoring')}
                className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeReviewTab === 'proctoring'
                    ? 'border-blue-600 text-blue-800'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Proctoring & Violation Audit Trail ({reviewingSubmission.violationLog?.length || 0})</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              {activeReviewTab === 'responses' ? (
                <div className="space-y-6">
                  {reviewTest ? (
                    reviewTest.questions.map((q, idx) => {
                      const cadetAns = reviewingSubmission.responses?.[q.id] || '';
                      const isMcqCorrect = q.format === 'mcq' && cadetAns.toUpperCase() === (q.correctAnswer || '').toUpperCase();
                      const isIdentCorrect = q.format === 'identification' && cadetAns.toLowerCase().includes((q.correctAnswer || '').toLowerCase());

                      return (
                        <div key={q.id} className="p-4 rounded border border-slate-200 bg-slate-50/60 space-y-3">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded bg-slate-900 text-white text-xs font-mono font-bold flex items-center justify-center">
                                {idx + 1}
                              </span>
                              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                                Bloom's: {q.bloomLevel}
                              </span>
                              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                                {q.format}
                              </span>
                            </div>
                            <span className="text-xs font-mono font-bold text-slate-700">
                              Item Max: {q.points} Pts
                            </span>
                          </div>

                          <div className="text-sm font-bold text-slate-800 leading-relaxed">
                            <MathRenderer text={q.stem} />
                          </div>

                          {/* MCQ review */}
                          {q.format === 'mcq' && (
                            <div className="space-y-1.5 text-xs">
                              <div className="p-2.5 rounded bg-white border border-slate-200 flex items-center justify-between">
                                <div>
                                  <span className="font-mono text-slate-500">Cadet Answer: </span>
                                  <span className="font-bold text-slate-900 font-mono">{cadetAns || 'NO RESPONSE'}</span>
                                </div>
                                <span className={`font-mono font-bold ${isMcqCorrect ? 'text-emerald-700' : 'text-rose-700'}`}>
                                  {isMcqCorrect ? `✓ Correct (+${q.points} pts)` : '✗ Incorrect (0 pts)'}
                                </span>
                              </div>
                              <div className="p-2 text-slate-600 bg-blue-50/50 rounded border border-blue-200 font-mono">
                                <span className="font-bold text-blue-900">Correct Answer Key: </span>
                                <span className="font-bold text-blue-950">{q.correctAnswer}</span>
                                {q.explanation && (
                                  <div className="mt-1 text-[11px] text-slate-600 font-sans">
                                    <MathRenderer text={q.explanation} />
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Identification review with manual scoring controls */}
                          {q.format === 'identification' && (
                            <div className="space-y-2 text-xs">
                              <div className="p-2.5 rounded bg-white border border-slate-200 flex items-center justify-between">
                                <div>
                                  <span className="font-mono text-slate-500">Cadet Answer: </span>
                                  <span className="font-bold text-slate-900 font-mono">{cadetAns || 'NO RESPONSE'}</span>
                                </div>
                                <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300">
                                  Manual Evaluation
                                </span>
                              </div>

                              <div className="p-2 text-slate-600 bg-blue-50/50 rounded border border-blue-200 font-mono">
                                <span className="font-bold text-blue-900">Target Key / Standard: </span>
                                <span className="font-bold text-blue-950">
                                  <MathRenderer text={q.correctAnswer || ''} inline />
                                </span>
                              </div>

                              {/* Manual Grade Input for Identification */}
                              <div className="p-3 bg-amber-50/70 rounded border border-amber-300 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="font-mono font-bold text-amber-900 flex items-center gap-1 uppercase tracking-wide text-[10px]">
                                    <Edit3 className="w-3.5 h-3.5" />
                                    Instructor Identification Marks Allocation:
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={q.points}
                                      value={identDraftScores[q.id] ?? 0}
                                      onChange={(e) => {
                                        const val = Number(e.target.value);
                                        setIdentDraftScores(prev => ({ ...prev, [q.id]: val }));
                                      }}
                                      className="w-16 p-1 text-center font-mono font-bold text-slate-900 bg-white border border-amber-400 rounded focus:outline-none"
                                    />
                                    <span className="font-mono font-bold text-amber-900">/ {q.points} Pts</span>
                                  </div>
                                </div>

                                <input
                                  type="text"
                                  value={identDraftFeedback[q.id] || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setIdentDraftFeedback(prev => ({ ...prev, [q.id]: val }));
                                  }}
                                  placeholder="Instructor notes on terminology precision, doctrine syntax, or partial credit..."
                                  className="w-full p-2 text-xs bg-white border border-amber-300 rounded focus:outline-none"
                                />
                              </div>
                            </div>
                          )}

                          {/* Essay qualitative grading */}
                          {q.format === 'essay' && (
                            <div className="space-y-3 text-xs">
                              <div className="p-3 bg-white rounded border border-slate-200 space-y-1">
                                <span className="font-mono font-bold text-slate-700 uppercase tracking-wide text-[10px] block">
                                  Cadet Written Response:
                                </span>
                                <p className="text-slate-800 leading-relaxed italic bg-slate-50 p-2.5 rounded border border-slate-100">
                                  {cadetAns || 'No submission provided for this essay prompt.'}
                                </p>
                              </div>

                              {q.rubrics && q.rubrics.length > 0 && (
                                <div className="p-2.5 bg-blue-50/60 rounded border border-blue-200 text-blue-950 text-[11px]">
                                  <span className="font-mono font-bold block mb-1 uppercase tracking-wide text-[10px] text-blue-900">
                                    Bloom's Rubrics:
                                  </span>
                                  <ul className="list-disc list-inside space-y-0.5 text-slate-700">
                                    {q.rubrics.map((r, rIdx) => <li key={rIdx}>{r}</li>)}
                                  </ul>
                                </div>
                              )}

                              {/* Manual Grade Input */}
                              <div className="p-3 bg-amber-50/70 rounded border border-amber-300 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="font-mono font-bold text-amber-900 flex items-center gap-1 uppercase tracking-wide text-[10px]">
                                    <Edit3 className="w-3.5 h-3.5" />
                                    Instructor Essay Marks Allocation:
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={q.points}
                                      value={essayDraftScores[q.id] ?? 0}
                                      onChange={(e) => {
                                        const val = Number(e.target.value);
                                        setEssayDraftScores(prev => ({ ...prev, [q.id]: val }));
                                      }}
                                      className="w-16 p-1 text-center font-mono font-bold text-slate-900 bg-white border border-amber-400 rounded focus:outline-none"
                                    />
                                    <span className="font-mono font-bold text-amber-900">/ {q.points} Pts</span>
                                  </div>
                                </div>

                                <input
                                  type="text"
                                  value={essayDraftFeedback[q.id] || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setEssayDraftFeedback(prev => ({ ...prev, [q.id]: val }));
                                  }}
                                  placeholder="Instructor evaluation remarks / notes for cadet..."
                                  className="w-full p-2 text-xs bg-white border border-amber-300 rounded focus:outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-xs text-slate-500 italic font-mono">No question metadata available.</p>
                  )}
                </div>
              ) : (
                /* Proctoring Audit Log Tab */
                <div className="space-y-4 font-mono">
                  <div className="p-3 bg-slate-50 rounded border border-slate-200 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-slate-700 uppercase tracking-wide text-[10px]">Total Recorded Incidents:</span>
                      <span className="ml-2 font-bold text-rose-600">
                        {reviewingSubmission.violationLog?.length || 0}
                      </span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-700 uppercase tracking-wide text-[10px]">Exam Termination Mode:</span>
                      <span className="ml-2 font-bold text-slate-800 uppercase">
                        {reviewingSubmission.status}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {reviewingSubmission.violationLog && reviewingSubmission.violationLog.length > 0 ? (
                      reviewingSubmission.violationLog.map((log, lIdx) => (
                        <div key={lIdx} className="p-3 bg-rose-50 border border-rose-200 rounded text-xs space-y-1">
                          <div className="flex items-center justify-between font-bold text-rose-800">
                            <span>INCIDENT #{lIdx + 1}: {log.type.toUpperCase()}</span>
                            <span>{new Date(log.timestamp).toLocaleString()}</span>
                          </div>
                          <p className="text-slate-800 font-sans">{log.description}</p>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-8 text-slate-400 text-xs font-mono">
                        <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                        Exemplary academic integrity. No tab switches, fullscreen interruptions, or copy attempts observed.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 p-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-slate-600 font-mono">
                Composite Score: <strong className="text-slate-900">{reviewingSubmission.totalScore} / {reviewingSubmission.maxScore}</strong> ({reviewingSubmission.percentage}%)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (reviewingSubmission) {
                      const parentTest = reviewTest || tests.find(t => t.id === reviewingSubmission.testId) || sampleTests[0];
                      exportSessionResultPdf(reviewingSubmission, parentTest);
                    }
                  }}
                  className="px-3.5 py-2 border border-slate-300 rounded text-xs font-mono font-bold uppercase tracking-wider text-slate-700 bg-white hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Download session result as PDF transcript"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReviewingSubmission(null)}
                  className="px-4 py-2 border border-slate-200 rounded text-xs font-mono font-bold uppercase tracking-wider text-slate-700 bg-white hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={isSavingGrade}
                  onClick={handleSaveGrade}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingGrade ? 'Saving Grade...' : 'Save Qualitative Marks'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Single Result Modal */}
      {submissionToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Submission Result</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to permanently delete this cadet result? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="p-3 rounded bg-slate-50 border border-slate-200 text-xs font-mono space-y-1">
              <div className="font-bold text-slate-900">{submissionToDelete.cadetName}</div>
              <div className="text-slate-500">
                ID: {submissionToDelete.cadetId} • Section: {submissionToDelete.section || 'General Deck'}
              </div>
              <div className="text-slate-600">
                Score: {submissionToDelete.totalScore}/{submissionToDelete.maxScore} ({submissionToDelete.percentage}%)
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeletingSubmission}
                onClick={() => setSubmissionToDelete(null)}
                className="px-4 py-2 border border-slate-200 rounded text-xs font-mono font-bold uppercase tracking-wider text-slate-700 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingSubmission}
                onClick={handleConfirmDeleteSubmission}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingSubmission ? 'Deleting...' : 'Delete Result'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
