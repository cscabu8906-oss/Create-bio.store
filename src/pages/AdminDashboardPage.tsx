import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, CheckCircle2, Copy, ExternalLink, LogOut, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';

interface AdminDashboardData {
  stats: {
    totalUsers: number;
    totalBiodatas: number;
    dailyBiodatas: number;
    premiumMembers: number;
    revenuePaise: number;
    totalAiRequests: number;
  };
  users: Array<{
    id: number;
    name: string;
    email: string;
    plan: 'free' | 'premium';
    ai_credits_used: number;
    created_at: string;
  }>;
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

type AdminTab =
  | 'settings'
  | 'google'
  | 'users'
  | 'templates'
  | 'payments'
  | 'faqs'
  | 'ads'
  | 'messages';

export const AdminDashboardPage: React.FC = () => {
  const { admin, authLoading, logoutAdmin, refreshConfig } = useApp();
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

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiRequest<AdminDashboardData>('/api/admin/dashboard');
      setData(res);
      setSettingsDraft(res.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    }
  }, []);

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

  const toggleUserPlan = async (id: number, currentPlan: 'free' | 'premium') => {
    await apiRequest(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ plan: currentPlan === 'premium' ? 'free' : 'premium' }),
    });
    loadDashboard();
  };

  const resetUserCredits = async (id: number) => {
    await apiRequest(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ resetCredits: true }),
    });
    loadDashboard();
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
        <div className="overflow-x-auto rounded-xl border border-[#EAE0E2] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#FCF9F7] border-b border-[#EAE0E2] text-xs text-neutral-600">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium text-right">AI Credits Used</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0E2]">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium">{u.name}</td>
                  <td className="px-4 py-3 text-neutral-600">{u.email}</td>
                  <td className="px-4 py-3 capitalize font-medium">{u.plan}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{u.ai_credits_used}</td>
                  <td className="px-4 py-3 text-right space-x-2">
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
                      Reset AI Credits
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
    </div>
  );
};
