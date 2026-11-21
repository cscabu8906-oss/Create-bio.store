import React from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext';

export const SiteFooter: React.FC = () => {
  const { site } = useApp();

  return (
    <footer className="bg-[#FCF9F7] border-t border-[#EAE0E2] text-neutral-600 no-print">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="space-y-3">
            <Link to="/" aria-label={`${site.siteName || 'CreateBio'} — Home`} className="inline-flex items-center">
              <img
                src="/assets/aistudio/CreateBio_Store_Logo_with_Profile_Checkmark_903b263a.png"
                alt={site.siteName || 'createbio.store'}
                width={144}
                height={48}
                className="h-10 sm:h-11 w-auto object-contain"
              />
            </Link>
            <p className="text-sm text-neutral-600 leading-relaxed max-w-xs">{site.tagline}</p>
            <p className="text-xs text-neutral-500 space-y-1">
              <span className="block">Domain: createbio.store</span>
              <span className="block">
                Support:{' '}
                <a
                  href={`mailto:${site.supportEmail}`}
                  className="text-[#A30D3B] hover:underline font-medium"
                >
                  {site.supportEmail}
                </a>
              </span>
              {site.whatsappEnabled && (
                <span className="block">
                  WhatsApp:{' '}
                  {site.whatsappNumber ? (
                    <a
                      href={`https://wa.me/${site.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(site.whatsappMessage || 'Hi CreateBio Support')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#168A40] hover:underline font-medium"
                    >
                      Chat on WhatsApp
                    </a>
                  ) : (
                    <Link to="/contact" className="text-[#168A40] hover:underline font-medium">
                      WhatsApp Support Desk
                    </Link>
                  )}
                </span>
              )}
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-neutral-900 mb-3">Platform</h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/templates" className="hover:text-[#A30D3B] transition-colors">
                  Template Gallery
                </Link>
              </li>
              <li>
                <Link to="/simple-biodata" className="hover:text-[#A30D3B] transition-colors">
                  Modern Simple Biodata
                </Link>
              </li>
              <li>
                <Link to="/job-biodata" className="hover:text-[#A30D3B] transition-colors">
                  Job Biodata Maker
                </Link>
              </li>
              <li>
                <Link to="/create" className="hover:text-[#A30D3B] transition-colors">
                  Full Biodata Builder
                </Link>
              </li>
              <li>
                <Link to="/ai-writer" className="hover:text-[#A30D3B] transition-colors">
                  AI Biodata Writer
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="hover:text-[#A30D3B] transition-colors">
                  Plans &amp; Pricing
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-neutral-900 mb-3">Company</h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/about" className="hover:text-[#A30D3B] transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/faq" className="hover:text-[#A30D3B] transition-colors">
                  Frequently Asked Questions
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-[#A30D3B] transition-colors">
                  Contact Us
                </Link>
              </li>
              <li>
                <Link to="/my-biodatas" className="hover:text-[#A30D3B] transition-colors">
                  My Biodatas
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-neutral-900 mb-3">Legal &amp; Governance</h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/privacy-policy" className="hover:text-[#A30D3B] transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms-and-conditions" className="hover:text-[#A30D3B] transition-colors">
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link to="/refund-policy" className="hover:text-[#A30D3B] transition-colors">
                  Refund Policy
                </Link>
              </li>
              <li>
                <Link to="/admin/login" className="hover:text-[#A30D3B] transition-colors">
                  Admin Console
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-[#EAE0E2] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <p>&copy; {new Date().getFullYear()} CreateBio (createbio.store). All rights reserved.</p>
          <p>Private marriage biodata crafting for families in India and worldwide.</p>
        </div>
      </div>
    </footer>
  );
};
