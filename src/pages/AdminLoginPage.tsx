import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Clock, KeyRound, Shield } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';

interface PendingTwoFactorChallenge {
  challengeToken: string;
  email: string;
  name: string;
}

export const AdminLoginPage: React.FC = () => {
  const { admin, refreshAdmin, adminTimedOut, clearAdminTimeoutNotice } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const timedOutParam = searchParams.get('timeout') === '1';

  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorChallenge, setTwoFactorChallenge] =
    useState<PendingTwoFactorChallenge | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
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
        await refreshAdmin();
        navigate('/admin');
        return;
      }

      if (twoFactorChallenge) {
        await apiRequest('/api/admin/login/verify-2fa', {
          method: 'POST',
          body: JSON.stringify({
            challengeToken: twoFactorChallenge.challengeToken,
            code: twoFactorCode.trim(),
          }),
        });
        await refreshAdmin();
        navigate('/admin');
        return;
      }

      const res = await apiRequest<{
        requires2FA?: boolean;
        challengeToken?: string;
        admin?: { name: string; email: string };
      }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      if (res.requires2FA && res.challengeToken) {
        setTwoFactorChallenge({
          challengeToken: res.challengeToken,
          email: res.admin?.email || email,
          name: res.admin?.name || 'Administrator',
        });
        setTwoFactorCode('');
        return;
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
            {twoFactorChallenge ? (
              <KeyRound className="w-5 h-5" />
            ) : (
              <Shield className="w-5 h-5" />
            )}
            <h1 className="font-display text-3xl font-bold">
              {needsSetup
                ? 'First-Time Admin Setup'
                : twoFactorChallenge
                ? 'Two-Factor Verification'
                : 'Administrator Login'}
            </h1>
          </div>
        </div>

        <p className="text-xs text-neutral-600 leading-relaxed">
          {needsSetup
            ? 'No administrator account exists yet. Create the primary super-admin account now using a strong password (minimum 10 characters). This setup locks permanently once completed.'
            : twoFactorChallenge
            ? `Enter the 6-digit verification code from your Authenticator app for ${twoFactorChallenge.email} (or use an 8-character single-use recovery code).`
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
        ) : twoFactorChallenge ? (
          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">
                Authenticator Code or Recovery Code
              </span>
              <input
                type="text"
                required
                autoFocus
                autoComplete="one-time-code"
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value)}
                placeholder="123456 or XXXX-XXXX"
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 font-mono text-base tracking-widest text-center uppercase focus:border-[#A30D3B] focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={loading || !twoFactorCode.trim()}
              className="w-full py-2.5 rounded-lg bg-[#650624] hover:bg-[#A30D3B] text-white font-semibold transition-colors disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify & Enter Admin Console'}
            </button>

            <button
              type="button"
              onClick={() => {
                setTwoFactorChallenge(null);
                setTwoFactorCode('');
                setError('');
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-700 hover:bg-[#FCF9F7]"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Password Login
            </button>

            <p className="flex items-center justify-center gap-1.5 pt-2 border-t border-[#EAE0E2] text-[11px] text-neutral-500">
              <Clock className="w-3.5 h-3.5 text-[#650624]" />
              Challenge expires in 5 minutes · Admin session timeout is 10 minutes.
            </p>
          </form>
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
                : 'Continue to Sign In'}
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
