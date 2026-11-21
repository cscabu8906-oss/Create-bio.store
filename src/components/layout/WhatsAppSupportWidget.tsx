import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ExternalLink, Mail, Send, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';

const WhatsAppGlyph: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M16.01 3.2C8.94 3.2 3.2 8.93 3.2 16c0 2.26.59 4.46 1.71 6.4L3.1 28.8l6.58-1.72A12.76 12.76 0 0 0 16.01 28.8c7.06 0 12.8-5.73 12.8-12.8 0-7.07-5.74-12.8-12.8-12.8Zm0 23.43c-1.95 0-3.86-.52-5.53-1.51l-.4-.23-3.9 1.02 1.04-3.8-.26-.41a10.6 10.6 0 0 1-1.62-5.68c0-5.87 4.78-10.65 10.66-10.65 5.87 0 10.65 4.78 10.65 10.65 0 5.88-4.78 10.61-10.64 10.61Zm5.84-7.95c-.32-.16-1.9-.94-2.19-1.05-.3-.11-.51-.16-.72.16-.22.32-.83 1.04-1.02 1.26-.19.21-.38.24-.7.08-.32-.16-1.36-.5-2.59-1.6-.96-.85-1.6-1.91-1.79-2.23-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.54.11-.21.05-.4-.03-.56-.08-.16-.72-1.74-.99-2.38-.26-.62-.53-.54-.72-.55h-.62c-.21 0-.56.08-.86.4-.3.32-1.13 1.1-1.13 2.68s1.16 3.11 1.32 3.32c.16.21 2.28 3.48 5.52 4.88.77.33 1.37.53 1.84.68.77.24 1.48.21 2.04.13.62-.09 1.9-.78 2.17-1.53.27-.75.27-1.39.19-1.53-.08-.13-.3-.21-.62-.37Z" />
  </svg>
);

export const WhatsAppSupportWidget: React.FC = () => {
  const { site, user } = useApp();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState('Template & PDF Help');
  const [message, setMessage] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState('');
  const [sendError, setSendError] = useState('');

  if (!site.whatsappEnabled || location.pathname.startsWith('/admin')) {
    return null;
  }

  const cleanNumber = (site.whatsappNumber || '').replace(/\D/g, '');
  const hasWhatsAppNumber = cleanNumber.length >= 7;
  const effectiveMessage =
    message.trim() || `${site.whatsappMessage} (Topic: ${topic})`;
  const waHref = hasWhatsAppNumber
    ? `https://wa.me/${cleanNumber}?text=${encodeURIComponent(effectiveMessage)}`
    : '';

  const handleQuickSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendError('');
    setSentNotice('');
    const senderName = (user?.name || guestName).trim();
    const senderEmail = (user?.email || guestEmail).trim();
    if (!senderName || !senderEmail) {
      setSendError('Please provide your name and email so our team can reply.');
      return;
    }
    setSending(true);
    try {
      await apiRequest('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: senderName,
          email: senderEmail,
          subject: `WhatsApp Support Request — ${topic}`,
          message: effectiveMessage,
        }),
      });
      setSentNotice('Support request sent! Our team will reach out shortly.');
      setMessage('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to send support message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 no-print flex flex-col items-end gap-3">
      {open && (
        <div
          className="w-80 sm:w-96 rounded-2xl border border-[#EAE0E2] bg-white shadow-xl overflow-hidden"
          role="dialog"
          aria-label="WhatsApp Support"
        >
          <div className="bg-[#650624] text-white px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-[#25D366] text-white inline-flex items-center justify-center shrink-0">
                <WhatsAppGlyph className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-semibold leading-tight">CreateBio Support</p>
                <p className="text-[11px] text-white/80">
                  {hasWhatsAppNumber ? 'Instant WhatsApp Assistance' : 'Direct Support Desk'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close support widget"
              className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3 text-xs">
            <div>
              <p className="font-medium text-neutral-700 mb-1.5">Select a topic</p>
              <div className="flex flex-wrap gap-1.5">
                {['Template & PDF Help', 'Membership & Billing', 'Bengali / Hindi Fonts'].map(
                  (item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setTopic(item)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                        topic === item
                          ? 'border-[#A30D3B] bg-[#FDF2F5] text-[#650624]'
                          : 'border-[#EAE0E2] bg-white text-neutral-600 hover:bg-[#FCF9F7]'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-neutral-700">Your Message</span>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={`${site.whatsappMessage} (${topic})`}
                className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2 text-xs focus:border-[#A30D3B] focus:outline-none"
              />
            </label>

            {hasWhatsAppNumber ? (
              <div className="space-y-2 pt-1">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1DA851] hover:bg-[#168A40] text-white text-xs font-semibold transition-colors"
                >
                  <WhatsAppGlyph className="w-4 h-4" />
                  Continue to WhatsApp Chat
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <p className="text-[11px] text-neutral-500 text-center">
                  Or email{' '}
                  <a
                    href={`mailto:${site.supportEmail}`}
                    className="text-[#A30D3B] hover:underline font-medium"
                  >
                    {site.supportEmail}
                  </a>
                </p>
              </div>
            ) : (
              <form onSubmit={handleQuickSupportSubmit} className="space-y-2.5 pt-1">
                {!user && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Your Name"
                      className="rounded-lg border border-[#EAE0E2] px-2.5 py-2 text-xs focus:border-[#A30D3B] focus:outline-none"
                    />
                    <input
                      type="email"
                      required
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="Email Address"
                      className="rounded-lg border border-[#EAE0E2] px-2.5 py-2 text-xs focus:border-[#A30D3B] focus:outline-none"
                    />
                  </div>
                )}
                {sentNotice && (
                  <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-2">
                    {sentNotice}
                  </p>
                )}
                {sendError && (
                  <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-2">
                    {sendError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-xs font-semibold disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Sending...' : 'Send Support Message'}
                </button>
                <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-0.5">
                  <Link to="/contact" onClick={() => setOpen(false)} className="text-[#A30D3B] hover:underline">
                    Full Contact Page
                  </Link>
                  <a
                    href={`mailto:${site.supportEmail}`}
                    className="inline-flex items-center gap-1 text-neutral-600 hover:text-[#A30D3B]"
                  >
                    <Mail className="w-3 h-3" /> {site.supportEmail}
                  </a>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close WhatsApp Support' : 'Open WhatsApp Support'}
        className="inline-flex items-center gap-2 rounded-xl border border-[#1DA851] bg-[#1DA851] hover:bg-[#168A40] text-white px-4 py-2.5 shadow-lg text-xs font-semibold transition-all"
      >
        <WhatsAppGlyph className="w-4 h-4" />
        <span>WhatsApp Support</span>
      </button>
    </div>
  );
};
