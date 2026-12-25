/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  deleteDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  Firestore
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import { AssessmentTest, CadetSubmission, LiveProctorSession, LiveViolationAlert } from '../types';
import { matchesTestIdentifier, normalizeAccessCodeInput } from '../utils/url';

export const firebaseConfig = firebaseAppletConfig;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let clientDb: Firestore | null = null;
let connectionTested = false;

export function getFirebaseApp() {
  return getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const app = getFirebaseApp();
  const auth = getAuth(app);
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(db: Firestore) {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function getClientDb(): Firestore | null {
  if (clientDb) return clientDb;
  try {
    const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
    if (!databaseId) {
      return null;
    }
    const app = getFirebaseApp();
    clientDb = getFirestore(app, databaseId);
    void testConnection(clientDb);
    return clientDb;
  } catch (err) {
    console.warn('Firebase Client SDK initialization warning:', err);
    return null;
  }
}

function sanitizeData<T>(data: T): T {
  if (!data || typeof data !== 'object') return data;
  return JSON.parse(JSON.stringify(data));
}

// Firestore direct operations for Tests
export const firestoreService = {
  async saveTest(test: AssessmentTest): Promise<boolean> {
    if (!test || !test.id) return false;
    const path = `tests/${test.id}`;
    try {
      const db = getClientDb();
      if (!db) return false;
      const cleanTest = sanitizeData(test);
      const testRef = doc(db, 'tests', cleanTest.id);
      await setDoc(testRef, cleanTest);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  },

  async getTests(): Promise<AssessmentTest[]> {
    const path = 'tests';
    try {
      const db = getClientDb();
      if (!db) return [];
      const testsCol = collection(db, 'tests');
      const snap = await getDocs(testsCol);
      const tests: AssessmentTest[] = [];
      snap.forEach((d) => {
        const data = d.data() as AssessmentTest;
        if (data && data.id) {
          tests.push(data);
        }
      });
      return tests;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
      return [];
    }
  },

  async getTestByIdOrCode(idOrCode: string): Promise<AssessmentTest | null> {
    const clean = normalizeAccessCodeInput(idOrCode);
    if (!clean) return null;
    const path = `tests/${clean}`;
    try {
      const db = getClientDb();
      if (!db) return null;

      // Try by Document ID first (only if it matches valid ID characters)
      if (/^[a-zA-Z0-9_-]+$/.test(clean)) {
        try {
          const docRef = doc(db, 'tests', clean);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            return docSnap.data() as AssessmentTest;
          }
        } catch {}
      }

      // Try querying by accessCode
      try {
        const testsCol = collection(db, 'tests');
        const qUpper = query(testsCol, where('accessCode', '==', clean.toUpperCase()));
        const snapUpper = await getDocs(qUpper);
        if (!snapUpper.empty) {
          return snapUpper.docs[0].data() as AssessmentTest;
        }
      } catch {}

      // Fallback scan across all docs with flexible identifier normalization
      const all = await this.getTests();
      const found = all.find((t) => matchesTestIdentifier(t, clean));
      return found || null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
      return null;
    }
  },

  async deleteTest(testId: string): Promise<boolean> {
    const clean = normalizeAccessCodeInput(testId);
    if (!clean) return false;
    const path = `tests/${clean}`;
    try {
      const db = getClientDb();
      if (!db) return false;

      // Delete primary doc if valid document ID
      if (/^[a-zA-Z0-9_-]+$/.test(clean)) {
        const docRef = doc(db, 'tests', clean);
        await deleteDoc(docRef);
      }

      // Also clean up by accessCode query if needed
      const all = await this.getTests();
      for (const t of all) {
        if (matchesTestIdentifier(t, clean)) {
          await deleteDoc(doc(db, 'tests', t.id));
        }
      }
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
      return false;
    }
  },

  async saveSubmission(sub: CadetSubmission): Promise<boolean> {
    if (!sub || !sub.id) return false;
    const path = `submissions/${sub.id}`;
    try {
      const db = getClientDb();
      if (!db) return false;
      const cleanSub = sanitizeData(sub);
      const subRef = doc(db, 'submissions', cleanSub.id);
      await setDoc(subRef, cleanSub, { merge: true });
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  },

  async getSubmissions(testId: string = 'all'): Promise<CadetSubmission[]> {
    const path = 'submissions';
    try {
      const db = getClientDb();
      if (!db) return [];
      const subsCol = collection(db, 'submissions');
      let snap;
      if (testId && testId !== 'all') {
        const q = query(subsCol, where('testId', '==', testId));
        snap = await getDocs(q);
      } else {
        snap = await getDocs(subsCol);
      }
      const subs: CadetSubmission[] = [];
      snap.forEach((d) => {
        const data = d.data() as CadetSubmission;
        if (data && data.id) {
          subs.push(data);
        }
      });
      return subs;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
      return [];
    }
  },

  async deleteSubmission(submissionId: string): Promise<boolean> {
    const cleanId = (submissionId || '').trim();
    if (!cleanId) return false;
    const path = `submissions/${cleanId}`;
    try {
      const db = getClientDb();
      if (!db) return false;
      const subRef = doc(db, 'submissions', cleanId);
      await deleteDoc(subRef);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
      return false;
    }
  },

  async resetSubmissions(testId?: string): Promise<boolean> {
    const path = 'submissions';
    try {
      const db = getClientDb();
      if (!db) return false;
      const subs = await this.getSubmissions(testId || 'all');
      for (const sub of subs) {
        if (!testId || testId === 'all' || sub.testId === testId) {
          await deleteDoc(doc(db, 'submissions', sub.id));
        }
      }
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
      return false;
    }
  }
};

export function sanitizeFirestoreDocId(raw: string, fallbackPrefix: string = 'doc'): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function matchesProctorInstructorScope(
  targetInstructorId: string | undefined,
  subscriberInstructorId: string | undefined
): boolean {
  if (!subscriberInstructorId || !targetInstructorId) return true;
  return targetInstructorId.trim().toLowerCase() === subscriberInstructorId.trim().toLowerCase();
}

function sanitizeProctorSessionForFirestore(session: LiveProctorSession): LiveProctorSession {
  const safeId = sanitizeFirestoreDocId(session.sessionId, 'sess');
  const allowedStatuses: LiveProctorSession['status'][] = [
    'active',
    'flagged',
    'auto_submitted',
    'submitted',
    'disconnected',
  ];
  const status = allowedStatuses.includes(session.status) ? session.status : 'active';
  const payload: LiveProctorSession = {
    sessionId: safeId,
    testId: String(session.testId || 'unknown').slice(0, 128),
    testTitle: String(session.testTitle || 'Assessment').slice(0, 300),
    accessCode: String(session.accessCode || '').slice(0, 64),
    ...(session.instructorId ? { instructorId: String(session.instructorId).slice(0, 200) } : {}),
    cadetName: String(session.cadetName || 'Cadet').slice(0, 200),
    cadetId: String(session.cadetId || 'N/A').slice(0, 128),
    section: String(session.section || 'General').slice(0, 128),
    status,
    startedAt: String(session.startedAt || new Date().toISOString()).slice(0, 64),
    lastHeartbeatAt: String(session.lastHeartbeatAt || new Date().toISOString()).slice(0, 64),
    answeredCount: Math.max(0, Math.min(1000, Number(session.answeredCount) || 0)),
    totalQuestions: Math.max(0, Math.min(1000, Number(session.totalQuestions) || 0)),
    currentQuestionIndex: Math.max(0, Math.min(1000, Number(session.currentQuestionIndex) || 0)),
    timeRemainingSeconds: Math.max(0, Math.min(100000, Math.floor(Number(session.timeRemainingSeconds) || 0))),
    violationCount: Math.max(0, Math.min(1000, Number(session.violationCount) || 0)),
    maxViolations: Math.max(1, Math.min(1000, Number(session.maxViolations) || 3)),
    violationLog: Array.isArray(session.violationLog) ? session.violationLog.slice(-500) : [],
    isFullscreen: Boolean(session.isFullscreen),
    proctorWarningsSent: Math.max(0, Math.min(1000, Number(session.proctorWarningsSent) || 0)),
    ...(session.latestWarning ? { latestWarning: session.latestWarning } : {}),
    ...(session.terminateCommand ? { terminateCommand: session.terminateCommand } : {}),
  };
  return sanitizeData(payload);
}

function sanitizeProctorAlertForFirestore(alert: LiveViolationAlert): LiveViolationAlert {
  const safeId = sanitizeFirestoreDocId(alert.alertId, 'alert');
  const allowedTypes: LiveViolationAlert['violationType'][] = [
    'tab_switch',
    'fullscreen_exit',
    'context_menu',
    'copy_paste_attempt',
    'devtools_or_key',
  ];
  const violationType = allowedTypes.includes(alert.violationType) ? alert.violationType : 'tab_switch';
  const severity: LiveViolationAlert['severity'] =
    alert.severity === 'critical' ? 'critical' : 'warning';
  const payload: LiveViolationAlert = {
    alertId: safeId,
    sessionId: sanitizeFirestoreDocId(alert.sessionId, 'sess'),
    testId: String(alert.testId || 'unknown').slice(0, 128),
    testTitle: String(alert.testTitle || 'Assessment').slice(0, 300),
    accessCode: String(alert.accessCode || '').slice(0, 64),
    ...(alert.instructorId ? { instructorId: String(alert.instructorId).slice(0, 200) } : {}),
    cadetName: String(alert.cadetName || 'Cadet').slice(0, 200),
    cadetId: String(alert.cadetId || 'N/A').slice(0, 128),
    section: String(alert.section || 'General').slice(0, 128),
    violationType,
    description: String(alert.description || 'Lockdown violation detected.').slice(0, 1000),
    strikeCount: Math.max(1, Math.min(1000, Number(alert.strikeCount) || 1)),
    maxViolations: Math.max(1, Math.min(1000, Number(alert.maxViolations) || 3)),
    severity,
    timestamp: String(alert.timestamp || new Date().toISOString()).slice(0, 64),
    acknowledged: Boolean(alert.acknowledged),
  };
  return sanitizeData(payload);
}

export const proctorFirestoreService = {
  async upsertSession(session: LiveProctorSession): Promise<boolean> {
    if (!session?.sessionId) return false;
    const clean = sanitizeProctorSessionForFirestore(session);
    const path = `proctor_sessions/${clean.sessionId}`;
    try {
      const db = getClientDb();
      if (!db) return false;
      await setDoc(doc(db, 'proctor_sessions', clean.sessionId), clean, { merge: true });
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  },

  async recordViolation(session: LiveProctorSession, alert: LiveViolationAlert): Promise<boolean> {
    const cleanSession = sanitizeProctorSessionForFirestore(session);
    const cleanAlert = sanitizeProctorAlertForFirestore(alert);
    const path = `proctor_alerts/${cleanAlert.alertId}`;
    try {
      const db = getClientDb();
      if (!db) return false;
      await Promise.all([
        setDoc(doc(db, 'proctor_alerts', cleanAlert.alertId), cleanAlert, { merge: true }),
        setDoc(doc(db, 'proctor_sessions', cleanSession.sessionId), cleanSession, { merge: true }),
      ]);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  },

  subscribeToCadetSession(
    sessionId: string,
    onUpdate: (session: LiveProctorSession) => void
  ): () => void {
    const safeId = sanitizeFirestoreDocId(sessionId, 'sess');
    const db = getClientDb();
    if (!db) return () => {};
    const path = `proctor_sessions/${safeId}`;
    return onSnapshot(
      doc(db, 'proctor_sessions', safeId),
      (snap) => {
        if (snap.exists()) {
          onUpdate(snap.data() as LiveProctorSession);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch {
          // Non-fatal in background proctor listener
        }
      }
    );
  },

  subscribeToInstructorMonitor(
    instructorId: string | undefined,
    callbacks: {
      onSessions: (sessions: LiveProctorSession[]) => void;
      onAlerts: (alerts: LiveViolationAlert[]) => void;
      onStatus?: (connected: boolean) => void;
    }
  ): () => void {
    const db = getClientDb();
    if (!db) {
      callbacks.onStatus?.(false);
      return () => {};
    }

    const sessionsQuery = query(
      collection(db, 'proctor_sessions'),
      orderBy('lastHeartbeatAt', 'desc'),
      limit(100)
    );
    const alertsQuery = query(
      collection(db, 'proctor_alerts'),
      orderBy('timestamp', 'desc'),
      limit(100)
    );

    const unsubSessions = onSnapshot(
      sessionsQuery,
      (snapshot) => {
        callbacks.onStatus?.(true);
        const list: LiveProctorSession[] = [];
        snapshot.forEach((d) => {
          const data = d.data() as LiveProctorSession;
          if (data && data.sessionId && matchesProctorInstructorScope(data.instructorId, instructorId)) {
            list.push(data);
          }
        });
        callbacks.onSessions(list);
      },
      (error) => {
        callbacks.onStatus?.(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'proctor_sessions');
        } catch {
          // Handled gracefully with WebSocket fallback
        }
      }
    );

    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snapshot) => {
        callbacks.onStatus?.(true);
        const list: LiveViolationAlert[] = [];
        snapshot.forEach((d) => {
          const data = d.data() as LiveViolationAlert;
          if (data && data.alertId && matchesProctorInstructorScope(data.instructorId, instructorId)) {
            list.push(data);
          }
        });
        callbacks.onAlerts(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'proctor_alerts');
        } catch {
          // Handled gracefully with WebSocket fallback
        }
      }
    );

    return () => {
      unsubSessions();
      unsubAlerts();
    };
  },

  async acknowledgeAlert(alertId: string): Promise<boolean> {
    const safeId = sanitizeFirestoreDocId(alertId, 'alert');
    const path = `proctor_alerts/${safeId}`;
    try {
      const db = getClientDb();
      if (!db) return false;
      await updateDoc(doc(db, 'proctor_alerts', safeId), { acknowledged: true });
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return false;
    }
  },

  async acknowledgeAllAlerts(alertIds: string[]): Promise<boolean> {
    const db = getClientDb();
    if (!db || alertIds.length === 0) return false;
    try {
      await Promise.all(
        alertIds.map((id) =>
          updateDoc(doc(db, 'proctor_alerts', sanitizeFirestoreDocId(id, 'alert')), {
            acknowledged: true,
          }).catch(() => {})
        )
      );
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'proctor_alerts');
      return false;
    }
  },

  async sendWarning(
    sessionId: string,
    warning: { id: string; message: string; instructorName: string; timestamp: string },
    nextWarningCount?: number
  ): Promise<boolean> {
    const safeId = sanitizeFirestoreDocId(sessionId, 'sess');
    const path = `proctor_sessions/${safeId}`;
    try {
      const db = getClientDb();
      if (!db) return false;
      const patch: Record<string, unknown> = {
        latestWarning: warning,
        lastHeartbeatAt: warning.timestamp,
      };
      if (typeof nextWarningCount === 'number') {
        patch.proctorWarningsSent = nextWarningCount;
      }
      await updateDoc(doc(db, 'proctor_sessions', safeId), patch);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return false;
    }
  },

  async terminateSession(sessionId: string, reason: string, timestamp: string): Promise<boolean> {
    const safeId = sanitizeFirestoreDocId(sessionId, 'sess');
    const path = `proctor_sessions/${safeId}`;
    try {
      const db = getClientDb();
      if (!db) return false;
      await updateDoc(doc(db, 'proctor_sessions', safeId), {
        status: 'auto_submitted',
        lastHeartbeatAt: timestamp,
        terminateCommand: { reason, timestamp },
      });
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return false;
    }
  },

  async deleteFinishedSessions(sessionIds: string[]): Promise<boolean> {
    const db = getClientDb();
    if (!db || sessionIds.length === 0) return false;
    try {
      await Promise.all(
        sessionIds.map((id) =>
          deleteDoc(doc(db, 'proctor_sessions', sanitizeFirestoreDocId(id, 'sess'))).catch(() => {})
        )
      );
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'proctor_sessions');
      return false;
    }
  },
};

