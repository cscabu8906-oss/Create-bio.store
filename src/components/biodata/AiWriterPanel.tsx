import React, { useState } from 'react';
import { RefreshCw, Check, Copy, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { trackAnalyticsEvent } from '../../lib/analytics';
import { useApp } from '../../context/AppContext';
import type { AiLanguage, AiStyleTone, AiTaskType, BiodataContent } from '../../types/biodata';

interface AiWriterPanelProps {
  biodataContext: BiodataContent;
  defaultLanguage?: AiLanguage;
  onApplyText?: (field: 'aboutMe' | 'partnerPreferences', text: string) => void;
}

const TASKS: Array<{ value: AiTaskType; label: string }> = [
  { value: 'about_me', label: 'Generate Professional About Me' },
  { value: 'rewrite_elegant', label: 'Rewrite Into Elegant Biodata Prose' },
  { value: 'family_intro', label: 'Generate Family Introduction' },
  { value: 'education_career', label: 'Improve Education & Career Summary' },
  { value: 'partner_pref', label: 'Generate Polite Partner Preferences' },
  { value: 'grammar_fix', label: 'Correct Grammar & Spelling' },
  { value: 'professional_tone', label: 'Convert Simple Text to Formal Language' },
  { value: 'intro_variants', label: 'Generate Short & Detailed Introductions' },
];

const TONES: AiStyleTone[] = ['Simple', 'Traditional', 'Modern', 'Professional', 'Elegant', 'Premium'];
const LANGUAGES: AiLanguage[] = ['English', 'Bengali', 'Hindi'];

export const AiWriterPanel: React.FC<AiWriterPanelProps> = ({
  biodataContext,
  defaultLanguage = 'English',
  onApplyText,
}) => {
  const { user, refreshUser } = useApp();
  const [taskType, setTaskType] = useState<AiTaskType>('about_me');
  const [styleTone, setStyleTone] = useState<AiStyleTone>('Elegant');
  const [language, setLanguage] = useState<AiLanguage>(defaultLanguage);
  const [sourceText, setSourceText] = useState('');
  const [aiConsent, setAiConsent] = useState(false);
  const [generatedText, setGeneratedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const handleGenerate = async () => {
    setError('');
    if (!aiConsent) {
      setError('Please confirm consent before sending your profile details to the AI assistant.');
      return;
    }
    setLoading(true);
    try {
      const compactSection = (obj: object | undefined) => {
        if (!obj) return undefined;
        const entries = Object.entries(obj).filter(
          ([k, v]) => k !== 'profilePhoto' && typeof v === 'string' && v.trim() !== ''
        );
        return entries.length > 0 ? Object.fromEntries(entries) : undefined;
      };
      const compactContext = {
        personal: compactSection(biodataContext.personal),
        educationCareer: compactSection(biodataContext.educationCareer),
        family: compactSection(biodataContext.family),
        lifestyle: compactSection(biodataContext.lifestyle),
        contact: compactSection(biodataContext.contact),
      };

      const res = await apiRequest<{ text: string; creditsUsed: number }>('/api/ai/generate', {
        method: 'POST',
        retryOnGateway: true,
        body: JSON.stringify({
          taskType,
          styleTone,
          language,
          sourceText,
          biodataContext: compactContext,
          aiConsent,
        }),
      });
      setGeneratedText(res.text);
      trackAnalyticsEvent('ai_draft_generated', {
        task_type: taskType,
        language,
        style_tone: styleTone,
      });
      if (user) {
        await refreshUser();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate text right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedText) return;
    await navigator.clipboard.writeText(generatedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="rounded-xl border border-[#EAE0E2] bg-white p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE0E2] pb-4">
        <div>
          <h3 className="font-display text-2xl font-bold text-[#650624]">
            AI Biodata Writing Assistant
          </h3>
          <p className="text-xs text-neutral-600 mt-0.5">
            Uses only your verified profile fields—never fabricates personal facts.
          </p>
        </div>
        {user && (
          <div className="text-xs font-medium text-neutral-700 tabular-nums">
            Credits used: {user.ai_credits_used} / {user.ai_credits_limit}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <label className="space-y-1.5 text-sm">
          <span className="font-medium text-neutral-800 block">Writing Task</span>
          <select
            value={taskType}
            onChange={(e) => setTaskType(e.target.value as AiTaskType)}
            className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2.5 text-sm focus:border-[#A30D3B] focus:outline-none"
          >
            {TASKS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 text-sm">
          <span className="font-medium text-neutral-800 block">Tone &amp; Style</span>
          <select
            value={styleTone}
            onChange={(e) => setStyleTone(e.target.value as AiStyleTone)}
            className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2.5 text-sm focus:border-[#A30D3B] focus:outline-none"
          >
            {TONES.map((tone) => (
              <option key={tone} value={tone}>
                {tone}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 text-sm">
          <span className="font-medium text-neutral-800 block">Output Language</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as AiLanguage)}
            className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2.5 text-sm focus:border-[#A30D3B] focus:outline-none"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block space-y-1.5 text-sm">
        <span className="font-medium text-neutral-800 block">
          Draft Notes or Text to Refine (Optional)
        </span>
        <textarea
          rows={3}
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          placeholder="Paste rough bullet points or existing text you would like rewritten, corrected, or translated..."
          className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 text-sm focus:border-[#A30D3B] focus:outline-none"
        />
      </label>

      <label className="flex items-start gap-2.5 text-xs text-neutral-700 bg-[#FCF9F7] border border-[#EAE0E2] rounded-lg p-3 cursor-pointer">
        <input
          type="checkbox"
          checked={aiConsent}
          onChange={(e) => setAiConsent(e.target.checked)}
          className="mt-0.5 accent-[#A30D3B] w-4 h-4 shrink-0"
        />
        <span>
          I consent to securely sending my entered biodata details (excluding uploaded portrait
          images) to the server-side AI assistant solely to draft this text.
        </span>
      </label>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-[#A30D3B] hover:bg-[#650624] disabled:opacity-50 transition-colors"
        >
          {loading ? 'Composing...' : generatedText ? 'Regenerate Draft' : 'Generate Draft'}
        </button>

        {generatedText && (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium border border-[#EAE0E2] text-neutral-700 hover:bg-[#FCF9F7]"
          >
            <RefreshCw className="w-4 h-4" /> Regenerate
          </button>
        )}
      </div>

      {generatedText && (
        <div className="space-y-3 pt-2 border-t border-[#EAE0E2]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Review &amp; Edit Before Applying
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A30D3B] hover:text-[#650624]"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Text'}
            </button>
          </div>
          <textarea
            rows={5}
            value={generatedText}
            onChange={(e) => setGeneratedText(e.target.value)}
            className="w-full rounded-lg border border-[#EAE0E2] bg-[#FCF9F7] px-3.5 py-2.5 text-sm leading-relaxed focus:border-[#A30D3B] focus:outline-none"
          />

          {onApplyText && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onApplyText('aboutMe', generatedText)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[#650624] hover:bg-[#A30D3B]"
              >
                Apply to About Me
              </button>
              <button
                type="button"
                onClick={() => onApplyText('partnerPreferences', generatedText)}
                className="px-4 py-2 rounded-lg text-xs font-medium border border-[#A30D3B] text-[#A30D3B] hover:bg-[#FDF2F5]"
              >
                Apply to Partner Preferences
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
