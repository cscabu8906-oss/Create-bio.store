import React, { useState } from 'react';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { SeoHead } from '../components/layout/SeoHead';

export const ContactPage: React.FC = () => {
  const { site } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatus('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({ name, email, subject, message }),
      });
      setStatus(res.message);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14 space-y-10">
      <SeoHead
        title="Contact Us — CreateBio"
        description="Get in touch with the CreateBio support team for template help, billing inquiries, or privacy requests."
      />

      <div className="space-y-2">
        <h1 className="font-display text-4xl font-bold text-[#650624]">Contact Us</h1>
        <p className="text-neutral-600 text-base">
          Questions about templates, Bengali/Hindi PDF formatting, or membership? Reach out below or
          email <span className="font-medium text-neutral-900">{site.supportEmail}</span>.
        </p>
      </div>

      {site.whatsappEnabled && (
        <div className="rounded-2xl border border-[#1DA851]/30 bg-[#F2FBF5] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-[#14532D]">
              WhatsApp Support Option
            </h2>
            <p className="text-xs text-neutral-700 max-w-xl">
              {site.whatsappNumber
                ? 'Need fast help with portrait cropping, PDF export, or Premium membership? Start a direct WhatsApp conversation with our support team.'
                : 'Quick support desk is active. Send your inquiry below or configure your WhatsApp number in the Admin Console to enable direct one-click wa.me chat.'}
            </p>
          </div>
          {site.whatsappNumber ? (
            <a
              href={`https://wa.me/${site.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(
                site.whatsappMessage || 'Hi CreateBio Support, I need help with my biodata.'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1DA851] hover:bg-[#168A40] text-white text-xs font-semibold transition-colors"
            >
              Chat on WhatsApp
            </a>
          ) : (
            <a
              href={`mailto:${site.supportEmail}`}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-[#1DA851]/40 bg-white text-[#14532D] hover:bg-emerald-50 text-xs font-semibold transition-colors"
            >
              Email {site.supportEmail}
            </a>
          )}
        </div>
      )}

      <div className="rounded-2xl border border-[#EAE0E2] bg-white p-6 sm:p-8">
        {status && (
          <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {status}
          </div>
        )}
        {error && (
          <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1">
              <span className="font-medium text-neutral-800">Your Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-neutral-800">Email Address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-neutral-800">Subject</span>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-neutral-800">Message</span>
            <textarea
              rows={5}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white font-semibold transition-colors disabled:opacity-50"
          >
            {loading ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </div>
    </div>
  );
};
