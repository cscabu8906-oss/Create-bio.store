import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';

export const LoginPage: React.FC = () => {
  const { refreshUser } = useApp();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await refreshUser();
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; previewResetToken?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email }),
        }
      );
      setInfo(
        res.previewResetToken
          ? `${res.message} Preview Reset Token: ${res.previewResetToken}`
          : res.message
      );
      if (res.previewResetToken) {
        setResetToken(res.previewResetToken);
      }
      setMode('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, token: resetToken, newPassword }),
      });
      setInfo(res.message);
      setMode('login');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <SeoHead
        title="Sign In — CreateBio"
        description="Sign in to access your saved private marriage biodata profiles and membership."
      />

      <div className="rounded-2xl border border-[#EAE0E2] bg-white p-7 space-y-6 shadow-sm">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-bold text-[#650624]">
            {mode === 'login'
              ? 'Sign In to CreateBio'
              : mode === 'forgot'
              ? 'Forgot Password'
              : 'Reset Password'}
          </h1>
          <p className="text-xs text-neutral-600">
            Access your private saved biodatas and PDF downloads.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900 break-words">
            {info}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4 text-sm">
            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">Email Address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">Password</span>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setInfo('');
                  setMode('forgot');
                }}
                className="text-xs font-medium text-[#A30D3B] hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white font-semibold transition-colors disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-4 text-sm">
            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">Registered Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white font-semibold"
            >
              {loading ? 'Requesting...' : 'Request Reset Token'}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-xs text-neutral-600 hover:text-neutral-900"
            >
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="space-y-4 text-sm">
            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">Reset Token</span>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 font-mono text-xs focus:border-[#A30D3B] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-neutral-800">New Password (Min 8 chars)</span>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white font-semibold"
            >
              {loading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}

        <p className="text-center text-xs text-neutral-600 pt-2 border-t border-[#EAE0E2]">
          New to CreateBio?{' '}
          <Link to="/register" className="font-semibold text-[#A30D3B] hover:underline">
            Create a Free Account
          </Link>
        </p>
      </div>
    </div>
  );
};
