import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SeoHead } from '../components/layout/SeoHead';
import { TemplateThumbnailCard } from '../components/biodata/TemplateThumbnailCard';
import { AdSlot } from '../components/layout/AdSlot';

export const TemplatesPage: React.FC = () => {
  const { templates } = useApp();
  const [tierFilter, setTierFilter] = useState<'all' | 'free' | 'premium'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [query, setQuery] = useState('');

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(templates.map((t) => t.category)))],
    [templates]
  );

  const filtered = useMemo(() => {
    return templates.filter((t) => {
      if (tierFilter !== 'all' && t.tier !== tierFilter) return false;
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [templates, tierFilter, categoryFilter, query]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
      <SeoHead
        title="20+ Marriage Biodata Templates — CreateBio"
        description="Browse 20 original Free and Premium HTML/CSS A4 marriage biodata templates including Classic Gold, Royal Wedding, Bengali, Muslim, Hindu, and Modern designs."
      />

      <div className="max-w-3xl space-y-2 mb-8">
        <h1 className="font-display text-4xl font-bold text-[#650624]">
          Marriage Biodata Template Gallery
        </h1>
        <p className="text-neutral-600 text-base">
          Every design is rendered live in print-ready A4 HTML/CSS. Select any template to inspect
          full typography or start filling your details.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-[#EAE0E2] bg-white p-4 mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-[#FCF9F7] border border-[#EAE0E2]">
            {(['all', 'free', 'premium'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setTierFilter(tier)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                  tierFilter === tier
                    ? 'bg-[#A30D3B] text-white'
                    : 'text-neutral-700 hover:text-[#650624]'
                }`}
              >
                {tier === 'all' ? `All (${templates.length})` : tier}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                  categoryFilter === cat
                    ? 'border-[#A30D3B] bg-[#FDF2F5] text-[#A30D3B]'
                    : 'border-[#EAE0E2] bg-white text-neutral-700 hover:bg-[#FCF9F7]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <label className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search template name..."
            className="w-full rounded-lg border border-[#EAE0E2] pl-9 pr-3 py-2 text-sm focus:border-[#A30D3B] focus:outline-none"
          />
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#EAE0E2] bg-white p-12 text-center space-y-3">
          <p className="text-neutral-700 font-medium">No templates match your filter criteria.</p>
          <button
            type="button"
            onClick={() => {
              setTierFilter('all');
              setCategoryFilter('All');
              setQuery('');
            }}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#A30D3B] text-white"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {filtered.map((tpl) => (
            <TemplateThumbnailCard key={tpl.id} template={tpl} />
          ))}
        </div>
      )}

      <AdSlot slotKey="templates_banner" />
    </div>
  );
};
