import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { SAMPLE_BIODATA_CONTENT } from '../data/templates';
import { SeoHead } from '../components/layout/SeoHead';
import { AiWriterPanel } from '../components/biodata/AiWriterPanel';

export const AiWriterPage: React.FC = () => {
  const { draftContent, setDraftContent } = useApp();
  const [useSampleContext, setUseSampleContext] = useState(!draftContent.personal.fullName);
  const [appliedNote, setAppliedNote] = useState('');

  const activeContext = useSampleContext ? SAMPLE_BIODATA_CONTENT : draftContent;

  const handleApplyToDraft = (field: 'aboutMe' | 'partnerPreferences', text: string) => {
    setDraftContent((prev) => ({
      ...prev,
      lifestyle: {
        ...prev.lifestyle,
        [field]: text,
      },
    }));
    setAppliedNote(
      `Applied to your active builder draft (${
        field === 'aboutMe' ? 'About Me' : 'Partner Preferences'
      }).`
    );
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <SeoHead
        title="AI Marriage Biodata Writer (English, Bengali, Hindi) — CreateBio"
        description="Generate, refine, and proofread marriage biodata introductions, family notes, and partner preferences with Gemini AI without fabricating facts."
      />

      <div className="space-y-3">
        <h1 className="font-display text-4xl font-bold text-[#650624]">AI Biodata Writer</h1>
        <p className="text-neutral-600 text-base max-w-2xl">
          Compose graceful introductions, polish education and family summaries, or fix grammar in
          English, Bengali, and Hindi—strictly grounded in the details you share.
        </p>
      </div>

      <div className="rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-4 flex flex-wrap items-center justify-between gap-4 text-sm">
        <div>
          <span className="font-medium text-neutral-800">Profile Context Source: </span>
          <span className="text-neutral-600">
            {useSampleContext
              ? 'Demo Sample Profile (Aarav Chatterjee)'
              : draftContent.personal.fullName || 'Your Active Builder Draft'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setUseSampleContext((prev) => !prev)}
            className="px-3.5 py-2 rounded-lg border border-[#EAE0E2] bg-white text-xs font-medium text-neutral-800 hover:bg-neutral-50"
          >
            {useSampleContext ? 'Use My Builder Draft' : 'Load Sample Context'}
          </button>
          <Link
            to="/create"
            className="px-3.5 py-2 rounded-lg bg-[#A30D3B] text-white text-xs font-medium hover:bg-[#650624]"
          >
            Open Biodata Builder
          </Link>
        </div>
      </div>

      {appliedNote && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span>{appliedNote}</span>
          <Link to="/create" className="text-xs font-semibold underline">
            View in Builder
          </Link>
        </div>
      )}

      <AiWriterPanel biodataContext={activeContext} onApplyText={handleApplyToDraft} />
    </div>
  );
};
