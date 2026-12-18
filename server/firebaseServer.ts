import fs from "fs";
import os from "os";
import path from "path";
import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getFirestore, type Firestore } from "firebase/firestore";
import firebaseAppletConfig from "../firebase-applet-config.json";

export interface FirebaseAppletConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;
let initializedAttempted = false;
let resolvedDataDir: string | null = null;

function resolveFirebaseConfig(): FirebaseAppletConfig {
  const staticCfg = (firebaseAppletConfig || {}) as FirebaseAppletConfig;
  if (staticCfg.apiKey && staticCfg.projectId && staticCfg.firestoreDatabaseId) {
    return staticCfg;
  }

  // Fallback for runtimes where config is provided alongside cwd
  try {
    const filePath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf8")) as FirebaseAppletConfig;
    }
  } catch {
    // Ignore read errors on read-only/bundled serverless environments
  }

  return staticCfg;
}

export function getServerFirebaseConfig(): FirebaseAppletConfig {
  return resolveFirebaseConfig();
}

export function getServerDb(): Firestore | null {
  if (cachedDb) return cachedDb;
  if (initializedAttempted) return null;
  initializedAttempted = true;

  try {
    const config = resolveFirebaseConfig();
    if (!config.firestoreDatabaseId || !config.apiKey || !config.projectId) {
      console.warn("[FirebaseServer] Missing Firestore config; falling back to local store.");
      return null;
    }

    cachedApp = getApps().length === 0 ? initializeApp(config) : getApp();
    cachedDb = getFirestore(cachedApp, config.firestoreDatabaseId);
    console.log(
      "[FirebaseServer] Firestore initialized with Database ID:",
      config.firestoreDatabaseId
    );
    return cachedDb;
  } catch (err) {
    console.error("[FirebaseServer] Firestore initialization failed:", err);
    return null;
  }
}

export function sanitizeForFirestore<T>(data: T): T {
  if (data === null || data === undefined || typeof data !== "object") {
    return data;
  }
  return JSON.parse(JSON.stringify(data));
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY
  );
}

/**
 * Returns a writable directory for local JSON cache/fallback.
 * On Vercel Serverless Functions, process.cwd() (/var/task) is read-only,
 * so we transparently use os.tmpdir() instead of throwing EROFS.
 */
export function getWritableDataDir(): string | null {
  if (resolvedDataDir !== null) {
    return resolvedDataDir || null;
  }

  const candidates = isServerlessRuntime()
    ? [path.join(os.tmpdir(), "cadeteval-data")]
    : [path.join(process.cwd(), ".data"), path.join(os.tmpdir(), "cadeteval-data")];

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, ".write-probe");
      fs.writeFileSync(probe, "ok", "utf8");
      fs.unlinkSync(probe);
      resolvedDataDir = dir;
      return dir;
    } catch {
      // Try next candidate
    }
  }

  resolvedDataDir = "";
  return null;
}
