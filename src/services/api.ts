/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import {
  AccountRole,
  AdminAuditLogEntry,
  AdminBootstrapStatus,
  AdminDashboardStats,
  AdminInviteCode,
  AssessmentTest,
  CadetSubmission,
  DistributionMatrix,
  InstructorSession,
  PasswordResetRequest,
  UserAccount,
  sortQuestionsByExamType
} from '../types';
import { sampleTests, sampleSubmissions } from '../data/sampleTests';
import { firestoreService } from './firebaseClient';
import { matchesTestIdentifier, normalizeAccessCodeInput } from '../utils/url';

export const API_BASE = '/api';

// In-memory Bearer token store (never written to localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

const LOCAL_STORAGE_TESTS_KEY = 'cadet_eval_created_tests';
const LOCAL_STORAGE_SUBS_KEY = 'cadeteval_submissions';
const LOCAL_STORAGE_DELETED_TESTS_KEY = 'cadet_eval_deleted_test_ids';
const LOCAL_STORAGE_DELETED_SUBS_KEY = 'cadet_eval_deleted_sub_ids';
const LOCAL_STORAGE_RESET_TIMESTAMP_KEY = 'cadeteval_submissions_reset_at';

function getDeletedStoredSubIds(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DELETED_SUBS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse deleted submission IDs', e);
  }
  return [];
}

function saveDeletedStoredSubIds(ids: string[]) {
  try {
    const existing = new Set(getDeletedStoredSubIds());
    ids.forEach(id => {
      const clean = (id || '').trim();
      if (clean) existing.add(clean);
    });
    localStorage.setItem(LOCAL_STORAGE_DELETED_SUBS_KEY, JSON.stringify(Array.from(existing)));
  } catch (e) {
    console.warn('Failed to save deleted sub IDs', e);
  }
}

// Safe fetch helper that handles SPA HTML fallbacks gracefully on Vercel
async function safeFetchJson<T = any>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const headers = new Headers(init?.headers || {});
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (inMemoryAuthToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
    }
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...init,
      headers,
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      return { ok: true, status: res.status, data };
    }
    if (!res.ok && contentType.includes('application/json')) {
      const data = await res.json().catch(() => null);
      return { ok: false, status: res.status, data };
    }
    if (contentType.includes('text/html')) {
      return {
        ok: false,
        status: res.status,
        data: {
          error:
            'The authentication API endpoint is not responding with JSON. Please ensure the /api serverless function is deployed.'
        } as T
      };
    }
    return {
      ok: false,
      status: res.status,
      data: res.status >= 500
        ? ({ error: `Server error (${res.status}). Please try again shortly.` } as T)
        : null
    };
  } catch (err) {
    return { ok: false, status: 0, data: null };
  }
}

function getDeletedStoredTestIds(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DELETED_TESTS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse deleted test IDs', e);
  }
  return [];
}

function saveDeletedStoredTestId(id: string) {
  try {
    const list = getDeletedStoredTestIds();
    const clean = (id || '').trim();
    if (clean && !list.includes(clean)) {
      list.push(clean);
      localStorage.setItem(LOCAL_STORAGE_DELETED_TESTS_KEY, JSON.stringify(list));
    }
  } catch (e) {
    console.warn('Failed to save deleted test ID to localStorage', e);
  }
}

function removeDeletedStoredTestId(id: string) {
  try {
    const list = getDeletedStoredTestIds().filter(i => i !== id && i.toLowerCase() !== id.toLowerCase());
    localStorage.setItem(LOCAL_STORAGE_DELETED_TESTS_KEY, JSON.stringify(list));
  } catch (e) {}
}

function getLocalStoredTests(): AssessmentTest[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_TESTS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse local stored tests', e);
  }
  return [];
}

function saveLocalStoredTests(tests: AssessmentTest[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_TESTS_KEY, JSON.stringify(tests));
  } catch (e) {
    console.warn('Failed to save tests to localStorage', e);
  }
}

function getLocalStoredSubmissions(): CadetSubmission[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_SUBS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse local stored submissions', e);
  }
  return [];
}

function saveLocalStoredSubmissions(subs: CadetSubmission[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_SUBS_KEY, JSON.stringify(subs));
  } catch (e) {
    console.warn('Failed to save submissions to localStorage', e);
  }
}

export const assessmentApi = {
  async checkHealth(): Promise<boolean> {
    try {
      const res = await safeFetchJson(`${API_BASE}/health`);
      return res.ok;
    } catch {
      return false;
    }
  },

  async getAdminBootstrapStatus(): Promise<AdminBootstrapStatus> {
    const res = await safeFetchJson<AdminBootstrapStatus>(`${API_BASE}/admin/bootstrap-status`, {
      cache: 'no-store'
    });
    if (res.ok && res.data) {
      return res.data;
    }
    return { hasAdmin: false, envPasscodeConfigured: false, requireInstructorApproval: true };
  },

  async signup(payload: {
    corporateAccount: string;
    password: string;
    name: string;
    rank?: string;
    department?: string;
    securityQuestion: string;
    securityAnswer: string;
  }): Promise<{
    success: boolean;
    pendingApproval?: boolean;
    message?: string;
    token?: string;
    user?: UserAccount;
    instructor?: UserAccount;
    account?: UserAccount;
    error?: string;
  }> {
    const result = await safeFetchJson(`${API_BASE}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (result.ok && result.data) {
      if (result.data.token) {
        setAuthToken(result.data.token);
      }
      return result.data;
    }
    return {
      success: false,
      error: result.data?.error || 'Unable to reach the authentication server. Please try again.'
    };
  },

  async adminSignup(payload: {
    email: string;
    password: string;
    name: string;
    rank?: string;
    department?: string;
    inviteCode?: string;
    securityQuestion: string;
    securityAnswer: string;
  }): Promise<{
    success: boolean;
    pendingApproval?: boolean;
    message?: string;
    token?: string;
    user?: UserAccount;
    account?: UserAccount;
    error?: string;
  }> {
    const result = await safeFetchJson(`${API_BASE}/admin/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (result.ok && result.data) {
      if (result.data.token) {
        setAuthToken(result.data.token);
      }
      return result.data;
    }
    return {
      success: false,
      error: result.data?.error || 'Failed to register administrator account.'
    };
  },

  async login(
    emailOrAccount: string,
    password: string,
    portalMode: 'instructor' | 'admin' = 'instructor'
  ): Promise<{
    success: boolean;
    token?: string;
    user?: UserAccount;
    instructor?: UserAccount;
    code?: string;
    error?: string;
  }> {
    const cleanInput = (emailOrAccount || '').trim();
    const result = await safeFetchJson(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanInput,
        corporateAccount: cleanInput,
        password,
        portalMode
      })
    });
    if (result.ok && result.data) {
      if (result.data.token) {
        setAuthToken(result.data.token);
      }
      return result.data;
    }
    return {
      success: false,
      code: result.data?.code,
      error: result.data?.error || 'Sign-in failed. Please verify your email and password.'
    };
  },

  async logout(): Promise<void> {
    if (inMemoryAuthToken) {
      await safeFetchJson(`${API_BASE}/auth/logout`, { method: 'POST' }).catch(() => {});
    }
    setAuthToken(null);
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<{ success: boolean; message?: string; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Could not update password.' };
  },

  async updateSecurityQuestion(
    currentPassword: string,
    securityQuestion: string,
    securityAnswer: string
  ): Promise<{ success: boolean; message?: string; user?: UserAccount; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/auth/update-security-question`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, securityQuestion, securityAnswer })
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Could not update security question.' };
  },

  async forgotPasswordLookup(email: string): Promise<{
    success: boolean;
    account?: {
      email: string;
      name: string;
      role: AccountRole;
      status: string;
      hasSecurityQuestion: boolean;
      securityQuestion: string | null;
      hasActiveAdminResetCode: boolean;
      canUseEnvRecoveryKey: boolean;
    };
    error?: string;
  }> {
    const result = await safeFetchJson(`${API_BASE}/auth/forgot-password/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Account lookup failed.' };
  },

  async forgotPasswordVerify(payload: {
    email: string;
    securityAnswer?: string;
    recoveryKey?: string;
  }): Promise<{ success: boolean; resetToken?: string; expiresAt?: string; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/auth/forgot-password/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Verification failed.' };
  },

  async requestAdminPasswordReset(email: string, note?: string): Promise<{
    success: boolean;
    request?: PasswordResetRequest;
    message?: string;
    error?: string;
  }> {
    const result = await safeFetchJson(`${API_BASE}/auth/forgot-password/request-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, note })
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to submit password reset request.' };
  },

  async completePasswordReset(payload: {
    email: string;
    resetToken?: string;
    adminResetCode?: string;
    newPassword: string;
  }): Promise<{ success: boolean; message?: string; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/auth/forgot-password/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Password reset failed.' };
  },

  // --- Admin Console API Methods ---
  async getAdminOverview(): Promise<{
    success: boolean;
    stats?: AdminDashboardStats;
    accounts?: UserAccount[];
    resetRequests?: PasswordResetRequest[];
    inviteCodes?: AdminInviteCode[];
    auditLogs?: AdminAuditLogEntry[];
    settings?: { requireInstructorApproval: boolean };
    error?: string;
  }> {
    const result = await safeFetchJson(`${API_BASE}/admin/overview`, { cache: 'no-store' });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to load admin overview.' };
  },

  async adminCreateAccount(payload: {
    email: string;
    password: string;
    name: string;
    rank?: string;
    department?: string;
    role: AccountRole;
    securityQuestion?: string;
    securityAnswer?: string;
  }): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to create account.' };
  },

  async adminApproveAccount(accountId: string): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/${encodeURIComponent(accountId)}/approve`, {
      method: 'POST'
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to approve account.' };
  },

  async adminBulkApprove(accountIds?: string[]): Promise<{ success: boolean; approvedCount?: number; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/bulk-approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountIds: accountIds || [] })
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to bulk approve accounts.' };
  },

  async adminRejectAccount(accountId: string, reason?: string): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/${encodeURIComponent(accountId)}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason })
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to reject account.' };
  },

  async adminSuspendAccount(accountId: string, reason?: string): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/${encodeURIComponent(accountId)}/suspend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason })
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to suspend account.' };
  },

  async adminReactivateAccount(accountId: string): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/${encodeURIComponent(accountId)}/reactivate`, {
      method: 'POST'
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to reactivate account.' };
  },

  async adminUnlockAccount(accountId: string): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/${encodeURIComponent(accountId)}/unlock`, {
      method: 'POST'
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to unlock account.' };
  },

  async adminUpdateAccount(
    accountId: string,
    payload: { name?: string; rank?: string; department?: string; role?: AccountRole }
  ): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/${encodeURIComponent(accountId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to update account.' };
  },

  async adminDeleteAccount(accountId: string): Promise<{ success: boolean; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/${encodeURIComponent(accountId)}`, {
      method: 'DELETE'
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to delete account.' };
  },

  async adminIssueResetCode(accountId: string): Promise<{
    success: boolean;
    recoveryCode?: string;
    expiresAt?: string;
    targetEmail?: string;
    targetName?: string;
    error?: string;
  }> {
    const result = await safeFetchJson(`${API_BASE}/admin/accounts/${encodeURIComponent(accountId)}/issue-reset-code`, {
      method: 'POST'
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to issue recovery code.' };
  },

  async adminDismissResetRequest(requestId: string): Promise<{ success: boolean; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/reset-requests/${encodeURIComponent(requestId)}/dismiss`, {
      method: 'POST'
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to dismiss request.' };
  },

  async adminCreateInviteCode(hoursValid: number = 24, note?: string): Promise<{
    success: boolean;
    inviteCode?: string;
    invite?: AdminInviteCode;
    error?: string;
  }> {
    const result = await safeFetchJson(`${API_BASE}/admin/invites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hoursValid, note })
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to generate invite code.' };
  },

  async adminRevokeInviteCode(inviteId: string): Promise<{ success: boolean; error?: string }> {
    const result = await safeFetchJson(`${API_BASE}/admin/invites/${encodeURIComponent(inviteId)}`, {
      method: 'DELETE'
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to revoke invite code.' };
  },

  async adminUpdateSettings(settings: { requireInstructorApproval: boolean }): Promise<{
    success: boolean;
    settings?: { requireInstructorApproval: boolean };
    error?: string;
  }> {
    const result = await safeFetchJson(`${API_BASE}/admin/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    if (result.ok && result.data) return result.data;
    return { success: false, error: result.data?.error || 'Failed to update settings.' };
  },

  async parseDocument(fileBase64: string, fileName: string, mimeType?: string): Promise<{ success: boolean; text?: string; fileName?: string; charCount?: number; wordCount?: number; error?: string }> {
    try {
      const result = await safeFetchJson(`${API_BASE}/parse-document`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileBase64, fileName, mimeType })
      });
      if (result.ok && result.data) {
        return result.data;
      }
      if (result.data && result.data.error) {
        throw new Error(result.data.error);
      }
      throw new Error('Document parsing endpoint not reachable');
    } catch (err: any) {
      return { success: false, error: err.message || 'Document parsing failed' };
    }
  },

  async saveTest(test: AssessmentTest): Promise<boolean> {
    if (!test || !test.id) return false;
    // Remove from deleted list if saving
    removeDeletedStoredTestId(test.id);
    if (test.accessCode) removeDeletedStoredTestId(test.accessCode);

    // 1. Save to local storage for instant offline resilience
    const localTests = getLocalStoredTests();
    const existingIdx = localTests.findIndex(t => t.id === test.id);
    if (existingIdx >= 0) {
      localTests[existingIdx] = test;
    } else {
      localTests.unshift(test);
    }
    saveLocalStoredTests(localTests);

    // 2. Save directly to Cloud Firestore (critical for Vercel and cross-device QR scanning)
    try {
      await firestoreService.saveTest(test);
    } catch (e) {
      console.warn('Firestore direct save warning:', e);
    }

    // 3. Post to backend server (if available in Google Studio/Cloud Run)
    await this.syncTestToServer(test);

    return true;
  },

  async syncTestToServer(test: AssessmentTest): Promise<boolean> {
    if (!test || !test.id) return false;
    try {
      const result = await safeFetchJson(`${API_BASE}/tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(test)
      });
      if (result.ok) return true;
      // Retry once briefly if first attempt hit a transient error
      await new Promise(resolve => setTimeout(resolve, 250));
      const retry = await safeFetchJson(`${API_BASE}/tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(test)
      });
      return retry.ok;
    } catch (e) {
      console.warn('Server API save note:', e);
      return false;
    }
  },

  async deleteTest(testId: string): Promise<boolean> {
    const cleanId = normalizeAccessCodeInput(testId);
    if (!cleanId) return false;

    // Save to deleted IDs set
    saveDeletedStoredTestId(cleanId);

    // Filter out from local stored tests
    const localTests = getLocalStoredTests().filter(t => !matchesTestIdentifier(t, cleanId));
    saveLocalStoredTests(localTests);

    // Delete from Firestore directly
    try {
      await firestoreService.deleteTest(cleanId);
    } catch (e) {
      console.warn('Firestore direct delete warning:', e);
    }

    // Call server API delete
    try {
      await safeFetchJson(`${API_BASE}/tests/${encodeURIComponent(cleanId)}`, {
        method: 'DELETE'
      });
    } catch (e) {}

    return true;
  },

  async generateTest(payload: {
    title: string;
    subjectCode: string;
    instructorName: string;
    instructorId?: string;
    timeLimitMinutes: number;
    passingPercentage: number;
    lockdownStrictness: 'strict' | 'moderate' | 'relaxed';
    maxAttempts: number;
    shuffleQuestions?: boolean;
    shuffleChoices?: boolean;
    expiresAt?: string;
    instructions: string;
    referenceMaterialName?: string;
    referenceText?: string;
    fileBase64?: string;
    fileName?: string;
    mimeType?: string;
    distribution: DistributionMatrix;
  }): Promise<{ success: boolean; test?: AssessmentTest; error?: string; generationSource?: string; generationModel?: string }> {
    try {
      const result = await safeFetchJson(`${API_BASE}/generate-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (result.ok && result.data && result.data.test) {
        await this.saveTest(result.data.test);
        return result.data;
      }
      if (result.data && result.data.error) {
        throw new Error(result.data.error);
      }
    } catch (err: any) {
      console.warn('API test generation fallback:', err);
    }

    const fallbackId = `test-${Date.now().toString(36)}`;
    const accessCode = `CADET-${Math.floor(1000 + Math.random() * 9000)}`;
    const fallbackTest: AssessmentTest = {
      id: fallbackId,
      accessCode,
      title: payload.title || 'Institutional Assessment',
      subjectCode: payload.subjectCode || 'GEN-101',
      instructorName: payload.instructorName || 'Instructor',
      instructorId: payload.instructorId,
      timeLimitMinutes: payload.timeLimitMinutes || 45,
      passingPercentage: payload.passingPercentage || 75,
      lockdownStrictness: payload.lockdownStrictness || 'strict',
      maxAttempts: payload.maxAttempts || 1,
      shuffleQuestions: Boolean(payload.shuffleQuestions),
      shuffleChoices: Boolean(payload.shuffleChoices),
      instructions: payload.instructions || 'Lockdown mode enforced.',
      referenceMaterialName: payload.referenceMaterialName,
      referenceText: payload.referenceText,
      distribution: payload.distribution,
      questions: [
        {
          id: 'fq_1',
          bloomLevel: 'remembering',
          format: 'mcq',
          stem: `Fundamental principles regarding ${payload.title || 'the curriculum'}: Identify the standard operational protocol.`,
          options: [
            'Standard operational procedure and protocols',
            'Secondary alternative contingency procedure',
            'Informal advisory guidelines',
            'Non-standard discretionary action'
          ],
          correctAnswer: 'A',
          explanation: 'Standard operational protocol must be adhered to at all times.',
          points: 2
        }
      ],
      totalPoints: 2,
      createdAt: new Date().toISOString(),
      ...(payload.expiresAt ? { expiresAt: payload.expiresAt } : {}),
      status: 'active'
    };
    await this.saveTest(fallbackTest);
    return { success: true, test: fallbackTest };
  },

  async getTests(instructorId?: string): Promise<AssessmentTest[]> {
    const localTests = getLocalStoredTests();
    const deletedIds = new Set(getDeletedStoredTestIds().map(id => id.toLowerCase()));

    // 1. Fetch from Firestore (cloud database)
    let firestoreTests: AssessmentTest[] = [];
    try {
      firestoreTests = await firestoreService.getTests();
    } catch (e) {
      console.warn('Firestore getTests note:', e);
    }

    // 2. Fetch from Backend Server API
    let serverTests: AssessmentTest[] = [];
    let serverReachable = false;
    try {
      const queryParam = instructorId ? `?instructorId=${encodeURIComponent(instructorId.trim())}` : '';
      const result = await safeFetchJson(`${API_BASE}/tests${queryParam}`, { cache: 'no-store' });
      if (result.ok && result.data && Array.isArray(result.data.tests)) {
        serverTests = result.data.tests;
        serverReachable = true;
      }
    } catch (err) {
      console.warn('Backend /api/tests note:', err);
    }

    // Re-sync any local-only non-deleted tests to the backend server so QR codes on mobile devices always resolve them
    if (serverReachable && localTests.length > 0) {
      const serverIds = new Set(serverTests.map(t => t.id));
      for (const localTest of localTests) {
        if (
          localTest?.id &&
          !serverIds.has(localTest.id) &&
          !deletedIds.has(localTest.id.toLowerCase()) &&
          (!localTest.accessCode || !deletedIds.has(localTest.accessCode.toLowerCase()))
        ) {
          void this.syncTestToServer(localTest);
        }
      }
    }

    // 3. Merge all test sources: sample tests, local cache, server tests, firestore tests
    const mergedMap = new Map<string, AssessmentTest>();
    
    // Only load sample tests if no specific instructor is logged in
    if (!instructorId) {
      sampleTests.forEach(t => {
        if (!deletedIds.has(t.id.toLowerCase()) && (!t.accessCode || !deletedIds.has(t.accessCode.toLowerCase()))) {
          mergedMap.set(t.id, t);
        }
      });
    }

    localTests.forEach(t => {
      if (!deletedIds.has(t.id.toLowerCase()) && (!t.accessCode || !deletedIds.has(t.accessCode.toLowerCase()))) {
        mergedMap.set(t.id, t);
      }
    });

    serverTests.forEach(t => {
      if (!deletedIds.has(t.id.toLowerCase()) && (!t.accessCode || !deletedIds.has(t.accessCode.toLowerCase()))) {
        mergedMap.set(t.id, t);
      }
    });

    firestoreTests.forEach(t => {
      if (!deletedIds.has(t.id.toLowerCase()) && (!t.accessCode || !deletedIds.has(t.accessCode.toLowerCase()))) {
        mergedMap.set(t.id, t);
      }
    });

    let allTests = Array.from(mergedMap.values()).map(t => ({
      ...t,
      questions: sortQuestionsByExamType(t.questions || [])
    }));

    if (instructorId) {
      const cleanInstId = instructorId.trim().toLowerCase();
      allTests = allTests.filter(t => (t.instructorId || '').trim().toLowerCase() === cleanInstId);
    }

    return allTests;
  },

  async getTestById(idOrCode: string): Promise<AssessmentTest | null> {
    const cleanId = normalizeAccessCodeInput(idOrCode);
    if (!cleanId) return null;
    const deletedIds = new Set(getDeletedStoredTestIds().map(id => id.toLowerCase()));
    const isDeleted = (t: AssessmentTest) =>
      deletedIds.has((t.id || '').toLowerCase()) ||
      Boolean(t.accessCode && deletedIds.has(t.accessCode.toLowerCase()));

    if (deletedIds.has(cleanId.toLowerCase())) return null;

    // 1. Check local storage for quick match
    const localTests = getLocalStoredTests();
    const localFound = localTests.find(t => matchesTestIdentifier(t, cleanId));
    if (localFound && !isDeleted(localFound)) {
      return {
        ...localFound,
        questions: sortQuestionsByExamType(localFound.questions || [])
      };
    }

    // 2. Fetch directly from Cloud Firestore (ensures cadet on phone/other devices gets the test immediately)
    try {
      const firestoreFound = await firestoreService.getTestByIdOrCode(cleanId);
      if (firestoreFound && !isDeleted(firestoreFound)) {
        const updated = getLocalStoredTests();
        if (!updated.some(t => t.id === firestoreFound.id)) {
          updated.unshift(firestoreFound);
          saveLocalStoredTests(updated);
        }
        return {
          ...firestoreFound,
          questions: sortQuestionsByExamType(firestoreFound.questions || [])
        };
      }
    } catch (err) {
      console.warn('Firestore direct getTestByIdOrCode error:', err);
    }

    // 3. Fetch from backend API
    try {
      const result = await safeFetchJson(`${API_BASE}/tests/${encodeURIComponent(cleanId)}`, { cache: 'no-store' });
      if (result.ok && result.data && result.data.test) {
        const t = result.data.test as AssessmentTest;
        if (!isDeleted(t)) {
          return {
            ...t,
            questions: sortQuestionsByExamType(t.questions || [])
          };
        }
      }
    } catch (err) {
      console.warn('Backend API getTestById note:', err);
    }

    // 4. Scan all merged tests as final fallback
    const allTests = await this.getTests();
    const found = allTests.find(t => !isDeleted(t) && matchesTestIdentifier(t, cleanId));
    if (found) {
      return {
        ...found,
        questions: sortQuestionsByExamType(found.questions || [])
      };
    }
    return null;
  },

  async submitCadetAssessment(submission: Partial<CadetSubmission>): Promise<{ success: boolean; submission?: CadetSubmission; error?: string }> {
    const testIdToLookup = submission.testId || 'test-general';
    const test = await this.getTestById(testIdToLookup);

    let mcqScore = 0;
    const identificationScores: Record<string, number> = {};
    const essayScores: Record<string, number> = {};
    let totalScore = 0;
    let maxScore = test ? test.totalPoints : 100;
    let hasManualGrading = false;
    let passingPct = test ? test.passingPercentage : 75;

    if (test && submission.responses) {
      test.questions.forEach(q => {
        const resp = (submission.responses![q.id] || '').trim();
        if (q.format === 'mcq') {
          if (resp === q.correctAnswer) {
            mcqScore += q.points;
            totalScore += q.points;
          }
        } else if (q.format === 'identification') {
          hasManualGrading = true;
          // Exact match could be scored automatically, but usually identification is manual
          if (q.correctAnswer && resp.toLowerCase() === q.correctAnswer.toLowerCase()) {
            identificationScores[q.id] = q.points;
            totalScore += q.points;
          } else {
            identificationScores[q.id] = 0;
          }
        } else if (q.format === 'essay') {
          hasManualGrading = true;
          essayScores[q.id] = 0;
        }
      });
    }

    const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
    const passed = percentage >= passingPct;

    const fullSubmission: CadetSubmission = {
      id: submission.id || `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      testId: testIdToLookup,
      instructorId: test?.instructorId || submission.instructorId,
      cadetName: submission.cadetName || 'Cadet',
      cadetId: submission.cadetId || '2024-0000',
      section: submission.section || 'Bravo',
      startedAt: submission.startedAt || new Date().toISOString(),
      submittedAt: submission.submittedAt || new Date().toISOString(),
      status: submission.status || 'under_review',
      violationCount: submission.violationCount || 0,
      violationLog: submission.violationLog || [],
      responses: submission.responses || {},
      mcqScore,
      identificationScore: Object.values(identificationScores).reduce((a, b) => a + b, 0),
      identificationScores,
      identificationFeedback: {},
      essayScores,
      essayFeedback: {},
      isGradingComplete: !hasManualGrading,
      totalScore,
      maxScore,
      percentage,
      passed
    };

    // 1. Save to local storage
    const localSubs = getLocalStoredSubmissions();
    localSubs.unshift(fullSubmission);
    saveLocalStoredSubmissions(localSubs);

    // 2. Save directly to Cloud Firestore (so Instructor on any device sees it)
    try {
      await firestoreService.saveSubmission(fullSubmission);
    } catch (e) {
      console.warn('Firestore direct saveSubmission error:', e);
    }

    // 3. Post to backend server if online
    try {
      const result = await safeFetchJson(`${API_BASE}/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullSubmission)
      });
      if (result.ok && result.data && result.data.submission) {
        return result.data;
      }
    } catch (err: any) {
      console.warn('Server submission fallback note:', err);
    }

    return { success: true, submission: fullSubmission };
  },

  async getSubmissions(testId: string = 'all', instructorId?: string): Promise<CadetSubmission[]> {
    const deletedSubIds = new Set(getDeletedStoredSubIds().map(id => id.toLowerCase()));
    const resetTimestamp = localStorage.getItem(LOCAL_STORAGE_RESET_TIMESTAMP_KEY);

    const localSubs = getLocalStoredSubmissions();

    // 1. Fetch from Firestore
    let firestoreSubs: CadetSubmission[] = [];
    try {
      firestoreSubs = await firestoreService.getSubmissions(testId);
    } catch (e) {
      console.warn('Firestore getSubmissions note:', e);
    }

    // 2. Fetch from Backend API
    let serverSubs: CadetSubmission[] = [];
    try {
      const queryParam = instructorId ? `?instructorId=${encodeURIComponent(instructorId.trim())}` : '';
      const result = await safeFetchJson(`${API_BASE}/submissions/${encodeURIComponent(testId)}${queryParam}`, { cache: 'no-store' });
      if (result.ok && result.data && Array.isArray(result.data.submissions)) {
        serverSubs = result.data.submissions;
      }
    } catch (err) {
      console.warn('Backend getSubmissions note:', err);
    }

    // 3. Merge submissions
    const subMap = new Map<string, CadetSubmission>();
    
    // Only load sample benchmarks if reset was never performed AND no specific instructor is logged in
    if (!resetTimestamp && !instructorId) {
      sampleSubmissions.forEach(s => {
        if (!deletedSubIds.has(s.id.toLowerCase())) {
          subMap.set(s.id, s);
        }
      });
    }

    serverSubs.forEach(s => {
      if (s && s.id && !deletedSubIds.has(s.id.toLowerCase())) {
        subMap.set(s.id, s);
      }
    });

    localSubs.forEach(s => {
      if (s && s.id && !deletedSubIds.has(s.id.toLowerCase())) {
        subMap.set(s.id, s);
      }
    });

    firestoreSubs.forEach(s => {
      if (s && s.id && !deletedSubIds.has(s.id.toLowerCase())) {
        const existing = subMap.get(s.id);
        if (!existing || (!existing.isGradingComplete && s.isGradingComplete)) {
          subMap.set(s.id, s);
        } else if (existing && existing.isGradingComplete && !s.isGradingComplete) {
          // Keep the graded version
        } else {
          subMap.set(s.id, s);
        }
      }
    });

    let allSubs = Array.from(subMap.values());
    if (testId && testId !== 'all') {
      allSubs = allSubs.filter(s => s.testId === testId);
    }

    if (instructorId) {
      const cleanInstId = instructorId.trim().toLowerCase();
      // Also get all tests for this instructor to verify ownership
      const instructorTests = await this.getTests(instructorId);
      const instructorTestIds = new Set(instructorTests.map(t => t.id));

      allSubs = allSubs.filter(s => {
        if (s.instructorId) {
          return s.instructorId.trim().toLowerCase() === cleanInstId;
        }
        return s.testId && instructorTestIds.has(s.testId);
      });
    }

    return allSubs;
  },

  async deleteSubmission(submissionId: string): Promise<boolean> {
    const cleanId = (submissionId || '').trim();
    if (!cleanId) return false;

    try {
      saveDeletedStoredSubIds([cleanId]);
      const remaining = getLocalStoredSubmissions().filter(
        s => s.id !== cleanId && s.id.toLowerCase() !== cleanId.toLowerCase()
      );
      saveLocalStoredSubmissions(remaining);

      try {
        await firestoreService.deleteSubmission(cleanId);
      } catch (err) {
        console.warn('Firestore deleteSubmission notice:', err);
      }

      try {
        await safeFetchJson(`${API_BASE}/submissions/${encodeURIComponent(cleanId)}`, {
          method: 'DELETE'
        });
      } catch (err) {
        console.warn('Backend deleteSubmission notice:', err);
      }

      return true;
    } catch (e) {
      console.warn('Error deleting submission:', e);
      return false;
    }
  },

  async resetSubmissions(testId?: string, instructorId?: string): Promise<boolean> {
    try {
      const allCurrent = getLocalStoredSubmissions();
      const idsToDelete: string[] = [];

      let instructorTestIds = new Set<string>();
      if (instructorId) {
        const myTests = await this.getTests(instructorId);
        instructorTestIds = new Set(myTests.map(t => t.id));
      }

      if (!testId || testId === 'all') {
        const remaining: CadetSubmission[] = [];
        allCurrent.forEach(s => {
          const belongsToInstructor = !instructorId || 
            (s.instructorId && s.instructorId.trim().toLowerCase() === instructorId.trim().toLowerCase()) ||
            (s.testId && instructorTestIds.has(s.testId));
          if (belongsToInstructor) {
            if (s.id) idsToDelete.push(s.id);
          } else {
            remaining.push(s);
          }
        });
        saveLocalStoredSubmissions(remaining);
        if (!instructorId) {
          sampleSubmissions.forEach(s => s.id && idsToDelete.push(s.id));
          localStorage.setItem(LOCAL_STORAGE_RESET_TIMESTAMP_KEY, new Date().toISOString());
        }
      } else {
        const remaining = allCurrent.filter(s => {
          if (s.testId === testId) {
            idsToDelete.push(s.id);
            return false;
          }
          return true;
        });
        sampleSubmissions.forEach(s => {
          if (s.testId === testId) idsToDelete.push(s.id);
        });
        saveLocalStoredSubmissions(remaining);
      }

      saveDeletedStoredSubIds(idsToDelete);

      // Direct Firestore purge
      try {
        await firestoreService.resetSubmissions(testId);
      } catch (err) {
        console.warn('Firestore resetSubmissions notice:', err);
      }

      // Backend API purge
      try {
        await safeFetchJson(`${API_BASE}/submissions/reset`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ testId: testId || 'all', instructorId })
        });
      } catch (err) {
        console.warn('Backend reset submissions notice:', err);
      }

      return true;
    } catch (e) {
      console.warn('Error resetting submissions:', e);
      return false;
    }
  },

  async gradeSubmission(
    submissionId: string, 
    grades: {
      identificationScores?: Record<string, number>;
      identificationFeedback?: Record<string, string>;
      essayScores?: Record<string, number>;
      essayFeedback?: Record<string, string>;
    }
  ): Promise<CadetSubmission | null> {
    const cleanId = (submissionId || '').trim();
    if (!cleanId) return null;

    const localSubs = getLocalStoredSubmissions();
    let target = localSubs.find(s => s.id === cleanId);

    // If not in localSubs, look in sampleSubmissions or firestore
    if (!target) {
      target = sampleSubmissions.find(s => s.id === cleanId);
    }

    if (!target) {
      try {
        const fSubs = await firestoreService.getSubmissions('all');
        target = fSubs.find(s => s.id === cleanId);
      } catch (e) {}
    }

    if (!target) {
      console.warn('Could not locate submission for grading:', cleanId);
      return null;
    }

    const mergedIdScores = { ...(target.identificationScores || {}), ...(grades.identificationScores || {}) };
    const mergedIdFeedback = { ...(target.identificationFeedback || {}), ...(grades.identificationFeedback || {}) };
    const mergedEssayScores = { ...(target.essayScores || {}), ...(grades.essayScores || {}) };
    const mergedEssayFeedback = { ...(target.essayFeedback || {}), ...(grades.essayFeedback || {}) };

    const idScoreSum = Object.values(mergedIdScores).reduce((a, b) => a + (Number(b) || 0), 0);
    const essayScoreSum = Object.values(mergedEssayScores).reduce((a, b) => a + (Number(b) || 0), 0);
    const mcqScore = Number(target.mcqScore) || 0;
    const newTotal = mcqScore + idScoreSum + essayScoreSum;
    const maxScore = Number(target.maxScore) > 0 ? Number(target.maxScore) : 100;
    const newPct = Math.min(100, Math.round((newTotal / maxScore) * 100));

    let passingPct = 75;
    try {
      const tests = await this.getTests();
      const test = tests.find(t => t.id === target?.testId);
      if (test && test.passingPercentage) {
        passingPct = test.passingPercentage;
      }
    } catch (e) {}

    const updatedSub: CadetSubmission = {
      ...target,
      identificationScores: mergedIdScores,
      identificationFeedback: mergedIdFeedback,
      identificationScore: idScoreSum,
      essayScores: mergedEssayScores,
      essayFeedback: mergedEssayFeedback,
      isGradingComplete: true,
      totalScore: newTotal,
      maxScore: maxScore,
      percentage: newPct,
      passed: newPct >= passingPct
    };

    // 1. Update local storage
    const targetIdx = localSubs.findIndex(s => s.id === cleanId);
    if (targetIdx >= 0) {
      localSubs[targetIdx] = updatedSub;
    } else {
      localSubs.unshift(updatedSub);
    }
    saveLocalStoredSubmissions(localSubs);

    // 2. Direct Cloud Firestore save (critical for Vercel & cross-device)
    try {
      await firestoreService.saveSubmission(updatedSub);
    } catch (e) {
      console.warn('Direct Firestore saveSubmission warning:', e);
    }

    // 3. Post to backend server if available
    try {
      const result = await safeFetchJson(`${API_BASE}/submissions/${encodeURIComponent(cleanId)}/grade`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(grades)
      });
      if (result.ok && result.data && result.data.submission) {
        return result.data.submission;
      }
    } catch (err) {
      console.warn('Backend grade fallback note:', err);
    }

    return updatedSub;
  }
};
