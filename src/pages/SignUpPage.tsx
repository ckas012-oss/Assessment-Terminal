import React, { useState, useEffect } from 'react';
import { ArrowRight, Eye, EyeOff, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { assessmentApi } from '../services/api';
import { AdminBootstrapStatus, InstructorSession, UserAccount } from '../types';

export const SECURITY_QUESTIONS = [
  'What is the name of the first maritime vessel or institution you served?',
  'What city were you born in?',
  'What was the name of your first school?',
  'What is your favorite book or technical manual?',
  'What is the name of your childhood pet?',
  'What was the make/model of your first vehicle?',
];

interface SignUpPageProps {
  onSignUpSuccess: (session: InstructorSession) => void;
  onNavigateToLogin: (mode?: 'instructor' | 'admin') => void;
  onNavigateToAssessment: () => void;
  initialMode?: 'instructor' | 'admin';
}

export const SignUpPage: React.FC<SignUpPageProps> = ({
  onSignUpSuccess,
  onNavigateToLogin,
  onNavigateToAssessment,
  initialMode = 'instructor',
}) => {
  const [accountType, setAccountType] = useState<'instructor' | 'admin'>(initialMode);
  const [name, setName] = useState('');
  const [corporateAccount, setCorporateAccount] = useState('');
  const [rank, setRank] = useState('');
  const [department, setDepartment] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [securityQuestion, setSecurityQuestion] = useState(SECURITY_QUESTIONS[0]);
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingAccount, setPendingAccount] = useState<UserAccount | null>(null);
  const [pendingMessage, setPendingMessage] = useState('');
  const [bootstrapStatus, setBootstrapStatus] = useState<AdminBootstrapStatus | null>(null);

  useEffect(() => {
    setAccountType(initialMode);
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    assessmentApi.getAdminBootstrapStatus().then((status) => {
      if (active) setBootstrapStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const isAdminMode = accountType === 'admin';
  const isFirstRunAdminSetup = isAdminMode && bootstrapStatus !== null && !bootstrapStatus.hasAdmin;

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAccount = corporateAccount.trim();
    const cleanName = name.trim();
    const cleanAnswer = securityAnswer.trim();

    if (!cleanName || cleanName.length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!cleanAccount || cleanAccount.length < 3) {
      setErrorMsg('Please provide a valid email or corporate account ID.');
      return;
    }
    if (!password || password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (!securityQuestion.trim() || cleanAnswer.length < 2) {
      setErrorMsg('Please choose a security question and provide an answer for password recovery.');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      if (isAdminMode) {
        const res = await assessmentApi.adminSignup({
          email: cleanAccount,
          password,
          name: cleanName,
          rank: rank.trim() || undefined,
          department: department.trim() || undefined,
          inviteCode: inviteCode.trim() || undefined,
          securityQuestion: securityQuestion.trim(),
          securityAnswer: cleanAnswer,
        });

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to register administrator account.');
          return;
        }

        if (res.pendingApproval) {
          setPendingAccount(res.account || null);
          setPendingMessage(
            res.message ||
              'Your administrator request has been submitted and awaits Primary Admin approval.'
          );
          return;
        }

        if (res.user) {
          const session: InstructorSession = {
            isAuthenticated: true,
            id: res.user.id,
            email: res.user.email,
            name: res.user.name,
            rank: res.user.rank,
            department: res.user.department,
            role: res.user.role,
            status: res.user.status,
            isPrimaryAdmin: Boolean(res.user.isPrimaryAdmin),
            token: res.token,
          };
          onSignUpSuccess(session);
        }
      } else {
        const res = await assessmentApi.signup({
          corporateAccount: cleanAccount,
          password,
          name: cleanName,
          rank: rank.trim() || undefined,
          department: department.trim() || undefined,
          securityQuestion: securityQuestion.trim(),
          securityAnswer: cleanAnswer,
        });

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to register instructor account.');
          return;
        }

        if (res.pendingApproval) {
          setPendingAccount(res.account || null);
          setPendingMessage(
            res.message ||
              'Your instructor registration has been submitted and is awaiting administrator approval.'
          );
          return;
        }

        const user = res.user || res.instructor;
        if (user) {
          const session: InstructorSession = {
            isAuthenticated: true,
            id: user.id,
            email: user.email,
            name: user.name,
            rank: user.rank,
            department: user.department,
            role: user.role,
            status: user.status,
            token: res.token,
          };
          onSignUpSuccess(session);
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  if (pendingAccount || pendingMessage) {
    return (
      <div className="min-h-[calc(100vh-140px)] bg-[#fafafa] flex items-center justify-center px-4 py-14">
        <div className="w-full max-w-md bg-white border border-neutral-200/90 rounded-2xl p-7 sm:p-9 space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-950">
              Registration submitted
            </h1>
            <p className="text-sm text-neutral-600 leading-relaxed">{pendingMessage}</p>
          </div>

          {pendingAccount && (
            <dl className="border-t border-b border-neutral-100 py-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Name</dt>
                <dd className="font-medium text-neutral-950 text-right">{pendingAccount.name}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Email</dt>
                <dd className="font-mono text-xs text-neutral-900 text-right">{pendingAccount.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Role</dt>
                <dd className="capitalize text-neutral-900">{pendingAccount.role}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Status</dt>
                <dd className="font-medium text-amber-700">Pending approval</dd>
              </div>
            </dl>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateToLogin(accountType)}
              className="flex-1 h-10 px-4 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Return to sign in
            </button>
            {bootstrapStatus && !bootstrapStatus.hasAdmin && (
              <button
                type="button"
                onClick={() => {
                  setPendingAccount(null);
                  setPendingMessage('');
                  setAccountType('admin');
                  setCorporateAccount('');
                  setPassword('');
                  setConfirmPassword('');
                  setName('');
                  setSecurityAnswer('');
                }}
                className="flex-1 h-10 px-4 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-900 text-sm font-medium transition-colors cursor-pointer"
              >
                Set up admin
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#fafafa] flex items-center">
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
          {/* Left Editorial Column */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-medium text-neutral-500">
                {isFirstRunAdminSetup
                  ? 'Initial Setup'
                  : isAdminMode
                  ? 'Administrator Access'
                  : 'Faculty Registration'}
              </p>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-950 [text-wrap:balance]">
                {isFirstRunAdminSetup
                  ? 'Claim the Primary Admin account'
                  : isAdminMode
                  ? 'Register an administrator'
                  : 'Request an instructor account'}
              </h1>
              <p className="text-sm leading-relaxed text-neutral-600 max-w-sm">
                {isFirstRunAdminSetup
                  ? 'No administrator has been configured yet. Create the first admin account to oversee instructor approvals and recovery requests.'
                  : isAdminMode
                  ? 'Enter a one-time invite code for immediate activation, or submit a request for Primary Admin approval.'
                  : 'Complete your faculty profile below. Once approved by an administrator, you can sign in and manage assessments.'}
              </p>
            </div>

            <div className="hidden lg:block border-t border-neutral-200 pt-6 space-y-4 text-sm text-neutral-600">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-neutral-900 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-neutral-900">Approval workflow</p>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {isFirstRunAdminSetup
                      ? 'First-run setup automatically locks open admin registration once claimed.'
                      : 'New accounts are reviewed inside the Admin Console before access is granted.'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-neutral-900 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-neutral-900">Built-in password recovery</p>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Your security recovery answer is hashed and lets you reset your password anytime.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-1 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onNavigateToLogin(accountType)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-900 hover:text-blue-600 transition-colors cursor-pointer w-fit"
              >
                <span>Already registered? Sign in</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onNavigateToAssessment}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 transition-colors cursor-pointer w-fit"
              >
                <span>Go to Cadet Assessment Terminal</span>
              </button>
            </div>
          </div>

          {/* Right Form Surface */}
          <div className="lg:col-span-7">
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-6 sm:p-8 lg:p-10">
              {/* Role Segmented Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 rounded-xl mb-7">
                <button
                  type="button"
                  onClick={() => {
                    setAccountType('instructor');
                    setErrorMsg('');
                  }}
                  className={`h-9 px-3 rounded-lg text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                    !isAdminMode
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  Instructor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountType('admin');
                    setErrorMsg('');
                  }}
                  className={`h-9 px-3 rounded-lg text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                    isAdminMode
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  Administrator
                </button>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-6 p-3.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-900 text-xs flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleSignUp} className="space-y-6">
                {/* Identity Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="signup-name" className="block text-sm font-medium text-neutral-700">
                      Full name
                    </label>
                    <input
                      id="signup-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={isAdminMode ? 'Dr. M. Santos' : 'Capt. E. Ramirez'}
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="signup-email" className="block text-sm font-medium text-neutral-700">
                      {isAdminMode ? 'Administrator email' : 'Corporate email'}
                    </label>
                    <input
                      id="signup-email"
                      type="text"
                      required
                      value={corporateAccount}
                      onChange={(e) => setCorporateAccount(e.target.value)}
                      placeholder={isAdminMode ? 'admin@institution.edu' : 'instructor@institution.edu'}
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="signup-rank" className="block text-sm font-medium text-neutral-700">
                      Rank or title <span className="text-neutral-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="signup-rank"
                      type="text"
                      value={rank}
                      onChange={(e) => setRank(e.target.value)}
                      placeholder={isAdminMode ? 'System Administrator' : 'Master Mariner'}
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="signup-dept" className="block text-sm font-medium text-neutral-700">
                      Department <span className="text-neutral-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="signup-dept"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder={isAdminMode ? 'Academic Administration' : 'Maritime Studies'}
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                  </div>
                </div>

                {/* Password */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="signup-password" className="block text-sm font-medium text-neutral-700">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="signup-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full h-11 rounded-lg border border-neutral-200 bg-white pl-3.5 pr-11 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 transition-colors cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="signup-confirm" className="block text-sm font-medium text-neutral-700">
                      Confirm password
                    </label>
                    <input
                      id="signup-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                  </div>
                </div>

                {/* Admin Invite Code (when an admin already exists) */}
                {isAdminMode && bootstrapStatus?.hasAdmin && (
                  <div className="pt-5 border-t border-neutral-100 space-y-1.5">
                    <label htmlFor="signup-invite" className="block text-sm font-medium text-neutral-700">
                      Admin invite code <span className="text-neutral-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="signup-invite"
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="ADM-XXXX-YYYY"
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm font-mono text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                    <p className="text-xs text-neutral-500">
                      Provide a valid one-time invite code for immediate activation, or leave blank to request Primary Admin approval.
                    </p>
                  </div>
                )}

                {/* Security Recovery Section (separated cleanly by hairline divider) */}
                <div className="pt-5 border-t border-neutral-100 space-y-3.5">
                  <div>
                    <p className="text-sm font-medium text-neutral-900">Password recovery</p>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Used to verify your identity if you ever forget your password.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="signup-question" className="block text-xs font-medium text-neutral-600">
                      Security question
                    </label>
                    <select
                      id="signup-question"
                      value={securityQuestion}
                      onChange={(e) => setSecurityQuestion(e.target.value)}
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    >
                      {SECURITY_QUESTIONS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="signup-answer" className="block text-xs font-medium text-neutral-600">
                      Recovery answer
                    </label>
                    <input
                      id="signup-answer"
                      type="text"
                      required
                      value={securityAnswer}
                      onChange={(e) => setSecurityAnswer(e.target.value)}
                      placeholder="Enter your answer"
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                  </div>
                </div>

                <div className="pt-2 space-y-3">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <span>
                      {loading
                        ? 'Submitting...'
                        : isFirstRunAdminSetup
                        ? 'Create Primary Admin account'
                        : isAdminMode
                        ? inviteCode.trim()
                          ? 'Register administrator'
                          : 'Submit admin request'
                        : 'Submit instructor registration'}
                    </span>
                    {!loading && <ArrowRight className="w-4 h-4" />}
                  </button>

                  {!isAdminMode && bootstrapStatus?.requireInstructorApproval !== false && (
                    <p className="text-xs text-center text-neutral-500">
                      Instructor accounts require administrator approval before first sign-in.
                    </p>
                  )}
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
