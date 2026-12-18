import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Express, Request, Response, NextFunction } from "express";
import type {
  AccountRole,
  AccountStatus,
  AdminAuditLogEntry,
  AdminBootstrapStatus,
  AdminDashboardStats,
  AdminInviteCode,
  PasswordResetRequest,
  UserAccount,
} from "../src/types";

interface StoredAccount {
  id: string;
  email: string; // normalized lowercase key stored separately; original preserved
  normalizedEmail: string;
  name: string;
  rank: string;
  department: string;
  role: AccountRole;
  status: AccountStatus;
  isPrimaryAdmin?: boolean;
  passwordSalt: string;
  passwordHash: string;
  securityQuestion?: string;
  securityAnswerSalt?: string;
  securityAnswerHash?: string;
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
  failedLoginAttempts: number;
  lockedUntil?: string | null;
  activeResetTokenSalt?: string;
  activeResetTokenHash?: string;
  activeResetTokenExpiresAt?: string;
  adminResetCodeSalt?: string;
  adminResetCodeHash?: string;
  adminResetCodeExpiresAt?: string;
}

interface StoredInviteCode {
  id: string;
  codePreview: string;
  codeSalt: string;
  codeHash: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  usedBy?: string;
  usedAt?: string;
  revoked?: boolean;
  note?: string;
}

interface PersistedAuthData {
  accounts: StoredAccount[];
  resetRequests: PasswordResetRequest[];
  inviteCodes: StoredInviteCode[];
  auditLogs: AdminAuditLogEntry[];
  settings: {
    requireInstructorApproval: boolean;
  };
}

interface ActiveSession {
  sid: string;
  accountId: string;
  email: string;
  role: AccountRole;
  expiresAt: number;
}

interface AuthenticatedRequest extends Request {
  authAccount?: StoredAccount;
  authSessionId?: string;
}

const STORE_DIR = path.join(process.cwd(), ".data");
const AUTH_STORE_FILE = path.join(STORE_DIR, "auth-store.json");

const SESSION_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString("hex");

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RESET_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const MAX_AUDIT_LOGS = 500;

const accountsById = new Map<string, StoredAccount>();
const accountIdByEmail = new Map<string, string>();
const resetRequests = new Map<string, PasswordResetRequest>();
const inviteCodes = new Map<string, StoredInviteCode>();
const auditLogs: AdminAuditLogEntry[] = [];
const activeSessions = new Map<string, ActiveSession>();

let authSettings = {
  requireInstructorApproval: true,
};

function normalizeEmail(input: string): string {
  return String(input || "").trim().toLowerCase();
}

function normalizeSecurityAnswer(input: string): string {
  return String(input || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function hashSecret(plain: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, actualSalt, 64).toString("hex");
  return { salt: actualSalt, hash: derived };
}

function verifySecret(plain: string, salt: string | undefined, expectedHash: string | undefined): boolean {
  if (!plain || !salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
}

function generateReadableCode(prefix: string, groups: number = 2): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const parts: string[] = [prefix];
  for (let g = 0; g < groups; g++) {
    const bytes = crypto.randomBytes(4);
    let part = "";
    for (let i = 0; i < 4; i++) {
      part += alphabet[bytes[i] % alphabet.length];
    }
    parts.push(part);
  }
  return parts.join("-");
}

function createSignedSessionToken(account: StoredAccount): { token: string; sid: string } {
  const sid = crypto.randomBytes(16).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = {
    sid,
    uid: account.id,
    email: account.normalizedEmail,
    role: account.role,
    exp: expiresAt,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");

  activeSessions.set(sid, {
    sid,
    accountId: account.id,
    email: account.normalizedEmail,
    role: account.role,
    expiresAt,
  });

  return { token: `${encodedPayload}.${signature}`, sid };
}

function verifySignedSessionToken(token: string): { account: StoredAccount; sid: string } | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");

  if (!timingSafeCompareStrings(providedSig, expectedSig)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (!payload?.sid || !payload?.uid || !payload?.exp) return null;
    if (Date.now() > Number(payload.exp)) {
      activeSessions.delete(payload.sid);
      return null;
    }

    const session = activeSessions.get(payload.sid);
    if (!session || session.accountId !== payload.uid || Date.now() > session.expiresAt) {
      return null;
    }

    const account = accountsById.get(payload.uid);
    if (!account || account.status !== "approved") {
      activeSessions.delete(payload.sid);
      return null;
    }

    return { account, sid: payload.sid };
  } catch {
    return null;
  }
}

function revokeAllSessionsForAccount(accountId: string) {
  for (const [sid, sess] of activeSessions.entries()) {
    if (sess.accountId === accountId) {
      activeSessions.delete(sid);
    }
  }
}

function toSafeAccount(acc: StoredAccount): UserAccount {
  return {
    id: acc.id,
    email: acc.email,
    name: acc.name,
    rank: acc.rank,
    department: acc.department,
    role: acc.role,
    status: acc.status,
    isPrimaryAdmin: Boolean(acc.isPrimaryAdmin),
    hasSecurityQuestion: Boolean(acc.securityQuestion && acc.securityAnswerHash),
    securityQuestion: acc.securityQuestion,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
    approvedAt: acc.approvedAt,
    approvedBy: acc.approvedBy,
    rejectedAt: acc.rejectedAt,
    rejectedBy: acc.rejectedBy,
    rejectionReason: acc.rejectionReason,
    suspendedAt: acc.suspendedAt,
    suspendedBy: acc.suspendedBy,
    suspensionReason: acc.suspensionReason,
    lastLoginAt: acc.lastLoginAt,
    failedLoginAttempts: acc.failedLoginAttempts || 0,
    lockedUntil: acc.lockedUntil || null,
  };
}

function toSafeInviteCode(inv: StoredInviteCode): AdminInviteCode {
  return {
    id: inv.id,
    codePreview: inv.codePreview,
    createdBy: inv.createdBy,
    createdAt: inv.createdAt,
    expiresAt: inv.expiresAt,
    usedBy: inv.usedBy,
    usedAt: inv.usedAt,
    revoked: Boolean(inv.revoked),
    note: inv.note,
  };
}

function persistAuthStore() {
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    const payload: PersistedAuthData = {
      accounts: Array.from(accountsById.values()),
      resetRequests: Array.from(resetRequests.values()),
      inviteCodes: Array.from(inviteCodes.values()),
      auditLogs: auditLogs.slice(0, MAX_AUDIT_LOGS),
      settings: authSettings,
    };
    const tmpFile = `${AUTH_STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmpFile, AUTH_STORE_FILE);
  } catch (err) {
    console.warn("[AuthStore] Failed to persist auth store:", err);
  }
}

function loadAuthStore() {
  try {
    if (!fs.existsSync(AUTH_STORE_FILE)) return;
    const raw = fs.readFileSync(AUTH_STORE_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedAuthData>;

    if (Array.isArray(parsed.accounts)) {
      for (const acc of parsed.accounts) {
        if (acc && acc.id && acc.email && acc.passwordHash) {
          const norm = normalizeEmail(acc.normalizedEmail || acc.email);
          acc.normalizedEmail = norm;
          acc.failedLoginAttempts = Number(acc.failedLoginAttempts) || 0;
          accountsById.set(acc.id, acc);
          accountIdByEmail.set(norm, acc.id);
        }
      }
    }

    if (Array.isArray(parsed.resetRequests)) {
      for (const req of parsed.resetRequests) {
        if (req && req.id) resetRequests.set(req.id, req);
      }
    }

    if (Array.isArray(parsed.inviteCodes)) {
      for (const inv of parsed.inviteCodes) {
        if (inv && inv.id) inviteCodes.set(inv.id, inv);
      }
    }

    if (Array.isArray(parsed.auditLogs)) {
      auditLogs.splice(0, auditLogs.length, ...parsed.auditLogs.slice(0, MAX_AUDIT_LOGS));
    }

    if (parsed.settings && typeof parsed.settings.requireInstructorApproval === "boolean") {
      authSettings.requireInstructorApproval = parsed.settings.requireInstructorApproval;
    }

    console.log(`[AuthStore] Loaded ${accountsById.size} account(s) from persistent store.`);
  } catch (err) {
    console.warn("[AuthStore] Could not load auth store:", err);
  }
}

function addAuditLog(
  action: string,
  actorEmail: string,
  actorRole: AccountRole | "system",
  details: string,
  targetEmail?: string
) {
  auditLogs.unshift({
    id: generateId("audit"),
    timestamp: new Date().toISOString(),
    action,
    actorEmail,
    actorRole,
    targetEmail,
    details,
  });
  if (auditLogs.length > MAX_AUDIT_LOGS) {
    auditLogs.length = MAX_AUDIT_LOGS;
  }
}

function getApprovedAdmins(): StoredAccount[] {
  return Array.from(accountsById.values()).filter(
    (a) => a.role === "admin" && a.status === "approved"
  );
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || "").trim();
}

function getEnvAdminRecoveryKey(): string {
  return (process.env.ADMIN_RECOVERY_KEY || "").trim();
}

function getBootstrapStatus(): AdminBootstrapStatus {
  return {
    hasAdmin: getApprovedAdmins().length > 0,
    envPasscodeConfigured: getEnvAdminPasscode().length > 0,
    requireInstructorApproval: authSettings.requireInstructorApproval,
  };
}

function computeStats(): AdminDashboardStats {
  const all = Array.from(accountsById.values());
  const allResets = Array.from(resetRequests.values());
  return {
    totalAccounts: all.length,
    pendingApprovals: all.filter((a) => a.status === "pending").length,
    approvedInstructors: all.filter((a) => a.role === "instructor" && a.status === "approved").length,
    suspendedAccounts: all.filter((a) => a.status === "suspended").length,
    rejectedAccounts: all.filter((a) => a.status === "rejected").length,
    activeAdmins: all.filter((a) => a.role === "admin" && a.status === "approved").length,
    pendingResetRequests: allResets.filter((r) => r.status === "pending").length,
    requireInstructorApproval: authSettings.requireInstructorApproval,
  };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return null;
  return header.slice(7).trim() || null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Authentication required. Please sign in." });
  }
  const verified = verifySignedSessionToken(token);
  if (!verified) {
    return res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
  }
  req.authAccount = verified.account;
  req.authSessionId = verified.sid;
  return next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return requireAuth(req, res, () => {
    if (!req.authAccount || req.authAccount.role !== "admin" || req.authAccount.status !== "approved") {
      return res.status(403).json({ error: "Administrator privileges are required for this action." });
    }
    return next();
  });
}

function findAccountByEmail(emailOrAccount: string): StoredAccount | undefined {
  const norm = normalizeEmail(emailOrAccount);
  if (!norm) return undefined;
  const id = accountIdByEmail.get(norm);
  if (!id) return undefined;
  return accountsById.get(id);
}

function validatePasswordStrength(password: string): string | null {
  if (typeof password !== "string" || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 128) {
    return "Password must be 128 characters or fewer.";
  }
  return null;
}

function deriveDefaultName(accountId: string): string {
  const base = accountId.includes("@") ? accountId.split("@")[0] : accountId;
  return (
    base
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim() || "Faculty Member"
  );
}

loadAuthStore();

export function registerAuthAndAdminRoutes(app: Express) {
  // Public bootstrap check so UI knows whether first-run Primary Admin setup is required
  app.get("/api/admin/bootstrap-status", (_req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json(getBootstrapStatus());
  });

  // Instructor Sign Up (creates pending account when approval is required)
  app.post("/api/auth/signup", (req, res) => {
    const {
      corporateAccount,
      email,
      password,
      name,
      rank,
      department,
      securityQuestion,
      securityAnswer,
    } = req.body || {};

    const cleanAccount = String(corporateAccount || email || "").trim();
    if (cleanAccount.length < 3 || cleanAccount.length > 180) {
      return res.status(400).json({ error: "Corporate account or email must be between 3 and 180 characters." });
    }

    const pwError = validatePasswordStrength(String(password || ""));
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }

    const norm = normalizeEmail(cleanAccount);
    if (accountIdByEmail.has(norm)) {
      return res.status(409).json({
        error: "An account with this corporate identifier already exists. Please sign in or use Forgot Password.",
      });
    }

    const cleanQuestion = String(securityQuestion || "").trim().slice(0, 200);
    const cleanAnswer = normalizeSecurityAnswer(String(securityAnswer || ""));
    if (!cleanQuestion || cleanAnswer.length < 2) {
      return res.status(400).json({
        error: "Please select a security recovery question and provide an answer (minimum 2 characters) for password recovery.",
      });
    }

    const { salt: passwordSalt, hash: passwordHash } = hashSecret(String(password));
    const { salt: securityAnswerSalt, hash: securityAnswerHash } = hashSecret(cleanAnswer);

    const now = new Date().toISOString();
    const requiresApproval = authSettings.requireInstructorApproval;
    const status: AccountStatus = requiresApproval ? "pending" : "approved";

    const newAccount: StoredAccount = {
      id: generateId("acct"),
      email: cleanAccount,
      normalizedEmail: norm,
      name: String(name || "").trim().slice(0, 140) || deriveDefaultName(cleanAccount),
      rank: String(rank || "").trim().slice(0, 120) || "Faculty Instructor",
      department: String(department || "").trim().slice(0, 140) || "Department of Academic Evaluation",
      role: "instructor",
      status,
      passwordSalt,
      passwordHash,
      securityQuestion: cleanQuestion,
      securityAnswerSalt,
      securityAnswerHash,
      createdAt: now,
      updatedAt: now,
      ...(status === "approved" ? { approvedAt: now, approvedBy: "auto-policy" } : {}),
      failedLoginAttempts: 0,
      lockedUntil: null,
    };

    accountsById.set(newAccount.id, newAccount);
    accountIdByEmail.set(norm, newAccount.id);

    addAuditLog(
      requiresApproval ? "instructor_signup_pending" : "instructor_signup_approved",
      cleanAccount,
      "instructor",
      requiresApproval
        ? `New instructor registration submitted by ${newAccount.name} (${cleanAccount}) — awaiting admin approval.`
        : `New instructor ${newAccount.name} (${cleanAccount}) registered and auto-approved.`,
      cleanAccount
    );
    persistAuthStore();

    if (requiresApproval) {
      return res.status(201).json({
        success: true,
        pendingApproval: true,
        message: "Registration submitted! An administrator must approve your instructor account before you can sign in.",
        account: toSafeAccount(newAccount),
      });
    }

    const { token } = createSignedSessionToken(newAccount);
    return res.status(201).json({
      success: true,
      pendingApproval: false,
      token,
      instructor: toSafeAccount(newAccount),
      user: toSafeAccount(newAccount),
    });
  });

  // Admin Sign Up (First-run Primary Admin bootstrap OR Invite-Code / Pending Admin request)
  app.post("/api/admin/signup", (req, res) => {
    const {
      email,
      corporateAccount,
      password,
      name,
      rank,
      department,
      inviteCode,
      securityQuestion,
      securityAnswer,
    } = req.body || {};

    const cleanEmail = String(email || corporateAccount || "").trim();
    if (cleanEmail.length < 3 || cleanEmail.length > 180) {
      return res.status(400).json({ error: "Administrator email or account ID must be between 3 and 180 characters." });
    }

    const pwError = validatePasswordStrength(String(password || ""));
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }

    const cleanQuestion = String(securityQuestion || "").trim().slice(0, 200);
    const cleanAnswer = normalizeSecurityAnswer(String(securityAnswer || ""));
    if (!cleanQuestion || cleanAnswer.length < 2) {
      return res.status(400).json({
        error: "Please set a security recovery question and answer (at least 2 characters) for Admin Forgot Password recovery.",
      });
    }

    const norm = normalizeEmail(cleanEmail);
    if (accountIdByEmail.has(norm)) {
      return res.status(409).json({
        error: "An account with this email already exists. Please sign in or reset your password.",
      });
    }

    const existingAdmins = getApprovedAdmins();
    const isFirstRunBootstrap = existingAdmins.length === 0;
    const rawInvite = String(inviteCode || "").trim();
    const envPasscode = getEnvAdminPasscode();

    let matchedInvite: StoredInviteCode | null = null;
    let approvedViaEnvPasscode = false;

    if (!isFirstRunBootstrap && rawInvite) {
      if (envPasscode && timingSafeCompareStrings(rawInvite, envPasscode)) {
        approvedViaEnvPasscode = true;
      } else {
        const nowMs = Date.now();
        for (const inv of inviteCodes.values()) {
          if (inv.revoked || inv.usedAt) continue;
          if (Date.parse(inv.expiresAt) <= nowMs) continue;
          if (verifySecret(rawInvite.toUpperCase(), inv.codeSalt, inv.codeHash)) {
            matchedInvite = inv;
            break;
          }
        }
        if (!matchedInvite) {
          return res.status(403).json({
            error: "Invalid, expired, or already used Admin Invite Code. Leave blank to submit a pending admin request for Primary Admin approval.",
          });
        }
      }
    }

    const { salt: passwordSalt, hash: passwordHash } = hashSecret(String(password));
    const { salt: securityAnswerSalt, hash: securityAnswerHash } = hashSecret(cleanAnswer);
    const now = new Date().toISOString();

    const immediatelyApproved = isFirstRunBootstrap || approvedViaEnvPasscode || Boolean(matchedInvite);
    const status: AccountStatus = immediatelyApproved ? "approved" : "pending";

    const newAdmin: StoredAccount = {
      id: generateId("admin"),
      email: cleanEmail,
      normalizedEmail: norm,
      name: String(name || "").trim().slice(0, 140) || deriveDefaultName(cleanEmail),
      rank: String(rank || "").trim().slice(0, 120) || (isFirstRunBootstrap ? "Primary System Administrator" : "System Administrator"),
      department: String(department || "").trim().slice(0, 140) || "Academic Administration & Security",
      role: "admin",
      status,
      isPrimaryAdmin: isFirstRunBootstrap,
      passwordSalt,
      passwordHash,
      securityQuestion: cleanQuestion,
      securityAnswerSalt,
      securityAnswerHash,
      createdAt: now,
      updatedAt: now,
      ...(immediatelyApproved
        ? {
            approvedAt: now,
            approvedBy: isFirstRunBootstrap
              ? "first-run-bootstrap"
              : approvedViaEnvPasscode
              ? "env-passcode"
              : matchedInvite?.createdBy || "invite-code",
          }
        : {}),
      failedLoginAttempts: 0,
      lockedUntil: null,
    };

    if (matchedInvite) {
      matchedInvite.usedBy = cleanEmail;
      matchedInvite.usedAt = now;
    }

    accountsById.set(newAdmin.id, newAdmin);
    accountIdByEmail.set(norm, newAdmin.id);

    addAuditLog(
      isFirstRunBootstrap
        ? "primary_admin_claimed"
        : immediatelyApproved
        ? "admin_signup_approved"
        : "admin_signup_pending",
      cleanEmail,
      "admin",
      isFirstRunBootstrap
        ? `Primary System Administrator account claimed by ${newAdmin.name} (${cleanEmail}).`
        : immediatelyApproved
        ? `Administrator account ${cleanEmail} registered and verified via ${approvedViaEnvPasscode ? "server passcode" : "admin invite code"}.`
        : `Administrator registration request submitted by ${newAdmin.name} (${cleanEmail}) — pending existing admin approval.`,
      cleanEmail
    );
    persistAuthStore();

    if (!immediatelyApproved) {
      return res.status(201).json({
        success: true,
        pendingApproval: true,
        message: "Admin registration submitted! An existing Primary Administrator must approve your account before you can sign in.",
        account: toSafeAccount(newAdmin),
      });
    }

    const { token } = createSignedSessionToken(newAdmin);
    return res.status(201).json({
      success: true,
      pendingApproval: false,
      token,
      user: toSafeAccount(newAdmin),
      instructor: toSafeAccount(newAdmin),
    });
  });

  // Unified Sign In (Instructor & Admin) with strict approval, role, and lockout enforcement
  app.post("/api/auth/login", (req, res) => {
    const { email, corporateAccount, password, portalMode } = req.body || {};
    const accountInput = String(corporateAccount || email || "").trim();
    const plainPassword = String(password || "");

    if (!accountInput || !plainPassword) {
      return res.status(400).json({ error: "Account email and password are required." });
    }

    const account = findAccountByEmail(accountInput);
    if (!account) {
      return res.status(401).json({
        error: "No registered account found with that email. Please sign up first.",
      });
    }

    // Check temporary lockout
    if (account.lockedUntil) {
      const lockMs = Date.parse(account.lockedUntil);
      if (!Number.isNaN(lockMs) && lockMs > Date.now()) {
        const minsLeft = Math.ceil((lockMs - Date.now()) / 60000);
        return res.status(429).json({
          error: `Account temporarily locked due to repeated failed sign-in attempts. Try again in ${minsLeft} minute${minsLeft > 1 ? "s" : ""}, or ask an administrator to unlock it.`,
        });
      }
      account.lockedUntil = null;
      account.failedLoginAttempts = 0;
    }

    // Verify password via scrypt + timingSafeEqual
    const passwordMatches = verifySecret(plainPassword, account.passwordSalt, account.passwordHash);
    if (!passwordMatches) {
      account.failedLoginAttempts = (account.failedLoginAttempts || 0) + 1;
      if (account.failedLoginAttempts >= LOCKOUT_MAX_ATTEMPTS) {
        account.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
        addAuditLog(
          "account_locked_failed_logins",
          account.email,
          account.role,
          `Account temporarily locked after ${LOCKOUT_MAX_ATTEMPTS} consecutive failed sign-in attempts.`,
          account.email
        );
      }
      persistAuthStore();
      const remaining = Math.max(0, LOCKOUT_MAX_ATTEMPTS - account.failedLoginAttempts);
      return res.status(401).json({
        error:
          remaining > 0
            ? `Incorrect password. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining before temporary lockout.`
            : "Account temporarily locked for 5 minutes due to repeated failed password attempts.",
      });
    }

    // Enforce admin portal mode if explicitly chosen
    if (portalMode === "admin" && account.role !== "admin") {
      return res.status(403).json({
        error: "This account does not have Administrator privileges. Switch to Instructor Sign In to access the Instructor Portal.",
      });
    }

    // Enforce Approval Status
    if (account.status === "pending") {
      return res.status(403).json({
        code: "PENDING_APPROVAL",
        error:
          account.role === "admin"
            ? "Your Administrator registration is pending approval by an existing Primary Administrator."
            : "Your Instructor account is pending Administrator approval. You will be able to sign in once an administrator approves your registration.",
      });
    }

    if (account.status === "rejected") {
      return res.status(403).json({
        code: "ACCOUNT_REJECTED",
        error: account.rejectionReason
          ? `Your account registration was declined by an administrator: ${account.rejectionReason}`
          : "Your account registration was declined by an administrator. Contact your institution admin for assistance.",
      });
    }

    if (account.status === "suspended") {
      return res.status(403).json({
        code: "ACCOUNT_SUSPENDED",
        error: account.suspensionReason
          ? `Your account has been suspended by an administrator: ${account.suspensionReason}`
          : "Your account is currently suspended. Please contact your system administrator.",
      });
    }

    // Success
    account.failedLoginAttempts = 0;
    account.lockedUntil = null;
    account.lastLoginAt = new Date().toISOString();
    addAuditLog("login_success", account.email, account.role, `${account.role.toUpperCase()} signed in successfully.`, account.email);
    persistAuthStore();

    const { token } = createSignedSessionToken(account);
    const safeUser = toSafeAccount(account);

    return res.json({
      success: true,
      token,
      user: safeUser,
      instructor: safeUser,
    });
  });

  // Verify current session
  app.get("/api/auth/me", requireAuth, (req: AuthenticatedRequest, res) => {
    return res.json({
      success: true,
      user: toSafeAccount(req.authAccount!),
    });
  });

  // Sign out (revokes active session token server-side)
  app.post("/api/auth/logout", requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authSessionId) {
      activeSessions.delete(req.authSessionId);
    }
    if (req.authAccount) {
      addAuditLog("logout", req.authAccount.email, req.authAccount.role, "Signed out and revoked session token.", req.authAccount.email);
      persistAuthStore();
    }
    return res.json({ success: true });
  });

  // Authenticated Change Own Password
  app.post("/api/auth/change-password", requireAuth, (req: AuthenticatedRequest, res) => {
    const account = req.authAccount!;
    const { currentPassword, newPassword } = req.body || {};

    if (!verifySecret(String(currentPassword || ""), account.passwordSalt, account.passwordHash)) {
      return res.status(401).json({ error: "Current password is incorrect." });
    }

    const pwError = validatePasswordStrength(String(newPassword || ""));
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }

    const { salt, hash } = hashSecret(String(newPassword));
    account.passwordSalt = salt;
    account.passwordHash = hash;
    account.updatedAt = new Date().toISOString();

    addAuditLog("password_changed", account.email, account.role, "Account password updated by user.", account.email);
    persistAuthStore();

    return res.json({ success: true, message: "Password updated successfully." });
  });

  // Authenticated Update Own Security Recovery Question & Answer
  app.post("/api/auth/update-security-question", requireAuth, (req: AuthenticatedRequest, res) => {
    const account = req.authAccount!;
    const { currentPassword, securityQuestion, securityAnswer } = req.body || {};

    if (!verifySecret(String(currentPassword || ""), account.passwordSalt, account.passwordHash)) {
      return res.status(401).json({ error: "Current password verification failed." });
    }

    const cleanQuestion = String(securityQuestion || "").trim().slice(0, 200);
    const cleanAnswer = normalizeSecurityAnswer(String(securityAnswer || ""));
    if (!cleanQuestion || cleanAnswer.length < 2) {
      return res.status(400).json({ error: "Security question and answer (min 2 chars) are required." });
    }

    const { salt, hash } = hashSecret(cleanAnswer);
    account.securityQuestion = cleanQuestion;
    account.securityAnswerSalt = salt;
    account.securityAnswerHash = hash;
    account.updatedAt = new Date().toISOString();

    addAuditLog("security_question_updated", account.email, account.role, "Updated security recovery question and answer.", account.email);
    persistAuthStore();

    return res.json({
      success: true,
      message: "Security recovery question updated successfully.",
      user: toSafeAccount(account),
    });
  });

  // --- FORGOT PASSWORD & RECOVERY FLOW (Both Admin & Instructor) ---

  // Step 1: Lookup recovery options for an account
  app.post("/api/auth/forgot-password/lookup", (req, res) => {
    const cleanEmail = String(req.body?.email || "").trim();
    if (!cleanEmail) {
      return res.status(400).json({ error: "Please enter your registered account email." });
    }

    const account = findAccountByEmail(cleanEmail);
    if (!account) {
      return res.status(404).json({ error: "No account found matching that email or corporate identifier." });
    }

    const hasActiveAdminResetCode = Boolean(
      account.adminResetCodeHash &&
        account.adminResetCodeExpiresAt &&
        Date.parse(account.adminResetCodeExpiresAt) > Date.now()
    );

    const canUseEnvRecoveryKey = account.role === "admin" && getEnvAdminRecoveryKey().length > 0;

    return res.json({
      success: true,
      account: {
        email: account.email,
        name: account.name,
        role: account.role,
        status: account.status,
        hasSecurityQuestion: Boolean(account.securityQuestion && account.securityAnswerHash),
        securityQuestion: account.securityQuestion || null,
        hasActiveAdminResetCode,
        canUseEnvRecoveryKey,
      },
    });
  });

  // Step 2A: Verify Security Recovery Question (or server ADMIN_RECOVERY_KEY for Admins) -> returns short-lived resetToken
  app.post("/api/auth/forgot-password/verify", (req, res) => {
    const { email, securityAnswer, recoveryKey } = req.body || {};
    const account = findAccountByEmail(String(email || ""));
    if (!account) {
      return res.status(404).json({ error: "Account not found." });
    }

    // Check lockout on recovery attempts too
    if (account.lockedUntil && Date.parse(account.lockedUntil) > Date.now()) {
      const minsLeft = Math.ceil((Date.parse(account.lockedUntil) - Date.now()) / 60000);
      return res.status(429).json({
        error: `Too many failed verification attempts. Try again in ${minsLeft} minute${minsLeft > 1 ? "s" : ""} or contact an administrator.`,
      });
    }

    let verified = false;
    let method = "security_question";

    if (recoveryKey && account.role === "admin") {
      const envKey = getEnvAdminRecoveryKey();
      if (envKey && timingSafeCompareStrings(String(recoveryKey).trim(), envKey)) {
        verified = true;
        method = "env_recovery_key";
      }
    } else if (securityAnswer && account.securityAnswerSalt && account.securityAnswerHash) {
      const normalized = normalizeSecurityAnswer(String(securityAnswer));
      if (verifySecret(normalized, account.securityAnswerSalt, account.securityAnswerHash)) {
        verified = true;
      }
    }

    if (!verified) {
      account.failedLoginAttempts = (account.failedLoginAttempts || 0) + 1;
      if (account.failedLoginAttempts >= LOCKOUT_MAX_ATTEMPTS) {
        account.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
      }
      persistAuthStore();
      return res.status(401).json({
        error: recoveryKey
          ? "Invalid server Admin Recovery Key."
          : "Security answer did not match our records. Please try again or request an Admin-issued reset code.",
      });
    }

    // Issue a cryptographically random one-time reset token (15 min)
    const rawResetToken = crypto.randomBytes(24).toString("hex");
    const { salt, hash } = hashSecret(rawResetToken);
    const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS).toISOString();

    account.activeResetTokenSalt = salt;
    account.activeResetTokenHash = hash;
    account.activeResetTokenExpiresAt = expiresAt;
    account.failedLoginAttempts = 0;
    account.lockedUntil = null;

    addAuditLog(
      "password_recovery_verified",
      account.email,
      account.role,
      `Identity verified for password reset via ${method === "env_recovery_key" ? "server recovery key" : "security question"}.`,
      account.email
    );
    persistAuthStore();

    return res.json({
      success: true,
      resetToken: rawResetToken,
      expiresAt,
    });
  });

  // Step 2B: Submit Password Reset Request to Administrator queue
  app.post("/api/auth/forgot-password/request-admin", (req, res) => {
    const { email, note } = req.body || {};
    const account = findAccountByEmail(String(email || ""));
    if (!account) {
      return res.status(404).json({ error: "Account not found." });
    }

    // Avoid duplicate pending requests for the same account
    const existingPending = Array.from(resetRequests.values()).find(
      (r) => r.accountId === account.id && r.status === "pending"
    );
    if (existingPending) {
      return res.json({
        success: true,
        request: existingPending,
        message: "A password reset request is already pending administrator review. Ask your admin for your one-time recovery code.",
      });
    }

    const resetReq: PasswordResetRequest = {
      id: generateId("pwr"),
      accountId: account.id,
      email: account.email,
      name: account.name,
      role: account.role,
      note: String(note || "").trim().slice(0, 300) || undefined,
      status: "pending",
      requestedAt: new Date().toISOString(),
    };

    resetRequests.set(resetReq.id, resetReq);
    addAuditLog(
      "password_reset_requested",
      account.email,
      account.role,
      `Submitted administrator-assisted password reset request${resetReq.note ? `: "${resetReq.note}"` : "."}`,
      account.email
    );
    persistAuthStore();

    return res.status(201).json({
      success: true,
      request: resetReq,
      message: "Password reset request sent to the Administrator Console. Once your admin issues a one-time recovery code, enter it below to reset your password.",
    });
  });

  // Step 3: Complete Password Reset using verified resetToken OR Admin-issued recovery code
  app.post("/api/auth/forgot-password/reset", (req, res) => {
    const { email, resetToken, adminResetCode, newPassword } = req.body || {};
    const account = findAccountByEmail(String(email || ""));
    if (!account) {
      return res.status(404).json({ error: "Account not found." });
    }

    if (account.lockedUntil && Date.parse(account.lockedUntil) > Date.now()) {
      const minsLeft = Math.ceil((Date.parse(account.lockedUntil) - Date.now()) / 60000);
      return res.status(429).json({
        error: `Too many failed recovery attempts. Try again in ${minsLeft} minute${minsLeft > 1 ? "s" : ""} or ask an administrator to unlock the account.`,
      });
    }

    const pwError = validatePasswordStrength(String(newPassword || ""));
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }

    let authorized = false;
    let method = "";

    if (resetToken && account.activeResetTokenHash && account.activeResetTokenExpiresAt) {
      if (Date.parse(account.activeResetTokenExpiresAt) > Date.now()) {
        if (verifySecret(String(resetToken).trim(), account.activeResetTokenSalt, account.activeResetTokenHash)) {
          authorized = true;
          method = "security_verification";
        }
      }
    }

    if (!authorized && adminResetCode && account.adminResetCodeHash && account.adminResetCodeExpiresAt) {
      if (Date.parse(account.adminResetCodeExpiresAt) > Date.now()) {
        const cleanCode = String(adminResetCode).trim().toUpperCase();
        if (verifySecret(cleanCode, account.adminResetCodeSalt, account.adminResetCodeHash)) {
          authorized = true;
          method = "admin_reset_code";
        }
      }
    }

    if (!authorized) {
      account.failedLoginAttempts = (account.failedLoginAttempts || 0) + 1;
      if (account.failedLoginAttempts >= LOCKOUT_MAX_ATTEMPTS) {
        account.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
      }
      persistAuthStore();
      return res.status(403).json({
        error: "Invalid or expired recovery token / admin reset code. Please restart verification or request a fresh code.",
      });
    }

    const { salt, hash } = hashSecret(String(newPassword));
    account.passwordSalt = salt;
    account.passwordHash = hash;
    account.updatedAt = new Date().toISOString();
    account.failedLoginAttempts = 0;
    account.lockedUntil = null;
    account.activeResetTokenSalt = undefined;
    account.activeResetTokenHash = undefined;
    account.activeResetTokenExpiresAt = undefined;
    account.adminResetCodeSalt = undefined;
    account.adminResetCodeHash = undefined;
    account.adminResetCodeExpiresAt = undefined;

    // Revoke any active sessions for security
    revokeAllSessionsForAccount(account.id);

    // Mark any issued/pending reset requests for this account as completed
    for (const r of resetRequests.values()) {
      if (r.accountId === account.id && (r.status === "pending" || r.status === "issued")) {
        r.status = "completed";
        r.resolvedAt = new Date().toISOString();
      }
    }

    addAuditLog(
      "password_reset_completed",
      account.email,
      account.role,
      `Password reset completed via ${method === "admin_reset_code" ? "admin-issued recovery code" : "verified recovery token"}. All prior sessions revoked.`,
      account.email
    );
    persistAuthStore();

    return res.json({
      success: true,
      message: "Your password has been reset successfully. You can now sign in with your new password.",
    });
  });

  // --- ADMIN DASHBOARD PROTECTED ROUTES ---

  // Full Admin Overview (stats, accounts, reset requests, invite codes, audit logs)
  app.get("/api/admin/overview", requireAdmin, (_req, res) => {
    res.set("Cache-Control", "no-store");
    const accounts = Array.from(accountsById.values())
      .map(toSafeAccount)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const requests = Array.from(resetRequests.values()).sort(
      (a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()
    );

    const invites = Array.from(inviteCodes.values())
      .map(toSafeInviteCode)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return res.json({
      success: true,
      stats: computeStats(),
      accounts,
      resetRequests: requests,
      inviteCodes: invites,
      auditLogs: auditLogs.slice(0, 150),
      settings: authSettings,
    });
  });

  // Admin: Directly create a pre-approved Instructor or Co-Admin account
  app.post("/api/admin/accounts", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const { email, password, name, rank, department, role, securityQuestion, securityAnswer } = req.body || {};

    const cleanEmail = String(email || "").trim();
    if (cleanEmail.length < 3 || cleanEmail.length > 180) {
      return res.status(400).json({ error: "Account email must be between 3 and 180 characters." });
    }

    const pwError = validatePasswordStrength(String(password || ""));
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }

    const norm = normalizeEmail(cleanEmail);
    if (accountIdByEmail.has(norm)) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const targetRole: AccountRole = role === "admin" ? "admin" : "instructor";
    const { salt: passwordSalt, hash: passwordHash } = hashSecret(String(password));

    const cleanQuestion = String(securityQuestion || "").trim().slice(0, 200);
    const cleanAnswer = normalizeSecurityAnswer(String(securityAnswer || ""));
    const secHash = cleanQuestion && cleanAnswer.length >= 2 ? hashSecret(cleanAnswer) : null;

    const now = new Date().toISOString();
    const account: StoredAccount = {
      id: generateId(targetRole === "admin" ? "admin" : "acct"),
      email: cleanEmail,
      normalizedEmail: norm,
      name: String(name || "").trim().slice(0, 140) || deriveDefaultName(cleanEmail),
      rank: String(rank || "").trim().slice(0, 120) || (targetRole === "admin" ? "System Administrator" : "Faculty Instructor"),
      department: String(department || "").trim().slice(0, 140) || "Department of Academic Evaluation",
      role: targetRole,
      status: "approved",
      isPrimaryAdmin: false,
      passwordSalt,
      passwordHash,
      ...(secHash
        ? {
            securityQuestion: cleanQuestion,
            securityAnswerSalt: secHash.salt,
            securityAnswerHash: secHash.hash,
          }
        : {}),
      createdAt: now,
      updatedAt: now,
      approvedAt: now,
      approvedBy: actor.email,
      failedLoginAttempts: 0,
      lockedUntil: null,
    };

    accountsById.set(account.id, account);
    accountIdByEmail.set(norm, account.id);

    addAuditLog(
      "admin_created_account",
      actor.email,
      actor.role,
      `Created pre-approved ${targetRole} account for ${account.name} (${account.email}).`,
      account.email
    );
    persistAuthStore();

    return res.status(201).json({
      success: true,
      account: toSafeAccount(account),
    });
  });

  // Admin: Approve account
  app.post("/api/admin/accounts/:id/approve", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const target = accountsById.get(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }

    const now = new Date().toISOString();
    target.status = "approved";
    target.approvedAt = now;
    target.approvedBy = actor.email;
    target.rejectedAt = undefined;
    target.rejectedBy = undefined;
    target.rejectionReason = undefined;
    target.suspendedAt = undefined;
    target.suspendedBy = undefined;
    target.suspensionReason = undefined;
    target.updatedAt = now;

    addAuditLog(
      "account_approved",
      actor.email,
      actor.role,
      `Approved ${target.role} account for ${target.name} (${target.email}).`,
      target.email
    );
    persistAuthStore();

    return res.json({ success: true, account: toSafeAccount(target) });
  });

  // Admin: Bulk approve pending accounts
  app.post("/api/admin/accounts/bulk-approve", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const ids: string[] = Array.isArray(req.body?.accountIds) ? req.body.accountIds : [];
    const now = new Date().toISOString();
    let approvedCount = 0;

    for (const acc of accountsById.values()) {
      if (acc.status === "pending" && (ids.length === 0 || ids.includes(acc.id))) {
        acc.status = "approved";
        acc.approvedAt = now;
        acc.approvedBy = actor.email;
        acc.updatedAt = now;
        approvedCount++;
      }
    }

    if (approvedCount > 0) {
      addAuditLog(
        "accounts_bulk_approved",
        actor.email,
        actor.role,
        `Bulk-approved ${approvedCount} pending account${approvedCount === 1 ? "" : "s"}.`
      );
      persistAuthStore();
    }

    return res.json({ success: true, approvedCount });
  });

  // Admin: Reject account
  app.post("/api/admin/accounts/:id/reject", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const target = accountsById.get(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }
    if (target.id === actor.id || target.isPrimaryAdmin) {
      return res.status(400).json({ error: "Cannot reject the active or primary administrator account." });
    }

    const reason = String(req.body?.reason || "").trim().slice(0, 400);
    const now = new Date().toISOString();
    target.status = "rejected";
    target.rejectedAt = now;
    target.rejectedBy = actor.email;
    target.rejectionReason = reason || undefined;
    target.updatedAt = now;

    revokeAllSessionsForAccount(target.id);

    addAuditLog(
      "account_rejected",
      actor.email,
      actor.role,
      `Declined registration for ${target.name} (${target.email})${reason ? ` — Reason: ${reason}` : "."}`,
      target.email
    );
    persistAuthStore();

    return res.json({ success: true, account: toSafeAccount(target) });
  });

  // Admin: Suspend account
  app.post("/api/admin/accounts/:id/suspend", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const target = accountsById.get(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }
    if (target.id === actor.id) {
      return res.status(400).json({ error: "You cannot suspend your own currently signed-in admin account." });
    }
    if (target.isPrimaryAdmin) {
      return res.status(400).json({ error: "The Primary Administrator account cannot be suspended." });
    }
    if (target.role === "admin" && target.status === "approved" && getApprovedAdmins().length <= 1) {
      return res.status(400).json({ error: "Cannot suspend the last remaining active administrator." });
    }

    const reason = String(req.body?.reason || "").trim().slice(0, 400);
    const now = new Date().toISOString();
    target.status = "suspended";
    target.suspendedAt = now;
    target.suspendedBy = actor.email;
    target.suspensionReason = reason || undefined;
    target.updatedAt = now;

    revokeAllSessionsForAccount(target.id);

    addAuditLog(
      "account_suspended",
      actor.email,
      actor.role,
      `Suspended ${target.role} account ${target.email}${reason ? ` — Reason: ${reason}` : "."}`,
      target.email
    );
    persistAuthStore();

    return res.json({ success: true, account: toSafeAccount(target) });
  });

  // Admin: Reactivate suspended/rejected account
  app.post("/api/admin/accounts/:id/reactivate", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const target = accountsById.get(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }

    const now = new Date().toISOString();
    target.status = "approved";
    target.approvedAt = target.approvedAt || now;
    target.approvedBy = actor.email;
    target.suspendedAt = undefined;
    target.suspendedBy = undefined;
    target.suspensionReason = undefined;
    target.rejectedAt = undefined;
    target.rejectedBy = undefined;
    target.rejectionReason = undefined;
    target.failedLoginAttempts = 0;
    target.lockedUntil = null;
    target.updatedAt = now;

    addAuditLog(
      "account_reactivated",
      actor.email,
      actor.role,
      `Reactivated ${target.role} account ${target.email}.`,
      target.email
    );
    persistAuthStore();

    return res.json({ success: true, account: toSafeAccount(target) });
  });

  // Admin: Unlock account locked by failed logins
  app.post("/api/admin/accounts/:id/unlock", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const target = accountsById.get(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }

    target.failedLoginAttempts = 0;
    target.lockedUntil = null;
    target.updatedAt = new Date().toISOString();

    addAuditLog(
      "account_unlocked",
      actor.email,
      actor.role,
      `Cleared login lockout for ${target.email}.`,
      target.email
    );
    persistAuthStore();

    return res.json({ success: true, account: toSafeAccount(target) });
  });

  // Admin: Edit account details & role
  app.patch("/api/admin/accounts/:id", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const target = accountsById.get(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }

    const { name, rank, department, role } = req.body || {};
    const changes: string[] = [];

    if (typeof name === "string" && name.trim()) {
      target.name = name.trim().slice(0, 140);
      changes.push(`name="${target.name}"`);
    }
    if (typeof rank === "string" && rank.trim()) {
      target.rank = rank.trim().slice(0, 120);
      changes.push(`rank="${target.rank}"`);
    }
    if (typeof department === "string" && department.trim()) {
      target.department = department.trim().slice(0, 140);
      changes.push(`department="${target.department}"`);
    }

    if (role === "admin" || role === "instructor") {
      if (role !== target.role) {
        if (target.isPrimaryAdmin && role !== "admin") {
          return res.status(400).json({ error: "Cannot demote the Primary System Administrator." });
        }
        if (target.id === actor.id && role !== "admin") {
          return res.status(400).json({ error: "You cannot demote your own active admin account." });
        }
        if (target.role === "admin" && target.status === "approved" && getApprovedAdmins().length <= 1) {
          return res.status(400).json({ error: "At least one active administrator must remain." });
        }
        target.role = role;
        changes.push(`role=${role}`);
        revokeAllSessionsForAccount(target.id);
      }
    }

    target.updatedAt = new Date().toISOString();

    if (changes.length > 0) {
      addAuditLog(
        "account_updated",
        actor.email,
        actor.role,
        `Updated ${target.email} (${changes.join(", ")}).`,
        target.email
      );
      persistAuthStore();
    }

    return res.json({ success: true, account: toSafeAccount(target) });
  });

  // Admin: Delete account permanently
  app.delete("/api/admin/accounts/:id", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const target = accountsById.get(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }
    if (target.id === actor.id) {
      return res.status(400).json({ error: "You cannot delete your own active admin account." });
    }
    if (target.isPrimaryAdmin) {
      return res.status(400).json({ error: "The Primary System Administrator cannot be deleted." });
    }
    if (target.role === "admin" && target.status === "approved" && getApprovedAdmins().length <= 1) {
      return res.status(400).json({ error: "Cannot delete the last remaining active administrator." });
    }

    revokeAllSessionsForAccount(target.id);
    accountsById.delete(target.id);
    accountIdByEmail.delete(target.normalizedEmail);

    addAuditLog(
      "account_deleted",
      actor.email,
      actor.role,
      `Permanently deleted ${target.role} account ${target.name} (${target.email}).`,
      target.email
    );
    persistAuthStore();

    return res.json({ success: true });
  });

  // Admin: Issue one-time password recovery code for an account (valid 15 mins)
  app.post("/api/admin/accounts/:id/issue-reset-code", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const target = accountsById.get(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }

    const rawCode = generateReadableCode("RST", 2);
    const { salt, hash } = hashSecret(rawCode);
    const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS).toISOString();

    target.adminResetCodeSalt = salt;
    target.adminResetCodeHash = hash;
    target.adminResetCodeExpiresAt = expiresAt;
    target.failedLoginAttempts = 0;
    target.lockedUntil = null;
    target.updatedAt = new Date().toISOString();

    // Update any matching pending reset request
    for (const r of resetRequests.values()) {
      if (r.accountId === target.id && r.status === "pending") {
        r.status = "issued";
        r.resolvedAt = new Date().toISOString();
        r.resolvedBy = actor.email;
        r.codeExpiresAt = expiresAt;
      }
    }

    addAuditLog(
      "admin_issued_reset_code",
      actor.email,
      actor.role,
      `Generated 15-minute one-time password recovery code for ${target.email}.`,
      target.email
    );
    persistAuthStore();

    return res.json({
      success: true,
      recoveryCode: rawCode,
      expiresAt,
      targetEmail: target.email,
      targetName: target.name,
    });
  });

  // Admin: Dismiss a pending password reset request
  app.post("/api/admin/reset-requests/:requestId/dismiss", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const resetReq = resetRequests.get(req.params.requestId);
    if (!resetReq) {
      return res.status(404).json({ error: "Password reset request not found." });
    }

    resetReq.status = "dismissed";
    resetReq.resolvedAt = new Date().toISOString();
    resetReq.resolvedBy = actor.email;

    addAuditLog(
      "password_reset_request_dismissed",
      actor.email,
      actor.role,
      `Dismissed password reset request for ${resetReq.email}.`,
      resetReq.email
    );
    persistAuthStore();

    return res.json({ success: true, request: resetReq });
  });

  // Admin: Generate single-use Admin Invite Code
  app.post("/api/admin/invites", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const hoursValid = Math.max(1, Math.min(168, Number(req.body?.hoursValid) || 24));
    const note = String(req.body?.note || "").trim().slice(0, 200);

    const rawCode = generateReadableCode("ADM", 2);
    const { salt, hash } = hashSecret(rawCode);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + hoursValid * 60 * 60 * 1000).toISOString();
    const parts = rawCode.split("-");
    const codePreview = `${parts[0]}-••••-${parts[parts.length - 1]}`;

    const inv: StoredInviteCode = {
      id: generateId("inv"),
      codePreview,
      codeSalt: salt,
      codeHash: hash,
      createdBy: actor.email,
      createdAt: now.toISOString(),
      expiresAt,
      note: note || undefined,
    };

    inviteCodes.set(inv.id, inv);
    addAuditLog(
      "admin_invite_created",
      actor.email,
      actor.role,
      `Generated one-time Admin Invite Code (${codePreview}, valid ${hoursValid}h)${note ? ` — ${note}` : "."}`
    );
    persistAuthStore();

    return res.status(201).json({
      success: true,
      inviteCode: rawCode,
      invite: toSafeInviteCode(inv),
    });
  });

  // Admin: Revoke an Admin Invite Code
  app.delete("/api/admin/invites/:inviteId", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    const inv = inviteCodes.get(req.params.inviteId);
    if (!inv) {
      return res.status(404).json({ error: "Invite code not found." });
    }

    inv.revoked = true;
    addAuditLog(
      "admin_invite_revoked",
      actor.email,
      actor.role,
      `Revoked Admin Invite Code (${inv.codePreview}).`
    );
    persistAuthStore();

    return res.json({ success: true });
  });

  // Admin: Update Approval Policy settings
  app.patch("/api/admin/settings", requireAdmin, (req: AuthenticatedRequest, res) => {
    const actor = req.authAccount!;
    if (typeof req.body?.requireInstructorApproval === "boolean") {
      authSettings.requireInstructorApproval = req.body.requireInstructorApproval;
      addAuditLog(
        "admin_settings_updated",
        actor.email,
        actor.role,
        `Set "Require Admin Approval for New Instructor Sign-Ups" to ${authSettings.requireInstructorApproval ? "ENABLED" : "DISABLED"}.`
      );
      persistAuthStore();
    }
    return res.json({ success: true, settings: authSettings });
  });
}
