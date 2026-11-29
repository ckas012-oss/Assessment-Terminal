import React, { useState } from 'react';
import { Building2, Lock, ShieldCheck, ArrowRight, UserPlus, Compass, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { assessmentApi } from '../services/api';
import { InstructorSession } from '../types';

interface SignUpPageProps {
  onSignUpSuccess: (session: InstructorSession) => void;
  onNavigateToLogin: () => void;
  onNavigateToAssessment: () => void;
}

export const SignUpPage: React.FC<SignUpPageProps> = ({
  onSignUpSuccess,
  onNavigateToLogin,
  onNavigateToAssessment
}) => {
  const [corporateAccount, setCorporateAccount] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAccount = corporateAccount.trim();
    const cleanPassword = password.trim();

    if (!cleanAccount) {
      setErrorMsg('Please provide your corporate account identifier or email.');
      return;
    }

    if (!cleanPassword || cleanPassword.length < 4) {
      setErrorMsg('Password must be at least 4 characters in length.');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await assessmentApi.signup(cleanAccount, cleanPassword);
      if (res.success && res.instructor) {
        setSuccessMsg('Corporate account registered successfully! Entering portal...');
        const session: InstructorSession = {
          isAuthenticated: true,
          email: res.instructor.email || cleanAccount,
          name: res.instructor.name || cleanAccount.split('@')[0],
          rank: res.instructor.rank || 'Corporate Faculty Officer'
        };
        setTimeout(() => {
          onSignUpSuccess(session);
        }, 600);
      } else {
        setErrorMsg(res.error || 'Failed to register corporate account.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Sign up error occurred.');
    } finally {
      setLoading(false);
    }
  };

  const handleFillDemoCorporateAccount = () => {
    setCorporateAccount('faculty@maritime-corp.edu.ph');
    setPassword('corpPass2026');
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full bg-white rounded-md border border-slate-200 shadow-xs overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 p-6 text-white text-center border-b border-slate-800">
          <div className="w-10 h-10 rounded bg-slate-800 border border-slate-700 text-blue-400 flex items-center justify-center mx-auto mb-3">
            <Compass className="w-5 h-5 text-blue-400" />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-slate-100">
            New User Registration
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Create an authorized account to author assessments and access results
          </p>
          <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] font-mono bg-blue-950/80 text-blue-300 border border-blue-800 uppercase tracking-wider">
            <UserPlus className="w-3 h-3 text-blue-400" />
            <span>Sign Up Form</span>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSignUp} className="p-6 sm:p-8 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded text-xs font-mono font-bold text-rose-700">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-xs font-mono font-bold text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* 1. Corporate Account */}
          <div>
            <label className="block text-[10px] font-mono font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-blue-600" />
              <span>1. Corporate Account</span>
            </label>
            <input
              type="text"
              required
              value={corporateAccount}
              onChange={(e) => setCorporateAccount(e.target.value)}
              placeholder="e.g. instructor@samson.edu.ph or corp_user"
              className="w-full text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded p-2.5 text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
              autoFocus
            />
            <p className="text-[10px] font-mono text-slate-400 mt-1">
              Your institutional email or assigned corporate account handle
            </p>
          </div>

          {/* 2. Password */}
          <div>
            <label className="block text-[10px] font-mono font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-blue-600" />
              <span>2. Password</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded p-2.5 pr-10 text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[10px] font-mono text-slate-400 mt-1">
              Set a secure password for authenticating your corporate account
            </p>
          </div>

          {/* Quick Demo Fill Helper */}
          <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs font-mono flex items-center justify-between">
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Example Account:</span>
              <span className="font-mono text-slate-800 font-bold text-[11px]">faculty@maritime-corp.edu.ph</span>
            </div>
            <button
              type="button"
              onClick={handleFillDemoCorporateAccount}
              className="text-xs font-mono font-bold text-blue-600 hover:text-blue-800 uppercase tracking-wider cursor-pointer"
            >
              Fill Example
            </button>
          </div>

          {/* Submit Action */}
          <button
            type="submit"
            disabled={loading || !!successMsg}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-mono font-bold text-xs uppercase tracking-wider rounded shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <span>Creating Corporate Account...</span>
            ) : (
              <>
                <UserPlus className="w-4 h-4" />
                <span>Create Corporate Account</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          {/* Navigation to Sign In */}
          <div className="pt-4 border-t border-slate-200 text-center space-y-2">
            <p className="text-xs text-slate-500 font-mono">
              Already have an account?
            </p>
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-mono font-bold text-xs uppercase tracking-wider rounded border border-slate-300 transition-colors cursor-pointer"
            >
              Sign In with Existing Account
            </button>
          </div>

          {/* Alternate flow for cadets */}
          <div className="pt-3 text-center">
            <button
              type="button"
              onClick={onNavigateToAssessment}
              className="text-xs font-mono font-bold text-slate-500 hover:text-blue-600 uppercase tracking-wider flex items-center justify-center gap-1 mx-auto cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
              <span>Go to Cadet Assessment Terminal</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
