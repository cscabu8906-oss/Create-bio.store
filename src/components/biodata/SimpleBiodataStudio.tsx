import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  Download,
  Eye,
  Printer,
  RotateCcw,
  Save,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DEFAULT_BIODATA_CONTENT, SAMPLE_BIODATA_CONTENT } from '../../data/templates';
import { apiRequest } from '../../lib/api';
import { exportBiodataToPdf, persistExportedBiodataAndPdf } from '../../lib/pdfExport';
import type { AiLanguage, BiodataContent } from '../../types/biodata';
import { BiodataTemplateRenderer } from './BiodataTemplateRenderer';
import { PhotoUploaderModal } from './PhotoUploaderModal';

type SimplePreset = 'personal' | 'career' | 'family';

const PRESET_CONFIG: Record<
  SimplePreset,
  {
    label: string;
    defaultTitle: Record<AiLanguage, string>;
    defaultTemplate: string;
    hint: string;
  }
> = {
  personal: {
    label: 'Personal',
    defaultTitle: {
      English: 'Personal Biodata',
      Bengali: 'ব্যক্তিগত জীবনবৃত্তান্ত',
      Hindi: 'व्यक्तिगत बायोडाटा',
    },
    defaultTemplate: 'minimal-white',
    hint: 'Clean modern format for personal profiles, introductions, and general use.',
  },
  career: {
    label: 'Career',
    defaultTitle: {
      English: 'Professional Biodata',
      Bengali: 'পেশাগত জীবনবৃত্তান্ত',
      Hindi: 'व्यावसायिक बायोडाटा',
    },
    defaultTemplate: 'modern-professional',
    hint: 'Highlights qualification, role, organization, and concise contact details.',
  },
  family: {
    label: 'Family',
    defaultTitle: {
      English: 'Biodata',
      Bengali: 'জীবনবৃত্তান্ত',
      Hindi: 'बायोडाटा',
    },
    defaultTemplate: 'elegant-burgundy',
    hint: 'Balanced single-page summary with essential personal, work, and family details.',
  },
};

const QUICK_TEMPLATES = [
  { slug: 'minimal-white', label: 'Minimal White' },
  { slug: 'modern-professional', label: 'Modern Pro' },
  { slug: 'elegant-burgundy', label: 'Burgundy' },
  { slug: 'classic-gold', label: 'Classic Gold' },
];

type OptionalKey = 'height' | 'religion' | 'income' | 'hobbies' | 'address';

const OPTIONAL_FIELDS: Array<{ key: OptionalKey; label: string }> = [
  { key: 'height', label: 'Height' },
  { key: 'religion', label: 'Religion / Community' },
  { key: 'income', label: 'Annual Income' },
  { key: 'hobbies', label: 'Hobbies' },
  { key: 'address', label: 'Full Address' },
];

function calculateAgeFromDob(dob: string): string {
  if (!dob) return '';
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age > 0 && age < 110 ? `${age} Years` : '';
}

export const SimpleBiodataStudio: React.FC = () => {
  const {
    user,
    templates,
    draftContent,
    draftTemplateSlug,
    draftLanguage,
    setDraftContent,
    setDraftTemplateSlug,
    setDraftLanguage,
    refreshUser,
  } = useApp();

  const [preset, setPreset] = useState<SimplePreset>('personal');
  const [data, setData] = useState<BiodataContent>(() => ({
    ...draftContent,
    personal: {
      ...draftContent.personal,
      documentTitle:
        draftContent.personal.documentTitle || PRESET_CONFIG.personal.defaultTitle[draftLanguage],
    },
  }));
  const [templateSlug, setTemplateSlug] = useState<string>(() => {
    const isModernDefault = QUICK_TEMPLATES.some((t) => t.slug === draftTemplateSlug);
    return isModernDefault ? draftTemplateSlug : 'minimal-white';
  });
  const [language, setLanguage] = useState<AiLanguage>(draftLanguage || 'English');
  const [biodataId, setBiodataId] = useState<number | undefined>(undefined);

  const [enabledOptionals, setEnabledOptionals] = useState<Record<OptionalKey, boolean>>({
    height: Boolean(draftContent.personal.height),
    religion: Boolean(draftContent.personal.religion || draftContent.personal.caste),
    income: Boolean(draftContent.educationCareer.annualIncome),
    hobbies: Boolean(draftContent.lifestyle.hobbies),
    address: Boolean(draftContent.contact.address),
  });

  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showFullPreview, setShowFullPreview] = useState(false);

  const [aiConsent, setAiConsent] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Keep shared draft synced so switching to 5-step builder preserves all edits
  useEffect(() => {
    setDraftContent(data);
    setDraftTemplateSlug(templateSlug);
    setDraftLanguage(language);
  }, [data, templateSlug, language, setDraftContent, setDraftTemplateSlug, setDraftLanguage]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.slug === templateSlug) || templates[0],
    [templates, templateSlug]
  );

  const isLockedPremium =
    activeTemplate?.tier === 'premium' && (!user || user.plan !== 'premium');

  const handlePresetChange = (nextPreset: SimplePreset) => {
    setPreset(nextPreset);
    const cfg = PRESET_CONFIG[nextPreset];
    setTemplateSlug(cfg.defaultTemplate);
    setData((prev) => ({
      ...prev,
      personal: {
        ...prev.personal,
        documentTitle: cfg.defaultTitle[language],
      },
    }));
  };

  const handleLanguageChange = (nextLang: AiLanguage) => {
    const currentDefaultTitles = Object.values(PRESET_CONFIG[preset].defaultTitle);
    setLanguage(nextLang);
    setData((prev) => {
      const currentDocTitle = prev.personal.documentTitle?.trim() || '';
      const shouldUpdateTitle = !currentDocTitle || currentDefaultTitles.includes(currentDocTitle);
      return {
        ...prev,
        personal: {
          ...prev.personal,
          documentTitle: shouldUpdateTitle
            ? PRESET_CONFIG[preset].defaultTitle[nextLang]
            : prev.personal.documentTitle,
        },
      };
    });
  };

  const updatePersonal = (field: keyof BiodataContent['personal'], value: string) => {
    setData((prev) => {
      const nextPersonal = { ...prev.personal, [field]: value };
      if (field === 'dateOfBirth') {
        const computed = calculateAgeFromDob(value);
        if (computed) nextPersonal.age = computed;
      }
      return { ...prev, personal: nextPersonal };
    });
  };

  const updateEdu = (field: keyof BiodataContent['educationCareer'], value: string) => {
    setData((prev) => ({
      ...prev,
      educationCareer: { ...prev.educationCareer, [field]: value },
    }));
  };

  const updateFamily = (field: keyof BiodataContent['family'], value: string) => {
    setData((prev) => ({
      ...prev,
      family: { ...prev.family, [field]: value },
    }));
  };

  const updateLifestyle = (field: keyof BiodataContent['lifestyle'], value: string) => {
    setData((prev) => ({
      ...prev,
      lifestyle: { ...prev.lifestyle, [field]: value },
    }));
  };

  const updateContact = (field: keyof BiodataContent['contact'], value: string) => {
    setData((prev) => ({
      ...prev,
      contact: { ...prev.contact, [field]: value },
    }));
  };

  const toggleOptional = (key: OptionalKey) => {
    setEnabledOptionals((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleFillSample = () => {
    setErrorMessage('');
    setStatusMessage('Sample details loaded');
    setData({
      personal: {
        ...SAMPLE_BIODATA_CONTENT.personal,
        documentTitle: PRESET_CONFIG[preset].defaultTitle[language],
        religion: '',
        caste: '',
      },
      educationCareer: {
        ...SAMPLE_BIODATA_CONTENT.educationCareer,
        annualIncome: '',
      },
      family: {
        ...DEFAULT_BIODATA_CONTENT.family,
        fatherName: SAMPLE_BIODATA_CONTENT.family.fatherName,
        motherName: SAMPLE_BIODATA_CONTENT.family.motherName,
      },
      lifestyle: {
        ...DEFAULT_BIODATA_CONTENT.lifestyle,
        languagesKnown: SAMPLE_BIODATA_CONTENT.lifestyle.languagesKnown,
        aboutMe: SAMPLE_BIODATA_CONTENT.lifestyle.aboutMe,
      },
      contact: {
        ...DEFAULT_BIODATA_CONTENT.contact,
        mobileNumber: SAMPLE_BIODATA_CONTENT.contact.mobileNumber,
        email: SAMPLE_BIODATA_CONTENT.contact.email,
        city: 'Kolkata',
        country: 'India',
      },
    });
  };

  const handleClear = () => {
    setErrorMessage('');
    setStatusMessage('Cleared draft');
    setBiodataId(undefined);
    setData({
      ...DEFAULT_BIODATA_CONTENT,
      personal: {
        ...DEFAULT_BIODATA_CONTENT.personal,
        documentTitle: PRESET_CONFIG[preset].defaultTitle[language],
      },
      family: {
        ...DEFAULT_BIODATA_CONTENT.family,
      },
      lifestyle: {
        ...DEFAULT_BIODATA_CONTENT.lifestyle,
      },
      contact: {
        ...DEFAULT_BIODATA_CONTENT.contact,
        country: '',
      },
    });
  };

  const handlePolishWithAi = async () => {
    setAiError('');
    if (!aiConsent) {
      setAiError('Please tick the consent box above before polishing with AI.');
      return;
    }
    setAiLoading(true);
    try {
      const compactSection = (obj: object | undefined) => {
        if (!obj) return undefined;
        const entries = Object.entries(obj).filter(
          ([k, v]) => k !== 'profilePhoto' && typeof v === 'string' && v.trim() !== ''
        );
        return entries.length > 0 ? Object.fromEntries(entries) : undefined;
      };
      const res = await apiRequest<{ text: string }>('/api/ai/generate', {
        method: 'POST',
        retryOnGateway: true,
        body: JSON.stringify({
          taskType: 'about_me',
          styleTone: 'Modern',
          language,
          sourceText: data.lifestyle.aboutMe,
          biodataContext: {
            personal: compactSection(data.personal),
            educationCareer: compactSection(data.educationCareer),
            family: compactSection(data.family),
            lifestyle: compactSection(data.lifestyle),
            contact: compactSection(data.contact),
          },
          aiConsent: true,
        }),
      });
      updateLifestyle('aboutMe', res.text);
      if (user) {
        await refreshUser();
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to polish bio right now.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSave = async () => {
    setErrorMessage('');
    setStatusMessage('');
    if (!user) {
      setErrorMessage('Sign in to save your biodata to your dashboard, or download PDF free right away.');
      return;
    }
    if (!data.personal.fullName.trim()) {
      setErrorMessage('Please enter Full Name before saving.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: `${data.personal.fullName.trim()} — ${PRESET_CONFIG[preset].label} Biodata`,
        templateSlug,
        language,
        data,
      };
      if (biodataId) {
        await apiRequest(`/api/biodatas/${biodataId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        const res = await apiRequest<{ biodata: { id: number } }>('/api/biodatas', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBiodataId(res.biodata.id);
      }
      setStatusMessage('Saved to My Biodatas');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save biodata.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (isLockedPremium) {
      setErrorMessage('Selected template requires Premium. Switch to a Free template or upgrade.');
      return;
    }
    setErrorMessage('');
    setStatusMessage('');
    setExporting(true);
    try {
      const pdfResult = await exportBiodataToPdf(
        'simple-biodata-print-target',
        data.personal.fullName || 'simple-biodata'
      );
      if (user) {
        const displayName = data.personal.fullName.trim() || 'Simple';
        const persisted = await persistExportedBiodataAndPdf({
          fileName: pdfResult.fileName,
          pdfDataUrl: pdfResult.pdfDataUrl,
          existingBiodataId: biodataId,
          profilePayload: {
            title: `${displayName} — ${PRESET_CONFIG[preset].label} Biodata`,
            templateSlug,
            language,
            data,
          },
        });
        if (persisted.savedBiodataId) {
          setBiodataId(persisted.savedBiodataId);
        }
        setStatusMessage(
          persisted.profileSaveError
            ? 'PDF saved to Documents (profile quota full)'
            : 'PDF downloaded & auto-saved to Dashboard'
        );
      } else {
        setStatusMessage('PDF downloaded. Sign in to auto-save PDFs to your Dashboard.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to export PDF.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    if (isLockedPremium) {
      setErrorMessage('Selected template requires Premium. Switch to a Free template or upgrade.');
      return;
    }
    window.print();
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-8">
      {/* Workspace Mode & Action Bar */}
      <div className="no-print mb-6 rounded-xl border border-[#EAE0E2] bg-white p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex items-center p-1 rounded-lg bg-[#FCF9F7] border border-[#EAE0E2]">
            <span className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white text-[#A30D3B] shadow-sm whitespace-nowrap shrink-0">
              Modern Simple
            </span>
            <Link
              to="/job-biodata"
              className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-600 hover:text-neutral-900 whitespace-nowrap shrink-0"
            >
              Job Biodata
            </Link>
            <Link
              to="/create"
              className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-600 hover:text-neutral-900 whitespace-nowrap shrink-0"
            >
              Full 5-Step Builder
            </Link>
          </div>

          <label className="text-xs font-medium text-neutral-600 flex items-center gap-2">
            <span>Language</span>
            <select
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value as AiLanguage)}
              className="rounded-lg border border-[#EAE0E2] bg-white px-3 py-1.5 text-sm font-medium text-neutral-900 focus:border-[#A30D3B] focus:outline-none"
            >
              <option value="English">English</option>
              <option value="Bengali">Bengali (বাংলা)</option>
              <option value="Hindi">Hindi (हिन्दी)</option>
            </select>
          </label>

          {statusMessage && (
            <span className="text-xs font-medium text-emerald-700">{statusMessage}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[#EAE0E2] text-neutral-800 hover:bg-[#FCF9F7] whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save'}
          </button>

          <button
            type="button"
            onClick={() => setShowFullPreview(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[#EAE0E2] text-neutral-800 hover:bg-[#FCF9F7] whitespace-nowrap shrink-0"
          >
            <Eye className="w-4 h-4" /> Full Preview
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[#EAE0E2] text-neutral-800 hover:bg-[#FCF9F7] whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" /> Print
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" /> {exporting ? 'Generating...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="no-print mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-4">
          <span>{errorMessage}</span>
          {!user && (
            <Link to="/login" className="text-xs font-semibold underline shrink-0">
              Sign In
            </Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Express Single-Screen Form */}
        <div className="no-print lg:col-span-6 rounded-2xl border border-[#EAE0E2] bg-white p-5 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#EAE0E2]">
            <div className="space-y-1">
              <h1 className="font-display text-3xl font-bold text-[#650624]">
                Modern Simple Biodata
              </h1>
              <p className="text-xs text-neutral-600">
                Single-screen express creator — enter only what you need and export in seconds.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFillSample}
                className="px-3 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-700 hover:bg-[#FCF9F7] whitespace-nowrap"
              >
                Load Sample
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-600 hover:bg-[#FCF9F7] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Clear
              </button>
            </div>
          </div>

          {/* Purpose Preset Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Biodata Format
              </span>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#FCF9F7] border border-[#EAE0E2]">
                {(['personal', 'career', 'family'] as SimplePreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePresetChange(p)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      preset === p
                        ? 'bg-white text-[#A30D3B] shadow-sm font-semibold'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {PRESET_CONFIG[p].label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-neutral-500">{PRESET_CONFIG[preset].hint}</p>
          </div>

          {/* 01. Identity & Portrait */}
          <section className="space-y-4 pt-4 border-t border-[#EAE0E2]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#650624]">01. Identity &amp; Portrait</h2>
              <button
                type="button"
                onClick={() => setShowPhotoModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-700 hover:bg-[#FCF9F7]"
              >
                <Camera className="w-3.5 h-3.5" />
                {data.personal.profilePhoto ? 'Change Photo' : 'Add Photo'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Full Name *</span>
                <input
                  type="text"
                  value={data.personal.fullName}
                  onChange={(e) => updatePersonal('fullName', e.target.value)}
                  placeholder="e.g., Ananya Sen"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Document Heading</span>
                <input
                  type="text"
                  value={data.personal.documentTitle || ''}
                  onChange={(e) => updatePersonal('documentTitle', e.target.value)}
                  placeholder="e.g., Personal Biodata"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Date of Birth</span>
                <input
                  type="date"
                  value={data.personal.dateOfBirth}
                  onChange={(e) => updatePersonal('dateOfBirth', e.target.value)}
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Age</span>
                  <input
                    type="text"
                    value={data.personal.age}
                    onChange={(e) => updatePersonal('age', e.target.value)}
                    placeholder="Auto / 26 Years"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Gender</span>
                  <select
                    value={data.personal.gender}
                    onChange={(e) => updatePersonal('gender', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Prefer not to say">Other / Omit</option>
                  </select>
                </label>
              </div>
            </div>
          </section>

          {/* 02. Education & Work */}
          <section className="space-y-4 pt-4 border-t border-[#EAE0E2]">
            <h2 className="text-sm font-semibold text-[#650624]">02. Education &amp; Work</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Qualification / Degree</span>
                <input
                  type="text"
                  value={data.educationCareer.highestQualification}
                  onChange={(e) => updateEdu('highestQualification', e.target.value)}
                  placeholder="e.g., B.Tech in Computer Science"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Profession / Role</span>
                <input
                  type="text"
                  value={data.educationCareer.profession}
                  onChange={(e) => updateEdu('profession', e.target.value)}
                  placeholder="e.g., Product Designer"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Organization / Company</span>
                <input
                  type="text"
                  value={data.educationCareer.companyName}
                  onChange={(e) => updateEdu('companyName', e.target.value)}
                  placeholder="e.g., Studio North"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Languages Known</span>
                <input
                  type="text"
                  value={data.lifestyle.languagesKnown}
                  onChange={(e) => updateLifestyle('languagesKnown', e.target.value)}
                  placeholder="e.g., English, Bengali, Hindi"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>
            </div>
          </section>

          {/* 03. Family & Contact */}
          <section className="space-y-4 pt-4 border-t border-[#EAE0E2]">
            <h2 className="text-sm font-semibold text-[#650624]">03. Family &amp; Contact</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Father&apos;s Name</span>
                <input
                  type="text"
                  value={data.family.fatherName}
                  onChange={(e) => updateFamily('fatherName', e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Mother&apos;s Name</span>
                <input
                  type="text"
                  value={data.family.motherName}
                  onChange={(e) => updateFamily('motherName', e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Mobile / Phone</span>
                <input
                  type="tel"
                  value={data.contact.mobileNumber}
                  onChange={(e) => updateContact('mobileNumber', e.target.value)}
                  placeholder="+91 98000 00000"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Email</span>
                <input
                  type="email"
                  value={data.contact.email}
                  onChange={(e) => updateContact('email', e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium text-neutral-800">City &amp; Country</span>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={data.contact.city}
                    onChange={(e) => updateContact('city', e.target.value)}
                    placeholder="City (e.g., Coochbehar)"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={data.contact.country}
                    onChange={(e) => updateContact('country', e.target.value)}
                    placeholder="Country (e.g., India)"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </div>
              </label>
            </div>
          </section>

          {/* 04. Short Bio & AI Polish */}
          <section className="space-y-3 pt-4 border-t border-[#EAE0E2]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#650624]">04. Short Introduction</h2>
              <button
                type="button"
                onClick={handlePolishWithAi}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#A30D3B] border border-[#DFC6CD] bg-[#FDF4F6] hover:bg-[#FAE8ED] disabled:opacity-50 whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {aiLoading ? 'Polishing...' : 'Polish with AI'}
              </button>
            </div>

            <textarea
              rows={3}
              value={data.lifestyle.aboutMe}
              onChange={(e) => updateLifestyle('aboutMe', e.target.value)}
              placeholder="Write a brief 2–3 line introduction, or type rough notes and click Polish with AI..."
              className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 text-sm focus:border-[#A30D3B] focus:outline-none"
            />

            <label className="flex items-start gap-2 text-xs text-neutral-600 cursor-pointer">
              <input
                type="checkbox"
                checked={aiConsent}
                onChange={(e) => setAiConsent(e.target.checked)}
                className="mt-0.5 accent-[#A30D3B] w-4 h-4 shrink-0"
              />
              <span>
                Allow server-side AI assistant to polish this short bio using my entered fields.
              </span>
            </label>

            {aiError && <p className="text-xs text-red-700">{aiError}</p>}
          </section>

          {/* 05. Optional Add-ons */}
          <section className="space-y-4 pt-4 border-t border-[#EAE0E2]">
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 block">
                Optional Extra Fields
              </span>
              <div className="flex flex-wrap gap-2">
                {OPTIONAL_FIELDS.map((item) => {
                  const active = enabledOptionals[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleOptional(item.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        active
                          ? 'border-[#A30D3B] bg-[#FDF4F6] text-[#A30D3B]'
                          : 'border-[#EAE0E2] bg-white text-neutral-700 hover:bg-[#FCF9F7]'
                      }`}
                    >
                      {active ? `− ${item.label}` : `+ ${item.label}`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              {enabledOptionals.height && (
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Height</span>
                  <input
                    type="text"
                    value={data.personal.height}
                    onChange={(e) => updatePersonal('height', e.target.value)}
                    placeholder="e.g., 5 ft 7 in"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              )}
              {enabledOptionals.religion && (
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Religion / Community</span>
                  <input
                    type="text"
                    value={data.personal.religion}
                    onChange={(e) => updatePersonal('religion', e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              )}
              {enabledOptionals.income && (
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Annual Income</span>
                  <input
                    type="text"
                    value={data.educationCareer.annualIncome}
                    onChange={(e) => updateEdu('annualIncome', e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              )}
              {enabledOptionals.hobbies && (
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Hobbies</span>
                  <input
                    type="text"
                    value={data.lifestyle.hobbies}
                    onChange={(e) => updateLifestyle('hobbies', e.target.value)}
                    placeholder="e.g., Reading, Photography"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              )}
              {enabledOptionals.address && (
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">Full Address</span>
                  <input
                    type="text"
                    value={data.contact.address || ''}
                    onChange={(e) => updateContact('address', e.target.value)}
                    placeholder="Street, Area, Pin Code"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              )}
            </div>

            <div className="pt-3 border-t border-[#EAE0E2] flex flex-wrap items-center justify-between gap-3">
              <Link
                to="/create"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A30D3B] hover:text-[#650624]"
              >
                <Sparkles className="w-3.5 h-3.5" /> Need partner preferences or extended family?
                Open Full 5-Step Builder
              </Link>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#A30D3B] hover:bg-[#650624]"
              >
                <Download className="w-4 h-4" /> Download A4 PDF
              </button>
            </div>
          </section>
        </div>

        {/* Right: Quick Template Swatches + Live Sticky A4 Preview */}
        <div className="lg:col-span-6 space-y-4 lg:sticky lg:top-20">
          <div className="no-print rounded-xl border border-[#EAE0E2] bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-neutral-700">
                Modern Layout — {activeTemplate?.name}
              </span>
              <select
                value={templateSlug}
                onChange={(e) => setTemplateSlug(e.target.value)}
                aria-label="Choose biodata template"
                className="rounded-lg border border-[#EAE0E2] bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 focus:border-[#A30D3B] focus:outline-none"
              >
                {templates.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name} ({t.tier === 'premium' ? 'Premium' : 'Free'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {QUICK_TEMPLATES.map((qt) => {
                const active = templateSlug === qt.slug;
                return (
                  <button
                    key={qt.slug}
                    type="button"
                    onClick={() => setTemplateSlug(qt.slug)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[#A30D3B] bg-[#FDF4F6] text-[#A30D3B] font-semibold'
                        : 'border-[#EAE0E2] text-neutral-700 hover:bg-[#FCF9F7]'
                    }`}
                  >
                    {qt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#EAE0E2] bg-[#F5F0F2] p-4 sm:p-6 overflow-x-auto flex justify-center">
            <div className="origin-top" style={{ width: '556px', height: '786px' }}>
              <div
                className="origin-top-left"
                style={{
                  transform: 'scale(0.7)',
                  width: '794px',
                  height: '1123px',
                }}
              >
                {activeTemplate && (
                  <BiodataTemplateRenderer
                    template={activeTemplate}
                    data={data}
                    language={language}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Offscreen crisp 1:1 A4 sheet for PDF & Print */}
      <div className="fixed -left-[9999px] top-0 pointer-events-none print:static print:block">
        {activeTemplate && (
          <BiodataTemplateRenderer
            id="simple-biodata-print-target"
            template={activeTemplate}
            data={data}
            language={language}
          />
        )}
      </div>

      {showPhotoModal && (
        <PhotoUploaderModal
          currentPhoto={data.personal.profilePhoto}
          onApply={(url) => updatePersonal('profilePhoto', url)}
          onClose={() => setShowPhotoModal(false)}
        />
      )}

      {showFullPreview && activeTemplate && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Full A4 Preview"
        >
          <div className="relative max-w-4xl w-full bg-white rounded-2xl p-4 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#EAE0E2] pb-3">
              <h3 className="font-display text-2xl font-bold text-[#650624]">
                A4 Preview — {activeTemplate.name}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#A30D3B] text-white hover:bg-[#650624]"
                >
                  <Download className="w-4 h-4" /> {exporting ? 'Exporting...' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowFullPreview(false)}
                  className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100"
                  aria-label="Close preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="overflow-x-auto flex justify-center bg-[#FCF9F7] p-4 rounded-xl">
              <BiodataTemplateRenderer
                template={activeTemplate}
                data={data}
                language={language}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
