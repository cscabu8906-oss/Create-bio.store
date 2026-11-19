import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SAMPLE_BIODATA_CONTENT } from '../data/templates';
import { useApp } from '../context/AppContext';
import { SeoHead } from '../components/layout/SeoHead';
import { BiodataTemplateRenderer } from '../components/biodata/BiodataTemplateRenderer';
import type { AiLanguage } from '../types/biodata';

export const TemplateDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { templates, setDraftTemplateSlug } = useApp();
  const [previewLang, setPreviewLang] = useState<AiLanguage>('English');

  const template = templates.find((t) => t.slug === slug);

  if (!template) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-[#650624]">Template Not Found</h1>
        <p className="text-sm text-neutral-600">
          The requested biodata template could not be found.
        </p>
        <Link
          to="/templates"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#A30D3B] text-white text-sm font-medium"
        >
          Return to Template Gallery
        </Link>
      </div>
    );
  }

  const handleUseTemplate = () => {
    setDraftTemplateSlug(template.slug);
    navigate(`/create?template=${template.slug}`);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
      <SeoHead
        title={`${template.name} Biodata Template — CreateBio`}
        description={`${template.description} Preview and customize ${template.name} in English, Bengali, or Hindi on CreateBio.`}
      />

      <Link
        to="/templates"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-[#A30D3B] mb-6"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Template Gallery
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-4 rounded-2xl border border-[#EAE0E2] bg-white p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-neutral-500">
              <span>{template.category}</span>
              <span aria-hidden="true">·</span>
              <span className={template.tier === 'premium' ? 'text-[#A30D3B] font-semibold' : ''}>
                {template.tier === 'premium' ? 'Premium Plan' : 'Free Plan'}
              </span>
            </div>
            <h1 className="font-display text-3xl font-bold text-[#650624]">{template.name}</h1>
            <p className="text-sm text-neutral-600 leading-relaxed">{template.description}</p>
          </div>

          <div className="pt-4 border-t border-[#EAE0E2] space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-neutral-500">Page Format</span>
              <span className="font-medium text-neutral-900">A4 Portrait (210 × 297 mm)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Layout Structure</span>
              <span className="font-medium text-neutral-900 capitalize">
                {template.layout.replace(/-/g, ' ')}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-neutral-500">Palette Swatches</span>
              <div className="flex items-center gap-2">
                <span
                  className="w-5 h-5 rounded border border-neutral-200"
                  style={{ backgroundColor: template.primaryColor }}
                  title="Primary color"
                />
                <span
                  className="w-5 h-5 rounded border border-neutral-200"
                  style={{ backgroundColor: template.accentColor }}
                  title="Accent color"
                />
                <span
                  className="w-5 h-5 rounded border border-neutral-200"
                  style={{ backgroundColor: template.backgroundColor }}
                  title="Paper color"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#EAE0E2] space-y-2">
            <span className="text-xs font-semibold text-neutral-700 block">
              Preview Section Headings Language
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['English', 'Bengali', 'Hindi'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setPreviewLang(lang)}
                  className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                    previewLang === lang
                      ? 'bg-[#A30D3B] text-white border-[#A30D3B]'
                      : 'bg-white text-neutral-700 border-[#EAE0E2] hover:bg-[#FCF9F7]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleUseTemplate}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-semibold transition-colors"
          >
            Customize This Template <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="lg:col-span-8 rounded-2xl border border-[#EAE0E2] bg-[#F5F0F2] p-4 sm:p-8 overflow-x-auto flex justify-center">
          <div className="min-w-[794px]">
            <BiodataTemplateRenderer
              template={template}
              data={SAMPLE_BIODATA_CONTENT}
              language={previewLang}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
