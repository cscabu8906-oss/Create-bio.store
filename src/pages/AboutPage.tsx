import React from 'react';
import { Link } from 'react-router-dom';
import { SeoHead } from '../components/layout/SeoHead';

export const AboutPage: React.FC = () => {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-14 space-y-12">
      <SeoHead
        title="About CreateBio — createbio.store"
        description="Learn how CreateBio crafts respectful, private, multilingual A4 marriage biodatas for families in India and worldwide."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#A30D3B]">
            About CreateBio
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#650624]">
            Your Story. Your Biodata. Beautifully Created.
          </h1>
          <p className="text-neutral-700 leading-relaxed">
            A marriage biodata is often the very first introduction between two families. Yet most
            people settle for cluttered word documents or rigid mobile templates that strip away
            warmth and individuality.
          </p>
          <p className="text-neutral-700 leading-relaxed">
            CreateBio was built for families across India and the global diaspora—combining 20
            bespoke A4 stationery templates, native Bengali, Hindi, and English typography, and a
            strictly factual AI writing assistant that helps you articulate your background with
            dignity.
          </p>
          <div className="pt-2">
            <Link
              to="/create"
              className="inline-block px-6 py-3 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-semibold"
            >
              Start Creating Your Biodata
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-[#EAE0E2]">
          <img
            src="/src/assets/images/editorial_family_craft_1795103707665.jpg"
            alt="Family reviewing marriage biodata cards around a sunlit dining table"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover aspect-[4/3]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-[#EAE0E2]">
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-[#650624]">Respectful Choice</h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            We never impose religious symbols or assumptions automatically. Every optional field,
            greeting, and template style stays under your control.
          </p>
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-[#650624]">Honest AI Prose</h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Our Gemini-powered assistant polishes tone and grammar strictly from facts you enter—it
            never invents credentials, income, or family background.
          </p>
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-bold text-[#650624]">Private Ownership</h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Personal biodata records are never published to public search links and can be deleted
            permanently from your account dashboard anytime.
          </p>
        </div>
      </div>
    </div>
  );
};
