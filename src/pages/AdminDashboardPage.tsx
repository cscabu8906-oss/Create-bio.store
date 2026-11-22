import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  Edit3,
  ExternalLink,
  HardDrive,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { formatSessionCountdown, useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';

interface AdminUserRow {
  id: number;
  name: string;
  email: string;
  plan: 'free' | 'premium';
  ai_credits_used: number;
  biodata_count?: number;
  created_at: string;
}

interface AdminDashboardData {
  stats: {
    totalUsers: number;
    totalBiodatas: number;
    dailyBiodatas: number;
    premiumMembers: number;
    revenuePaise: number;
    totalAiRequests: number;
  };
  users: AdminUserRow[];
  templates: Array<{
    id: string;
    slug: string;
    name: string;
    category: string;
    tier: 'free' | 'premium';
    layout: string;
    isActive: number;
  }>;
  settings: Record<string, string>;
  faqs: Array<{
    id: number;
    question: string;
    answer: string;
    category: string;
    sort_order: number;
  }>;
  ads: Array<{
    id: number;
    slot_key: string;
    slot_name: string;
    ad_client: string;
    ad_slot_id: string;
    is_enabled: number;
  }>;
  payments: Array<{
    id: number;
    user_email: string;
    razorpay_order_id: string;
    razorpay_payment_id: string | null;
    amount_paise: number;
    currency: string;
    plan_code: string;
    status: string;
    is_test_mode: number;
    created_at: string;
  }>;
  messages: Array<{
    id: number;
    name: string;
    email: string;
    subject: string;
    message: string;
    status: string;
    created_at: string;
  }>;
}

interface BackupLogRow {
  id: number;
  backup_type: string;
  status: 'success' | 'failed';
  archive_name: string;
  db_size_bytes: number;
  uploads_size_bytes: number;
  total_size_bytes: number;
  sha256_checksum: string;
  encrypted: number;
  verified: number;
  external_status: string;
  triggered_by: string;
  alert_acknowledged: number;
  duration_ms: number;
  notes: string;
  created_at: string;
}

interface IntegrityCheckItem {
  name: string;
  ok: boolean;
  detail: string;
}

interface DeploymentLogRow {
  id: number;
  app_version: string;
  git_commit: string;
  node_env: string;
  db_engine: string;
  db_location: string;
  users_count: number;
  admins_count: number;
  biodatas_count: number;
  files_count: number;
  integrity_status: string;
  notes: string;
  created_at: string;
}

interface AdminBackupOverview {
  summary: {
    lastSuccessfulAt: string | null;
    lastSuccessArchive: string | null;
    lastSuccessSizeBytes: number;
    nextScheduledAt: string;
    cronScheduleLabel: string;
    retentionDays: number;
    dbConnected?: boolean;
    dbEngine: string;
    dbPersistent?: boolean;
    dbOutsideGit?: boolean;
    dbLocation: string;
    dbSizeBytes: number;
    dbBackupStatus: string;
    totalUsers?: number;
    totalAdmins?: number;
    totalBiodatas?: number;
    totalFiles?: number;
    integrityStatus?: 'ok' | 'warning' | 'failed';
    integrityChecks?: IntegrityCheckItem[];
    integrityCheckedAt?: string;
    uploadsDir: string;
    uploadsOutsideGit: boolean;
    uploadsFileCount: number;
    uploadsSizeBytes: number;
    uploadsBackupStatus: string;
    backupsDir: string;
    backupsOutsideGit: boolean;
    encryptionKeyFromEnv: boolean;
    externalStorageConfigured: boolean;
    activeFailureAlert: BackupLogRow | null;
  };
  logs: BackupLogRow[];
  deployments?: DeploymentLogRow[];
}

type AdminTab =
  | 'settings'
  | 'google'
  | 'backups'
  | 'security'
  | 'users'
  | 'templates'
  | 'payments'
  | 'faqs'
  | 'ads'
  | 'messages';

export const AdminDashboardPage: React.FC = () => {
  const {
    admin,
    authLoading,
    logoutAdmin,
    refreshAdmin,
    refreshConfig,
    adminSecondsLeft,
    keepAdminSessionAlive,
  } = useApp();
  const navigate = useNavigate();

  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [tab, setTab] = useState<AdminTab>('settings');
  const [settingsDraft, setSettingsDraft] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [verifyReport, setVerifyReport] = useState<string[]>([]);

  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');
  const [newFaqCat, setNewFaqCat] = useState('General');

  // Backups & Storage state
  const [backupOverview, setBackupOverview] = useState<AdminBackupOverview | null>(null);
  const [backupType, setBackupType] = useState<'full' | 'database' | 'uploads'>('full');
  const [runningBackup, setRunningBackup] = useState(false);
  const [verifyingBackupId, setVerifyingBackupId] = useState<number | null>(null);
  const [runningIntegrity, setRunningIntegrity] = useState(false);

  // Multi-functional User Management states
  const [userSearch, setUserSearch] = useState('');
  const [userPlanFilter, setUserPlanFilter] = useState<'all' | 'free' | 'premium'>('all');
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    plan: 'free' as 'free' | 'premium',
    aiCreditsUsed: '0',
  });
  const [createSaving, setCreateSaving] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    plan: 'free' as 'free' | 'premium',
    aiCreditsUsed: '0',
  });
  const [editSaving, setEditSaving] = useState(false);
  const [passwordModalUser, setPasswordModalUser] = useState<AdminUserRow | null>(null);
  const [newUserPassword, setNewUserPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [deleteTargetUser, setDeleteTargetUser] = useState<AdminUserRow | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Admin Two-Factor Authentication (TOTP) state
  const [twoFactorStatus, setTwoFactorStatus] = useState<{
    enabled: boolean;
    recoveryCodesRemaining: number;
  } | null>(null);
  const [setupData, setSetupData] = useState<{
    setupToken: string;
    manualKey: string;
    otpauthUri: string;
    qrDataUrl: string;
  } | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);
  const [regenCode, setRegenCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');

  const loadTwoFactorStatus = useCallback(async () => {
    try {
      const sRes = await apiRequest<{
        enabled: boolean;
        recoveryCodesRemaining: number;
      }>('/api/admin/2fa/status');
      setTwoFactorStatus(sRes);
    } catch {
      // non-blocking
    }
  }, []);

  const loadBackups = useCallback(async () => {
    try {
      const bRes = await apiRequest<AdminBackupOverview>('/api/admin/backups');
      setBackupOverview(bRes);
    } catch {
      // non-blocking
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const [res] = await Promise.all([
        apiRequest<AdminDashboardData>('/api/admin/dashboard'),
        loadBackups(),
        loadTwoFactorStatus(),
      ]);
      setData(res);
      setSettingsDraft(res.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    }
  }, [loadBackups, loadTwoFactorStatus]);

  useEffect(() => {
    if (!authLoading && !admin) {
      navigate('/admin/login');
      return;
    }
    if (admin) {
      loadDashboard();
    }
  }, [admin, authLoading, navigate, loadDashboard]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(settingsDraft),
      });
      await Promise.all([loadDashboard(), refreshConfig()]);
      setNotice('Website settings, pricing, and AI limits updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const generateStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    let pw = '';
    const array = new Uint32Array(12);
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(array);
    } else {
      for (let i = 0; i < 12; i++) array[i] = Math.floor(Math.random() * 10000);
    }
    for (let i = 0; i < 12; i++) {
      pw += chars[array[i] % chars.length];
    }
    return pw;
  };

  const toggleUserPlan = async (id: number, currentPlan: 'free' | 'premium') => {
    setNotice('');
    setError('');
    try {
      await apiRequest(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ plan: currentPlan === 'premium' ? 'free' : 'premium' }),
      });
      setNotice('User membership plan updated.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user plan.');
    }
  };

  const resetUserCredits = async (id: number) => {
    setNotice('');
    setError('');
    try {
      await apiRequest(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ resetCredits: true }),
      });
      setNotice('User AI credits reset to 0.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset AI credits.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    setCreateSaving(true);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: createForm.name,
          email: createForm.email,
          password: createForm.password,
          plan: createForm.plan,
          aiCreditsUsed: Number(createForm.aiCreditsUsed || 0),
        }),
      });
      setNotice(`Created user account for ${createForm.email.trim().toLowerCase()}.`);
      setCreateForm({ name: '', email: '', password: '', plan: 'free', aiCreditsUsed: '0' });
      setShowCreateUser(false);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setCreateSaving(false);
    }
  };

  const openEditUser = (u: AdminUserRow) => {
    setEditingUser(u);
    setEditForm({
      name: u.name,
      email: u.email,
      plan: u.plan,
      aiCreditsUsed: String(u.ai_credits_used ?? 0),
    });
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setNotice('');
    setError('');
    setEditSaving(true);
    try {
      await apiRequest(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editForm.name,
          email: editForm.email,
          plan: editForm.plan,
          aiCreditsUsed: Number(editForm.aiCreditsUsed || 0),
        }),
      });
      setNotice(`Updated account details for ${editForm.email.trim().toLowerCase()}.`);
      setEditingUser(null);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleAdminPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalUser) return;
    setNotice('');
    setError('');
    setPasswordSaving(true);
    try {
      await apiRequest(`/api/admin/users/${passwordModalUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ newPassword: newUserPassword }),
      });
      setNotice(
        `Password reset for ${passwordModalUser.email} and existing login sessions revoked.`
      );
      setPasswordModalUser(null);
      setNewUserPassword('');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset user password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleRevokeSessions = async (u: AdminUserRow) => {
    setNotice('');
    setError('');
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ revokeSessions: true }),
      });
      setNotice(`All active login sessions revoked for ${u.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke user sessions.');
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser) return;
    setNotice('');
    setError('');
    setDeleteLoading(true);
    try {
      await apiRequest(`/api/admin/users/${deleteTargetUser.id}`, { method: 'DELETE' });
      setNotice(`Deleted user ${deleteTargetUser.email} and associated biodata profiles.`);
      setDeleteTargetUser(null);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleExportUsersCsv = () => {
    if (!data) return;
    const header = ['ID', 'Name', 'Email', 'Plan', 'AI Credits Used', 'Saved Biodatas', 'Joined At'];
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const rows = data.users.map((u) => [
      u.id,
      u.name,
      u.email,
      u.plan,
      u.ai_credits_used,
      u.biodata_count ?? 0,
      u.created_at,
    ]);
    const csv = [header, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `createbio-users-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateTemplate = async (id: string, tier: 'free' | 'premium', isActive: boolean) => {
    await apiRequest(`/api/admin/templates/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ tier, isActive }),
    });
    await Promise.all([loadDashboard(), refreshConfig()]);
  };

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFaqQ.trim() || !newFaqA.trim()) return;
    await apiRequest('/api/admin/faqs', {
      method: 'POST',
      body: JSON.stringify({ question: newFaqQ, answer: newFaqA, category: newFaqCat }),
    });
    setNewFaqQ('');
    setNewFaqA('');
    await Promise.all([loadDashboard(), refreshConfig()]);
  };

  const handleDeleteFaq = async (id: number) => {
    await apiRequest(`/api/admin/faqs/${id}`, { method: 'DELETE' });
    await Promise.all([loadDashboard(), refreshConfig()]);
  };

  const updateAd = async (
    ad: AdminDashboardData['ads'][number],
    patch: Partial<AdminDashboardData['ads'][number]>
  ) => {
    await apiRequest(`/api/admin/ads/${ad.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        is_enabled: patch.is_enabled !== undefined ? Boolean(patch.is_enabled) : Boolean(ad.is_enabled),
        ad_client: patch.ad_client !== undefined ? patch.ad_client : ad.ad_client,
        ad_slot_id: patch.ad_slot_id !== undefined ? patch.ad_slot_id : ad.ad_slot_id,
      }),
    });
    await Promise.all([loadDashboard(), refreshConfig()]);
  };

  const updatePaymentStatus = async (id: number, status: string) => {
    await apiRequest(`/api/admin/payments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    loadDashboard();
  };

  const updateMessageStatus = async (id: number, status: string) => {
    await apiRequest(`/api/admin/messages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    loadDashboard();
  };

  if (authLoading || !admin) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-neutral-600">
        Verifying administrator session...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <SeoHead
        title="Admin Console — CreateBio"
        description="Protected CreateBio administration dashboard."
        noindex
      />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE0E2] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#A30D3B]">
            Admin Console · {admin.role}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#650624]">
            {admin.name}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {adminSecondsLeft !== null && (
            <button
              type="button"
              onClick={() => keepAdminSessionAlive()}
              title="Click to reset the 10-minute admin inactivity timer"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border text-xs font-medium tabular-nums transition-colors ${
                adminSecondsLeft <= 120
                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  : 'border-[#EAE0E2] bg-[#FCF9F7] text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#650624]" />
              Auto-logout: {formatSessionCountdown(adminSecondsLeft, 10)}
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await logoutAdmin();
              navigate('/');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#EAE0E2] text-sm font-medium hover:bg-[#FCF9F7]"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>

      {backupOverview?.summary.activeFailureAlert && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm text-red-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Automated Backup Failure Alert (
                {new Date(backupOverview.summary.activeFailureAlert.created_at).toLocaleString()})
              </p>
              <p className="text-xs text-red-800 mt-0.5">
                {backupOverview.summary.activeFailureAlert.notes ||
                  'Last scheduled backup did not complete cleanly.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('backups')}
              className="px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
            >
              Inspect Backups
            </button>
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/admin/backups/alerts/acknowledge', { method: 'POST' });
                await loadBackups();
              }}
              className="px-3 py-1.5 rounded-lg border border-red-300 bg-white text-xs font-medium text-red-800 hover:bg-red-100"
            >
              Acknowledge
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* KPI Summary Grid */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {[
            { label: 'Registered Users', val: data.stats.totalUsers },
            { label: 'Total Biodatas', val: data.stats.totalBiodatas },
            { label: 'Created Today', val: data.stats.dailyBiodatas },
            { label: 'Premium Members', val: data.stats.premiumMembers },
            {
              label: 'Captured Revenue',
              val: `${settingsDraft.currency_symbol || '₹'}${(data.stats.revenuePaise / 100).toFixed(0)}`,
            },
            { label: 'AI Requests', val: data.stats.totalAiRequests },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-xl border border-[#EAE0E2] bg-white p-4 space-y-1"
            >
              <span className="text-xs text-neutral-500 block">{kpi.label}</span>
              <span className="font-display text-2xl font-bold text-[#650624] tabular-nums">
                {kpi.val}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#EAE0E2] pb-3">
        {(
          [
            ['settings', 'Pricing, AI & Site Settings'],
            ['google', 'Google Console & Analytics'],
            ['backups', 'Backups & Storage'],
            ['security', 'Security & 2FA'],
            ['users', 'Users'],
            ['templates', 'Templates'],
            ['payments', 'Payments & Refunds'],
            ['faqs', 'FAQs'],
            ['ads', 'Advertisements'],
            ['messages', 'Contact Messages'],
          ] as Array<[AdminTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === key
                ? 'bg-[#A30D3B] text-white'
                : 'bg-[#FCF9F7] text-neutral-700 hover:bg-neutral-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {data && tab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-6"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <label className="space-y-1">
              <span className="font-medium">Site Name</span>
              <input
                type="text"
                value={settingsDraft.site_name || ''}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, site_name: e.target.value })}
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Support Email</span>
              <input
                type="email"
                value={settingsDraft.support_email || ''}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, support_email: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Razorpay Gateway Mode</span>
              <select
                value={settingsDraft.razorpay_mode || 'test'}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, razorpay_mode: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
              >
                <option value="test">Test Mode (Sandbox)</option>
                <option value="live">Live Mode</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium">WhatsApp Support Widget</span>
              <select
                value={settingsDraft.whatsapp_enabled ?? '1'}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, whatsapp_enabled: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
              >
                <option value="1">Enabled (Visible on site &amp; Contact page)</option>
                <option value="0">Disabled</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium">WhatsApp Number (Country Code + Digits)</span>
              <input
                type="text"
                value={settingsDraft.whatsapp_number || ''}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, whatsapp_number: e.target.value })
                }
                placeholder="e.g. 919876543210"
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 font-mono text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium">Default WhatsApp Greeting</span>
              <input
                type="text"
                value={settingsDraft.whatsapp_message || ''}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, whatsapp_message: e.target.value })
                }
                placeholder="Hi CreateBio Support, I need help with my biodata."
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
              />
            </label>

            <label className="space-y-1 md:col-span-3">
              <span className="font-medium">Homepage Hero Headline</span>
              <input
                type="text"
                value={settingsDraft.hero_headline || ''}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, hero_headline: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
              />
            </label>

            <label className="space-y-1 md:col-span-3">
              <span className="font-medium">Homepage Hero Subheadline</span>
              <textarea
                rows={2}
                value={settingsDraft.hero_subheadline || ''}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, hero_subheadline: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium">Currency Symbol</span>
              <input
                type="text"
                value={settingsDraft.currency_symbol || '₹'}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, currency_symbol: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Premium Monthly Price</span>
              <input
                type="number"
                value={settingsDraft.premium_monthly_price || '299'}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, premium_monthly_price: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Premium Lifetime Price</span>
              <input
                type="number"
                value={settingsDraft.premium_lifetime_price || '799'}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, premium_lifetime_price: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium">Free AI Credit Limit</span>
              <input
                type="number"
                value={settingsDraft.free_ai_limit || '5'}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, free_ai_limit: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Premium AI Credit Limit</span>
              <input
                type="number"
                value={settingsDraft.premium_ai_limit || '100'}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, premium_ai_limit: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium">Free Max Saved Biodatas</span>
              <input
                type="number"
                value={settingsDraft.free_max_biodatas || '2'}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, free_max_biodatas: e.target.value })
                }
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 tabular-nums"
              />
            </label>
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-semibold"
          >
            Save Configuration
          </button>
        </form>
      )}

      {data && tab === 'users' && (
        <div className="space-y-5">
          {/* Toolbar: Search, Plan Filter, Create User, Export */}
          <div className="rounded-xl border border-[#EAE0E2] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name or email..."
                  className="w-full rounded-lg border border-[#EAE0E2] pl-9 pr-3 py-2 text-sm"
                />
              </div>
              <select
                value={userPlanFilter}
                onChange={(e) =>
                  setUserPlanFilter(e.target.value as 'all' | 'free' | 'premium')
                }
                className="rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="all">All Plans ({data.users.length})</option>
                <option value="free">
                  Free ({data.users.filter((u) => u.plan === 'free').length})
                </option>
                <option value="premium">
                  Premium ({data.users.filter((u) => u.plan === 'premium').length})
                </option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportUsersCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#EAE0E2] text-xs font-medium hover:bg-[#FCF9F7]"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateForm({
                    name: '',
                    email: '',
                    password: generateStrongPassword(),
                    plan: 'free',
                    aiCreditsUsed: '0',
                  });
                  setShowCreateUser((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-xs font-semibold"
              >
                <UserPlus className="w-3.5 h-3.5" /> {showCreateUser ? 'Close Form' : 'Create User'}
              </button>
            </div>
          </div>

          {/* Inline Create User Form */}
          {showCreateUser && (
            <form
              onSubmit={handleCreateUser}
              className="rounded-xl border border-[#A30D3B]/30 bg-[#FCF9F7] p-5 space-y-4 text-sm"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-[#650624]">Create New User Account</h2>
                  <p className="text-xs text-neutral-600">
                    Instantly provision a user with email, password, and plan tier.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateUser(false)}
                  className="p-1.5 rounded-lg hover:bg-white text-neutral-500"
                  aria-label="Close create user form"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-xs font-medium">Full Name</span>
                  <input
                    type="text"
                    required
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                    placeholder="e.g. Riya Chatterjee"
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium">Email Address</span>
                  <input
                    type="email"
                    required
                    value={createForm.email}
                    onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                    placeholder="user@example.com"
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium flex items-center justify-between">
                    Password (min 8 chars)
                    <button
                      type="button"
                      onClick={() =>
                        setCreateForm({ ...createForm, password: generateStrongPassword() })
                      }
                      className="text-[11px] text-[#A30D3B] hover:underline inline-flex items-center gap-0.5"
                    >
                      <RefreshCw className="w-2.5 h-2.5" /> Generate
                    </button>
                  </span>
                  <input
                    type="text"
                    required
                    minLength={8}
                    value={createForm.password}
                    onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium">Membership Plan</span>
                  <select
                    value={createForm.plan}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        plan: e.target.value as 'free' | 'premium',
                      })
                    }
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
                  >
                    <option value="free">Free</option>
                    <option value="premium">Premium</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={createSaving}
                  className="px-5 py-2 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {createSaving ? 'Creating...' : 'Create User'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      `Email: ${createForm.email}\nPassword: ${createForm.password}`
                    );
                    setNotice('Copied new account credentials to clipboard.');
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg border border-[#EAE0E2] bg-white text-xs font-medium hover:bg-neutral-50"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Credentials
                </button>
              </div>
            </form>
          )}

          {/* Users Table */}
          <div className="overflow-x-auto rounded-xl border border-[#EAE0E2] bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#FCF9F7] border-b border-[#EAE0E2] text-xs text-neutral-600">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium text-right">Biodatas</th>
                  <th className="px-4 py-3 font-medium text-right">AI Credits</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                  <th className="px-4 py-3 font-medium text-right">Manage Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0E2]">
                {(() => {
                  const q = userSearch.trim().toLowerCase();
                  const filtered = data.users.filter((u) => {
                    const matchQuery =
                      !q ||
                      u.name.toLowerCase().includes(q) ||
                      u.email.toLowerCase().includes(q);
                    const matchPlan = userPlanFilter === 'all' || u.plan === userPlanFilter;
                    return matchQuery && matchPlan;
                  });
                  if (filtered.length === 0) {
                    return (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-sm text-neutral-500">
                          No matching user accounts found.
                        </td>
                      </tr>
                    );
                  }
                  return filtered.map((u) => (
                    <tr key={u.id} className="hover:bg-[#FCF9F7]/60">
                      <td className="px-4 py-3">
                        <div className="font-medium text-neutral-900">{u.name}</div>
                        <div className="text-xs text-neutral-500">{u.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold capitalize border ${
                            u.plan === 'premium'
                              ? 'border-[#D4AF37] bg-[#FDF9EE] text-[#650624]'
                              : 'border-neutral-200 bg-neutral-50 text-neutral-700'
                          }`}
                        >
                          {u.plan}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-neutral-700">
                        {u.biodata_count ?? 0}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-neutral-700">
                        {u.ai_credits_used}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-500 whitespace-nowrap">
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditUser(u)}
                            title="Edit user details & credits"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#EAE0E2] text-xs font-medium hover:bg-[#FCF9F7]"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPasswordModalUser(u);
                              setNewUserPassword(generateStrongPassword());
                            }}
                            title="Reset user password"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#EAE0E2] text-xs font-medium hover:bg-[#FCF9F7]"
                          >
                            <KeyRound className="w-3 h-3" /> Reset Password
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleUserPlan(u.id, u.plan)}
                            className="px-2.5 py-1 rounded border border-[#EAE0E2] text-xs hover:bg-[#FCF9F7]"
                          >
                            Set {u.plan === 'premium' ? 'Free' : 'Premium'}
                          </button>
                          <button
                            type="button"
                            onClick={() => resetUserCredits(u.id)}
                            className="px-2.5 py-1 rounded border border-[#EAE0E2] text-xs hover:bg-[#FCF9F7]"
                          >
                            Reset Credits
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeSessions(u)}
                            title="Force logout active sessions"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#EAE0E2] text-xs hover:bg-[#FCF9F7]"
                          >
                            <ShieldOff className="w-3 h-3" /> Force Logout
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTargetUser(u)}
                            title="Delete user permanently"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>

          {/* Edit User Modal */}
          {editingUser && (
            <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveEditUser}
                className="w-full max-w-md rounded-2xl border border-[#EAE0E2] bg-white p-6 space-y-4 shadow-xl text-sm"
              >
                <div className="flex items-center justify-between border-b border-[#EAE0E2] pb-3">
                  <h3 className="font-display text-xl font-bold text-[#650624]">
                    Manage User Account
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="p-1.5 rounded-lg hover:bg-[#FCF9F7] text-neutral-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium">Full Name</span>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium">Email Address</span>
                  <input
                    type="email"
                    required
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">Plan</span>
                    <select
                      value={editForm.plan}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          plan: e.target.value as 'free' | 'premium',
                        })
                      }
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
                    >
                      <option value="free">Free</option>
                      <option value="premium">Premium</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">AI Credits Used</span>
                    <input
                      type="number"
                      min={0}
                      value={editForm.aiCreditsUsed}
                      onChange={(e) =>
                        setEditForm({ ...editForm, aiCreditsUsed: e.target.value })
                      }
                      className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 tabular-nums"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE0E2]">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-4 py-2 rounded-lg border border-[#EAE0E2] text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="px-5 py-2 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {editSaving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Reset User Password Modal */}
          {passwordModalUser && (
            <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
              <form
                onSubmit={handleAdminPasswordReset}
                className="w-full max-w-md rounded-2xl border border-[#EAE0E2] bg-white p-6 space-y-4 shadow-xl text-sm"
              >
                <div className="flex items-center justify-between border-b border-[#EAE0E2] pb-3">
                  <div>
                    <h3 className="font-display text-xl font-bold text-[#650624]">
                      Reset User Password
                    </h3>
                    <p className="text-xs text-neutral-500">{passwordModalUser.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordModalUser(null);
                      setNewUserPassword('');
                    }}
                    className="p-1.5 rounded-lg hover:bg-[#FCF9F7] text-neutral-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium flex items-center justify-between">
                    New Password (min 8 characters)
                    <button
                      type="button"
                      onClick={() => setNewUserPassword(generateStrongPassword())}
                      className="text-[#A30D3B] hover:underline inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" /> Generate Random
                    </button>
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      minLength={8}
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      className="flex-1 rounded-lg border border-[#EAE0E2] px-3 py-2 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(newUserPassword);
                        setNotice('Copied new password to clipboard.');
                      }}
                      className="px-3 py-2 rounded-lg border border-[#EAE0E2] text-xs hover:bg-[#FCF9F7]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <span className="text-[11px] text-neutral-500 block">
                    Resetting password immediately signs out active sessions for this user.
                  </span>
                </label>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE0E2]">
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordModalUser(null);
                      setNewUserPassword('');
                    }}
                    className="px-4 py-2 rounded-lg border border-[#EAE0E2] text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={passwordSaving}
                    className="px-5 py-2 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {passwordSaving ? 'Updating...' : 'Set New Password'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Delete User Confirmation Modal */}
          {deleteTargetUser && (
            <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 space-y-4 shadow-xl text-sm">
                <h3 className="font-display text-xl font-bold text-red-800">
                  Delete User Permanently?
                </h3>
                <p className="text-neutral-700 leading-relaxed">
                  You are about to permanently delete <strong>{deleteTargetUser.name}</strong> (
                  <code className="font-mono text-xs">{deleteTargetUser.email}</code>), along with
                  their {deleteTargetUser.biodata_count ?? 0} saved biodata profile(s) and active
                  sessions. This action cannot be undone.
                </p>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE0E2]">
                  <button
                    type="button"
                    onClick={() => setDeleteTargetUser(null)}
                    className="px-4 py-2 rounded-lg border border-[#EAE0E2] text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deleteLoading}
                    onClick={handleConfirmDeleteUser}
                    className="px-5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {deleteLoading ? 'Deleting...' : 'Confirm Delete User'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {data && tab === 'templates' && (
        <div className="overflow-x-auto rounded-xl border border-[#EAE0E2] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#FCF9F7] border-b border-[#EAE0E2] text-xs text-neutral-600">
              <tr>
                <th className="px-4 py-3 font-medium">Template Name</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Layout</th>
                <th className="px-4 py-3 font-medium">Tier</th>
                <th className="px-4 py-3 font-medium">Visibility</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0E2]">
              {data.templates.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-medium">{t.name}</td>
                  <td className="px-4 py-3 text-neutral-600">{t.category}</td>
                  <td className="px-4 py-3 text-xs text-neutral-500">{t.layout}</td>
                  <td className="px-4 py-3">
                    <select
                      value={t.tier}
                      onChange={(e) =>
                        updateTemplate(t.id, e.target.value as 'free' | 'premium', Boolean(t.isActive))
                      }
                      className="rounded border border-[#EAE0E2] bg-white px-2 py-1 text-xs"
                    >
                      <option value="free">Free</option>
                      <option value="premium">Premium</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => updateTemplate(t.id, t.tier, !t.isActive)}
                      className={`px-3 py-1 rounded text-xs font-medium border ${
                        t.isActive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-neutral-200 bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {t.isActive ? 'Active' : 'Hidden'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && tab === 'payments' && (
        <div className="overflow-x-auto rounded-xl border border-[#EAE0E2] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#FCF9F7] border-b border-[#EAE0E2] text-xs text-neutral-600">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Order ID</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium text-right">Amount</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0E2]">
              {data.payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    No payment records yet.
                  </td>
                </tr>
              ) : (
                data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">{p.user_email}</td>
                    <td className="px-4 py-3 font-mono text-xs">{p.razorpay_order_id}</td>
                    <td className="px-4 py-3">{p.plan_code}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {(p.amount_paise / 100).toFixed(2)} {p.currency}
                    </td>
                    <td className="px-4 py-3 capitalize font-medium">{p.status}</td>
                    <td className="px-4 py-3">
                      <select
                        value={p.status}
                        onChange={(e) => updatePaymentStatus(p.id, e.target.value)}
                        className="rounded border border-[#EAE0E2] bg-white px-2 py-1 text-xs"
                      >
                        <option value="captured">Captured</option>
                        <option value="failed">Failed</option>
                        <option value="refunded">Refunded</option>
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {data && tab === 'faqs' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddFaq}
            className="rounded-xl border border-[#EAE0E2] bg-white p-5 space-y-4 text-sm"
          >
            <h2 className="font-semibold text-neutral-900">Add New FAQ</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Question"
                value={newFaqQ}
                onChange={(e) => setNewFaqQ(e.target.value)}
                className="md:col-span-2 rounded-lg border border-[#EAE0E2] px-3 py-2"
              />
              <input
                type="text"
                placeholder="Category"
                value={newFaqCat}
                onChange={(e) => setNewFaqCat(e.target.value)}
                className="rounded-lg border border-[#EAE0E2] px-3 py-2"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Answer"
              value={newFaqA}
              onChange={(e) => setNewFaqA(e.target.value)}
              className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#A30D3B] text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Add FAQ
            </button>
          </form>

          <div className="space-y-3">
            {data.faqs.map((f) => (
              <div
                key={f.id}
                className="rounded-xl border border-[#EAE0E2] bg-white p-4 flex items-start justify-between gap-4"
              >
                <div>
                  <span className="text-xs font-medium text-[#A30D3B]">{f.category}</span>
                  <h3 className="text-sm font-semibold text-neutral-900">{f.question}</h3>
                  <p className="text-xs text-neutral-600 mt-1">{f.answer}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteFaq(f.id)}
                  className="p-2 text-red-700 hover:bg-red-50 rounded-lg"
                  aria-label="Delete FAQ"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {data && tab === 'ads' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#EAE0E2] bg-white p-5 space-y-4 text-sm">
            <h2 className="font-semibold text-neutral-900">
              Google AdSense Master Configuration (Hidden for Premium Members)
            </h2>
            <p className="text-xs text-neutral-600">
              Keep advertisements disabled until valid AdSense publisher credentials and site
              approval are active.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1">
                <span className="font-medium">Global AdSense Status</span>
                <select
                  value={settingsDraft.adsense_global_enabled || '0'}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, adsense_global_enabled: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
                >
                  <option value="0">Disabled (Recommended until approved)</option>
                  <option value="1">Enabled</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">AdSense Publisher ID (ca-pub-...)</span>
                <input
                  type="text"
                  value={settingsDraft.adsense_publisher_id || ''}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, adsense_publisher_id: e.target.value })
                  }
                  placeholder="ca-pub-xxxxxxxxxxxxxxxx"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 font-mono text-xs"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={handleSaveSettings}
              className="px-4 py-2 rounded-lg bg-[#A30D3B] text-white text-xs font-semibold"
            >
              Update Global AdSense Settings
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.ads.map((ad) => (
              <div
                key={ad.id}
                className="rounded-xl border border-[#EAE0E2] bg-white p-4 space-y-3 text-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-900">{ad.slot_name}</span>
                  <button
                    type="button"
                    onClick={() => updateAd(ad, { is_enabled: ad.is_enabled ? 0 : 1 })}
                    className={`px-2.5 py-1 rounded text-xs font-medium border ${
                      ad.is_enabled
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-neutral-200 bg-neutral-100 text-neutral-600'
                    }`}
                  >
                    {ad.is_enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
                <p className="text-xs font-mono text-neutral-500">{ad.slot_key}</p>
                <input
                  type="text"
                  defaultValue={ad.ad_slot_id}
                  placeholder="Ad Slot ID"
                  onBlur={(e) => updateAd(ad, { ad_slot_id: e.target.value })}
                  className="w-full rounded border border-[#EAE0E2] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {data && tab === 'messages' && (
        <div className="space-y-3">
          {data.messages.length === 0 ? (
            <div className="rounded-xl border border-[#EAE0E2] bg-white p-8 text-center text-sm text-neutral-500">
              No contact inquiries yet.
            </div>
          ) : (
            data.messages.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-[#EAE0E2] bg-white p-5 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1 max-w-2xl">
                  <p className="text-xs text-neutral-500">
                    {m.name} ({m.email}) · {new Date(m.created_at).toLocaleDateString()}
                  </p>
                  <h3 className="text-sm font-semibold text-neutral-900">{m.subject}</h3>
                  <p className="text-sm text-neutral-700 leading-relaxed">{m.message}</p>
                </div>
                <select
                  value={m.status}
                  onChange={(e) => updateMessageStatus(m.id, e.target.value)}
                  className="rounded-lg border border-[#EAE0E2] bg-white px-3 py-1.5 text-xs font-medium"
                >
                  <option value="new">New</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
            ))
          )}
        </div>
      )}

      {data && tab === 'google' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSettings}
            className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-6 text-sm"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Google Analytics 4 */}
              <div className="rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-[#A30D3B]/10 text-[#A30D3B]">
                      <BarChart3 className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-neutral-900">Google Analytics 4 (GA4)</h2>
                      <p className="text-xs text-neutral-600">
                        Tracks SPA page views, PDF downloads, and AI writing usage.
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                      settingsDraft.ga_enabled === '1' && settingsDraft.ga_measurement_id
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-neutral-200 bg-white text-neutral-600'
                    }`}
                  >
                    {settingsDraft.ga_enabled === '1' && settingsDraft.ga_measurement_id
                      ? 'Active'
                      : 'Not Configured'}
                  </span>
                </div>

                <label className="block space-y-1">
                  <span className="font-medium text-neutral-800">Analytics Tracking Status</span>
                  <select
                    value={settingsDraft.ga_enabled || '0'}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, ga_enabled: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
                  >
                    <option value="0">Disabled</option>
                    <option value="1">Enabled (Inject gtag.js across public pages)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-medium text-neutral-800">
                    GA4 Measurement ID
                  </span>
                  <input
                    type="text"
                    value={settingsDraft.ga_measurement_id || ''}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        ga_measurement_id: e.target.value,
                      })
                    }
                    placeholder="G-XXXXXXXXXX"
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 font-mono text-xs"
                  />
                  <span className="text-[11px] text-neutral-500 block">
                    Find this in Google Analytics &rarr; Admin &rarr; Data Streams &rarr; Web.
                  </span>
                </label>

                <div className="rounded-lg border border-[#EAE0E2] bg-white p-3 text-xs text-neutral-600 space-y-1">
                  <p className="font-semibold text-neutral-800">Tracked Events</p>
                  <p>
                    <code className="font-mono text-[#A30D3B]">page_view</code> (SPA route changes),{' '}
                    <code className="font-mono text-[#A30D3B]">biodata_pdf_exported</code>,{' '}
                    <code className="font-mono text-[#A30D3B]">ai_draft_generated</code>
                  </p>
                </div>
              </div>

              {/* Google Search Console */}
              <div className="rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-[#A30D3B]/10 text-[#A30D3B]">
                      <Search className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-neutral-900">Google Search Console</h2>
                      <p className="text-xs text-neutral-600">
                        Verify ownership via HTML meta tag or HTML file and submit your sitemap.
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                      settingsDraft.gsc_verification_code || settingsDraft.gsc_html_file_token
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-neutral-200 bg-white text-neutral-600'
                    }`}
                  >
                    {settingsDraft.gsc_verification_code || settingsDraft.gsc_html_file_token
                      ? 'Ready to Verify'
                      : 'Not Configured'}
                  </span>
                </div>

                <label className="block space-y-1">
                  <span className="font-medium text-neutral-800">
                    Method 1: HTML Tag Verification Code
                  </span>
                  <input
                    type="text"
                    value={settingsDraft.gsc_verification_code || ''}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        gsc_verification_code: e.target.value,
                      })
                    }
                    placeholder='Paste token or full <meta name="google-site-verification" ... /> tag'
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 font-mono text-xs"
                  />
                  <span className="text-[11px] text-neutral-500 block">
                    Served server-side in static &lt;head&gt; HTML so Googlebots verify immediately.
                  </span>
                </label>

                <label className="block space-y-1">
                  <span className="font-medium text-neutral-800">
                    Method 2: HTML Verification File (Optional)
                  </span>
                  <input
                    type="text"
                    value={settingsDraft.gsc_html_file_token || ''}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        gsc_html_file_token: e.target.value,
                      })
                    }
                    placeholder="e.g. google1a2b3c4d5e6f7a8b.html or token"
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 font-mono text-xs"
                  />
                  {settingsDraft.gsc_html_file_token && (
                    <span className="text-[11px] text-emerald-700 block font-mono">
                      Served at: /google
                      {settingsDraft.gsc_html_file_token
                        .replace(/^google/i, '')
                        .replace(/\.html$/i, '')}
                      .html
                    </span>
                  )}
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="px-6 py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-semibold"
              >
                Save Google Integrations
              </button>
              <button
                type="button"
                onClick={async () => {
                  const results: string[] = [];
                  try {
                    const homeRes = await fetch('/');
                    const homeHtml = await homeRes.text();
                    results.push(
                      homeHtml.includes('name="google-site-verification"')
                        ? 'OK: <meta name="google-site-verification"> detected in server HTML'
                        : 'Notice: No GSC meta verification tag currently active on /'
                    );
                    results.push(
                      homeHtml.includes('googletagmanager.com/gtag/js')
                        ? 'OK: GA4 gtag.js snippet detected in server HTML'
                        : 'Notice: GA4 gtag.js currently disabled or missing Measurement ID'
                    );
                    const smRes = await fetch('/sitemap.xml');
                    results.push(
                      smRes.ok
                        ? `OK: /sitemap.xml reachable (HTTP ${smRes.status})`
                        : `Error: /sitemap.xml returned HTTP ${smRes.status}`
                    );
                    const token = (settingsDraft.gsc_html_file_token || '')
                      .replace(/^google/i, '')
                      .replace(/\.html$/i, '')
                      .trim();
                    if (token) {
                      const fRes = await fetch(`/google${token}.html`);
                      results.push(
                        fRes.ok
                          ? `OK: /google${token}.html verified (HTTP ${fRes.status})`
                          : `Pending: Save changes first to enable /google${token}.html`
                      );
                    }
                  } catch {
                    results.push('Error: Unable to test live server endpoints.');
                  }
                  setVerifyReport(results);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#EAE0E2] text-sm font-medium hover:bg-[#FCF9F7]"
              >
                <CheckCircle2 className="w-4 h-4 text-[#A30D3B]" /> Verify Live Server Output
              </button>
            </div>

            {verifyReport.length > 0 && (
              <div className="rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] p-4 space-y-1.5 text-xs font-mono">
                {verifyReport.map((line, i) => (
                  <p
                    key={i}
                    className={
                      line.startsWith('OK:')
                        ? 'text-emerald-800'
                        : line.startsWith('Error:')
                          ? 'text-red-700'
                          : 'text-neutral-700'
                    }
                  >
                    {line}
                  </p>
                ))}
              </div>
            )}
          </form>

          {/* Setup Checklist & Sitemap Copy */}
          <div className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-4 text-sm">
            <h3 className="font-semibold text-neutral-900">
              Setup Checklist for createbio.store
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-neutral-700">
              <div className="rounded-lg border border-[#EAE0E2] p-4 space-y-2">
                <p className="font-semibold text-[#650624]">
                  1. Submit Sitemap in Google Search Console
                </p>
                <p>
                  After saving your verification token above, verify your domain property inside
                  Search Console and submit this sitemap URL:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded bg-[#FCF9F7] border border-[#EAE0E2] px-2.5 py-1.5 font-mono text-[11px]">
                    {`${window.location.origin}/sitemap.xml`}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(`${window.location.origin}/sitemap.xml`);
                      setCopiedField('sitemap');
                      window.setTimeout(() => setCopiedField(''), 2000);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#EAE0E2] hover:bg-[#FCF9F7]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedField === 'sitemap' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <a
                  href="https://search.google.com/search-console"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#A30D3B] font-medium hover:underline pt-1"
                >
                  Open Google Search Console <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="rounded-lg border border-[#EAE0E2] p-4 space-y-2">
                <p className="font-semibold text-[#650624]">
                  2. Connect Google Analytics 4 Stream
                </p>
                <p>
                  Create a Web Data Stream in Google Analytics for <code className="font-mono">createbio.store</code>, paste the{' '}
                  <code className="font-mono">G-...</code> Measurement ID above, set Tracking Status
                  to Enabled, and click Save.
                </p>
                <p className="text-neutral-500">
                  Tip: You can also define <code className="font-mono">GA_MEASUREMENT_ID</code> and{' '}
                  <code className="font-mono">GSC_VERIFICATION_CODE</code> as Hostinger environment
                  variables.
                </p>
                <a
                  href="https://analytics.google.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#A30D3B] font-medium hover:underline pt-1"
                >
                  Open Google Analytics <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {data && tab === 'backups' && (
        <div className="space-y-6">
          {backupOverview && backupOverview.summary.dbEngine !== 'mysql' && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Action Recommended: Connect Hostinger MySQL for Permanent Storage</span>
              </div>
              <p>
                This instance is currently using SQLite at{' '}
                <code className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-amber-200">
                  {backupOverview.summary.dbLocation}
                </code>
                . To guarantee all users, admins, biodatas, and settings stay permanently on your
                Hostinger server across every GitHub code deployment, set{' '}
                <code className="font-mono">MYSQL_HOST</code>,{' '}
                <code className="font-mono">MYSQL_DATABASE</code>,{' '}
                <code className="font-mono">MYSQL_USER</code>, and{' '}
                <code className="font-mono">MYSQL_PASSWORD</code> in{' '}
                <strong>Hostinger hPanel &rarr; Node.js &rarr; Environment Variables</strong> (or in{' '}
                <code className="font-mono">~/createbio-storage/.env</code>).
              </p>
            </div>
          )}

          {/* Data Protection Live Telemetry Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#EAE0E2] bg-white p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-neutral-500">
                <span>DB Connection Status</span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold border ${
                    backupOverview?.summary.dbConnected === false
                      ? 'border-red-200 bg-red-50 text-red-800'
                      : backupOverview?.summary.dbEngine === 'mysql'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  {backupOverview?.summary.dbConnected === false
                    ? 'Disconnected'
                    : backupOverview?.summary.dbEngine === 'mysql'
                    ? 'MySQL Connected'
                    : 'SQLite Connected'}
                </span>
              </div>
              <p className="font-display text-lg font-bold text-[#650624]">
                {backupOverview?.summary.dbPersistent
                  ? 'Persistent Storage'
                  : 'Repo-Local Warning'}
              </p>
              <p className="text-[11px] text-neutral-500 truncate" title={backupOverview?.summary.dbLocation}>
                {backupOverview?.summary.dbLocation || 'Checking...'}
              </p>
            </div>

            <div className="rounded-xl border border-[#EAE0E2] bg-white p-4 space-y-1">
              <span className="text-xs text-neutral-500 block">Total Registered Users</span>
              <p className="font-display text-2xl font-bold text-[#650624] tabular-nums">
                {backupOverview?.summary.totalUsers ?? data.stats.totalUsers}
              </p>
              <p className="text-[11px] text-neutral-500">
                Permanent account records
              </p>
            </div>

            <div className="rounded-xl border border-[#EAE0E2] bg-white p-4 space-y-1">
              <span className="text-xs text-neutral-500 block">Total Admin Accounts</span>
              <p className="font-display text-2xl font-bold text-[#650624] tabular-nums">
                {backupOverview?.summary.totalAdmins ?? 1}
              </p>
              <p className="text-[11px] text-neutral-500">
                Protected role-based governance
              </p>
            </div>

            <div className="rounded-xl border border-[#EAE0E2] bg-white p-4 space-y-1">
              <span className="text-xs text-neutral-500 block">Total Saved Biodatas</span>
              <p className="font-display text-2xl font-bold text-[#650624] tabular-nums">
                {backupOverview?.summary.totalBiodatas ?? data.stats.totalBiodatas}
              </p>
              <p className="text-[11px] text-neutral-500">
                {backupOverview?.summary.totalFiles ?? backupOverview?.summary.uploadsFileCount ?? 0} uploaded portrait/doc files
              </p>
            </div>
          </div>

          {/* Backup Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#EAE0E2] bg-white p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-neutral-500">
                <span>Last Successful Backup</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="font-display text-lg font-bold text-[#650624]">
                {backupOverview?.summary.lastSuccessfulAt
                  ? new Date(backupOverview.summary.lastSuccessfulAt).toLocaleString()
                  : 'Not run yet'}
              </p>
              <p className="text-xs text-neutral-500 truncate">
                {backupOverview?.summary.lastSuccessArchive || 'Click Run Manual Backup to start'}
              </p>
            </div>

            <div className="rounded-xl border border-[#EAE0E2] bg-white p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-neutral-500">
                <span>Next Scheduled Backup</span>
                <Clock className="w-4 h-4 text-[#A30D3B]" />
              </div>
              <p className="font-display text-lg font-bold text-neutral-900">
                {backupOverview?.summary.nextScheduledAt
                  ? new Date(backupOverview.summary.nextScheduledAt).toLocaleString()
                  : 'Daily 02:00 UTC'}
              </p>
              <p className="text-xs text-neutral-500">
                {backupOverview?.summary.cronScheduleLabel || 'Daily at 02:00 UTC'} ·{' '}
                {backupOverview?.summary.retentionDays ?? 30}-day retention
              </p>
            </div>

            <div className="rounded-xl border border-[#EAE0E2] bg-white p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-neutral-500">
                <span>Database Backup Status</span>
                <Database className="w-4 h-4 text-[#650624]" />
              </div>
              <p className="font-display text-lg font-bold text-neutral-900 capitalize">
                {backupOverview?.summary.dbEngine === 'mysql'
                  ? 'Hostinger MySQL'
                  : 'SQLite Fallback'}
              </p>
              <p className="text-xs text-neutral-600 truncate" title={backupOverview?.summary.dbLocation}>
                Status:{' '}
                <span className="font-semibold text-emerald-800">
                  {backupOverview?.summary.dbBackupStatus === 'verified'
                    ? 'Verified & Encrypted'
                    : 'Pending First Snapshot'}
                </span>{' '}
                · {((backupOverview?.summary.dbSizeBytes || 0) / 1024).toFixed(1)} KB
              </p>
            </div>

            <div className="rounded-xl border border-[#EAE0E2] bg-white p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-neutral-500">
                <span>File Backup Status</span>
                <HardDrive className="w-4 h-4 text-[#650624]" />
              </div>
              <p className="font-display text-lg font-bold text-neutral-900 tabular-nums">
                {backupOverview?.summary.uploadsFileCount ?? 0} Protected Files
              </p>
              <p className="text-xs text-neutral-600">
                {backupOverview?.summary.uploadsBackupStatus === 'verified'
                  ? 'Backed Up & Verified'
                  : 'Pending Snapshot'}{' '}
                · {((backupOverview?.summary.uploadsSizeBytes || 0) / 1024).toFixed(1)} KB
              </p>
            </div>
          </div>

          {/* Data Integrity Check Status Panel */}
          <div className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE0E2] pb-3.5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck
                  className={`w-5 h-5 ${
                    backupOverview?.summary.integrityStatus === 'failed'
                      ? 'text-red-700'
                      : backupOverview?.summary.integrityStatus === 'warning'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                />
                <div>
                  <h3 className="font-display text-xl font-bold text-[#650624]">
                    Data Integrity &amp; Deployment Isolation Check
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Overall status:{' '}
                    <span className="font-semibold uppercase text-neutral-800">
                      {backupOverview?.summary.integrityStatus || 'ok'}
                    </span>
                    {backupOverview?.summary.integrityCheckedAt
                      ? ` · Checked ${new Date(backupOverview.summary.integrityCheckedAt).toLocaleString()}`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={runningIntegrity}
                onClick={async () => {
                  setRunningIntegrity(true);
                  setError('');
                  setNotice('');
                  try {
                    const report = await apiRequest<{ status: string; checks: IntegrityCheckItem[] }>(
                      '/api/admin/integrity-check',
                      { method: 'POST' }
                    );
                    await loadBackups();
                    setNotice(`Data integrity check completed: status=${report.status.toUpperCase()}.`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Integrity check failed.');
                  } finally {
                    setRunningIntegrity(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] hover:bg-neutral-100 text-xs font-semibold text-[#650624] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningIntegrity ? 'animate-spin' : ''}`} />
                {runningIntegrity ? 'Checking...' : 'Run Integrity Check'}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {(backupOverview?.summary.integrityChecks || []).map((chk) => (
                <div
                  key={chk.name}
                  className={`rounded-lg border p-3 flex items-start gap-2.5 ${
                    chk.ok
                      ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                      : 'border-amber-200 bg-amber-50/70 text-amber-950'
                  }`}
                >
                  {chk.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold">{chk.name}</p>
                    <p className="text-neutral-700 mt-0.5">{chk.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Manual Trigger & Security Architecture */}
          <div className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE0E2] pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#650624]">
                  Encrypted Server Backups &amp; Permanent Storage
                </h2>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Creates an AES-256-GCM encrypted archive verified by SHA-256 checksum outside the
                  Git repository.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={backupType}
                  onChange={(e) =>
                    setBackupType(e.target.value as 'full' | 'database' | 'uploads')
                  }
                  className="rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] px-3 py-2 text-xs font-medium"
                >
                  <option value="full">Full Backup (Database + Uploads + Config)</option>
                  <option value="database">Database Only</option>
                  <option value="uploads">Uploaded Files Only</option>
                </select>
                <button
                  type="button"
                  disabled={runningBackup}
                  onClick={async () => {
                    setNotice('');
                    setError('');
                    setRunningBackup(true);
                    try {
                      const res = await apiRequest<
                        AdminBackupOverview & { ok: boolean; log: BackupLogRow }
                      >('/api/admin/backups/run', {
                        method: 'POST',
                        body: JSON.stringify({ backupType }),
                      });
                      setBackupOverview({ summary: res.summary, logs: res.logs });
                      setNotice(
                        `Encrypted backup completed & verified: ${res.log.archive_name} (${(
                          res.log.total_size_bytes / 1024
                        ).toFixed(1)} KB)`
                      );
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Manual backup failed.');
                      await loadBackups();
                    } finally {
                      setRunningBackup(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-xs font-semibold disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${runningBackup ? 'animate-spin' : ''}`} />
                  {runningBackup ? 'Encrypting & Verifying...' : 'Run Manual Backup Now'}
                </button>
              </div>
            </div>

            {backupOverview && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] p-3.5 space-y-1">
                  <p className="font-semibold text-[#650624] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" /> Encryption &amp; Isolation
                  </p>
                  <p className="text-neutral-700">
                    Cipher: <span className="font-mono">AES-256-GCM + SHA-256</span>
                  </p>
                  <p className="text-neutral-600 truncate" title={backupOverview.summary.backupsDir}>
                    Dir: <span className="font-mono">{backupOverview.summary.backupsDir}</span>
                  </p>
                </div>
                <div className="rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] p-3.5 space-y-1">
                  <p className="font-semibold text-[#650624] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" /> Git Deployment Protection
                  </p>
                  <p className="text-neutral-700">
                    Uploads outside Git:{' '}
                    <span className="font-semibold text-emerald-800">
                      {backupOverview.summary.uploadsOutsideGit ? 'Yes (Protected)' : 'Configured'}
                    </span>
                  </p>
                  <p className="text-neutral-700">
                    Backups outside Git:{' '}
                    <span className="font-semibold text-emerald-800">
                      {backupOverview.summary.backupsOutsideGit ? 'Yes (Protected)' : 'Configured'}
                    </span>
                  </p>
                </div>
                <div className="rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] p-3.5 space-y-1">
                  <p className="font-semibold text-[#650624]">Off-Site External Copy</p>
                  <p className="text-neutral-700">
                    Remote S3 / R2 / Webhook:{' '}
                    <span className="font-semibold">
                      {backupOverview.summary.externalStorageConfigured
                        ? 'Configured (Automatic Sync)'
                        : 'Set BACKUP_REMOTE_S3_* in Env'}
                    </span>
                  </p>
                  <p className="text-neutral-600">
                    Key Source:{' '}
                    {backupOverview.summary.encryptionKeyFromEnv
                      ? 'Environment Secret'
                      : 'Protected Server Keyfile'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Backup History Table */}
          <div className="rounded-xl border border-[#EAE0E2] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EAE0E2] flex items-center justify-between">
              <h3 className="font-semibold text-neutral-900">Backup History &amp; Integrity Log</h3>
              <button
                type="button"
                onClick={() => loadBackups()}
                className="text-xs font-medium text-[#A30D3B] hover:underline inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Refresh Logs
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCF9F7] border-b border-[#EAE0E2] text-neutral-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date &amp; Time</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">DB Size</th>
                    <th className="px-4 py-3 font-medium text-right">Uploads</th>
                    <th className="px-4 py-3 font-medium text-right">Archive Size</th>
                    <th className="px-4 py-3 font-medium">SHA-256</th>
                    <th className="px-4 py-3 font-medium">External</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0E2]">
                  {!backupOverview || backupOverview.logs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-neutral-500">
                        No automated or manual backup runs recorded yet. Click &ldquo;Run Manual
                        Backup Now&rdquo; above to create your first encrypted snapshot.
                      </td>
                    </tr>
                  ) : (
                    backupOverview.logs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#FCF9F7]/60">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-neutral-900">
                            {new Date(log.created_at).toLocaleString()}
                          </div>
                          <div className="text-[11px] text-neutral-500 capitalize">
                            Trigger: {log.triggered_by}
                          </div>
                        </td>
                        <td className="px-4 py-3 capitalize font-medium">{log.backup_type}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded font-semibold capitalize border ${
                              log.status === 'success'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-red-200 bg-red-50 text-red-800'
                            }`}
                          >
                            {log.status}
                            {log.verified ? ' · Verified' : ''}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {(log.db_size_bytes / 1024).toFixed(1)} KB
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {(log.uploads_size_bytes / 1024).toFixed(1)} KB
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium">
                          {(log.total_size_bytes / 1024).toFixed(1)} KB
                        </td>
                        <td
                          className="px-4 py-3 font-mono text-[11px] text-neutral-600"
                          title={log.sha256_checksum}
                        >
                          {log.sha256_checksum ? `${log.sha256_checksum.slice(0, 12)}...` : '—'}
                        </td>
                        <td className="px-4 py-3 capitalize text-neutral-600">
                          {log.external_status.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            disabled={verifyingBackupId === log.id || log.status !== 'success'}
                            onClick={async () => {
                              setNotice('');
                              setError('');
                              setVerifyingBackupId(log.id);
                              try {
                                const res = await apiRequest<{
                                  ok: boolean;
                                  sha256: string;
                                  error?: string;
                                }>(`/api/admin/backups/${log.id}/verify`, { method: 'POST' });
                                if (res.ok) {
                                  setNotice(
                                    `Backup #${log.id} verified OK (AES-256-GCM decrypt + SHA-256 ${res.sha256.slice(0, 12)}...).`
                                  );
                                } else {
                                  setError(res.error || 'Backup verification failed.');
                                }
                                await loadBackups();
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Verification failed.'
                                );
                              } finally {
                                setVerifyingBackupId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#EAE0E2] hover:bg-[#FCF9F7] font-medium disabled:opacity-50"
                          >
                            <ShieldCheck className="w-3 h-3 text-emerald-700" />
                            {verifyingBackupId === log.id ? 'Checking...' : 'Verify'}
                          </button>
                          {log.status === 'success' && (
                            <a
                              href={`/api/admin/backups/${log.id}/download`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#EAE0E2] hover:bg-[#FCF9F7] font-medium"
                            >
                              <Download className="w-3 h-3" /> Encrypted Archive
                            </a>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent Deployment & Restart Audit History */}
          <div className="rounded-xl border border-[#EAE0E2] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EAE0E2] flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-neutral-900">
                  Recent Deployment &amp; Boot Data Verification History
                </h3>
                <p className="text-xs text-neutral-500">
                  Verifies that users, admins, biodatas, and files survived each GitHub sync or server restart.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCF9F7] border-b border-[#EAE0E2] text-neutral-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Timestamp</th>
                    <th className="px-4 py-3 font-medium">Engine / Version</th>
                    <th className="px-4 py-3 font-medium">Integrity</th>
                    <th className="px-4 py-3 font-medium text-right">Users</th>
                    <th className="px-4 py-3 font-medium text-right">Admins</th>
                    <th className="px-4 py-3 font-medium text-right">Biodatas</th>
                    <th className="px-4 py-3 font-medium text-right">Files</th>
                    <th className="px-4 py-3 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0E2]">
                  {!backupOverview?.deployments || backupOverview.deployments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-neutral-500">
                        No deployment verification events logged yet.
                      </td>
                    </tr>
                  ) : (
                    backupOverview.deployments.map((dep) => (
                      <tr key={dep.id} className="hover:bg-[#FCF9F7]/60">
                        <td className="px-4 py-3 whitespace-nowrap font-medium text-neutral-900">
                          {new Date(dep.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-mono uppercase">{dep.db_engine}</span>
                          {dep.git_commit ? (
                            <span className="ml-1.5 font-mono text-[11px] text-neutral-500">
                              {dep.git_commit.slice(0, 7)}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded font-semibold uppercase border ${
                              dep.integrity_status === 'ok'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : dep.integrity_status === 'warning'
                                ? 'border-amber-200 bg-amber-50 text-amber-900'
                                : 'border-red-200 bg-red-50 text-red-800'
                            }`}
                          >
                            {dep.integrity_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{dep.users_count}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{dep.admins_count}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{dep.biodatas_count}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{dep.files_count}</td>
                        <td className="px-4 py-3 text-neutral-600 max-w-xs truncate" title={dep.notes}>
                          {dep.notes}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Documented Restore Procedure */}
          <div className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-3 text-xs text-neutral-700">
            <h3 className="font-display text-xl font-bold text-[#650624]">
              Documented Restore Procedure
            </h3>
            <p>
              Follow these non-destructive steps to verify and restore database records or user
              uploads from an encrypted CreateBio backup archive:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
              <div className="rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] p-4 space-y-1.5">
                <p className="font-semibold text-[#650624]">1. Verify &amp; Decrypt Archive</p>
                <code className="block rounded bg-white border border-[#EAE0E2] p-2 font-mono text-[11px] break-all">
                  node scripts/restore-backup.mjs &lt;archive.tar.gz.enc&gt; --extract-dir /tmp/restore
                </code>
              </div>
              <div className="rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] p-4 space-y-1.5">
                <p className="font-semibold text-[#650624]">2. Non-Destructive DB Restore</p>
                <code className="block rounded bg-white border border-[#EAE0E2] p-2 font-mono text-[11px] break-all">
                  mysql -u &lt;db_user&gt; -p &lt;db_name&gt; &lt; /tmp/restore/database/dump.sql
                </code>
              </div>
              <div className="rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] p-4 space-y-1.5">
                <p className="font-semibold text-[#650624]">3. Restore User Uploads</p>
                <code className="block rounded bg-white border border-[#EAE0E2] p-2 font-mono text-[11px] break-all">
                  rsync -av /tmp/restore/uploads/ /home/&lt;user&gt;/createbio-storage/uploads/
                </code>
              </div>
            </div>
          </div>
        </div>
      )}

      {data && tab === 'security' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EAE0E2] pb-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-[#A30D3B]/10 text-[#650624]">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#650624]">
                    Admin Two-Factor Authentication (2FA)
                  </h2>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Require a 6-digit verification code from Google Authenticator, Authy, or
                    Microsoft Authenticator every time {admin.email} signs in.
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold border ${
                  twoFactorStatus?.enabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {twoFactorStatus?.enabled ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" /> 2FA Active (
                    {twoFactorStatus.recoveryCodesRemaining} recovery codes left)
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" /> Not Enabled
                  </>
                )}
              </span>
            </div>

            {freshRecoveryCodes && freshRecoveryCodes.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 space-y-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-amber-950">
                      Save Your Single-Use Recovery Codes
                    </h3>
                    <p className="text-xs text-amber-900">
                      Store these 8 codes safely offline. Each code works once if you lose access
                      to your Authenticator app, and will not be shown again.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(freshRecoveryCodes.join('\n'));
                        setCopiedField('recovery');
                        window.setTimeout(() => setCopiedField(''), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-medium text-amber-950 hover:bg-amber-100"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedField === 'recovery' ? 'Copied' : 'Copy All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const txt = [
                          `CreateBio Admin Recovery Codes (${admin.email})`,
                          `Generated: ${new Date().toISOString()}`,
                          '',
                          ...freshRecoveryCodes,
                        ].join('\n');
                        const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'createbio-admin-recovery-codes.txt';
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-medium hover:bg-amber-800"
                    >
                      <Download className="w-3.5 h-3.5" /> Download .txt
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {freshRecoveryCodes.map((code) => (
                    <code
                      key={code}
                      className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-center font-mono text-xs font-semibold text-neutral-900"
                    >
                      {code}
                    </code>
                  ))}
                </div>
              </div>
            )}

            {!twoFactorStatus?.enabled ? (
              !setupData ? (
                <div className="space-y-4">
                  <p className="text-xs text-neutral-700 leading-relaxed max-w-2xl">
                    Enabling 2FA adds a second layer of protection so a stolen password alone cannot
                    access user records, backups, or payment settings. QR codes are generated
                    privately in your browser—your secret key is never sent to external servers.
                  </p>
                  <button
                    type="button"
                    disabled={twoFactorBusy}
                    onClick={async () => {
                      setError('');
                      setNotice('');
                      setFreshRecoveryCodes(null);
                      setTwoFactorBusy(true);
                      try {
                        const res = await apiRequest<{
                          setupToken: string;
                          secret: string;
                          otpauthUri: string;
                        }>('/api/admin/2fa/setup', { method: 'POST' });
                        const qrDataUrl = await QRCode.toDataURL(res.otpauthUri, {
                          width: 220,
                          margin: 2,
                        });
                        setSetupData({
                          setupToken: res.setupToken,
                          manualKey: res.secret,
                          otpauthUri: res.otpauthUri,
                          qrDataUrl,
                        });
                        setSetupCode('');
                        setSetupPassword('');
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to start 2FA setup.');
                      } finally {
                        setTwoFactorBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-semibold disabled:opacity-60"
                  >
                    <QrCode className="w-4 h-4" />
                    {twoFactorBusy ? 'Preparing Setup...' : 'Begin Authenticator 2FA Setup'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  <div className="rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-5 space-y-4">
                    <p className="text-xs font-semibold text-[#650624] uppercase tracking-wider">
                      Step 1 · Scan QR Code in Authenticator App
                    </p>
                    <div className="inline-block rounded-xl border border-[#EAE0E2] bg-white p-3">
                      <img
                        src={setupData.qrDataUrl}
                        alt="Authenticator App QR Code"
                        width={220}
                        height={220}
                        className="w-[200px] h-[200px]"
                      />
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <p className="font-medium text-neutral-700">
                        Or enter this setup key manually:
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 font-mono text-xs break-all select-all">
                          {setupData.manualKey}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(setupData.manualKey);
                            setCopiedField('totpKey');
                            window.setTimeout(() => setCopiedField(''), 2000);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#EAE0E2] bg-white text-xs font-medium hover:bg-neutral-50"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedField === 'totpKey' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setError('');
                      setNotice('');
                      setTwoFactorBusy(true);
                      try {
                        const res = await apiRequest<{
                          ok: boolean;
                          recoveryCodes: string[];
                        }>('/api/admin/2fa/enable', {
                          method: 'POST',
                          body: JSON.stringify({
                            setupToken: setupData.setupToken,
                            code: setupCode.trim(),
                            currentPassword: setupPassword,
                          }),
                        });
                        setSetupData(null);
                        setSetupCode('');
                        setSetupPassword('');
                        setFreshRecoveryCodes(res.recoveryCodes);
                        setNotice(
                          'Admin Two-Factor Authentication (2FA) is now active. Save your recovery codes above.'
                        );
                        await Promise.all([loadTwoFactorStatus(), refreshAdmin()]);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Failed to enable 2FA.');
                      } finally {
                        setTwoFactorBusy(false);
                      }
                    }}
                    className="rounded-xl border border-[#EAE0E2] bg-white p-5 space-y-4 text-sm"
                  >
                    <p className="text-xs font-semibold text-[#650624] uppercase tracking-wider">
                      Step 2 · Confirm Password &amp; 6-Digit Code
                    </p>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-neutral-800">
                        Current Admin Password
                      </span>
                      <input
                        type="password"
                        required
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-neutral-800">
                        6-Digit Code from Authenticator App
                      </span>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        maxLength={8}
                        value={setupCode}
                        onChange={(e) => setSetupCode(e.target.value)}
                        placeholder="000000"
                        className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 font-mono text-base tracking-widest text-center"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="submit"
                        disabled={twoFactorBusy}
                        className="px-5 py-2.5 rounded-lg bg-[#650624] hover:bg-[#A30D3B] text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {twoFactorBusy ? 'Verifying...' : 'Verify & Activate 2FA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSetupData(null);
                          setSetupCode('');
                          setSetupPassword('');
                        }}
                        className="px-4 py-2.5 rounded-lg border border-[#EAE0E2] text-xs font-medium hover:bg-[#FCF9F7]"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError('');
                    setNotice('');
                    setTwoFactorBusy(true);
                    try {
                      const res = await apiRequest<{ ok: boolean; recoveryCodes: string[] }>(
                        '/api/admin/2fa/regenerate-recovery-codes',
                        {
                          method: 'POST',
                          body: JSON.stringify({ code: regenCode.trim() }),
                        }
                      );
                      setFreshRecoveryCodes(res.recoveryCodes);
                      setRegenCode('');
                      setNotice('Generated 8 fresh single-use recovery codes (old codes invalidated).');
                      await loadTwoFactorStatus();
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : 'Unable to regenerate recovery codes.'
                      );
                    } finally {
                      setTwoFactorBusy(false);
                    }
                  }}
                  className="rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-5 space-y-3 text-sm"
                >
                  <h3 className="font-semibold text-[#650624]">Regenerate Recovery Codes</h3>
                  <p className="text-xs text-neutral-600">
                    Replaces all remaining backup recovery codes with 8 new ones. Requires a live
                    6-digit code from your Authenticator app.
                  </p>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">6-Digit Authenticator Code</span>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      value={regenCode}
                      onChange={(e) => setRegenCode(e.target.value)}
                      placeholder="123456"
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 font-mono text-sm"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={twoFactorBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-xs font-semibold disabled:opacity-60"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Generate New Recovery Codes
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError('');
                    setNotice('');
                    setTwoFactorBusy(true);
                    try {
                      await apiRequest('/api/admin/2fa/disable', {
                        method: 'POST',
                        body: JSON.stringify({
                          currentPassword: disablePassword,
                          code: disableCode.trim(),
                        }),
                      });
                      setDisableCode('');
                      setDisablePassword('');
                      setFreshRecoveryCodes(null);
                      setNotice('Two-Factor Authentication has been disabled for your account.');
                      await Promise.all([loadTwoFactorStatus(), refreshAdmin()]);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Unable to disable 2FA.');
                    } finally {
                      setTwoFactorBusy(false);
                    }
                  }}
                  className="rounded-xl border border-red-200 bg-red-50/40 p-5 space-y-3 text-sm"
                >
                  <h3 className="font-semibold text-red-900">Disable Two-Factor Authentication</h3>
                  <p className="text-xs text-red-800">
                    Confirm your admin password and a live Authenticator (or recovery) code to
                    remove 2FA protection.
                  </p>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-neutral-800">
                      Current Admin Password
                    </span>
                    <input
                      type="password"
                      required
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-neutral-800">
                      Authenticator or Recovery Code
                    </span>
                    <input
                      type="text"
                      required
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value)}
                      placeholder="123456 or XXXX-XXXX"
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 font-mono text-sm"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={twoFactorBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-300 bg-white text-red-800 hover:bg-red-100 text-xs font-semibold disabled:opacity-60"
                  >
                    <ShieldOff className="w-3.5 h-3.5" /> Disable 2FA
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
