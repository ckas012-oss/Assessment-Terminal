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
  onNavigateToInstructor?: () => void;
  onNavigateToAssessment: (testId?: string) => void;
  instructorSession?: InstructorSession | null;
}

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  selectedTestId,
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 font-sans">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-neutral-950 tracking-tight [text-wrap:balance]">
            Results &amp; grading
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Review cadet submissions, proctoring logs, leaderboard standings, and item diagnostics.
          </p>
        </div>

        {/* Action Controls (Refresh + Export CSV only) */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="h-10 w-10 border border-neutral-200 rounded-lg bg-white hover:bg-neutral-50 text-neutral-700 inline-flex items-center justify-center transition-colors cursor-pointer"
            title="Refresh submissions"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="h-10 px-4 border border-neutral-200 rounded-lg bg-white hover:bg-neutral-50 text-neutral-800 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-neutral-500" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Assessment Selector & Segmented View Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <select
            value={currentTestId}
            onChange={(e) => setCurrentTestId(e.target.value)}
            className="w-full sm:w-80 h-10 text-sm font-medium bg-white border border-neutral-200 rounded-lg px-3.5 text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
          >
            <option value="all">All assessments ({tests.length})</option>
            {tests.map(t => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.accessCode})
              </option>
            ))}
          </select>

          {activeTest && currentTestId !== 'all' && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
              <span className="font-mono font-semibold text-neutral-900 bg-neutral-100 px-2.5 py-1 rounded-md">
                {activeTest.accessCode}
              </span>
              <button
                type="button"
                onClick={handleCopyLink}
                className="text-neutral-600 hover:text-neutral-950 font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                title="Copy Assessment Portal Link"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span className={copiedLink ? 'text-emerald-700' : ''}>{copiedLink ? 'Copied' : 'Copy link'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateToAssessment(activeTest.id)}
                className="text-neutral-600 hover:text-neutral-950 font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <span>Open portal</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Segmented Navigation View Tabs */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-xl self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setDashboardView('submissions')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer ${
              dashboardView === 'submissions'
                ? 'bg-white text-neutral-950 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Submissions ({submissions.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setDashboardView('leaderboard')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer ${
              dashboardView === 'leaderboard'
                ? 'bg-white text-neutral-950 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Leaderboard</span>
          </button>

          <button
            type="button"
            onClick={() => setDashboardView('item_analysis')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer ${
              dashboardView === 'item_analysis'
                ? 'bg-white text-neutral-950 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <PieChart className="w-3.5 h-3.5" />
            <span>Item Analysis</span>
          </button>
        </div>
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
          {/* Single Hairline-Divided KPI Surface */}
          <div className="bg-white rounded-2xl border border-neutral-200/90 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-neutral-100 overflow-hidden">
            <div className="p-5">
              <span className="text-xs font-medium text-neutral-500">Total submissions</span>
              <p className="text-2xl sm:text-3xl font-semibold text-neutral-950 font-mono tabular-nums mt-1.5">
                {totalSubs}
              </p>
              <p className="text-xs text-neutral-400 mt-0.5">Cadets evaluated</p>
            </div>

            <div className="p-5">
              <span className="text-xs font-medium text-neutral-500">Passing rate</span>
              <p className="text-2xl sm:text-3xl font-semibold text-emerald-700 font-mono tabular-nums mt-1.5">
                {passRate}%
              </p>
              <p className="text-xs text-neutral-400 mt-0.5 font-mono tabular-nums">
                {passedCount} of {totalSubs} passed
              </p>
            </div>

            <div className="p-5">
              <span className="text-xs font-medium text-neutral-500">Average score</span>
              <p className="text-2xl sm:text-3xl font-semibold text-neutral-950 font-mono tabular-nums mt-1.5">
                {avgScore}%
              </p>
              <p className="text-xs text-neutral-400 mt-0.5">Cohort mean</p>
            </div>

            <div className="p-5">
              <span className="text-xs font-medium text-neutral-500 inline-flex items-center gap-1.5">
                <ShieldAlert className={`w-3.5 h-3.5 ${totalViolations > 0 ? 'text-rose-500' : 'text-neutral-400'}`} />
                Lockdown violations
              </span>
              <p
                className={`text-2xl sm:text-3xl font-semibold font-mono tabular-nums mt-1.5 ${
                  totalViolations > 0 ? 'text-rose-600' : 'text-neutral-950'
                }`}
              >
                {totalViolations}
              </p>
              <p className="text-xs text-neutral-400 mt-0.5">Tab or fullscreen exits</p>
            </div>
          </div>

          {/* Submissions Table Container with Integrated Filter Bar */}
          <div className="bg-white rounded-2xl border border-neutral-200/90 overflow-hidden">
            {/* Toolbar */}
            <div className="p-4 border-b border-neutral-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search cadet name or service ID..."
                  className="w-full h-10 pl-9 pr-3.5 text-sm bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-950 placeholder:text-neutral-400 focus:bg-white focus:border-neutral-900 focus:outline-none"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-xl self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    statusFilter === 'all'
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  All ({submissions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('completed')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    statusFilter === 'completed'
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  Completed
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('auto_submitted_violation')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    statusFilter === 'auto_submitted_violation'
                      ? 'bg-white text-rose-700 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  Violations
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500">
                    <th className="py-3 px-4 font-medium text-xs">Cadet</th>
                    <th className="py-3 px-4 font-medium text-xs">Section</th>
                    <th className="py-3 px-4 font-medium text-xs">Submitted</th>
                    <th className="py-3 px-4 font-medium text-xs">Status</th>
                    <th className="py-3 px-4 font-medium text-xs">Integrity</th>
                    <th className="py-3 px-4 font-medium text-xs">Score</th>
                    <th className="py-3 px-4 text-right font-medium text-xs">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-sm text-neutral-400">
                        No cadet submissions found matching your criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredSubmissions.map((sub) => (
                      <tr key={sub.id} className="hover:bg-neutral-50/60 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-neutral-950">{sub.cadetName}</div>
                          <div className="font-mono text-xs text-neutral-500">{sub.cadetId}</div>
                        </td>

                        <td className="py-3.5 px-4 text-neutral-700 text-xs">
                          {sub.section || 'General Deck'}
                        </td>

                        <td className="py-3.5 px-4 text-neutral-600 font-mono tabular-nums text-xs">
                          <div>{new Date(sub.submittedAt).toLocaleDateString()}</div>
                          <div className="text-neutral-400">
                            {new Date(sub.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-xs">
                          {sub.status === 'completed' ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Completed
                            </span>
                          ) : sub.status === 'auto_submitted_violation' ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-rose-600">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Auto-terminated
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                              Under review
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-xs">
                          {sub.violationCount === 0 ? (
                            <span className="text-neutral-500">Clean</span>
                          ) : (
                            <span className="font-medium text-rose-600 font-mono tabular-nums">
                              {sub.violationCount} {sub.violationCount === 1 ? 'strike' : 'strikes'}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            <span className="font-semibold text-neutral-950 text-sm">
                              {sub.percentage}%
                            </span>
                            <span className="text-xs text-neutral-400">
                              ({sub.totalScore}/{sub.maxScore})
                            </span>
                            <span
                              className={`text-xs font-sans font-medium ${
                                sub.passed ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                            >
                              · {sub.passed ? 'Pass' : 'Fail'}
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-400 font-mono tabular-nums mt-0.5">
                            MCQ {sub.mcqScore} · Ident {sub.identificationScore} · Essay{' '}
                            {(Object.values(sub.essayScores || {}) as number[]).reduce(
                              (a: number, b: number) => a + (Number(b) || 0),
                              0
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const parentTest = tests.find(t => t.id === sub.testId) || activeTest || sampleTests[0];
                                exportSessionResultPdf(sub, parentTest);
                              }}
                              className="h-8 px-2.5 bg-white hover:bg-neutral-50 border border-neutral-200 text-neutral-700 rounded-lg text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-1"
                              title={`Download ${sub.cadetName}'s Session Result as PDF`}
                            >
                              <Download className="w-3.5 h-3.5 text-neutral-500" />
                              <span className="hidden sm:inline">PDF</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openReviewModal(sub)}
                              className="h-8 px-3 bg-neutral-950 hover:bg-neutral-800 text-white rounded-lg text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Review</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setSubmissionToDelete(sub)}
                              className="h-8 w-8 bg-white hover:bg-rose-50 border border-neutral-200 hover:border-rose-200 text-neutral-500 hover:text-rose-600 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center"
                              title={`Delete ${sub.cadetName}'s submission result`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Detailed Cadet Response Review & Essay Grading Modal */}
      {reviewingSubmission && (
        <div className="fixed inset-0 z-50 bg-neutral-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-xl border border-neutral-200 overflow-hidden">
            {/* Modal Header */}
            <div className="bg-white px-6 py-5 border-b border-neutral-100 flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-neutral-500">
                    Receipt {reviewingSubmission.id}
                  </span>
                  <span className="text-neutral-300">·</span>
                  <span
                    className={`font-medium ${
                      reviewingSubmission.passed ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {reviewingSubmission.percentage}% ({reviewingSubmission.passed ? 'Passed' : 'Failed'})
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-semibold mt-1 text-neutral-950 tracking-tight">
                  {reviewingSubmission.cadetName}{' '}
                  <span className="font-mono font-normal text-sm text-neutral-500">
                    ({reviewingSubmission.cadetId})
                  </span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {reviewingSubmission.section} · Submitted {new Date(reviewingSubmission.submittedAt).toLocaleString()}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  id="modal-download-transcript-button"
                  onClick={() => {
                    if (reviewingSubmission) {
                      const parentTest = reviewTest || tests.find(t => t.id === reviewingSubmission.testId) || sampleTests[0];
                      exportSessionResultPdf(reviewingSubmission, parentTest);
                    }
                  }}
                  className="h-9 px-3 bg-white hover:bg-neutral-50 text-neutral-700 border border-neutral-200 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  title="Download session result transcript as PDF"
                >
                  <Download className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Download PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => setReviewingSubmission(null)}
                  className="h-9 w-9 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 flex items-center justify-center transition-colors cursor-pointer text-sm"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Tab Switcher */}
            <div className="flex items-center gap-6 px-6 border-b border-neutral-100 bg-neutral-50/50 text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveReviewTab('responses')}
                className={`py-3 border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  activeReviewTab === 'responses'
                    ? 'border-neutral-950 text-neutral-950'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Responses &amp; rubrics</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveReviewTab('proctoring')}
                className={`py-3 border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  activeReviewTab === 'proctoring'
                    ? 'border-neutral-950 text-neutral-950'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Proctoring log ({reviewingSubmission.violationLog?.length || 0})</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-5 bg-[#fafafa]">
              {activeReviewTab === 'responses' ? (
                <div className="space-y-4">
                  {reviewTest ? (
                    reviewTest.questions.map((q, idx) => {
                      const cadetAns = reviewingSubmission.responses?.[q.id] || '';
                      const isMcqCorrect = q.format === 'mcq' && cadetAns.toUpperCase() === (q.correctAnswer || '').toUpperCase();

                      return (
                        <div key={q.id} className="p-5 rounded-xl border border-neutral-200/90 bg-white space-y-3">
                          <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-neutral-500">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-neutral-950 tabular-nums">
                                Q{idx + 1}
                              </span>
                              <span>·</span>
                              <span className="capitalize">{q.bloomLevel}</span>
                              <span>·</span>
                              <span className="uppercase font-mono text-[11px]">{q.format}</span>
                            </div>
                            <span className="font-mono tabular-nums text-neutral-600">
                              Max {q.points} pts
                            </span>
                          </div>

                          <div className="text-sm font-medium text-neutral-950 leading-relaxed">
                            <MathRenderer text={q.stem} />
                          </div>

                          {/* MCQ review */}
                          {q.format === 'mcq' && (
                            <div className="space-y-2 text-xs">
                              <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200/80 flex items-center justify-between">
                                <div>
                                  <span className="text-neutral-500">Cadet answer: </span>
                                  <span className="font-semibold text-neutral-950 font-mono">
                                    {cadetAns || 'No response'}
                                  </span>
                                </div>
                                <span
                                  className={`font-medium font-mono tabular-nums ${
                                    isMcqCorrect ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  {isMcqCorrect ? `Correct (+${q.points} pts)` : 'Incorrect (0 pts)'}
                                </span>
                              </div>
                              <div className="p-3 text-neutral-600 bg-white rounded-lg border border-neutral-200/80">
                                <span className="font-medium text-neutral-800">Answer key: </span>
                                <span className="font-mono font-semibold text-neutral-950">{q.correctAnswer}</span>
                                {q.explanation && (
                                  <div className="mt-1.5 text-xs text-neutral-500">
                                    <MathRenderer text={q.explanation} />
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Identification review */}
                          {q.format === 'identification' && (
                            <div className="space-y-2.5 text-xs">
                              <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200/80 flex items-center justify-between">
                                <div>
                                  <span className="text-neutral-500">Cadet answer: </span>
                                  <span className="font-semibold text-neutral-950 font-mono">
                                    {cadetAns || 'No response'}
                                  </span>
                                </div>
                                <span className="text-xs font-medium text-amber-700">
                                  Manual evaluation
                                </span>
                              </div>

                              <div className="p-3 text-neutral-600 bg-white rounded-lg border border-neutral-200/80">
                                <span className="font-medium text-neutral-800">Target key: </span>
                                <span className="font-mono font-semibold text-neutral-950">
                                  <MathRenderer text={q.correctAnswer || ''} inline />
                                </span>
                              </div>

                              {/* Manual Grade Input */}
                              <div className="p-3.5 bg-amber-50/50 rounded-xl border border-amber-200/90 space-y-2.5">
                                <div className="flex items-center justify-between">
                                  <span className="font-medium text-amber-950 inline-flex items-center gap-1.5">
                                    <Edit3 className="w-3.5 h-3.5" />
                                    Marks awarded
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
                                      className="w-16 h-8 text-center font-mono tabular-nums font-semibold text-neutral-950 bg-white border border-neutral-300 rounded-lg focus:border-neutral-900 focus:outline-none"
                                    />
                                    <span className="font-mono tabular-nums text-neutral-600">/ {q.points} pts</span>
                                  </div>
                                </div>

                                <input
                                  type="text"
                                  value={identDraftFeedback[q.id] || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setIdentDraftFeedback(prev => ({ ...prev, [q.id]: val }));
                                  }}
                                  placeholder="Optional grading notes or partial credit remarks..."
                                  className="w-full h-9 px-3 text-xs bg-white border border-neutral-200 rounded-lg focus:border-neutral-900 focus:outline-none"
                                />
                              </div>
                            </div>
                          )}

                          {/* Essay qualitative grading */}
                          {q.format === 'essay' && (
                            <div className="space-y-3 text-xs">
                              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200/80 space-y-1.5">
                                <span className="font-medium text-neutral-700 block">
                                  Cadet written response
                                </span>
                                <p className="text-neutral-800 leading-relaxed whitespace-pre-wrap">
                                  {cadetAns || 'No response submitted for this prompt.'}
                                </p>
                              </div>

                              {q.rubrics && q.rubrics.length > 0 && (
                                <div className="p-3 bg-white rounded-xl border border-neutral-200/80">
                                  <span className="font-medium text-neutral-800 block mb-1">
                                    Grading rubric
                                  </span>
                                  <ul className="list-disc list-inside space-y-0.5 text-neutral-600">
                                    {q.rubrics.map((r, rIdx) => <li key={rIdx}>{r}</li>)}
                                  </ul>
                                </div>
                              )}

                              {/* Manual Grade Input */}
                              <div className="p-3.5 bg-amber-50/50 rounded-xl border border-amber-200/90 space-y-2.5">
                                <div className="flex items-center justify-between">
                                  <span className="font-medium text-amber-950 inline-flex items-center gap-1.5">
                                    <Edit3 className="w-3.5 h-3.5" />
                                    Essay score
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
                                      className="w-16 h-8 text-center font-mono tabular-nums font-semibold text-neutral-950 bg-white border border-neutral-300 rounded-lg focus:border-neutral-900 focus:outline-none"
                                    />
                                    <span className="font-mono tabular-nums text-neutral-600">/ {q.points} pts</span>
                                  </div>
                                </div>

                                <input
                                  type="text"
                                  value={essayDraftFeedback[q.id] || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setEssayDraftFeedback(prev => ({ ...prev, [q.id]: val }));
                                  }}
                                  placeholder="Optional instructor feedback for cadet..."
                                  className="w-full h-9 px-3 text-xs bg-white border border-neutral-200 rounded-lg focus:border-neutral-900 focus:outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-sm text-neutral-500">No question metadata available.</p>
                  )}
                </div>
              ) : (
                /* Proctoring Audit Log Tab */
                <div className="space-y-4">
                  <div className="p-4 bg-white rounded-xl border border-neutral-200/90 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div>
                      <span className="text-neutral-500">Recorded incidents: </span>
                      <span className="font-mono font-semibold text-rose-600 tabular-nums">
                        {reviewingSubmission.violationLog?.length || 0}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-500">Completion mode: </span>
                      <span className="font-mono font-medium text-neutral-900">
                        {reviewingSubmission.status}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {reviewingSubmission.violationLog && reviewingSubmission.violationLog.length > 0 ? (
                      reviewingSubmission.violationLog.map((log, lIdx) => (
                        <div key={lIdx} className="p-4 bg-white border border-rose-200 rounded-xl text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-rose-700">
                              Incident #{lIdx + 1} · {log.type.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono tabular-nums text-neutral-400">
                              {new Date(log.timestamp).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-neutral-700">{log.description}</p>
                        </div>
                      ))
                    ) : (
                      <div className="bg-white rounded-xl border border-neutral-200/90 text-center py-10 px-6">
                        <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto mb-2" />
                        <p className="text-sm font-medium text-neutral-900">Clean session</p>
                        <p className="text-xs text-neutral-500 mt-1">
                          No tab switches, fullscreen exits, or copy attempts were recorded.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-white px-6 py-4 border-t border-neutral-100 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-neutral-500 font-mono tabular-nums">
                Total score:{' '}
                <strong className="text-neutral-950 font-semibold">
                  {reviewingSubmission.totalScore} / {reviewingSubmission.maxScore}
                </strong>{' '}
                ({reviewingSubmission.percentage}%)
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
                  className="h-9 px-3.5 border border-neutral-200 rounded-lg text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 inline-flex items-center gap-1.5 cursor-pointer"
                  title="Download session result as PDF transcript"
                >
                  <Download className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReviewingSubmission(null)}
                  className="h-9 px-4 border border-neutral-200 rounded-lg text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={isSavingGrade}
                  onClick={handleSaveGrade}
                  className="h-9 px-4 bg-neutral-950 hover:bg-neutral-800 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingGrade ? 'Saving...' : 'Save marks'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Single Result Modal */}
      {submissionToDelete && (
        <div className="fixed inset-0 z-50 bg-neutral-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-neutral-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-neutral-950">Delete submission?</h3>
                <p className="text-sm text-neutral-600 mt-1 leading-relaxed">
                  Are you sure you want to permanently remove this cadet result? This cannot be undone.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200/80 text-xs space-y-1">
              <div className="font-semibold text-neutral-950">{submissionToDelete.cadetName}</div>
              <div className="text-neutral-500 font-mono">
                {submissionToDelete.cadetId} · {submissionToDelete.section || 'General Deck'}
              </div>
              <div className="text-neutral-600 font-mono tabular-nums">
                Score: {submissionToDelete.totalScore}/{submissionToDelete.maxScore} ({submissionToDelete.percentage}%)
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeletingSubmission}
                onClick={() => setSubmissionToDelete(null)}
                className="h-10 px-4 border border-neutral-200 rounded-lg text-sm font-medium text-neutral-700 bg-white hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingSubmission}
                onClick={handleConfirmDeleteSubmission}
                className="h-10 px-4 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeletingSubmission ? 'Deleting...' : 'Delete result'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
