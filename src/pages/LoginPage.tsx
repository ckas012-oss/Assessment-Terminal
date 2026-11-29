import React, { useState } from 'react';
import { KeyRound, Building2, Lock, ShieldCheck, ArrowRight, UserPlus, Compass, Eye, EyeOff } from 'lucide-react';
import { assessmentApi } from '../services/api';
import { InstructorSession } from '../types';

interface LoginPageProps {
  onLoginSuccess: (session: InstructorSession) => void;
  onNavigateToAssessment: () => void;
  onNavigateToSignUp?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onNavigateToAssessment,
  onNavigateToSignUp
}) => {
  const [accountOrEmail, setAccountOrEmail] = useState('instructor@samson.edu.ph');
  const [password, setPassword] = useState('cadeteval2026');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountOrEmail || !password) {
      setErrorMsg('Please enter both corporate account and password.');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await assessmentApi.login(accountOrEmail, password);
      if (res.success && res.instructor) {
        const session: InstructorSession = {
          isAuthenticated: true,
          email: res.instructor.email || accountOrEmail,
          name: res.instructor.name,
          rank: res.instructor.rank
        };
        onLoginSuccess(session);
      } else {
        setErrorMsg(res.error || 'Invalid credentials.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFillDemoCredentials = () => {
    setAccountOrEmail('instructor@samson.edu.ph');
    setPassword('cadeteval2026');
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
            Instructor Authentication
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Sign in to create automated assessments & review results
          </p>
          <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-blue-400 border border-slate-700 uppercase tracking-wider">
            <KeyRound className="w-3 h-3 text-blue-400" />
            <span>Sign In</span>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleLogin} className="p-6 sm:p-8 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded text-xs font-mono font-bold text-rose-700">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-[10px] font-mono font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-blue-600" />
              <span>1. Corporate Account</span>
            </label>
            <input
              type="text"
              required
              value={accountOrEmail}
              onChange={(e) => setAccountOrEmail(e.target.value)}
              placeholder="e.g. instructor@samson.edu.ph or corp_user"
              className="w-full text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded p-2.5 text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
            />
          </div>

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
          </div>

          {/* Quick Demo Fill Helper */}
          <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs font-mono flex items-center justify-between">
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Evaluation Credentials:</span>
              <span className="font-mono text-slate-800 font-bold text-[11px]">instructor@samson.edu.ph / cadeteval2026</span>
            </div>
            <button
              type="button"
              onClick={handleFillDemoCredentials}
              className="text-xs font-mono font-bold text-blue-600 hover:text-blue-800 uppercase tracking-wider cursor-pointer"
            >
              Fill Demo
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-mono font-bold text-xs uppercase tracking-wider rounded shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <span>Authenticating Instructor...</span>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                <span>Sign In to Instructor Portal</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          {/* Sign Up Option for New Users */}
          <div className="pt-4 border-t border-slate-200 text-center space-y-2">
            <p className="text-xs text-slate-500 font-mono">
              New user without an account?
            </p>
            <button
              type="button"
              onClick={onNavigateToSignUp}
              className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-mono font-bold text-xs uppercase tracking-wider rounded border border-emerald-300 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-emerald-600" />
              <span>Create Corporate Account (Sign Up)</span>
            </button>
          </div>

          {/* Alternate flow for cadets */}
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={onNavigateToAssessment}
              className="text-xs font-mono font-bold text-slate-500 hover:text-blue-600 uppercase tracking-wider flex items-center justify-center gap-1 mx-auto cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
              <span>Go to Cadet Assessment Portal</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
