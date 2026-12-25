/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserPlus,
  Clock,
  KeyRound,
  Unlock,
  CheckCircle2,
  RefreshCw,
  Search,
  Trash2,
  Edit3,
  Copy,
  Check,
  FileText,
  Settings,
  AlertCircle,
  X,
} from 'lucide-react';
import { assessmentApi } from '../services/api';
import {
  AccountRole,
  AdminAuditLogEntry,
  AdminDashboardStats,
  AdminInviteCode,
  InstructorSession,
  PasswordResetRequest,
  UserAccount,
} from '../types';
import { SECURITY_QUESTIONS } from './SignUpPage';

interface AdminDashboardProps {
  adminSession: InstructorSession;
  onPendingCountChange?: (count: number) => void;
}

type AdminTab = 'pending' | 'accounts' | 'resets' | 'security' | 'audit';

const TAB_META: Record<AdminTab, { label: string; heading: string; description: string }> = {
  pending: {
    label: 'Approvals',
    heading: 'Registration approvals',
    description: 'Review and verify newly registered instructor and administrator accounts.',
  },
  accounts: {
    label: 'Accounts',
    heading: 'Directory & access',
    description: 'Manage faculty profiles, roles, account status, and password recovery codes.',
  },
  resets: {
    label: 'Password resets',
    heading: 'Password reset requests',
    description: 'Issue single-use recovery codes for instructors who need sign-in assistance.',
  },
  security: {
    label: 'Invites & security',
    heading: 'Invites & security settings',
    description: 'Configure approval policy, generate admin invite codes, and manage your credentials.',
  },
  audit: {
    label: 'Audit log',
    heading: 'Activity audit log',
    description: 'Chronological record of registrations, approvals, role changes, and security events.',
  },
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminSession,
  onPendingCountChange,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('pending');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<AdminDashboardStats>({
    totalAccounts: 0,
    pendingApprovals: 0,
    approvedInstructors: 0,
    suspendedAccounts: 0,
    rejectedAccounts: 0,
    activeAdmins: 0,
    pendingResetRequests: 0,
    requireInstructorApproval: true,
  });
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  const [inviteCodes, setInviteCodes] = useState<AdminInviteCode[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AccountRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'suspended' | 'rejected'>('all');
  const [auditSearch, setAuditSearch] = useState('');

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    rank: '',
    department: '',
    role: 'instructor' as AccountRole,
    password: '',
    securityQuestion: SECURITY_QUESTIONS[0],
    securityAnswer: '',
  });
  const [actionBusy, setActionBusy] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<UserAccount | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [suspendTarget, setSuspendTarget] = useState<UserAccount | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<UserAccount | null>(null);

  const [editTarget, setEditTarget] = useState<UserAccount | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    rank: '',
    department: '',
    role: 'instructor' as AccountRole,
  });

  // One-time generated codes display
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<{
    code: string;
    email: string;
    name: string;
    expiresAt: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Admin Invite Code Generator
  const [inviteHours, setInviteHours] = useState(24);
  const [inviteNote, setInviteNote] = useState('');
  const [newlyGeneratedInvite, setNewlyGeneratedInvite] = useState<string | null>(null);

  // Own Password & Security Question forms
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [secForm, setSecForm] = useState({
    currentPassword: '',
    securityQuestion: SECURITY_QUESTIONS[0],
    securityAnswer: '',
  });

  const showToast = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
  };

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2000);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await assessmentApi.getAdminOverview();
      if (res.success) {
        if (res.stats) {
          setStats(res.stats);
          onPendingCountChange?.(res.stats.pendingApprovals);
        }
        setAccounts(res.accounts || []);
        setResetRequests(res.resetRequests || []);
        setInviteCodes(res.inviteCodes || []);
        setAuditLogs(res.auditLogs || []);
      } else {
        showToast('error', res.error || 'Could not load admin workspace.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error loading admin workspace.');
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const pendingAccounts = accounts.filter((a) => a.status === 'pending');

  const filteredAccounts = accounts.filter((a) => {
    if (roleFilter !== 'all' && a.role !== roleFilter) return false;
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.rank.toLowerCase().includes(q) ||
        a.department.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredAuditLogs = auditLogs.filter((log) => {
    if (!auditSearch.trim()) return true;
    const q = auditSearch.toLowerCase();
    return (
      log.action.toLowerCase().includes(q) ||
      log.actorEmail.toLowerCase().includes(q) ||
      (log.targetEmail || '').toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q)
    );
  });

  // Actions
  const handleApprove = async (account: UserAccount) => {
    setActionBusy(true);
    const res = await assessmentApi.adminApproveAccount(account.id);
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Approved ${account.name}. They can now sign in.`);
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to approve account.');
    }
  };

  const handleBulkApprove = async () => {
    if (pendingAccounts.length === 0) return;
    setActionBusy(true);
    const res = await assessmentApi.adminBulkApprove();
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Approved ${res.approvedCount || 0} pending account(s).`);
      await loadOverview();
    } else {
      showToast('error', res.error || 'Bulk approval failed.');
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    setActionBusy(true);
    const res = await assessmentApi.adminRejectAccount(rejectTarget.id, rejectReason.trim() || undefined);
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Declined registration for ${rejectTarget.name}.`);
      setRejectTarget(null);
      setRejectReason('');
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to decline account.');
    }
  };

  const handleConfirmSuspend = async () => {
    if (!suspendTarget) return;
    setActionBusy(true);
    const res = await assessmentApi.adminSuspendAccount(suspendTarget.id, suspendReason.trim() || undefined);
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Suspended ${suspendTarget.name} and signed out active sessions.`);
      setSuspendTarget(null);
      setSuspendReason('');
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to suspend account.');
    }
  };

  const handleReactivate = async (account: UserAccount) => {
    setActionBusy(true);
    const res = await assessmentApi.adminReactivateAccount(account.id);
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Reactivated ${account.email}.`);
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to reactivate account.');
    }
  };

  const handleUnlock = async (account: UserAccount) => {
    setActionBusy(true);
    const res = await assessmentApi.adminUnlockAccount(account.id);
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Cleared sign-in lockout for ${account.email}.`);
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to unlock account.');
    }
  };

  const handleIssueResetCode = async (accountId: string) => {
    setActionBusy(true);
    const res = await assessmentApi.adminIssueResetCode(accountId);
    setActionBusy(false);
    if (res.success && res.recoveryCode) {
      setIssuedRecoveryCode({
        code: res.recoveryCode,
        email: res.targetEmail || '',
        name: res.targetName || '',
        expiresAt: res.expiresAt || '',
      });
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to issue recovery code.');
    }
  };

  const handleDismissResetRequest = async (requestId: string) => {
    setActionBusy(true);
    const res = await assessmentApi.adminDismissResetRequest(requestId);
    setActionBusy(false);
    if (res.success) {
      showToast('success', 'Password reset request dismissed.');
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to dismiss request.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionBusy(true);
    const res = await assessmentApi.adminDeleteAccount(deleteTarget.id);
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Removed account ${deleteTarget.email}.`);
      setDeleteTarget(null);
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to delete account.');
    }
  };

  const handleCreateAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    const res = await assessmentApi.adminCreateAccount({
      name: createForm.name.trim(),
      email: createForm.email.trim(),
      rank: createForm.rank.trim() || undefined,
      department: createForm.department.trim() || undefined,
      role: createForm.role,
      password: createForm.password,
      securityQuestion: createForm.securityAnswer.trim() ? createForm.securityQuestion : undefined,
      securityAnswer: createForm.securityAnswer.trim() || undefined,
    });
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Created pre-approved ${createForm.role} account for ${createForm.email}.`);
      setShowCreateModal(false);
      setCreateForm({
        name: '',
        email: '',
        rank: '',
        department: '',
        role: 'instructor',
        password: '',
        securityQuestion: SECURITY_QUESTIONS[0],
        securityAnswer: '',
      });
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to create account.');
    }
  };

  const handleEditAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setActionBusy(true);
    const res = await assessmentApi.adminUpdateAccount(editTarget.id, editForm);
    setActionBusy(false);
    if (res.success) {
      showToast('success', `Saved changes for ${editTarget.email}.`);
      setEditTarget(null);
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to update account.');
    }
  };

  const handleToggleApprovalPolicy = async () => {
    const nextVal = !stats.requireInstructorApproval;
    setActionBusy(true);
    const res = await assessmentApi.adminUpdateSettings({ requireInstructorApproval: nextVal });
    setActionBusy(false);
    if (res.success) {
      showToast(
        'success',
        nextVal
          ? 'Manual administrator approval enabled for new instructor registrations.'
          : 'New instructor registrations will be approved automatically.'
      );
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to update approval policy.');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    const res = await assessmentApi.adminCreateInviteCode(inviteHours, inviteNote.trim() || undefined);
    setActionBusy(false);
    if (res.success && res.inviteCode) {
      setNewlyGeneratedInvite(res.inviteCode);
      setInviteNote('');
      showToast('success', 'Generated one-time admin invite code.');
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to generate invite code.');
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setActionBusy(true);
    const res = await assessmentApi.adminRevokeInviteCode(inviteId);
    setActionBusy(false);
    if (res.success) {
      showToast('success', 'Invite code revoked.');
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to revoke invite code.');
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword.length < 8) {
      showToast('error', 'New password must be at least 8 characters long.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('error', 'Passwords do not match.');
      return;
    }
    setActionBusy(true);
    const res = await assessmentApi.changePassword(pwForm.currentPassword, pwForm.newPassword);
    setActionBusy(false);
    if (res.success) {
      showToast('success', 'Administrator password updated.');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      await loadOverview();
    } else {
      showToast('error', res.error || 'Password update failed.');
    }
  };

  const handleUpdateSecurityQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    const res = await assessmentApi.updateSecurityQuestion(
      secForm.currentPassword,
      secForm.securityQuestion,
      secForm.securityAnswer
    );
    setActionBusy(false);
    if (res.success) {
      showToast('success', 'Recovery question and answer updated.');
      setSecForm({
        currentPassword: '',
        securityQuestion: SECURITY_QUESTIONS[0],
        securityAnswer: '',
      });
      await loadOverview();
    } else {
      showToast('error', res.error || 'Failed to update recovery question.');
    }
  };

  const statusTextStyle = (status: UserAccount['status']) => {
    switch (status) {
      case 'approved':
        return { label: 'Approved', cls: 'text-emerald-700' };
      case 'pending':
        return { label: 'Pending approval', cls: 'text-amber-700' };
      case 'suspended':
        return { label: 'Suspended', cls: 'text-rose-700' };
      case 'rejected':
        return { label: 'Declined', cls: 'text-neutral-500' };
    }
  };

  const isLocked = (acc: UserAccount) =>
    Boolean(acc.lockedUntil && Date.parse(acc.lockedUntil) > Date.now());

  const navItems: { id: AdminTab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'pending', label: 'Approvals', icon: Clock, count: stats.pendingApprovals },
    { id: 'accounts', label: 'Accounts', icon: Users, count: stats.totalAccounts },
    { id: 'resets', label: 'Password resets', icon: KeyRound, count: stats.pendingResetRequests },
    { id: 'security', label: 'Invites & security', icon: Settings },
    { id: 'audit', label: 'Audit log', icon: FileText },
  ];

  const currentTabMeta = TAB_META[activeTab];

  return (
    <div className="min-h-[calc(100vh-140px)] bg-ocean-50">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
        <div className="flex flex-col lg:flex-row gap-8 lg:gap-10 items-start">
          {/* Minimalist Left Sidebar */}
          <aside className="w-full lg:w-56 shrink-0 lg:sticky lg:top-24 space-y-6">
            <div className="hidden lg:block px-2">
              <p className="text-xs font-medium text-ocean-600">Workspace</p>
              <p className="text-sm font-semibold text-ocean-950 mt-0.5">Administration</p>
            </div>

            <nav
              aria-label="Admin sections"
              className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`h-10 px-3 rounded-lg text-sm font-medium flex items-center justify-between gap-3 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-ocean-700 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-ocean-100/80 hover:text-ocean-950'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          active ? 'text-ocean-200' : 'text-slate-400'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="hidden lg:block border-t border-ocean-200/80 pt-5 px-2 space-y-0.5">
              <p className="text-xs font-medium text-ocean-950 truncate">{adminSession.name}</p>
              <p className="text-xs font-mono text-slate-500 truncate">{adminSession.email}</p>
              <p className="text-[11px] text-ocean-600 pt-0.5">
                {adminSession.isPrimaryAdmin ? 'Primary administrator' : 'Administrator'}
              </p>
            </div>
          </aside>

          {/* Main Workspace Column */}
          <div className="flex-1 min-w-0 w-full space-y-6">
            {/* Top Contextual Header */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs text-slate-500">
                  Administration <span aria-hidden="true">/</span>{' '}
                  <span className="text-ocean-700 font-medium">{currentTabMeta.label}</span>
                </p>
                <h1 className="text-2xl font-semibold tracking-tight text-ocean-950">
                  {currentTabMeta.heading}
                </h1>
                <p className="text-sm text-slate-500">{currentTabMeta.description}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={loadOverview}
                  disabled={loading}
                  className="h-10 px-3.5 rounded-lg border border-ocean-200 bg-white hover:bg-ocean-50 text-ocean-900 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-ocean-600 ${loading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="h-10 px-4 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add account</span>
                </button>
              </div>
            </div>

            {/* Feedback Banner */}
            {banner && (
              <div
                role="status"
                className={`px-4 py-3 rounded-xl border text-sm flex items-center justify-between gap-3 ${
                  banner.type === 'success'
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50/70 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {banner.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{banner.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  className="p-1 text-slate-500 hover:text-ocean-950 cursor-pointer"
                  aria-label="Dismiss notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Unified Hairline KPI Strip */}
            <div className="bg-white border border-ocean-200/80 rounded-2xl grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-ocean-100 overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => setActiveTab('pending')}
                className="p-4 sm:p-5 text-left hover:bg-ocean-50/60 transition-colors cursor-pointer"
              >
                <p className="text-xs text-slate-500">Pending approvals</p>
                <p
                  className={`text-2xl font-semibold tabular-nums mt-1 ${
                    stats.pendingApprovals > 0 ? 'text-amber-600' : 'text-ocean-950'
                  }`}
                >
                  {stats.pendingApprovals}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('accounts');
                  setRoleFilter('instructor');
                  setStatusFilter('approved');
                }}
                className="p-4 sm:p-5 text-left hover:bg-ocean-50/60 transition-colors cursor-pointer"
              >
                <p className="text-xs text-slate-500">Approved instructors</p>
                <p className="text-2xl font-semibold tabular-nums text-ocean-950 mt-1">
                  {stats.approvedInstructors}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('accounts');
                  setRoleFilter('admin');
                  setStatusFilter('approved');
                }}
                className="p-4 sm:p-5 text-left hover:bg-ocean-50/60 transition-colors cursor-pointer"
              >
                <p className="text-xs text-slate-500">Active admins</p>
                <p className="text-2xl font-semibold tabular-nums text-ocean-950 mt-1">
                  {stats.activeAdmins}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('accounts');
                  setRoleFilter('all');
                  setStatusFilter('suspended');
                }}
                className="p-4 sm:p-5 text-left hover:bg-ocean-50/60 transition-colors cursor-pointer"
              >
                <p className="text-xs text-slate-500">Suspended / declined</p>
                <p className="text-2xl font-semibold tabular-nums text-ocean-950 mt-1">
                  {stats.suspendedAccounts + stats.rejectedAccounts}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('resets')}
                className="p-4 sm:p-5 text-left hover:bg-ocean-50/60 transition-colors cursor-pointer col-span-2 sm:col-span-1"
              >
                <p className="text-xs text-slate-500">Reset requests</p>
                <p
                  className={`text-2xl font-semibold tabular-nums mt-1 ${
                    stats.pendingResetRequests > 0 ? 'text-ocean-600' : 'text-ocean-950'
                  }`}
                >
                  {stats.pendingResetRequests}
                </p>
              </button>
            </div>

            {/* TAB 1: PENDING APPROVALS */}
            {activeTab === 'pending' && (
              <section className="bg-white border border-ocean-200/80 rounded-2xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 border-b border-ocean-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-ocean-950">Pending queue</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      New accounts remain blocked from sign-in until approved.
                    </p>
                  </div>
                  {pendingAccounts.length > 0 && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleBulkApprove}
                      className="h-9 px-3.5 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      Approve all ({pendingAccounts.length})
                    </button>
                  )}
                </div>

                {loading && accounts.length === 0 ? (
                  <div className="divide-y divide-ocean-100">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="px-6 py-5 animate-pulse flex items-center justify-between gap-4">
                        <div className="space-y-2 w-1/2">
                          <div className="h-4 bg-ocean-100 rounded w-40" />
                          <div className="h-3 bg-ocean-50 rounded w-64" />
                        </div>
                        <div className="h-8 bg-ocean-100 rounded w-36" />
                      </div>
                    ))}
                  </div>
                ) : pendingAccounts.length === 0 ? (
                  <div className="px-6 py-16 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                    <p className="text-sm font-medium text-ocean-950">No pending approvals</p>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      When instructors or administrators register, their requests will appear here for review.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-ocean-100">
                    {pendingAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-ocean-50/50 transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-semibold text-ocean-950">{acc.name}</span>
                            <span className="text-ocean-200" aria-hidden="true">·</span>
                            <span className="text-xs font-medium capitalize text-ocean-700">{acc.role}</span>
                            <span className="text-ocean-200" aria-hidden="true">·</span>
                            <span className="text-xs font-medium text-amber-700">Pending approval</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-mono text-ocean-900">{acc.email}</span>
                            <span aria-hidden="true">·</span>
                            <span>{acc.rank}</span>
                            <span aria-hidden="true">·</span>
                            <span>{acc.department}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Requested {new Date(acc.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleApprove(acc)}
                            className="h-9 px-4 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => {
                              setRejectTarget(acc);
                              setRejectReason('');
                            }}
                            className="h-9 px-3.5 rounded-lg border border-ocean-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-ocean-900 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* TAB 2: ALL ACCOUNTS */}
            {activeTab === 'accounts' && (
              <section className="bg-white border border-ocean-200/80 rounded-2xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 border-b border-ocean-100 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-ocean-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search name, email, or department..."
                      className="w-full h-9 pl-9 pr-3 text-sm bg-ocean-50/50 border border-ocean-200 rounded-lg text-ocean-950 placeholder:text-slate-400 focus:bg-white focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-0.5 bg-ocean-100/80 rounded-lg">
                      {(['all', 'instructor', 'admin'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRoleFilter(r)}
                          className={`h-8 px-2.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                            roleFilter === r
                              ? 'bg-white text-ocean-950 shadow-xs'
                              : 'text-ocean-800/75 hover:text-ocean-950'
                          }`}
                        >
                          {r === 'all' ? 'All roles' : `${r}s`}
                        </button>
                      ))}
                    </div>

                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as any)}
                      className="h-9 px-3 text-xs font-medium bg-white border border-ocean-200 rounded-lg text-ocean-900 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    >
                      <option value="all">All statuses</option>
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="suspended">Suspended</option>
                      <option value="rejected">Declined</option>
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-ocean-50/70 border-b border-ocean-100 text-xs font-medium text-ocean-900/75">
                        <th className="py-3 px-6 font-medium">Account</th>
                        <th className="py-3 px-4 font-medium">Role</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        <th className="py-3 px-4 font-medium">Last sign in</th>
                        <th className="py-3 px-6 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ocean-100 text-sm">
                      {filteredAccounts.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-12 text-center text-sm text-slate-500">
                            No accounts match your current filters.
                          </td>
                        </tr>
                      ) : (
                        filteredAccounts.map((acc) => {
                          const isSelf = acc.id === adminSession.id;
                          const locked = isLocked(acc);
                          const st = statusTextStyle(acc.status);
                          return (
                            <tr key={acc.id} className="hover:bg-ocean-50/50 transition-colors">
                              <td className="py-3.5 px-6">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-ocean-950">{acc.name}</span>
                                  {isSelf && <span className="text-xs text-ocean-500">You</span>}
                                  {acc.isPrimaryAdmin && (
                                    <span className="text-xs text-ocean-700 font-medium">· Primary</span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                                  <span className="font-mono text-ocean-900">{acc.email}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{acc.rank}</span>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-xs capitalize text-ocean-800 whitespace-nowrap">
                                {acc.role}
                              </td>
                              <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                                <span className={`font-medium ${st.cls}`}>{st.label}</span>
                                {locked && (
                                  <span className="block text-[11px] text-rose-600 mt-0.5">
                                    Locked (failed logins)
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                {acc.lastLoginAt
                                  ? new Date(acc.lastLoginAt).toLocaleDateString()
                                  : 'Never'}
                              </td>
                              <td className="py-3.5 px-6">
                                <div className="flex items-center justify-end gap-1.5">
                                  {acc.status === 'pending' && (
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => handleApprove(acc)}
                                      className="h-8 px-3 rounded-md bg-ocean-700 hover:bg-ocean-800 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                                    >
                                      Approve
                                    </button>
                                  )}

                                  {(acc.status === 'suspended' || acc.status === 'rejected') && (
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => handleReactivate(acc)}
                                      className="h-8 px-3 rounded-md border border-ocean-200 hover:bg-ocean-50 text-ocean-900 text-xs font-medium cursor-pointer whitespace-nowrap"
                                    >
                                      Reactivate
                                    </button>
                                  )}

                                  {acc.status === 'approved' && !isSelf && !acc.isPrimaryAdmin && (
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => {
                                        setSuspendTarget(acc);
                                        setSuspendReason('');
                                      }}
                                      className="h-8 px-2.5 rounded-md text-xs font-medium text-slate-600 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      Suspend
                                    </button>
                                  )}

                                  {locked && (
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => handleUnlock(acc)}
                                      className="h-8 w-8 rounded-md text-ocean-600 hover:bg-ocean-50 flex items-center justify-center cursor-pointer"
                                      title="Unlock sign-in lockout"
                                    >
                                      <Unlock className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => handleIssueResetCode(acc.id)}
                                    className="h-8 w-8 rounded-md text-slate-500 hover:text-ocean-900 hover:bg-ocean-50 flex items-center justify-center transition-colors cursor-pointer"
                                    title="Issue one-time password reset code"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => {
                                      setEditTarget(acc);
                                      setEditForm({
                                        name: acc.name,
                                        rank: acc.rank,
                                        department: acc.department,
                                        role: acc.role,
                                      });
                                    }}
                                    className="h-8 w-8 rounded-md text-slate-500 hover:text-ocean-900 hover:bg-ocean-50 flex items-center justify-center transition-colors cursor-pointer"
                                    title="Edit profile & role"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>

                                  {!isSelf && !acc.isPrimaryAdmin && (
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => setDeleteTarget(acc)}
                                      className="h-8 w-8 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                                      title="Delete account"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* TAB 3: PASSWORD RESETS */}
            {activeTab === 'resets' && (
              <section className="bg-white border border-ocean-200/80 rounded-2xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 border-b border-ocean-100">
                  <h2 className="text-sm font-semibold text-ocean-950">Recovery queue</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Generate a 15-minute single-use recovery code for users who requested assistance.
                  </p>
                </div>

                {resetRequests.length === 0 ? (
                  <div className="px-6 py-16 text-center space-y-2">
                    <KeyRound className="w-8 h-8 text-ocean-300 mx-auto" />
                    <p className="text-sm font-medium text-ocean-950">No password reset requests</p>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      You can also generate a recovery code directly for any user from the Accounts tab.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-ocean-100">
                    {resetRequests.map((req) => (
                      <div
                        key={req.id}
                        className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-ocean-50/50 transition-colors"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-semibold text-ocean-950">{req.name}</span>
                            <span className="text-ocean-200" aria-hidden="true">·</span>
                            <span className="font-mono text-xs text-ocean-800">{req.email}</span>
                            <span className="text-ocean-200" aria-hidden="true">·</span>
                            <span
                              className={`text-xs font-medium capitalize ${
                                req.status === 'pending'
                                  ? 'text-amber-700'
                                  : req.status === 'completed'
                                  ? 'text-emerald-700'
                                  : req.status === 'issued'
                                  ? 'text-ocean-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>
                          {req.note && (
                            <p className="text-xs text-slate-600">&ldquo;{req.note}&rdquo;</p>
                          )}
                          <p className="text-xs font-mono tabular-nums text-slate-400">
                            {new Date(req.requestedAt).toLocaleString()}
                            {req.resolvedBy ? ` · Handled by ${req.resolvedBy}` : ''}
                          </p>
                        </div>

                        {req.status === 'pending' && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => handleIssueResetCode(req.accountId)}
                              className="h-9 px-3.5 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                            >
                              Issue code
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => handleDismissResetRequest(req.id)}
                              className="h-9 px-3 rounded-lg border border-ocean-200 hover:bg-ocean-50 text-ocean-900 text-xs font-medium cursor-pointer whitespace-nowrap"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* TAB 4: INVITES & SECURITY */}
            {activeTab === 'security' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left Column: Policy & Admin Invites */}
                <div className="space-y-6">
                  <section className="bg-white border border-ocean-200/80 rounded-2xl p-6 flex items-center justify-between gap-6 shadow-xs">
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-ocean-950">
                        Require approval for new instructors
                      </h2>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Hold new faculty registrations in the pending queue until reviewed by an administrator.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={stats.requireInstructorApproval}
                      disabled={actionBusy}
                      onClick={handleToggleApprovalPolicy}
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                        stats.requireInstructorApproval ? 'bg-ocean-700' : 'bg-ocean-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform mt-0.5 ${
                          stats.requireInstructorApproval ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </section>

                  <section className="bg-white border border-ocean-200/80 rounded-2xl p-6 space-y-5 shadow-xs">
                    <div>
                      <h2 className="text-sm font-semibold text-ocean-950">Admin invite codes</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Create single-use invite codes to onboard co-administrators securely.
                      </p>
                    </div>

                    <form onSubmit={handleCreateInvite} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          value={inviteNote}
                          onChange={(e) => setInviteNote(e.target.value)}
                          placeholder="Recipient note (optional)"
                          className="sm:col-span-2 h-10 rounded-lg border border-ocean-200 bg-white px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                        />
                        <select
                          value={inviteHours}
                          onChange={(e) => setInviteHours(Number(e.target.value))}
                          className="h-10 rounded-lg border border-ocean-200 bg-white px-2.5 text-xs font-medium text-ocean-900 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                        >
                          <option value={24}>24 hours</option>
                          <option value={72}>3 days</option>
                          <option value={168}>7 days</option>
                        </select>
                      </div>
                      <button
                        type="submit"
                        disabled={actionBusy}
                        className="w-full h-10 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Generate invite code
                      </button>
                    </form>

                    {newlyGeneratedInvite && (
                      <div className="pt-4 border-t border-ocean-100 space-y-2">
                        <p className="text-xs font-medium text-ocean-800">
                          One-time invite code (copy now, shown once)
                        </p>
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-ocean-200 bg-ocean-50 px-3.5 py-2.5">
                          <code className="text-sm font-mono font-semibold tracking-wider text-ocean-950">
                            {newlyGeneratedInvite}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyText(newlyGeneratedInvite, 'new-invite')}
                            className="inline-flex items-center gap-1 text-xs font-medium text-ocean-700 hover:text-ocean-950 cursor-pointer"
                          >
                            {copiedKey === 'new-invite' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === 'new-invite' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {inviteCodes.length > 0 && (
                      <div className="pt-2 border-t border-ocean-100 divide-y divide-ocean-100">
                        {inviteCodes.slice(0, 6).map((inv) => {
                          const expired = Date.parse(inv.expiresAt) <= Date.now();
                          const active = !inv.usedAt && !inv.revoked && !expired;
                          return (
                            <div
                              key={inv.id}
                              className="py-3 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-medium text-ocean-950">
                                    {inv.codePreview}
                                  </span>
                                  <span className="text-ocean-200" aria-hidden="true">·</span>
                                  <span
                                    className={
                                      active
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-slate-400'
                                    }
                                  >
                                    {inv.usedAt
                                      ? 'Used'
                                      : inv.revoked
                                      ? 'Revoked'
                                      : expired
                                      ? 'Expired'
                                      : 'Active'}
                                  </span>
                                </div>
                                <p className="text-slate-500 mt-0.5 truncate">
                                  {inv.note ? `${inv.note} · ` : ''}
                                  {inv.usedBy
                                    ? `Used by ${inv.usedBy}`
                                    : `Expires ${new Date(inv.expiresAt).toLocaleDateString()}`}
                                </p>
                              </div>
                              {active && (
                                <button
                                  type="button"
                                  onClick={() => handleRevokeInvite(inv.id)}
                                  className="text-xs font-medium text-rose-600 hover:text-rose-800 cursor-pointer shrink-0"
                                >
                                  Revoke
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>

                {/* Right Column: Own Admin Password & Recovery Question */}
                <div className="space-y-6">
                  <form
                    onSubmit={handleChangeOwnPassword}
                    className="bg-white border border-ocean-200/80 rounded-2xl p-6 space-y-4 shadow-xs"
                  >
                    <div>
                      <h2 className="text-sm font-semibold text-ocean-950">Change password</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Update the password for {adminSession.email}.
                      </p>
                    </div>
                    <input
                      type="password"
                      required
                      value={pwForm.currentPassword}
                      onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                      placeholder="Current password"
                      className="w-full h-10 rounded-lg border border-ocean-200 bg-white px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={pwForm.newPassword}
                      onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                      placeholder="New password (minimum 8 characters)"
                      className="w-full h-10 rounded-lg border border-ocean-200 bg-white px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={pwForm.confirmPassword}
                      onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                      placeholder="Confirm new password"
                      className="w-full h-10 rounded-lg border border-ocean-200 bg-white px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="w-full h-10 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Update password
                    </button>
                  </form>

                  <form
                    onSubmit={handleUpdateSecurityQuestion}
                    className="bg-white border border-ocean-200/80 rounded-2xl p-6 space-y-4 shadow-xs"
                  >
                    <div>
                      <h2 className="text-sm font-semibold text-ocean-950">Recovery question</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Used to verify your identity during password recovery.
                      </p>
                    </div>
                    <input
                      type="password"
                      required
                      value={secForm.currentPassword}
                      onChange={(e) => setSecForm({ ...secForm, currentPassword: e.target.value })}
                      placeholder="Confirm current password"
                      className="w-full h-10 rounded-lg border border-ocean-200 bg-white px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    />
                    <select
                      value={secForm.securityQuestion}
                      onChange={(e) => setSecForm({ ...secForm, securityQuestion: e.target.value })}
                      className="w-full h-10 rounded-lg border border-ocean-200 bg-white px-3 text-sm text-ocean-950 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    >
                      {SECURITY_QUESTIONS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={secForm.securityAnswer}
                      onChange={(e) => setSecForm({ ...secForm, securityAnswer: e.target.value })}
                      placeholder="New recovery answer"
                      className="w-full h-10 rounded-lg border border-ocean-200 bg-white px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="w-full h-10 rounded-lg border border-ocean-200 hover:bg-ocean-50 text-ocean-900 text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Save recovery question
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* TAB 5: AUDIT LOG */}
            {activeTab === 'audit' && (
              <section className="bg-white border border-ocean-200/80 rounded-2xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 border-b border-ocean-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-ocean-950">Security events</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Recent authentication and administrative changes.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-ocean-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Filter events..."
                      className="w-full h-9 pl-9 pr-3 text-sm bg-ocean-50/50 border border-ocean-200 rounded-lg text-ocean-950 placeholder:text-slate-400 focus:bg-white focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="divide-y divide-ocean-100 max-h-[540px] overflow-y-auto">
                  {filteredAuditLogs.length === 0 ? (
                    <div className="py-12 text-center text-sm text-slate-500">
                      No matching audit entries.
                    </div>
                  ) : (
                    filteredAuditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-ocean-50/50"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium capitalize text-ocean-950">
                              {log.action.replace(/_/g, ' ')}
                            </span>
                            <span className="text-ocean-200" aria-hidden="true">·</span>
                            <span className="font-mono text-ocean-700">{log.actorEmail}</span>
                          </div>
                          <p className="text-slate-600 leading-relaxed">{log.details}</p>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* MODAL: Create Pre-Approved Account */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-ocean-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-ocean-200/80 max-w-lg w-full p-6 sm:p-7 shadow-lg space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-ocean-950">Add account</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create a pre-approved instructor or administrator account directly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-400 hover:text-ocean-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAccountSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="Full name"
                  className="h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  placeholder="Email address"
                  className="h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={createForm.rank}
                  onChange={(e) => setCreateForm({ ...createForm, rank: e.target.value })}
                  placeholder="Rank or title (optional)"
                  className="h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                />
                <input
                  type="text"
                  value={createForm.department}
                  onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
                  placeholder="Department (optional)"
                  className="h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={createForm.role}
                  onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as AccountRole })}
                  className="h-10 rounded-lg border border-ocean-200 px-3 text-sm font-medium text-ocean-950 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                >
                  <option value="instructor">Instructor</option>
                  <option value="admin">Administrator</option>
                </select>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                  placeholder="Initial password (min 8)"
                  className="h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="h-10 px-4 rounded-lg border border-ocean-200 text-sm font-medium text-ocean-900 hover:bg-ocean-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="h-10 px-4 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium cursor-pointer disabled:opacity-50"
                >
                  Create account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Issued One-Time Recovery Code */}
      {issuedRecoveryCode && (
        <div className="fixed inset-0 z-50 bg-ocean-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-ocean-200/80 max-w-md w-full p-6 sm:p-7 shadow-lg space-y-5">
            <div>
              <h3 className="text-base font-semibold text-ocean-950">One-time recovery code</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Share this code with <strong className="text-ocean-950">{issuedRecoveryCode.name}</strong> ({issuedRecoveryCode.email}) to complete password recovery.
              </p>
            </div>

            <div className="p-4 bg-ocean-900 text-white rounded-xl flex items-center justify-between gap-3">
              <code className="text-lg font-mono font-semibold tracking-widest">
                {issuedRecoveryCode.code}
              </code>
              <button
                type="button"
                onClick={() => copyText(issuedRecoveryCode.code, 'recovery-code')}
                className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'recovery-code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'recovery-code' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <p className="text-xs font-mono tabular-nums text-slate-500">
              Valid for 15 minutes · Expires {new Date(issuedRecoveryCode.expiresAt).toLocaleTimeString()}
            </p>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIssuedRecoveryCode(null)}
                className="h-10 px-5 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Decline Registration */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-ocean-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-ocean-200/80 max-w-md w-full p-6 shadow-lg space-y-4">
            <div>
              <h3 className="text-base font-semibold text-ocean-950">Decline registration</h3>
              <p className="text-xs text-slate-500 mt-1">
                {rejectTarget.name} ({rejectTarget.email}) will not be able to sign in.
              </p>
            </div>
            <input
              type="text"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Optional reason for declining"
              className="w-full h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="h-10 px-4 rounded-lg border border-ocean-200 text-sm font-medium text-ocean-900 hover:bg-ocean-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmReject}
                className="h-10 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium cursor-pointer"
              >
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Suspend Account */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 bg-ocean-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-ocean-200/80 max-w-md w-full p-6 shadow-lg space-y-4">
            <div>
              <h3 className="text-base font-semibold text-ocean-950">Suspend account</h3>
              <p className="text-xs text-slate-500 mt-1">
                Active sessions for {suspendTarget.name} will be revoked immediately.
              </p>
            </div>
            <input
              type="text"
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Optional suspension reason"
              className="w-full h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 placeholder:text-slate-400 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="h-10 px-4 rounded-lg border border-ocean-200 text-sm font-medium text-ocean-900 hover:bg-ocean-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmSuspend}
                className="h-10 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium cursor-pointer"
              >
                Suspend
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Edit Account */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-ocean-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-ocean-200/80 max-w-md w-full p-6 shadow-lg space-y-4">
            <div>
              <h3 className="text-base font-semibold text-ocean-950">Edit account</h3>
              <p className="text-xs font-mono text-ocean-700 mt-0.5">{editTarget.email}</p>
            </div>
            <form onSubmit={handleEditAccountSubmit} className="space-y-3">
              <input
                type="text"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                placeholder="Full name"
                className="w-full h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
              />
              <input
                type="text"
                value={editForm.rank}
                onChange={(e) => setEditForm({ ...editForm, rank: e.target.value })}
                placeholder="Rank or title"
                className="w-full h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
              />
              <input
                type="text"
                value={editForm.department}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                placeholder="Department"
                className="w-full h-10 rounded-lg border border-ocean-200 px-3 text-sm text-ocean-950 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none"
              />
              <div className="space-y-1">
                <label className="block text-xs font-medium text-ocean-900">Role</label>
                <select
                  value={editForm.role}
                  disabled={editTarget.isPrimaryAdmin || editTarget.id === adminSession.id}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value as AccountRole })}
                  className="w-full h-10 rounded-lg border border-ocean-200 px-3 text-sm font-medium text-ocean-950 focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 focus:outline-none disabled:opacity-50"
                >
                  <option value="instructor">Instructor</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="h-10 px-4 rounded-lg border border-ocean-200 text-sm font-medium text-ocean-900 hover:bg-ocean-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="h-10 px-4 rounded-lg bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium cursor-pointer"
                >
                  Save changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Delete Account */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-ocean-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-ocean-200/80 max-w-md w-full p-6 shadow-lg space-y-4">
            <div>
              <h3 className="text-base font-semibold text-ocean-950">Delete account</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Permanently remove <strong className="text-ocean-950">{deleteTarget.name}</strong> ({deleteTarget.email})? This action cannot be undone.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 px-4 rounded-lg border border-ocean-200 text-sm font-medium text-ocean-900 hover:bg-ocean-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmDelete}
                className="h-10 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
