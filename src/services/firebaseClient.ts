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
  query,
  where,
  Firestore
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import { AssessmentTest, CadetSubmission } from '../types';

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
      await setDoc(testRef, cleanTest, { merge: true });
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
    const clean = (idOrCode || '').trim();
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

      // Fallback scan across all docs in case casing differed
      const all = await this.getTests();
      const found = all.find(
        (t) =>
          (t.id && t.id.toLowerCase() === clean.toLowerCase()) ||
          (t.accessCode && t.accessCode.trim().toUpperCase() === clean.toUpperCase())
      );
      return found || null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
      return null;
    }
  },

  async deleteTest(testId: string): Promise<boolean> {
    const clean = (testId || '').trim();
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
        if (
          t.id.toLowerCase() === clean.toLowerCase() ||
          (t.accessCode && t.accessCode.trim().toUpperCase() === clean.toUpperCase())
        ) {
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
