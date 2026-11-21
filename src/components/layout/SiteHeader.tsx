import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const SiteHeader: React.FC = () => {
  const { user, site } = useApp();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { label: 'Templates', to: '/templates' },
    { label: 'Builder', to: '/create' },
    { label: 'AI Writer', to: '/ai-writer' },
    { label: 'Pricing', to: '/pricing' },
    user ? { label: 'Dashboard', to: '/dashboard' } : { label: 'Sign In', to: '/login' },
  ];

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#EAE0E2] no-print">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Logo */}
        <Link
          to="/"
          aria-label={`${site.siteName || 'CreateBio'} — Home`}
          className="inline-flex items-center shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#A30D3B]"
        >
          <img
            src="/assets/aistudio/CreateBio_Store_Logo_with_Profile_Checkmark_903b263a.png"
            alt={site.siteName || 'createbio.store'}
            width={132}
            height={44}
            className="h-9 sm:h-10 w-auto object-contain"
          />
        </Link>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-600">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                isActive(item.to)
                  ? 'text-[#A30D3B] border-[#A30D3B]'
                  : 'border-transparent hover:text-[#650624] hover:border-[#EAE0E2]'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Zone 3: Single primary action CTA + Mobile menu toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/create"
            className="hidden sm:inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium text-white bg-[#A30D3B] hover:bg-[#650624] rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-sm"
          >
            Create Biodata
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[#EAE0E2] text-neutral-700 hover:bg-[#FCF9F7]"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#EAE0E2] bg-white px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`block px-3 py-2.5 rounded-lg text-sm font-medium ${
                isActive(item.to)
                  ? 'bg-[#FDF2F5] text-[#A30D3B]'
                  : 'text-neutral-700 hover:bg-[#FCF9F7]'
              }`}
            >
              {item.label}
            </Link>
          ))}
          <Link
            to="/create"
            onClick={() => setMobileOpen(false)}
            className="block w-full text-center px-4 py-3 rounded-lg text-sm font-medium text-white bg-[#A30D3B] hover:bg-[#650624]"
          >
            Create Biodata
          </Link>
        </div>
      )}
    </header>
  );
};
