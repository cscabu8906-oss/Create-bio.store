import React from 'react';
import { SeoHead } from '../components/layout/SeoHead';
import { useApp } from '../context/AppContext';

export const PrivacyPolicyPage: React.FC = () => {
  const { site } = useApp();
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <SeoHead
        title="Privacy Policy — CreateBio"
        description="How CreateBio protects your sensitive family and personal marriage biodata details."
      />
      <h1 className="font-display text-4xl font-bold text-[#650624]">Privacy Policy</h1>
      <p className="text-xs text-neutral-500">Effective Date: 2026 · Domain: createbio.store</p>
      <div className="space-y-5 text-sm text-neutral-700 leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-neutral-900">
            1. Private Biodata Ownership
          </h2>
          <p>
            CreateBio treats family, contact, and personal marriage biodata records as strictly
            confidential. Saved biodatas are accessible only to your authenticated account and are
            never published to public URLs or search engines.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-neutral-900">
            2. AI Assistant Consent
          </h2>
          <p>
            Text details are sent to our server-side Gemini AI assistant only when you explicitly
            check the consent confirmation box inside the AI Biodata Writer. Uploaded portrait
            photos are never transmitted to the AI text generation service.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-neutral-900">
            3. Permanent Account &amp; Data Deletion
          </h2>
          <p>
            You may delete individual biodatas at any time from My Biodatas, or delete your entire
            account and all associated records permanently from your Dashboard or by contacting{' '}
            {site.supportEmail}.
          </p>
        </section>
      </div>
    </div>
  );
};

export const TermsPage: React.FC = () => {
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <SeoHead
        title="Terms and Conditions — CreateBio"
        description="Terms of service governing use of CreateBio templates, AI writing tools, and memberships."
      />
      <h1 className="font-display text-4xl font-bold text-[#650624]">Terms and Conditions</h1>
      <div className="space-y-5 text-sm text-neutral-700 leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-neutral-900">
            1. Acceptable Use
          </h2>
          <p>
            CreateBio provides tools to format and write personal or family marriage biodatas. Users
            are responsible for the accuracy and truthfulness of all information entered into their
            profiles.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-neutral-900">
            2. Templates &amp; Licensing
          </h2>
          <p>
            Generated PDFs are licensed for personal and family matrimonial sharing. Redistribution
            or resale of CreateBio&apos;s underlying HTML/CSS template source designs is prohibited.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-neutral-900">
            3. Membership Access
          </h2>
          <p>
            Free tier accounts include selected templates and limited AI credits. Premium
            memberships unlock all templates and expanded AI usage quotas for the active period.
          </p>
        </section>
      </div>
    </div>
  );
};

export const RefundPolicyPage: React.FC = () => {
  const { site } = useApp();
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <SeoHead
        title="Refund Policy — CreateBio"
        description="Clear refund and cancellation guidelines for CreateBio Premium memberships."
      />
      <h1 className="font-display text-4xl font-bold text-[#650624]">Refund Policy</h1>
      <div className="space-y-5 text-sm text-neutral-700 leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-neutral-900">
            1. Digital Membership Refunds
          </h2>
          <p>
            If you experience a technical issue preventing access to Premium templates or PDF
            downloads, or if a duplicate payment occurred, contact {site.supportEmail} within 7 days
            with your Razorpay Order ID for a full review and refund.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-neutral-900">
            2. Processing Timeline
          </h2>
          <p>
            Approved refunds are processed back to the original payment method via Razorpay within
            5–7 business days and reflected in your account billing status.
          </p>
        </section>
      </div>
    </div>
  );
};
