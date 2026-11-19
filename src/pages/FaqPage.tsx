import React, { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SeoHead } from '../components/layout/SeoHead';
import { AdSlot } from '../components/layout/AdSlot';

export const FaqPage: React.FC = () => {
  const { faqs } = useApp();
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    if (!query.trim()) return faqs;
    const q = query.toLowerCase();
    return faqs.filter(
      (f) =>
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    );
  }, [faqs, query]);

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14 space-y-8">
      <SeoHead
        title="Frequently Asked Questions — CreateBio"
        description="Answers to common questions about marriage biodata templates, Bengali & Hindi PDF export, AI writing credits, privacy, and Razorpay billing."
      />

      <div className="space-y-3">
        <h1 className="font-display text-4xl font-bold text-[#650624]">
          Frequently Asked Questions
        </h1>
        <p className="text-neutral-600 text-base">
          Everything you need to know about building, saving, and printing biodatas on CreateBio.
        </p>
      </div>

      <label className="relative block max-w-md">
        <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search questions..."
          className="w-full rounded-lg border border-[#EAE0E2] bg-white pl-10 pr-4 py-2.5 text-sm focus:border-[#A30D3B] focus:outline-none"
        />
      </label>

      <div className="space-y-3">
        {filtered.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div
              key={item.id}
              className="rounded-xl border border-[#EAE0E2] bg-white overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#FCF9F7]"
              >
                <div>
                  <span className="block text-[11px] font-medium text-[#A30D3B] mb-0.5">
                    {item.category}
                  </span>
                  <span className="text-sm font-semibold text-neutral-900">{item.question}</span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 text-neutral-500 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-4 pt-3 text-sm text-neutral-600 leading-relaxed border-t border-[#EAE0E2]/70">
                  {item.answer}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <AdSlot slotKey="faq_sidebar" />
    </div>
  );
};
