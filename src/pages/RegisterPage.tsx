import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';

export const RegisterPage: React.FC = () => {
  const { refreshUser } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!consentGiven) {
      setError('Please consent to our Privacy Policy to store your biodata records securely.');
      return;
    }
    setLoading(true);
    try {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, consentGiven }),
      });
      await refreshUser();
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <SeoHead
        title="Create Account — CreateBio"
        description="Register for a free private CreateBio account to save, edit, and download your marriage biodatas."
      />

      <div className="rounded-2xl border border-[#EAE0E2] bg-white p-7 space-y-6 shadow-sm">
        <div className="space-y-2.5">
          <img
            src="/assets/aistudio/CreateBio_Store_Logo_with_Profile_Checkmark_903b263a.png"
            alt="createbio.store"
            width={126}
            height={42}
            className="h-9 w-auto object-contain"
          />
          <h1 className="font-display text-3xl font-bold text-[#650624]">Create Your Account</h1>
          <p className="text-xs text-neutral-600">
            Save private biodatas, auto-save edits, and export A4 PDFs anytime.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-4 text-sm">
          <label className="block space-y-1">
            <span className="font-medium text-neutral-800">Full Name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
            />
          </label>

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
            <span className="font-medium text-neutral-800">Password (Min 8 characters)</span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
            />
          </label>

          <label className="flex items-start gap-2.5 text-xs text-neutral-700 bg-[#FCF9F7] border border-[#EAE0E2] rounded-lg p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 accent-[#A30D3B] w-4 h-4 shrink-0"
            />
            <span>
              I agree to the{' '}
              <Link to="/privacy-policy" className="underline text-[#A30D3B]">
                Privacy Policy
              </Link>{' '}
              and consent to CreateBio storing my private biodata profiles securely. I understand I
              can delete my data anytime.
            </span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white font-semibold transition-colors disabled:opacity-50"
          >
            {loading ? 'Creating account...' : 'Create Free Account'}
          </button>
        </form>

        <p className="text-center text-xs text-neutral-600 pt-2 border-t border-[#EAE0E2]">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-[#A30D3B] hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
};
