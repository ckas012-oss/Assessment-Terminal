/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

export type BloomsLevel = 
  | 'remembering' 
  | 'understanding' 
  | 'applying' 
  | 'analyzing' 
  | 'evaluating' 
  | 'creating';

export type QuestionFormat = 'mcq' | 'identification' | 'essay';

export interface Question {
  id: string;
  bloomLevel: BloomsLevel;
  format: QuestionFormat;
  stem: string;
  options?: string[]; // For MCQ: 4 options
  correctAnswer?: string; // For MCQ: option index or letter; for Identification: target answer
  explanation?: string;
  rubrics?: string[]; // For Essay: evaluation criteria
  sampleAnswer?: string; // For Essay: model response
  points: number;
}

export type DistributionMatrix = Record<BloomsLevel, Record<QuestionFormat, number>>;

export interface AssessmentTest {
  id: string;
  accessCode: string;
  title: string;
  subjectCode: string;
  instructorName: string;
  instructorId?: string;
  timeLimitMinutes: number;
  passingPercentage: number;
  lockdownStrictness: 'strict' | 'moderate' | 'relaxed';
  maxAttempts?: number;
  shuffleQuestions?: boolean;
  shuffleChoices?: boolean;
  instructions: string;
  referenceMaterialName?: string;
  referenceText?: string;
  distribution: DistributionMatrix;
  questions: Question[];
  totalPoints: number;
  createdAt: string;
  expiresAt?: string;
  status: 'active' | 'archived' | 'draft';
  generationSource?: 'gemini-ai' | 'algorithmic';
  generationModel?: string;
}

export interface ViolationRecord {
  timestamp: string;
  type: 'tab_switch' | 'fullscreen_exit' | 'context_menu' | 'copy_paste_attempt' | 'devtools_or_key';
  description: string;
}

export interface CadetSubmission {
  id: string;
  testId: string;
  instructorId?: string;
  cadetName: string;
  cadetId: string;
  section: string;
  startedAt: string;
  submittedAt: string;
  status: 'completed' | 'auto_submitted_violation' | 'in_progress' | 'under_review';
  violationCount: number;
  violationLog: ViolationRecord[];
  responses: Record<string, string>; // questionId -> answer text
  mcqScore: number;
  identificationScore: number;
  identificationScores?: Record<string, number>; // questionId -> manual score
  identificationFeedback?: Record<string, string>; // questionId -> manual remark
  essayScores: Record<string, number>; // questionId -> assigned score
  essayFeedback: Record<string, string>; // questionId -> instructor comment
  isGradingComplete?: boolean;
  totalScore: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
}

export type AccountRole = 'admin' | 'instructor';

export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  rank: string;
  department: string;
  role: AccountRole;
  status: AccountStatus;
  isPrimaryAdmin?: boolean;
  hasSecurityQuestion: boolean;
  securityQuestion?: string;
  createdAt: string;
  updatedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectedBy?: string;
  rejectionReason?: string;
  suspendedAt?: string;
  suspendedBy?: string;
  suspensionReason?: string;
  lastLoginAt?: string;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
}

export interface InstructorSession {
  isAuthenticated: boolean;
  id?: string;
  email: string;
  name: string;
  rank: string;
  department?: string;
  role?: AccountRole;
  status?: AccountStatus;
  isPrimaryAdmin?: boolean;
  token?: string;
}

export interface PasswordResetRequest {
  id: string;
  accountId: string;
  email: string;
  name: string;
  role: AccountRole;
  note?: string;
  status: 'pending' | 'issued' | 'completed' | 'dismissed';
  requestedAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  codeExpiresAt?: string;
}

export interface AdminInviteCode {
  id: string;
  codePreview: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  usedBy?: string;
  usedAt?: string;
  revoked?: boolean;
  note?: string;
}

export interface AdminAuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  actorEmail: string;
  actorRole: AccountRole | 'system';
  targetEmail?: string;
  details: string;
}

export interface AdminDashboardStats {
  totalAccounts: number;
  pendingApprovals: number;
  approvedInstructors: number;
  suspendedAccounts: number;
  rejectedAccounts: number;
  activeAdmins: number;
  pendingResetRequests: number;
  requireInstructorApproval: boolean;
}

export interface AdminBootstrapStatus {
  hasAdmin: boolean;
  envPasscodeConfigured: boolean;
  requireInstructorApproval: boolean;
}

export type LiveSessionStatus = 'active' | 'flagged' | 'auto_submitted' | 'submitted' | 'disconnected';

export interface LiveProctorSession {
  sessionId: string;
  testId: string;
  testTitle: string;
  accessCode: string;
  instructorId?: string;
  cadetName: string;
  cadetId: string;
  section: string;
  status: LiveSessionStatus;
  startedAt: string;
  lastHeartbeatAt: string;
  answeredCount: number;
  totalQuestions: number;
  currentQuestionIndex: number;
  timeRemainingSeconds: number;
  violationCount: number;
  maxViolations: number;
  violationLog: ViolationRecord[];
  isFullscreen: boolean;
  proctorWarningsSent?: number;
  latestWarning?: {
    id: string;
    message: string;
    instructorName: string;
    timestamp: string;
  };
  terminateCommand?: {
    reason: string;
    timestamp: string;
  };
}

export interface LiveViolationAlert {
  alertId: string;
  sessionId: string;
  testId: string;
  testTitle: string;
  accessCode: string;
  instructorId?: string;
  cadetName: string;
  cadetId: string;
  section: string;
  violationType: ViolationRecord['type'];
  description: string;
  strikeCount: number;
  maxViolations: number;
  severity: 'warning' | 'critical';
  timestamp: string;
  acknowledged: boolean;
}

export const QUESTION_FORMAT_ORDER: Record<QuestionFormat, number> = {
  mcq: 1,
  identification: 2,
  essay: 3
};

export const QUESTION_FORMAT_METADATA: Record<QuestionFormat, { partNumber: string; partTitle: string; shortName: string; scoringType: string }> = {
  mcq: {
    partNumber: 'Part I',
    partTitle: 'Multiple Choice Questions',
    shortName: 'Multiple Choice',
    scoringType: 'Automated Key'
  },
  identification: {
    partNumber: 'Part II',
    partTitle: 'Identification Questions',
    shortName: 'Identification',
    scoringType: 'Manual Scoring'
  },
  essay: {
    partNumber: 'Part III',
    partTitle: 'Essay & Scenario Analysis',
    shortName: 'Essay',
    scoringType: 'Manual Rubrics'
  }
};

export function sortQuestionsByExamType(questions: Question[]): Question[] {
  return [...questions].sort((a, b) => {
    const orderA = QUESTION_FORMAT_ORDER[a.format] || 99;
    const orderB = QUESTION_FORMAT_ORDER[b.format] || 99;
    if (orderA !== orderB) return orderA - orderB;
    return 0;
  });
}

export function isAssessmentExpired(
  test: { expiresAt?: string } | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!test?.expiresAt) return false;
  const expiryMs = Date.parse(test.expiresAt);
  if (Number.isNaN(expiryMs)) return false;
  return nowMs >= expiryMs;
}

export function formatExpirationDateTime(isoString?: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}
