import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ShieldCheck, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';

export const PricingPage: React.FC = () => {
  const { user, pricing, site, refreshUser } = useApp();
  const navigate = useNavigate();

  const [selectedPlan, setSelectedPlan] = useState<'premium_monthly' | 'premium_lifetime'>(
    'premium_lifetime'
  );
  const [checkoutOrder, setCheckoutOrder] = useState<{
    orderId: string;
    amountPaise: number;
    currency: string;
    planCode: string;
    testMode: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const startUpgrade = async () => {
    setError('');
    setSuccessMsg('');
    if (!user) {
      navigate('/login');
      return;
    }
    setLoading(true);
    try {
      const order = await apiRequest<{
        orderId: string;
        amountPaise: number;
        currency: string;
        planCode: string;
        testMode: boolean;
      }>('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ planCode: selectedPlan }),
      });
      setCheckoutOrder(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate payment order.');
    } finally {
      setLoading(false);
    }
  };

  const completeVerification = async (simulateFailure: boolean) => {
    if (!checkoutOrder) return;
    setLoading(true);
    setError('');
    try {
      await apiRequest('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          orderId: checkoutOrder.orderId,
          simulateFailure,
        }),
      });
      await refreshUser();
      setCheckoutOrder(null);
      setSuccessMsg(
        'Payment verified successfully. Your account is now upgraded to CreateBio Premium.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-14 space-y-12">
      <SeoHead
        title="Plans & Pricing — CreateBio"
        description="Compare Free and Premium marriage biodata plans on CreateBio. Unlock all 20 templates, expanded AI writing credits, and ad-free exports."
      />

      <div className="text-center max-w-2xl mx-auto space-y-3">
        <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#650624]">
          Simple, Transparent Membership
        </h1>
        <p className="text-neutral-600 text-base">
          Create and download standard biodatas free of charge, or upgrade for all 20 templates
          and extended AI writing credits.
        </p>
      </div>

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <span>{successMsg}</span>
          <Link to="/dashboard" className="font-semibold underline">
            Go to Dashboard
          </Link>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
        {/* Free Tier */}
        <div className="rounded-2xl border border-[#EAE0E2] bg-white p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Free Plan
            </p>
            <h2 className="font-display text-3xl font-bold text-neutral-900">Starter Access</h2>
            <p className="text-4xl font-bold text-neutral-900 tabular-nums">
              {pricing.currencySymbol}
              {pricing.freePrice}
            </p>
            <ul className="space-y-3 text-sm text-neutral-700 pt-3">
              <li className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-[#A30D3B]" /> Selected Free biodata templates
              </li>
              <li className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-[#A30D3B]" /> Up to {pricing.freeAiLimit} AI writing
                generations
              </li>
              <li className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-[#A30D3B]" /> Up to {pricing.freeMaxBiodatas} saved
                biodata profiles
              </li>
              <li className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-[#A30D3B]" /> Standard A4 PDF export &amp; print
              </li>
            </ul>
          </div>

          <Link
            to="/create"
            className="block w-full text-center px-5 py-3 rounded-lg border border-[#EAE0E2] text-sm font-semibold text-neutral-800 hover:bg-[#FCF9F7]"
          >
            Continue on Free Plan
          </Link>
        </div>

        {/* Premium Tier */}
        <div className="rounded-2xl border-2 border-[#A30D3B] bg-white p-8 flex flex-col justify-between space-y-6 shadow-sm">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#A30D3B]">
              Premium Membership
            </p>
            <h2 className="font-display text-3xl font-bold text-[#650624]">
              Complete Heirloom Suite
            </h2>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSelectedPlan('premium_monthly')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  selectedPlan === 'premium_monthly'
                    ? 'border-[#A30D3B] bg-[#FDF2F5]'
                    : 'border-[#EAE0E2] hover:bg-[#FCF9F7]'
                }`}
              >
                <span className="block text-xs text-neutral-600">Monthly Pass</span>
                <span className="block text-2xl font-bold text-[#650624] tabular-nums mt-0.5">
                  {pricing.currencySymbol}
                  {pricing.premiumMonthlyPrice}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedPlan('premium_lifetime')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  selectedPlan === 'premium_lifetime'
                    ? 'border-[#A30D3B] bg-[#FDF2F5]'
                    : 'border-[#EAE0E2] hover:bg-[#FCF9F7]'
                }`}
              >
                <span className="block text-xs text-neutral-600">One-Time Unlock</span>
                <span className="block text-2xl font-bold text-[#650624] tabular-nums mt-0.5">
                  {pricing.currencySymbol}
                  {pricing.premiumLifetimePrice}
                </span>
              </button>
            </div>

            <ul className="space-y-3 text-sm text-neutral-700 pt-2">
              <li className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-[#A30D3B]" /> Access all 20 Free &amp; Premium
                templates
              </li>
              <li className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-[#A30D3B]" /> {pricing.premiumAiLimit} AI writing
                credits
              </li>
              <li className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-[#A30D3B]" /> Save up to{' '}
                {pricing.premiumMaxBiodatas} family biodata profiles
              </li>
              <li className="flex items-center gap-2.5">
                <Check className="w-4 h-4 text-[#A30D3B]" /> Zero platform advertisements across
                all pages
              </li>
            </ul>
          </div>

          {user?.plan === 'premium' ? (
            <div className="rounded-lg bg-[#FDF2F5] border border-[#A30D3B]/30 px-4 py-3 text-center text-sm font-semibold text-[#650624]">
              Your account already has active Premium access
            </div>
          ) : (
            <button
              type="button"
              onClick={startUpgrade}
              disabled={loading}
              className="w-full px-5 py-3 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {loading
                ? 'Creating Razorpay Order...'
                : user
                ? `Proceed with Razorpay (${site.razorpayMode === 'test' ? 'Test Mode' : 'Live'})`
                : 'Sign In to Upgrade'}
            </button>
          )}
        </div>
      </div>

      {/* Razorpay Server-Verified Checkout Modal */}
      {checkoutOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Razorpay Test Mode Checkout"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#EAE0E2] p-6 space-y-5 shadow-xl">
            <div className="flex items-center gap-2 text-[#650624]">
              <ShieldCheck className="w-5 h-5" />
              <h3 className="font-display text-2xl font-bold">Razorpay Order Verification</h3>
            </div>
            <div className="rounded-xl bg-[#FCF9F7] border border-[#EAE0E2] p-4 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-neutral-500">Order Reference</span>
                <span className="font-mono text-xs text-neutral-800">{checkoutOrder.orderId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Amount</span>
                <span className="font-semibold tabular-nums">
                  {pricing.currencySymbol}
                  {(checkoutOrder.amountPaise / 100).toFixed(2)} {checkoutOrder.currency}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Gateway Mode</span>
                <span className="font-medium text-amber-700">
                  {checkoutOrder.testMode ? 'Razorpay Test Sandbox' : 'Live'}
                </span>
              </div>
            </div>
            <p className="text-xs text-neutral-600 leading-relaxed">
              Order created on server. Payment completion is verified server-side via HMAC-SHA256
              signature validation before activating Premium membership.
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => completeVerification(false)}
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-semibold"
              >
                {loading ? 'Verifying...' : 'Confirm Test Payment & Verify'}
              </button>
              <button
                type="button"
                onClick={() => completeVerification(true)}
                disabled={loading}
                className="w-full py-2.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium"
              >
                Simulate Failed Payment
              </button>
              <button
                type="button"
                onClick={() => setCheckoutOrder(null)}
                className="w-full py-2 text-xs text-neutral-500 hover:text-neutral-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
