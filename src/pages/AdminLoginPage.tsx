import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Clock, Shield } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';

export const AdminLoginPage: React.FC = () => {
  const { admin, refreshAdmin, adminTimedOut, clearAdminTimeoutNotice } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const timedOutParam = searchParams.get('timeout') === '1';

  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [timeoutNotice, setTimeoutNotice] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (timedOutParam || adminTimedOut) {
      setTimeoutNotice(
        'Administrator session automatically logged out after 10 minutes of inactivity. Please sign in again.'
      );
    }
  }, [timedOutParam, adminTimedOut]);

  useEffect(() => {
    if (admin) {
      navigate('/admin');
      return;
    }
    apiRequest<{ needsSetup: boolean }>('/api/admin/status')
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false));
  }, [admin, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    clearAdminTimeoutNotice();
    setLoading(true);
    try {
      if (needsSetup) {
        await apiRequest('/api/admin/bootstrap', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        });
      } else {
        await apiRequest('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
      }
      await refreshAdmin();
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <SeoHead
        title="Admin Console Sign In — CreateBio"
        description="Restricted administrator access for CreateBio."
        noindex
      />

      <div className="rounded-2xl border border-[#EAE0E2] bg-white p-7 space-y-6 shadow-sm">
        <div className="space-y-3">
          <img
            src="/assets/aistudio/CreateBio_Store_Logo_with_Profile_Checkmark_903b263a.png"
            alt="createbio.store"
            width={126}
            height={42}
            className="h-9 w-auto object-contain"
          />
          <div className="flex items-center gap-2.5 text-[#650624]">
            <Shield className="w-5 h-5" />
            <h1 className="font-display text-3xl font-bold">
              {needsSetup ? 'First-Time Admin Setup' : 'Administrator Login'}
            </h1>
          </div>
        </div>

        <p className="text-xs text-neutral-600 leading-relaxed">
          {needsSetup
            ? 'No administrator account exists yet. Create the primary super-admin account now using a strong password (minimum 10 characters). This setup locks permanently once completed.'
            : 'Restricted governance portal for authorized CreateBio administrators.'}
        </p>

        {timeoutNotice && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950">
            {timeoutNotice}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        {needsSetup === null ? (
          <p className="text-sm text-neutral-500">Checking administrator status...</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            {needsSetup && (
              <label className="block space-y-1">
                <span className="font-medium text-neutral-800">Administrator Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>
            )}

            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">Admin Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">
                Password {needsSetup ? '(Min 10 characters)' : ''}
              </span>
              <input
                type="password"
                required
                minLength={needsSetup ? 10 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-[#650624] hover:bg-[#A30D3B] text-white font-semibold transition-colors disabled:opacity-50"
            >
              {loading
                ? 'Authenticating...'
                : needsSetup
                ? 'Create Super Admin & Enter Console'
                : 'Sign In to Admin Console'}
            </button>
            <p className="flex items-center justify-center gap-1.5 pt-2 border-t border-[#EAE0E2] text-[11px] text-neutral-500">
              <Clock className="w-3.5 h-3.5 text-[#650624]" />
              Admin sessions automatically log out after 10 minutes of inactivity.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
