import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SeoHead } from '../components/layout/SeoHead';
import { TemplateThumbnailCard } from '../components/biodata/TemplateThumbnailCard';

const DEMO_TESTIMONIALS = [
  {
    name: 'Subhankar & Raima Sen',
    role: 'Parents of Bride · Kolkata (Demo Example)',
    quote:
      'We needed both an English copy for relatives abroad and a Bengali version for elders in Kolkata. CreateBio formatted both cleanly onto a single A4 page in fifteen minutes.',
  },
  {
    name: 'Ananya Deshmukh',
    role: 'Product Manager · Pune (Demo Example)',
    quote:
      'The AI writing assistant turned my rough bullet points into a warm, grounded introduction without exaggerating a single fact or sounding overly formal.',
  },
  {
    name: 'Tariq & Farah Siddiqui',
    role: 'Family Profile · Hyderabad (Demo Example)',
    quote:
      'Having respectful layouts without forced templates made it effortless to share a crisp PDF with extended family over WhatsApp and print.',
  },
];

export const HomePage: React.FC = () => {
  const { templates, pricing, site, faqs } = useApp();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const featuredTemplates = templates.slice(0, 6);

  return (
    <div>
      <SeoHead
        title="CreateBio — Your Story. Your Biodata. Beautifully Created."
        description="Build culturally respectful, print-ready A4 marriage biodatas with 20+ customizable HTML/CSS templates, Gemini AI writing assistance in English, Bengali & Hindi, and instant PDF download."
      />

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#FFFDFC] via-[#FDF4F6] to-[#F9EFE6] border-b border-[#EAE0E2]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-7">
              <div className="space-y-4">
                <p className="text-xs font-medium tracking-[0.14em] text-[#A30D3B]">
                  createbio.store — Versatile A4 Biodata Studio
                </p>
                <h1
                  className="font-display text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-tight text-[#650624] leading-[1.06]"
                  style={{ textWrap: 'balance' }}
                >
                  Your Story. Your Biodata.{' '}
                  <span className="italic font-semibold text-[#A30D3B]">
                    Beautifully Created.
                  </span>
                </h1>
              </div>

              {/* Replaced Editorial Subheadline Style */}
              <div className="space-y-4 max-w-xl">
                <p className="text-base sm:text-[17px] text-[#3F2E34] leading-[1.65] font-normal">
                  {site.heroSubheadline}
                </p>
                <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#E5D5D9]">
                  <div>
                    <span className="block font-display text-xl font-bold text-[#650624] tabular-nums">
                      20 Designs
                    </span>
                    <span className="block text-xs text-neutral-600 mt-0.5">
                      Live HTML/CSS A4
                    </span>
                  </div>
                  <div className="border-l border-[#E5D5D9] pl-4">
                    <span className="block font-display text-xl font-bold text-[#650624]">
                      3 Scripts
                    </span>
                    <span className="block text-xs text-neutral-600 mt-0.5">
                      English, বাংলা, हिन्दी
                    </span>
                  </div>
                  <div className="border-l border-[#E5D5D9] pl-4">
                    <span className="block font-display text-xl font-bold text-[#650624]">
                      Private PDF
                    </span>
                    <span className="block text-xs text-neutral-600 mt-0.5">
                      Instant print export
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <Link
                  to="/create"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-[#A30D3B] to-[#650624] hover:from-[#8C0B32] hover:to-[#4F041B] transition-all shadow-sm whitespace-nowrap"
                >
                  Create Biodata Now <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/simple-biodata"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg text-sm font-semibold text-[#650624] border border-[#D9C6CB] bg-white/90 hover:bg-white transition-colors whitespace-nowrap"
                >
                  Modern Simple Mode
                </Link>
                <Link
                  to="/templates"
                  className="text-sm font-semibold text-[#A30D3B] hover:text-[#650624] underline underline-offset-4 whitespace-nowrap"
                >
                  Explore 20 Templates
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-2xl border border-[#DFC9A6] bg-white p-3 shadow-sm flex flex-col">
                <div className="flex-1 min-h-[300px] rounded-xl overflow-hidden border border-[#EAE0E2] bg-[#FCF9F7]">
                  <img
                    src="/assets/images/biodata_studio_banner_1795104748098.jpg"
                    alt="Burgundy leather portfolio and ivory A4 stationery sheets for personal, career, and family biodatas"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="pt-3 px-1 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
                  <span className="font-medium text-[#650624]">
                    Personal, Career &amp; Family Formats
                  </span>
                  <span className="tabular-nums">A4 Portrait · 210 × 297 mm</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three Biodata Creation Services */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-14 lg:pt-16">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-[#EAE0E2] bg-white p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#A30D3B]">
                Express Single-Screen
              </p>
              <h2 className="font-display text-2xl font-bold text-[#650624]">
                Modern Simple Biodata
              </h2>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Minimalist one-page composer for Personal, Career, or Family formats. Enter only
                essential fields and export an A4 PDF in under two minutes.
              </p>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-[#EAE0E2]">
              <span className="text-xs text-neutral-500">Single screen · Instant PDF</span>
              <Link
                to="/simple-biodata"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#A30D3B] hover:bg-[#650624] whitespace-nowrap shrink-0"
              >
                Simple Mode <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-[#EAE0E2] bg-white p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#A30D3B]">
                Career &amp; Employment
              </p>
              <h2 className="font-display text-2xl font-bold text-[#650624]">
                Job Biodata Maker
              </h2>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Dedicated A4 job biodata with academic qualification table, work experience or
                fresher mode, core skills, AI career objective, and formal declaration.
              </p>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-[#EAE0E2]">
              <span className="text-xs text-neutral-500">4 executive styles · Declaration</span>
              <Link
                to="/job-biodata"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#650624] hover:bg-[#A30D3B] whitespace-nowrap shrink-0"
              >
                Create Job Bio <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-[#EAE0E2] bg-[#FCF9F7] p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Complete Guided Service
              </p>
              <h2 className="font-display text-2xl font-bold text-[#650624]">
                Full 5-Step Builder
              </h2>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Comprehensive five-step studio covering detailed personal milestones, education,
                family background, lifestyle, and preferences across 20 templates.
              </p>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-[#EAE0E2]">
              <span className="text-xs text-neutral-500">5 steps · 20 A4 templates</span>
              <Link
                to="/create"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-[#650624] border border-[#D9C6CB] bg-white hover:bg-[#FDF4F6] whitespace-nowrap shrink-0"
              >
                Full Builder <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Section (Editorial Numbering) */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="max-w-2xl space-y-3 mb-12">
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#650624]">
            Thoughtfully engineered for modern families
          </h2>
          <p className="text-neutral-600 text-base leading-relaxed">
            Every detail from script rendering to personal data privacy is built for real family
            circulation across India and worldwide.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              num: '01. Live HTML/CSS Templates',
              desc: '20 original A4 layouts spanning classic gold frames, royal maroon sidebars, floral motifs, and crisp modern resumes.',
            },
            {
              num: '02. Multilingual AI Writer',
              desc: 'Server-side Gemini writing assistant crafts honest prose in English, Bengali, and Hindi using only your entered facts.',
            },
            {
              num: '03. Crisp A4 PDF Export',
              desc: 'Zero clipped borders or garbled Indic ligatures—ready for WhatsApp sharing or high-resolution home printing.',
            },
            {
              num: '04. Private by Architecture',
              desc: 'Your family details never appear on public links and can be edited or permanently deleted from your dashboard anytime.',
            },
          ].map((item) => (
            <div
              key={item.num}
              className="rounded-xl border border-[#EAE0E2] bg-white p-6 space-y-2.5"
            >
              <h3 className="text-base font-semibold text-[#650624]">{item.num}</h3>
              <p className="text-sm text-neutral-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Template Showcase */}
      <section className="bg-[#FCF9F7] border-y border-[#EAE0E2] py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div className="space-y-2">
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#650624]">
                Curated A4 Biodata Templates
              </h2>
              <p className="text-sm sm:text-base text-neutral-600">
                Switch designs instantaneously while keeping your family details intact.
              </p>
            </div>
            <Link
              to="/templates"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#A30D3B] hover:text-[#650624]"
            >
              Browse All 20 Templates <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {featuredTemplates.map((tpl) => (
              <TemplateThumbnailCard key={tpl.id} template={tpl} />
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-[#EAE0E2]">
            <img
              src="/src/assets/images/editorial_family_craft_1795103707665.jpg"
              alt="Family reviewing printed biodata stationery around a wooden table"
              referrerPolicy="no-referrer"
              loading="lazy"
              className="w-full h-full object-cover aspect-[4/3]"
            />
          </div>

          <div className="lg:col-span-7 space-y-6">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#650624]">
              Three deliberate steps from draft to A4 folio
            </h2>
            <div className="space-y-5">
              {[
                {
                  step: 'Step 1 — Enter Details at Your Pace',
                  body: 'Fill personal, education, family, lifestyle, and contact sections. Age calculates automatically from date of birth, and optional fields stay hidden if left blank.',
                },
                {
                  step: 'Step 2 — Refine Prose with AI Assistance',
                  body: 'Optionally polish your About Me, family introduction, or partner preferences in Simple, Traditional, Modern, or Elegant tone across three languages.',
                },
                {
                  step: 'Step 3 — Switch Templates & Export PDF',
                  body: 'Compare your live data across 20 Free and Premium templates in Desktop, Mobile, or A4 view, then download your print-ready PDF.',
                },
              ].map((row) => (
                <div key={row.step} className="border-b border-[#EAE0E2] pb-4 last:border-none">
                  <h3 className="text-base font-semibold text-neutral-900">{row.step}</h3>
                  <p className="text-sm text-neutral-600 mt-1 leading-relaxed">{row.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Preview */}
      <section className="bg-[#FCF9F7] border-y border-[#EAE0E2] py-16 lg:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#650624]">
              Transparent Free &amp; Premium Access
            </h2>
            <p className="text-sm sm:text-base text-neutral-600">
              Start building immediately for free, or unlock every heirloom template and expanded AI
              credits.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="rounded-2xl border border-[#EAE0E2] bg-white p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  For Individual Creation
                </p>
                <h3 className="font-display text-2xl font-bold text-neutral-900">Free Plan</h3>
                <p className="text-3xl font-bold text-neutral-900 tabular-nums">
                  {pricing.currencySymbol}
                  {pricing.freePrice}
                  <span className="text-sm font-normal text-neutral-500"> / forever</span>
                </p>
                <ul className="space-y-2.5 text-sm text-neutral-700 pt-2">
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#A30D3B]" /> Selected Free biodata templates
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#A30D3B]" /> Up to {pricing.freeAiLimit} AI
                    writing drafts
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#A30D3B]" /> Save up to {pricing.freeMaxBiodatas}{' '}
                    private biodatas
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#A30D3B]" /> Standard A4 PDF download
                  </li>
                </ul>
              </div>
              <Link
                to="/create"
                className="block w-full text-center px-5 py-3 rounded-lg border border-[#EAE0E2] text-sm font-semibold text-neutral-800 hover:bg-[#FCF9F7]"
              >
                Start Free
              </Link>
            </div>

            <div className="rounded-2xl border-2 border-[#A30D3B] bg-white p-7 flex flex-col justify-between space-y-6 shadow-sm">
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#A30D3B]">
                  For Families &amp; Heirloom Designs
                </p>
                <h3 className="font-display text-2xl font-bold text-[#650624]">Premium Plan</h3>
                <p className="text-3xl font-bold text-[#650624] tabular-nums">
                  {pricing.currencySymbol}
                  {pricing.premiumMonthlyPrice}
                  <span className="text-sm font-normal text-neutral-500">
                    {' '}
                    / month or {pricing.currencySymbol}
                    {pricing.premiumLifetimePrice} one-time
                  </span>
                </p>
                <ul className="space-y-2.5 text-sm text-neutral-700 pt-2">
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#A30D3B]" /> All 20 Free &amp; Premium templates
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#A30D3B]" /> {pricing.premiumAiLimit} AI
                    writing credits
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#A30D3B]" /> Save up to{' '}
                    {pricing.premiumMaxBiodatas} biodata variations
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#A30D3B]" /> Ad-free workspace &amp; priority
                    layouts
                  </li>
                </ul>
              </div>
              <Link
                to="/pricing"
                className="block w-full text-center px-5 py-3 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-sm font-semibold text-white transition-colors"
              >
                View Membership Options
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Clearly Marked Demo Testimonials */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="max-w-2xl mb-10 space-y-2">
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#650624]">
            Example Family Experiences
          </h2>
          <p className="text-xs text-neutral-500">
            Illustrative demo stories shown until verified customer reviews are published.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {DEMO_TESTIMONIALS.map((t) => (
            <blockquote
              key={t.name}
              className="rounded-xl border border-[#EAE0E2] bg-white p-6 flex flex-col justify-between space-y-4"
            >
              <p className="text-sm text-neutral-700 leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
              <footer className="pt-3 border-t border-[#EAE0E2]">
                <p className="text-sm font-semibold text-neutral-900">{t.name}</p>
                <p className="text-xs text-neutral-500">{t.role}</p>
              </footer>
            </blockquote>
          ))}
        </div>
      </section>

      {/* FAQ Section */}
      {faqs.length > 0 && (
        <section className="bg-[#FCF9F7] border-t border-[#EAE0E2] py-16 lg:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#650624] text-center mb-10">
              Frequently Asked Questions
            </h2>
            <div className="space-y-3">
              {faqs.slice(0, 6).map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#EAE0E2] bg-white overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 text-sm font-semibold text-neutral-900 hover:bg-[#FCF9F7]"
                    >
                      <span>{item.question}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-neutral-500 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-sm text-neutral-600 leading-relaxed border-t border-[#EAE0E2]/70 pt-3">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
