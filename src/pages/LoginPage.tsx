import React, { useState, useEffect } from 'react';
import { ArrowRight, Eye, EyeOff, AlertCircle, Clock } from 'lucide-react';
import { assessmentApi } from '../services/api';
import { AdminBootstrapStatus, InstructorSession } from '../types';

interface LoginPageProps {
  onLoginSuccess: (session: InstructorSession) => void;
  onNavigateToAssessment: () => void;
  onNavigateToSignUp?: (mode?: 'instructor' | 'admin') => void;
  onNavigateToForgotPassword?: (email?: string) => void;
  initialMode?: 'instructor' | 'admin';
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onNavigateToAssessment,
  onNavigateToSignUp,
  onNavigateToForgotPassword,
  initialMode = 'instructor',
}) => {
  const [portalMode, setPortalMode] = useState<'instructor' | 'admin'>(initialMode);
  const [accountOrEmail, setAccountOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [bootstrapStatus, setBootstrapStatus] = useState<AdminBootstrapStatus | null>(null);

  useEffect(() => {
    setPortalMode(initialMode);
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

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = accountOrEmail.trim();
    if (!cleanEmail || !password) {
      setErrorMsg('Enter both your email address and password to continue.');
      setErrorCode(undefined);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setErrorCode(undefined);

    try {
      const res = await assessmentApi.login(cleanEmail, password, portalMode);
      const user = res.user || res.instructor;
      if (res.success && user) {
        const session: InstructorSession = {
          isAuthenticated: true,
          id: user.id,
          email: user.email || cleanEmail,
          name: user.name,
          rank: user.rank,
          department: user.department,
          role: user.role || 'instructor',
          status: user.status || 'approved',
          isPrimaryAdmin: Boolean(user.isPrimaryAdmin),
          token: res.token,
        };
        onLoginSuccess(session);
      } else {
        setErrorMsg(res.error || 'Invalid credentials.');
        setErrorCode(res.code);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const isAdminMode = portalMode === 'admin';
  const needsFirstAdminSetup = bootstrapStatus !== null && !bootstrapStatus.hasAdmin;

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#fafafa] flex items-center">
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          {/* Left Editorial Context Column */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-medium text-neutral-500">
                {isAdminMode ? 'Administration' : 'Faculty Portal'}
              </p>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-950 [text-wrap:balance]">
                {isAdminMode ? 'Administrator sign in' : 'Sign in to your account'}
              </h1>
              <p className="text-sm leading-relaxed text-neutral-600 max-w-sm">
                {isAdminMode
                  ? 'Review pending instructor registrations, issue recovery codes, and manage institutional access.'
                  : 'Create proctored assessments, monitor active examinations, and review cadet submissions.'}
              </p>
            </div>

            <div className="hidden lg:block border-t border-neutral-200 pt-6 space-y-4 text-sm text-neutral-600">
              <div>
                <p className="font-medium text-neutral-900">Verified instructor access</p>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Every new instructor account is reviewed and approved by a system administrator.
                </p>
              </div>
              <div>
                <p className="font-medium text-neutral-900">Protected session security</p>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Passwords are salted and hashed on the server with automatic lockout protection.
                </p>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={onNavigateToAssessment}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-950 transition-colors cursor-pointer"
              >
                <span>Taking an exam? Open Cadet Terminal</span>
                <ArrowRight className="w-4 h-4" />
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
                    setPortalMode('instructor');
                    setErrorMsg('');
                    setErrorCode(undefined);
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
                    setPortalMode('admin');
                    setErrorMsg('');
                    setErrorCode(undefined);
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

              {/* First-Run Primary Admin Setup Notice */}
              {needsFirstAdminSetup && (
                <div className="mb-6 pb-6 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-neutral-950">
                      Primary admin not configured
                    </p>
                    <p className="text-xs text-neutral-500 mt-0.5 leading-relaxed">
                      Set up the first administrator account to approve instructor registrations.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateToSignUp?.('admin')}
                    className="h-9 px-4 rounded-lg border border-neutral-900 bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Set up admin
                  </button>
                </div>
              )}

              {/* Error / Pending Status Notice */}
              {errorMsg && (
                <div
                  role="alert"
                  className={`mb-6 p-3.5 rounded-xl border text-sm flex items-start gap-2.5 ${
                    errorCode === 'PENDING_APPROVAL'
                      ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                      : 'bg-rose-50/70 border-rose-200 text-rose-900'
                  }`}
                >
                  {errorCode === 'PENDING_APPROVAL' ? (
                    <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <p className="font-medium text-xs">
                      {errorCode === 'PENDING_APPROVAL'
                        ? 'Awaiting administrator approval'
                        : 'Unable to sign in'}
                    </p>
                    <p className="text-xs opacity-90 leading-relaxed">{errorMsg}</p>
                  </div>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email"
                    className="block text-sm font-medium text-neutral-700"
                  >
                    {isAdminMode ? 'Administrator email' : 'Email or corporate ID'}
                  </label>
                  <input
                    id="login-email"
                    type="text"
                    required
                    autoComplete="username"
                    value={accountOrEmail}
                    onChange={(e) => setAccountOrEmail(e.target.value)}
                    placeholder={isAdminMode ? 'admin@institution.edu' : 'name@institution.edu'}
                    className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-medium text-neutral-700"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => onNavigateToForgotPassword?.(accountOrEmail.trim())}
                      className="text-xs font-medium text-neutral-500 hover:text-neutral-950 transition-colors cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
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

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>
                    {loading
                      ? 'Signing in...'
                      : isAdminMode
                      ? 'Continue to Admin Console'
                      : 'Sign in'}
                  </span>
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>

              <div className="mt-7 pt-6 border-t border-neutral-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-sm">
                <span className="text-neutral-500">
                  {isAdminMode ? 'Need an administrator account?' : 'New instructor?'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateToSignUp?.(portalMode)}
                  className="font-medium text-neutral-950 hover:text-blue-600 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isAdminMode
                    ? needsFirstAdminSetup
                      ? 'Claim Primary Admin'
                      : 'Register as Administrator'
                    : 'Request Instructor Account'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
