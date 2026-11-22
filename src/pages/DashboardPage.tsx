import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, Download, ExternalLink, FileText, LogOut, Plus, Trash2, Upload } from 'lucide-react';
import { formatSessionCountdown, useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';
import type { BiodataRecord } from '../types/biodata';

interface PaymentRecord {
  id: number;
  razorpay_order_id: string;
  amount_paise: number;
  currency: string;
  plan_code: string;
  status: string;
  created_at: string;
}

interface StoredFileItem {
  id: number;
  url: string;
  file_category: 'portrait' | 'document';
  original_name: string;
  mime_type: string;
  byte_size: number;
  sha256: string;
  created_at: string;
}

export const DashboardPage: React.FC = () => {
  const {
    user,
    authLoading,
    pricing,
    logoutUser,
    refreshUser,
    userSecondsLeft,
    keepUserSessionAlive,
  } = useApp();
  const navigate = useNavigate();
  const [biodatas, setBiodatas] = useState<BiodataRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [storedFiles, setStoredFiles] = useState<StoredFileItem[]>([]);
  const [fileUploading, setFileUploading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const loadFiles = () => {
    apiRequest<{ files: StoredFileItem[] }>('/api/files')
      .then((res) => setStoredFiles(res.files || []))
      .catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login');
      return;
    }
    if (user) {
      apiRequest<{ biodatas: BiodataRecord[] }>('/api/biodatas')
        .then((res) => setBiodatas(res.biodatas))
        .catch(() => {});
      apiRequest<{ payments: PaymentRecord[] }>('/api/payments/history')
        .then((res) => setPayments(res.payments))
        .catch(() => {});
      loadFiles();
    }
  }, [user, authLoading, navigate]);

  if (authLoading || !user) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-neutral-600">
        Loading your workspace...
      </div>
    );
  }

  const maxProfiles =
    user.plan === 'premium' ? pricing.premiumMaxBiodatas : pricing.freeMaxBiodatas;

  const handleLogout = async () => {
    await logoutUser();
    navigate('/');
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await apiRequest('/api/account', { method: 'DELETE' });
      await refreshUser();
      navigate('/');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <SeoHead
        title="Member Dashboard — CreateBio"
        description="Manage your private marriage biodatas, membership status, and AI writing credits."
        noindex
      />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE0E2] pb-6">
        <div>
          <p className="text-xs text-neutral-500">Welcome back</p>
          <h1 className="font-display text-4xl font-bold text-[#650624]">{user.name}</h1>
          <p className="text-sm text-neutral-600 mt-0.5">{user.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {userSecondsLeft !== null && (
            <button
              type="button"
              onClick={() => keepUserSessionAlive()}
              title="Click to reset the 10-minute inactivity timer"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border text-xs font-medium tabular-nums transition-colors ${
                userSecondsLeft <= 120
                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  : 'border-[#EAE0E2] bg-[#FCF9F7] text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#A30D3B]" />
              Auto-logout: {formatSessionCountdown(userSecondsLeft)}
            </button>
          )}
          <Link
            to="/create"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" /> Create New Biodata
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#EAE0E2] text-sm font-medium text-neutral-700 hover:bg-[#FCF9F7]"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-1">
          <p className="text-xs font-medium text-neutral-500">Membership Plan</p>
          <p className="font-display text-3xl font-bold text-[#650624] capitalize">{user.plan}</p>
          {user.plan === 'free' ? (
            <Link to="/pricing" className="text-xs font-semibold text-[#A30D3B] hover:underline">
              Upgrade to Premium
            </Link>
          ) : (
            <p className="text-xs text-neutral-600">All 20 templates &amp; ad-free access</p>
          )}
        </div>

        <div className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-1">
          <p className="text-xs font-medium text-neutral-500">Saved Biodatas</p>
          <p className="font-display text-3xl font-bold text-neutral-900 tabular-nums">
            {biodatas.length} / {maxProfiles}
          </p>
          <Link to="/my-biodatas" className="text-xs font-semibold text-[#A30D3B] hover:underline">
            Manage Saved Profiles
          </Link>
        </div>

        <div className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-1">
          <p className="text-xs font-medium text-neutral-500">AI Writer Credits Used</p>
          <p className="font-display text-3xl font-bold text-neutral-900 tabular-nums">
            {user.ai_credits_used} / {user.ai_credits_limit}
          </p>
          <Link to="/ai-writer" className="text-xs font-semibold text-[#A30D3B] hover:underline">
            Open AI Biodata Writer
          </Link>
        </div>
      </div>

      {/* Recent Saved Biodatas */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-[#650624]">Recent Biodatas</h2>
          <Link to="/my-biodatas" className="text-xs font-semibold text-[#A30D3B] hover:underline">
            View All
          </Link>
        </div>

        {biodatas.length === 0 ? (
          <div className="rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-10 text-center space-y-3">
            <FileText className="w-8 h-8 text-[#A30D3B]/60 mx-auto" />
            <p className="text-sm font-medium text-neutral-800">
              You have not saved any biodata profiles yet.
            </p>
            <Link
              to="/create"
              className="inline-block px-5 py-2.5 rounded-lg bg-[#A30D3B] text-white text-xs font-semibold"
            >
              Build Your First Biodata
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {biodatas.slice(0, 4).map((b) => (
              <div
                key={b.id}
                className="rounded-xl border border-[#EAE0E2] bg-white p-5 flex items-center justify-between gap-4"
              >
                <div>
                  <h3 className="font-semibold text-neutral-900">{b.title}</h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {b.template_slug} · {b.language} · Updated{' '}
                    {new Date(b.updated_at).toLocaleDateString()}
                  </p>
                </div>
                <Link
                  to={`/edit-biodata/${b.id}`}
                  className="px-3.5 py-2 rounded-lg border border-[#EAE0E2] text-xs font-medium hover:bg-[#FCF9F7]"
                >
                  Edit
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Protected Uploaded Photos & Documents */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#650624]">
              Uploaded Photos &amp; Documents
            </h2>
            <p className="text-xs text-neutral-500">
              Stored privately on protected server storage (accessible only to your account).
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#EAE0E2] bg-white hover:bg-[#FCF9F7] text-xs font-semibold text-[#650624] cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {fileUploading ? 'Uploading...' : 'Upload Document / Photo'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={fileUploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setFileError('');
                const isPdf = f.type === 'application/pdf';
                const maxLimit = isPdf ? 10 * 1024 * 1024 : 3 * 1024 * 1024;
                if (f.size > maxLimit) {
                  setFileError(
                    isPdf
                      ? 'PDF document size must be 10 MB or smaller.'
                      : 'Image size must be 3 MB or smaller.'
                  );
                  return;
                }
                setFileUploading(true);
                const reader = new FileReader();
                reader.onload = async () => {
                  try {
                    await apiRequest('/api/files/upload', {
                      method: 'POST',
                      body: JSON.stringify({
                        category: f.type === 'application/pdf' ? 'document' : 'portrait',
                        originalName: f.name,
                        mimeType: f.type,
                        base64Data: String(reader.result || ''),
                      }),
                    });
                    loadFiles();
                  } catch (err) {
                    setFileError(err instanceof Error ? err.message : 'File upload failed.');
                  } finally {
                    setFileUploading(false);
                  }
                };
                reader.readAsDataURL(f);
              }}
              className="sr-only"
            />
          </label>
        </div>

        {fileError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {fileError}
          </p>
        )}

        {storedFiles.length === 0 ? (
          <div className="rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-6 text-xs text-neutral-600">
            No private photos or PDF documents saved yet. Portrait photos and exported PDF
            biodatas are automatically saved here when signed in.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {storedFiles.map((f) => (
              <div
                key={f.id}
                className="rounded-xl border border-[#EAE0E2] bg-white p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-medium text-sm text-neutral-900 truncate">{f.original_name}</p>
                  <p className="text-xs text-neutral-500 mt-0.5 capitalize">
                    {f.file_category} · {(f.byte_size / 1024).toFixed(1)} KB ·{' '}
                    {new Date(f.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium hover:bg-[#FCF9F7]"
                  >
                    <ExternalLink className="w-3 h-3" /> Open
                  </a>
                  <a
                    href={`${f.url}?download=1`}
                    download={f.original_name}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium hover:bg-[#FCF9F7]"
                  >
                    <Download className="w-3 h-3" /> Download
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/files/${f.id}`, { method: 'DELETE' });
                      loadFiles();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Payment History */}
      {payments.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#650624]">Billing History</h2>
          <div className="overflow-x-auto rounded-xl border border-[#EAE0E2] bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#FCF9F7] border-b border-[#EAE0E2] text-xs text-neutral-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Order ID</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0E2]">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs">{p.razorpay_order_id}</td>
                    <td className="px-4 py-3 capitalize">{p.plan_code.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {pricing.currencySymbol}
                      {(p.amount_paise / 100).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 capitalize font-medium">{p.status}</td>
                    <td className="px-4 py-3 text-xs text-neutral-500 tabular-nums">
                      {new Date(p.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Account Privacy & Deletion */}
      <section className="rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-6 space-y-3">
        <h2 className="text-base font-semibold text-neutral-900">Privacy &amp; Data Deletion</h2>
        <p className="text-xs text-neutral-600 max-w-2xl leading-relaxed">
          Your biodatas are private and never indexed or exposed publicly. You may permanently delete
          your account and every saved biodata record at any time.
        </p>
        {!confirmDeleteAccount ? (
          <button
            type="button"
            onClick={() => setConfirmDeleteAccount(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete My Account &amp; Data
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleDeleteAccount}
              disabled={deletingAccount}
              className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
            >
              {deletingAccount ? 'Deleting...' : 'Confirm Permanent Deletion'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteAccount(false)}
              className="px-4 py-2 rounded-lg border border-[#EAE0E2] bg-white text-xs font-medium"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
