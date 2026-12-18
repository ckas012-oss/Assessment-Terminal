import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { assessmentApi } from '../services/api';
import { AccountRole } from '../types';

interface ForgotPasswordPageProps {
  initialEmail?: string;
  onNavigateToLogin: (mode?: 'instructor' | 'admin') => void;
}

interface LookupAccountInfo {
  email: string;
  name: string;
  role: AccountRole;
  status: string;
  hasSecurityQuestion: boolean;
  securityQuestion: string | null;
  hasActiveAdminResetCode: boolean;
  canUseEnvRecoveryKey: boolean;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({
  initialEmail = '',
  onNavigateToLogin,
}) => {
  const [step, setStep] = useState<'lookup' | 'verify' | 'reset' | 'done'>('lookup');
  const [email, setEmail] = useState(initialEmail);
  const [accountInfo, setAccountInfo] = useState<LookupAccountInfo | null>(null);

  const [verifyMethod, setVerifyMethod] = useState<'security' | 'admin_code' | 'env_key'>('security');
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [adminResetCode, setAdminResetCode] = useState('');
  const [adminRequestNote, setAdminRequestNote] = useState('');
  const [adminRequestSentMsg, setAdminRequestSentMsg] = useState('');

  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('Please enter your registered account email.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const res = await assessmentApi.forgotPasswordLookup(cleanEmail);
      if (!res.success || !res.account) {
        setErrorMsg(res.error || 'No account found matching that email.');
        return;
      }
      setAccountInfo(res.account);
      if (res.account.hasSecurityQuestion) {
        setVerifyMethod('security');
      } else if (res.account.hasActiveAdminResetCode) {
        setVerifyMethod('admin_code');
      } else if (res.account.canUseEnvRecoveryKey) {
        setVerifyMethod('env_key');
      } else {
        setVerifyMethod('admin_code');
      }
      setStep('verify');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to look up account.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountInfo) return;

    if (verifyMethod === 'admin_code') {
      const code = adminResetCode.trim().toUpperCase();
      if (!code) {
        setErrorMsg('Enter the one-time recovery code issued by an administrator.');
        return;
      }
      setErrorMsg('');
      setResetToken('');
      setStep('reset');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const res = await assessmentApi.forgotPasswordVerify({
        email: accountInfo.email,
        ...(verifyMethod === 'security' ? { securityAnswer } : { recoveryKey }),
      });

      if (!res.success || !res.resetToken) {
        setErrorMsg(res.error || 'Verification failed.');
        return;
      }

      setResetToken(res.resetToken);
      setStep('reset');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestAdminReset = async () => {
    if (!accountInfo) return;
    setLoading(true);
    setErrorMsg('');
    setAdminRequestSentMsg('');
    try {
      const res = await assessmentApi.requestAdminPasswordReset(
        accountInfo.email,
        adminRequestNote.trim() || undefined
      );
      if (res.success) {
        setAdminRequestSentMsg(
          res.message ||
            'Request sent to the Admin Console. Enter the recovery code once an administrator shares it with you.'
        );
      } else {
        setErrorMsg(res.error || 'Failed to submit request.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit request.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountInfo) return;

    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const res = await assessmentApi.completePasswordReset({
        email: accountInfo.email,
        resetToken: resetToken || undefined,
        adminResetCode: !resetToken ? adminResetCode.trim().toUpperCase() : undefined,
        newPassword,
      });

      if (!res.success) {
        setErrorMsg(res.error || 'Password reset failed.');
        return;
      }

      setStep('done');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const stepIndex = step === 'lookup' ? 1 : step === 'verify' ? 2 : step === 'reset' ? 3 : 4;

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#fafafa] flex items-center justify-center px-4 py-14">
      <div className="w-full max-w-md bg-white border border-neutral-200/90 rounded-2xl p-7 sm:p-9 space-y-6">
        {/* Header & Minimal Step Progress */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs text-neutral-400 tabular-nums">
            <span className={stepIndex === 1 ? 'font-medium text-neutral-950' : 'text-neutral-500'}>
              1. Account
            </span>
            <span aria-hidden="true">/</span>
            <span className={stepIndex === 2 ? 'font-medium text-neutral-950' : 'text-neutral-500'}>
              2. Verify
            </span>
            <span aria-hidden="true">/</span>
            <span className={stepIndex >= 3 ? 'font-medium text-neutral-950' : 'text-neutral-500'}>
              3. New password
            </span>
          </div>

          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">
              {step === 'done' ? 'Password updated' : 'Reset your password'}
            </h1>
            <p className="text-sm text-neutral-500 mt-1">
              {step === 'lookup' && 'Enter your email to locate your instructor or admin account.'}
              {step === 'verify' && 'Confirm your identity to authorize a password change.'}
              {step === 'reset' && 'Choose a new password for your account.'}
              {step === 'done' && 'Your credentials have been updated and prior sessions signed out.'}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-900 text-xs flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {/* STEP 1 */}
        {step === 'lookup' && (
          <form onSubmit={handleLookup} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="recover-email" className="block text-sm font-medium text-neutral-700">
                Email or corporate ID
              </label>
              <input
                id="recover-email"
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@institution.edu"
                className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                autoFocus
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>{loading ? 'Searching...' : 'Continue'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        )}

        {/* STEP 2 */}
        {step === 'verify' && accountInfo && (
          <div className="space-y-5">
            <div className="py-3 border-y border-neutral-100 flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-neutral-950 truncate">{accountInfo.name}</p>
                <p className="text-xs font-mono text-neutral-500 truncate">{accountInfo.email}</p>
              </div>
              <span className="text-xs font-medium capitalize text-neutral-500 shrink-0">
                {accountInfo.role}
              </span>
            </div>

            <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-xl">
              {accountInfo.hasSecurityQuestion && (
                <button
                  type="button"
                  onClick={() => {
                    setVerifyMethod('security');
                    setErrorMsg('');
                  }}
                  className={`flex-1 h-9 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                    verifyMethod === 'security'
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  Security question
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setVerifyMethod('admin_code');
                  setErrorMsg('');
                }}
                className={`flex-1 h-9 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  verifyMethod === 'admin_code'
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Admin reset code
              </button>

              {accountInfo.canUseEnvRecoveryKey && (
                <button
                  type="button"
                  onClick={() => {
                    setVerifyMethod('env_key');
                    setErrorMsg('');
                  }}
                  className={`flex-1 h-9 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                    verifyMethod === 'env_key'
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  Server key
                </button>
              )}
            </div>

            <form onSubmit={handleVerifyIdentity} className="space-y-4">
              {verifyMethod === 'security' && accountInfo.securityQuestion && (
                <div className="space-y-2.5">
                  <p className="text-sm font-medium text-neutral-900 leading-snug">
                    {accountInfo.securityQuestion}
                  </p>
                  <input
                    type="text"
                    required
                    value={securityAnswer}
                    onChange={(e) => setSecurityAnswer(e.target.value)}
                    placeholder="Enter your recovery answer"
                    className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                  />
                </div>
              )}

              {verifyMethod === 'env_key' && (
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-neutral-700">
                    Server recovery key
                  </label>
                  <input
                    type="password"
                    required
                    value={recoveryKey}
                    onChange={(e) => setRecoveryKey(e.target.value)}
                    placeholder="Enter configured ADMIN_RECOVERY_KEY"
                    className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm font-mono text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                  />
                </div>
              )}

              {verifyMethod === 'admin_code' && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-neutral-700">
                      One-time recovery code
                    </label>
                    <input
                      type="text"
                      value={adminResetCode}
                      onChange={(e) => setAdminResetCode(e.target.value.toUpperCase())}
                      placeholder="RST-XXXX-YYYY"
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm font-mono tracking-wider uppercase text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                  </div>

                  <div className="pt-4 border-t border-neutral-100 space-y-2.5">
                    <p className="text-xs font-medium text-neutral-700">
                      Need an administrator to issue a code?
                    </p>
                    <input
                      type="text"
                      value={adminRequestNote}
                      onChange={(e) => setAdminRequestNote(e.target.value)}
                      placeholder="Optional note for administrator"
                      className="w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleRequestAdminReset}
                      className="w-full h-10 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-900 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Request code from administrator
                    </button>

                    {adminRequestSentMsg && (
                      <p className="text-xs text-emerald-700 leading-relaxed">
                        {adminRequestSentMsg}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep('lookup');
                    setErrorMsg('');
                  }}
                  className="h-11 px-4 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-sm font-medium text-neutral-700 transition-colors cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 h-11 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>{loading ? 'Verifying...' : 'Continue'}</span>
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP 3 */}
        {step === 'reset' && accountInfo && (
          <form onSubmit={handleCompleteReset} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="new-password" className="block text-sm font-medium text-neutral-700">
                New password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full h-11 rounded-lg border border-neutral-200 bg-white pl-3.5 pr-11 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                  autoFocus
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
              <label htmlFor="confirm-new-password" className="block text-sm font-medium text-neutral-700">
                Confirm new password
              </label>
              <input
                id="confirm-new-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Updating password...' : 'Update password'}
            </button>
          </form>
        )}

        {/* STEP 4 */}
        {step === 'done' && (
          <div className="space-y-5">
            <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <button
              type="button"
              onClick={() => onNavigateToLogin(accountInfo?.role === 'admin' ? 'admin' : 'instructor')}
              className="w-full h-11 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Sign in with new password
            </button>
          </div>
        )}

        {step !== 'done' && (
          <div className="pt-5 border-t border-neutral-100">
            <button
              type="button"
              onClick={() => onNavigateToLogin(accountInfo?.role === 'admin' ? 'admin' : 'instructor')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-950 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to sign in</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
