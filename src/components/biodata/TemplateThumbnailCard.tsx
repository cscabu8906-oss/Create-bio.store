import React from 'react';
import { Link } from 'react-router-dom';
import { SAMPLE_BIODATA_CONTENT } from '../../data/templates';
import type { BiodataTemplate } from '../../types/biodata';
import { BiodataTemplateRenderer } from './BiodataTemplateRenderer';

interface TemplateThumbnailCardProps {
  template: BiodataTemplate;
  onSelect?: (slug: string) => void;
}

export const TemplateThumbnailCard: React.FC<TemplateThumbnailCardProps> = ({
  template,
  onSelect,
}) => {
  return (
    <article className="group rounded-xl border border-[#EAE0E2] bg-white overflow-hidden transition-shadow hover:shadow-md flex flex-col">
      {/* Live HTML/CSS Scaled A4 Preview */}
      <div className="relative bg-[#FCF9F7] border-b border-[#EAE0E2] h-[340px] overflow-hidden flex items-start justify-center pt-4">
        <div
          className="origin-top pointer-events-none select-none transition-transform duration-300 group-hover:scale-[0.31]"
          style={{
            width: '794px',
            height: '1123px',
            transform: 'scale(0.29)',
          }}
        >
          <BiodataTemplateRenderer
            template={template}
            data={SAMPLE_BIODATA_CONTENT}
            isThumbnailPreview
          />
        </div>
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-neutral-500">
            <span>{template.category}</span>
            <span aria-hidden="true">·</span>
            <span className={template.tier === 'premium' ? 'text-[#A30D3B] font-semibold' : ''}>
              {template.tier === 'premium' ? 'Premium' : 'Free'}
            </span>
          </div>
          <h3 className="font-display text-xl font-bold text-neutral-900">{template.name}</h3>
          <p className="text-xs text-neutral-600 leading-relaxed line-clamp-2">
            {template.description}
          </p>
        </div>

        <div className="flex items-center gap-2.5 pt-2">
          <Link
            to={`/templates/${template.slug}`}
            className="flex-1 text-center px-3 py-2 text-xs font-medium rounded-lg border border-[#EAE0E2] text-neutral-800 hover:bg-[#FCF9F7] transition-colors whitespace-nowrap"
          >
            Preview Details
          </Link>
          {onSelect ? (
            <button
              type="button"
              onClick={() => onSelect(template.slug)}
              className="flex-1 text-center px-3 py-2 text-xs font-medium rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white transition-colors whitespace-nowrap"
            >
              Use Template
            </button>
          ) : (
            <Link
              to={`/create?template=${template.slug}`}
              className="flex-1 text-center px-3 py-2 text-xs font-medium rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white transition-colors whitespace-nowrap"
            >
              Use Template
            </Link>
          )}
        </div>
      </div>
    </article>
  );
};
