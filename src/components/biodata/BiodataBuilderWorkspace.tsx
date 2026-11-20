import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Monitor,
  Printer,
  Save,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import { exportBiodataToPdf } from '../../lib/pdfExport';
import type { AiLanguage, BiodataContent } from '../../types/biodata';
import { AiWriterPanel } from './AiWriterPanel';
import { BiodataTemplateRenderer } from './BiodataTemplateRenderer';
import { PhotoUploaderModal } from './PhotoUploaderModal';
import { AdSlot } from '../layout/AdSlot';

interface BuilderWorkspaceProps {
  existingBiodataId?: number;
  initialData?: BiodataContent;
  initialTemplateSlug?: string;
  initialLanguage?: AiLanguage;
  initialTitle?: string;
}

const STEPS = [
  { id: 1, label: 'Personal' },
  { id: 2, label: 'Education & Career' },
  { id: 3, label: 'Family' },
  { id: 4, label: 'Lifestyle & AI' },
  { id: 5, label: 'Contact' },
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
  if (age < 18 || age > 99) return age > 0 ? `${age} Years` : '';
  return `${age} Years`;
}

export const BiodataBuilderWorkspace: React.FC<BuilderWorkspaceProps> = ({
  existingBiodataId,
  initialData,
  initialTemplateSlug,
  initialLanguage,
  initialTitle,
}) => {
  const {
    user,
    templates,
    draftContent,
    draftTemplateSlug,
    draftLanguage,
    setDraftContent,
    setDraftTemplateSlug,
    setDraftLanguage,
  } = useApp();

  const [biodataId, setBiodataId] = useState<number | undefined>(existingBiodataId);
  const [data, setData] = useState<BiodataContent>(initialData || draftContent);
  const [templateSlug, setTemplateSlug] = useState<string>(
    initialTemplateSlug || draftTemplateSlug || 'classic-gold'
  );
  const [language, setLanguage] = useState<AiLanguage>(initialLanguage || draftLanguage || 'English');
  const [profileTitle, setProfileTitle] = useState<string>(initialTitle || '');

  const [step, setStep] = useState<number>(1);
  const [validationError, setValidationError] = useState<string>('');
  const [saveMessage, setSaveMessage] = useState<string>('');
  const [saveError, setSaveError] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);

  const [previewDevice, setPreviewDevice] = useState<'a4' | 'desktop' | 'mobile'>('a4');
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [showFullPreviewModal, setShowFullPreviewModal] = useState(false);

  // Keep guest context draft synced when creating new
  useEffect(() => {
    if (!existingBiodataId) {
      setDraftContent(data);
      setDraftTemplateSlug(templateSlug);
      setDraftLanguage(language);
    }
  }, [data, templateSlug, language, existingBiodataId, setDraftContent, setDraftTemplateSlug, setDraftLanguage]);

  // Auto-save for logged-in users editing an existing record
  useEffect(() => {
    if (!user || !biodataId) return;
    const timer = setTimeout(async () => {
      try {
        await apiRequest(`/api/biodatas/${biodataId}`, {
          method: 'PUT',
          body: JSON.stringify({
            title: profileTitle || data.personal.fullName || 'My Biodata',
            templateSlug,
            language,
            data,
          }),
        });
        setSaveMessage('Auto-saved');
      } catch {
        // silent on background autosave
      }
    }, 1400);
    return () => clearTimeout(timer);
  }, [user, biodataId, data, templateSlug, language, profileTitle]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.slug === templateSlug) || templates[0],
    [templates, templateSlug]
  );

  const isLockedPremium =
    activeTemplate?.tier === 'premium' && (!user || user.plan !== 'premium');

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

  const validateCurrentStep = (): boolean => {
    setValidationError('');
    if (step === 1) {
      if (!data.personal.fullName.trim()) {
        setValidationError('Please enter your Full Name before continuing.');
        return false;
      }
      if (!data.personal.dateOfBirth.trim() && !data.personal.age.trim()) {
        setValidationError('Please provide your Date of Birth or Age.');
        return false;
      }
    }
    if (step === 5 && data.contact.email.trim()) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contact.email.trim())) {
        setValidationError('Please enter a valid contact email address.');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(5, s + 1));
  };

  const handlePrev = () => {
    setValidationError('');
    setStep((s) => Math.max(1, s - 1));
  };

  const handleSaveToDashboard = async () => {
    setSaveError('');
    setSaveMessage('');
    if (!user) {
      setSaveError('Please sign in or create a free account to save biodatas to your dashboard.');
      return;
    }
    if (!data.personal.fullName.trim()) {
      setSaveError('Please enter a Full Name in Step 1 before saving.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: profileTitle.trim() || `${data.personal.fullName} — Biodata`,
        templateSlug,
        language,
        data,
      };
      if (biodataId) {
        await apiRequest(`/api/biodatas/${biodataId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setSaveMessage('Saved to My Biodatas');
      } else {
        const res = await apiRequest<{ biodata: { id: number } }>('/api/biodatas', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBiodataId(res.biodata.id);
        setSaveMessage('Saved to My Biodatas');
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save biodata.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (isLockedPremium) {
      setSaveError('This template requires a Premium plan. Switch to a Free template or upgrade.');
      return;
    }
    setExporting(true);
    setSaveError('');
    try {
      await exportBiodataToPdf(
        'biodata-print-target',
        data.personal.fullName || 'marriage-biodata'
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to generate PDF.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    if (isLockedPremium) {
      setSaveError('This template requires a Premium plan. Switch to a Free template or upgrade.');
      return;
    }
    window.print();
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-8">
      {/* Top Toolbar */}
      <div className="no-print mb-6 rounded-xl border border-[#EAE0E2] bg-white p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {!existingBiodataId && (
            <div className="inline-flex items-center p-1 rounded-lg bg-[#FCF9F7] border border-[#EAE0E2]">
              <Link
                to="/simple-biodata"
                className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-600 hover:text-neutral-900 whitespace-nowrap shrink-0"
              >
                Modern Simple
              </Link>
              <Link
                to="/job-biodata"
                className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-600 hover:text-neutral-900 whitespace-nowrap shrink-0"
              >
                Job Biodata
              </Link>
              <span className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white text-[#A30D3B] shadow-sm whitespace-nowrap shrink-0">
                Full 5-Step Builder
              </span>
            </div>
          )}

          <label className="text-xs font-medium text-neutral-600">
            Template:
            <select
              value={templateSlug}
              onChange={(e) => setTemplateSlug(e.target.value)}
              className="ml-2 rounded-lg border border-[#EAE0E2] bg-white px-3 py-1.5 text-sm font-medium text-neutral-900 focus:border-[#A30D3B] focus:outline-none"
            >
              {templates.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.name} ({t.tier === 'premium' ? 'Premium' : 'Free'})
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-medium text-neutral-600">
            Language:
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as AiLanguage)}
              className="ml-2 rounded-lg border border-[#EAE0E2] bg-white px-3 py-1.5 text-sm font-medium text-neutral-900 focus:border-[#A30D3B] focus:outline-none"
            >
              <option value="English">English</option>
              <option value="Bengali">Bengali (বাংলা)</option>
              <option value="Hindi">Hindi (हिन्दी)</option>
            </select>
          </label>

          {saveMessage && (
            <span className="text-xs font-medium text-emerald-700">{saveMessage}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSaveToDashboard}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[#EAE0E2] text-neutral-800 hover:bg-[#FCF9F7] whitespace-nowrap"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Profile'}
          </button>

          <button
            type="button"
            onClick={() => setShowFullPreviewModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[#EAE0E2] text-neutral-800 hover:bg-[#FCF9F7] whitespace-nowrap"
          >
            <Eye className="w-4 h-4" /> Full Preview
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[#EAE0E2] text-neutral-800 hover:bg-[#FCF9F7] whitespace-nowrap"
          >
            <Printer className="w-4 h-4" /> Print
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> {exporting ? 'Preparing PDF...' : 'Download A4 PDF'}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="no-print mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex flex-wrap items-center justify-between gap-3">
          <span>{saveError}</span>
          {!user && (
            <Link to="/login" className="text-xs font-semibold underline text-[#A30D3B]">
              Sign In / Register
            </Link>
          )}
          {isLockedPremium && (
            <Link to="/pricing" className="text-xs font-semibold underline text-[#A30D3B]">
              Upgrade to Premium
            </Link>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Multi-step Form */}
        <div className="no-print lg:col-span-6 rounded-2xl border border-[#EAE0E2] bg-white p-5 sm:p-7 space-y-6">
          {/* Progress Steps */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-neutral-500">
              <span>Step {step} of 5</span>
              <span className="tabular-nums">{Math.round((step / 5) * 100)}% Completed</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {STEPS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setValidationError('');
                    setStep(s.id);
                  }}
                  className={`py-2 px-1 rounded-lg text-xs font-medium transition-colors truncate ${
                    step === s.id
                      ? 'bg-[#A30D3B] text-white'
                      : step > s.id
                      ? 'bg-[#FDF2F5] text-[#650624]'
                      : 'bg-[#FCF9F7] text-neutral-600 hover:bg-neutral-100'
                  }`}
                >
                  {s.id}. {s.label}
                </button>
              ))}
            </div>
          </div>

          {validationError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {validationError}
            </div>
          )}

          {/* Step 1: Personal Details */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#EAE0E2] pb-3">
                <h2 className="font-display text-2xl font-bold text-[#650624]">
                  Personal Details
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPhotoModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#A30D3B]/40 text-[#A30D3B] hover:bg-[#FDF2F5]"
                >
                  <Camera className="w-4 h-4" />
                  {data.personal.profilePhoto ? 'Edit Photo' : 'Upload Photo'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">Profile Title (Internal Label)</span>
                  <input
                    type="text"
                    value={profileTitle}
                    onChange={(e) => setProfileTitle(e.target.value)}
                    placeholder="e.g., Family Circulation — Classic Gold"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">
                    Full Name <span className="text-[#A30D3B]">*</span>
                  </span>
                  <input
                    type="text"
                    value={data.personal.fullName}
                    onChange={(e) => updatePersonal('fullName', e.target.value)}
                    placeholder="Enter candidate full name"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Gender</span>
                  <select
                    value={data.personal.gender}
                    onChange={(e) => updatePersonal('gender', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">
                    Date of Birth <span className="text-[#A30D3B]">*</span>
                  </span>
                  <input
                    type="date"
                    value={data.personal.dateOfBirth}
                    onChange={(e) => updatePersonal('dateOfBirth', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Age (Auto-calculated)</span>
                  <input
                    type="text"
                    value={data.personal.age}
                    onChange={(e) => updatePersonal('age', e.target.value)}
                    placeholder="e.g., 27 Years"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Height</span>
                  <input
                    type="text"
                    value={data.personal.height}
                    onChange={(e) => updatePersonal('height', e.target.value)}
                    placeholder="e.g., 5 ft 6 in (168 cm)"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Weight (Optional)</span>
                  <input
                    type="text"
                    value={data.personal.weight || ''}
                    onChange={(e) => updatePersonal('weight', e.target.value)}
                    placeholder="e.g., 60 kg"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Religion</span>
                  <input
                    type="text"
                    value={data.personal.religion}
                    onChange={(e) => updatePersonal('religion', e.target.value)}
                    placeholder="Optional or enter preference"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Caste / Community (Optional)</span>
                  <input
                    type="text"
                    value={data.personal.caste || ''}
                    onChange={(e) => updatePersonal('caste', e.target.value)}
                    placeholder="Leave blank to omit"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Mother Tongue</span>
                  <input
                    type="text"
                    value={data.personal.motherTongue}
                    onChange={(e) => updatePersonal('motherTongue', e.target.value)}
                    placeholder="e.g., Bengali, Hindi, Tamil"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Marital Status</span>
                  <select
                    value={data.personal.maritalStatus}
                    onChange={(e) => updatePersonal('maritalStatus', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  >
                    <option value="Never Married">Never Married</option>
                    <option value="Divorced">Divorced</option>
                    <option value="Widowed">Widowed</option>
                    <option value="Awaiting Divorce">Awaiting Divorce</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Nationality</span>
                  <input
                    type="text"
                    value={data.personal.nationality}
                    onChange={(e) => updatePersonal('nationality', e.target.value)}
                    placeholder="e.g., Indian"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Blood Group (Optional)</span>
                  <input
                    type="text"
                    value={data.personal.bloodGroup || ''}
                    onChange={(e) => updatePersonal('bloodGroup', e.target.value)}
                    placeholder="e.g., B+"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">
                    Optional Top Greeting Line (Your Choice)
                  </span>
                  <input
                    type="text"
                    value={data.personal.headerGreeting || ''}
                    onChange={(e) => updatePersonal('headerGreeting', e.target.value)}
                    placeholder="Leave blank or add your preferred blessing / greeting"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Step 2: Education and Career */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="border-b border-[#EAE0E2] pb-3">
                <h2 className="font-display text-2xl font-bold text-[#650624]">
                  Education &amp; Career
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  All fields are editable anytime; leave optional items empty to hide them.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">Highest Qualification</span>
                  <input
                    type="text"
                    value={data.educationCareer.highestQualification}
                    onChange={(e) => updateEdu('highestQualification', e.target.value)}
                    placeholder="e.g., M.Tech in Computer Science"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">School / College</span>
                  <input
                    type="text"
                    value={data.educationCareer.college}
                    onChange={(e) => updateEdu('college', e.target.value)}
                    placeholder="College name"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">University</span>
                  <input
                    type="text"
                    value={data.educationCareer.university}
                    onChange={(e) => updateEdu('university', e.target.value)}
                    placeholder="University name"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Profession / Role</span>
                  <input
                    type="text"
                    value={data.educationCareer.profession}
                    onChange={(e) => updateEdu('profession', e.target.value)}
                    placeholder="e.g., Senior Software Engineer"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Company / Organization</span>
                  <input
                    type="text"
                    value={data.educationCareer.companyName}
                    onChange={(e) => updateEdu('companyName', e.target.value)}
                    placeholder="Employer name"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Job Location</span>
                  <input
                    type="text"
                    value={data.educationCareer.jobLocation}
                    onChange={(e) => updateEdu('jobLocation', e.target.value)}
                    placeholder="e.g., Bengaluru / London"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Annual Income</span>
                  <input
                    type="text"
                    value={data.educationCareer.annualIncome}
                    onChange={(e) => updateEdu('annualIncome', e.target.value)}
                    placeholder="e.g., 18 LPA (Optional)"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">Work Experience</span>
                  <input
                    type="text"
                    value={data.educationCareer.workExperience}
                    onChange={(e) => updateEdu('workExperience', e.target.value)}
                    placeholder="e.g., 4 Years"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Step 3: Family Details */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="border-b border-[#EAE0E2] pb-3">
                <h2 className="font-display text-2xl font-bold text-[#650624]">Family Details</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Father&apos;s Name</span>
                  <input
                    type="text"
                    value={data.family.fatherName}
                    onChange={(e) => updateFamily('fatherName', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Father&apos;s Occupation</span>
                  <input
                    type="text"
                    value={data.family.fatherOccupation}
                    onChange={(e) => updateFamily('fatherOccupation', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Mother&apos;s Name</span>
                  <input
                    type="text"
                    value={data.family.motherName}
                    onChange={(e) => updateFamily('motherName', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Mother&apos;s Occupation</span>
                  <input
                    type="text"
                    value={data.family.motherOccupation}
                    onChange={(e) => updateFamily('motherOccupation', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Number of Brothers</span>
                  <input
                    type="text"
                    value={data.family.brothersCount}
                    onChange={(e) => updateFamily('brothersCount', e.target.value)}
                    placeholder="e.g., 1 (Unmarried)"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Number of Sisters</span>
                  <input
                    type="text"
                    value={data.family.sistersCount}
                    onChange={(e) => updateFamily('sistersCount', e.target.value)}
                    placeholder="e.g., 1 (Married)"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Family Type</span>
                  <select
                    value={data.family.familyType}
                    onChange={(e) => updateFamily('familyType', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  >
                    <option value="Nuclear Family">Nuclear Family</option>
                    <option value="Joint Family">Joint Family</option>
                    <option value="Extended Family">Extended Family</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Family Values</span>
                  <select
                    value={data.family.familyValues}
                    onChange={(e) => updateFamily('familyValues', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  >
                    <option value="Traditional">Traditional</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Liberal / Progressive">Liberal / Progressive</option>
                  </select>
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">Family Location / Hometown</span>
                  <input
                    type="text"
                    value={data.family.familyLocation}
                    onChange={(e) => updateFamily('familyLocation', e.target.value)}
                    placeholder="e.g., Kolkata, West Bengal"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Step 4: Lifestyle & AI Writing */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE0E2] pb-3">
                <h2 className="font-display text-2xl font-bold text-[#650624]">
                  Lifestyle &amp; Personal Note
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAiDrawer((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#FDF2F5] text-[#A30D3B] border border-[#A30D3B]/30 hover:bg-[#A30D3B] hover:text-white transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  {showAiDrawer ? 'Hide AI Assistant' : 'Open AI Biodata Writer'}
                </button>
              </div>

              {showAiDrawer && (
                <AiWriterPanel
                  biodataContext={data}
                  defaultLanguage={language}
                  onApplyText={(field, text) => {
                    updateLifestyle(field, text);
                  }}
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Hobbies</span>
                  <input
                    type="text"
                    value={data.lifestyle.hobbies}
                    onChange={(e) => updateLifestyle('hobbies', e.target.value)}
                    placeholder="e.g., Reading, classical music, hiking"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Interests</span>
                  <input
                    type="text"
                    value={data.lifestyle.interests}
                    onChange={(e) => updateLifestyle('interests', e.target.value)}
                    placeholder="e.g., Travel, photography, culinary arts"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Food Preferences</span>
                  <select
                    value={data.lifestyle.foodPreferences}
                    onChange={(e) => updateLifestyle('foodPreferences', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  >
                    <option value="Vegetarian">Vegetarian</option>
                    <option value="Eggetarian">Eggetarian</option>
                    <option value="Non-Vegetarian">Non-Vegetarian</option>
                    <option value="Vegan">Vegan</option>
                    <option value="Jain">Jain</option>
                  </select>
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
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">About Me</span>
                  <textarea
                    rows={4}
                    value={data.lifestyle.aboutMe}
                    onChange={(e) => updateLifestyle('aboutMe', e.target.value)}
                    placeholder="Share a warm summary of your personality, background, and values..."
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">
                    Partner Preferences (Optional)
                  </span>
                  <textarea
                    rows={3}
                    value={data.lifestyle.partnerPreferences || ''}
                    onChange={(e) => updateLifestyle('partnerPreferences', e.target.value)}
                    placeholder="Optional qualities you appreciate in a life partner..."
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Step 5: Contact Information */}
          {step === 5 && (
            <div className="space-y-4">
              <div className="border-b border-[#EAE0E2] pb-3">
                <h2 className="font-display text-2xl font-bold text-[#650624]">
                  Contact Information
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Contact Person</span>
                  <input
                    type="text"
                    value={data.contact.contactPerson}
                    onChange={(e) => updateContact('contactPerson', e.target.value)}
                    placeholder="e.g., Father / Self"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Mobile Number</span>
                  <input
                    type="tel"
                    value={data.contact.mobileNumber}
                    onChange={(e) => updateContact('mobileNumber', e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">Email</span>
                  <input
                    type="email"
                    value={data.contact.email}
                    onChange={(e) => updateContact('email', e.target.value)}
                    placeholder="family@example.com"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">City</span>
                  <input
                    type="text"
                    value={data.contact.city}
                    onChange={(e) => updateContact('city', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">State</span>
                  <input
                    type="text"
                    value={data.contact.state}
                    onChange={(e) => updateContact('state', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Country</span>
                  <input
                    type="text"
                    value={data.contact.country}
                    onChange={(e) => updateContact('country', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-neutral-800">Address (Optional)</span>
                  <input
                    type="text"
                    value={data.contact.address || ''}
                    onChange={(e) => updateContact('address', e.target.value)}
                    placeholder="Leave blank if you prefer sharing city only"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Step Navigation Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-[#EAE0E2]">
            <button
              type="button"
              onClick={handlePrev}
              disabled={step === 1}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-lg border border-[#EAE0E2] text-neutral-700 hover:bg-[#FCF9F7] disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" /> Previous
            </button>

            {step < 5 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white"
              >
                Next Step <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#650624] hover:bg-[#A30D3B] text-white"
              >
                <Download className="w-4 h-4" /> Download A4 PDF
              </button>
            )}
          </div>
        </div>

        {/* Right: Live Preview Canvas */}
        <div className="lg:col-span-6 space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EAE0E2] bg-white px-4 py-3">
            <span className="text-xs font-semibold text-neutral-700">
              Live Preview — {activeTemplate?.name}
            </span>
            <div className="flex items-center gap-1 bg-[#FCF9F7] p-1 rounded-lg border border-[#EAE0E2]">
              <button
                type="button"
                onClick={() => setPreviewDevice('a4')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  previewDevice === 'a4'
                    ? 'bg-white text-[#A30D3B] shadow-sm'
                    : 'text-neutral-600'
                }`}
              >
                A4 Fit
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  previewDevice === 'desktop'
                    ? 'bg-white text-[#A30D3B] shadow-sm'
                    : 'text-neutral-600'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" /> Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  previewDevice === 'mobile'
                    ? 'bg-white text-[#A30D3B] shadow-sm'
                    : 'text-neutral-600'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" /> Mobile
              </button>
            </div>
          </div>

          <div
            className={`rounded-2xl border border-[#EAE0E2] bg-[#F5F0F2] p-4 sm:p-6 overflow-x-auto flex justify-center ${
              previewDevice === 'mobile' ? 'max-w-[390px] mx-auto' : ''
            }`}
          >
            <div
              className="origin-top transition-transform"
              style={{
                width:
                  previewDevice === 'mobile'
                    ? '330px'
                    : previewDevice === 'desktop'
                    ? '635px'
                    : '556px',
                height:
                  previewDevice === 'mobile'
                    ? '470px'
                    : previewDevice === 'desktop'
                    ? '898px'
                    : '786px',
              }}
            >
              <div
                className="origin-top-left"
                style={{
                  transform:
                    previewDevice === 'mobile'
                      ? 'scale(0.415)'
                      : previewDevice === 'desktop'
                      ? 'scale(0.8)'
                      : 'scale(0.7)',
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

      {/* Offscreen crisp 1:1 A4 sheet used for print & high-DPI PDF export */}
      <div className="fixed -left-[9999px] top-0 pointer-events-none print:static print:block">
        {activeTemplate && (
          <BiodataTemplateRenderer
            id="biodata-print-target"
            template={activeTemplate}
            data={data}
            language={language}
          />
        )}
      </div>

      <AdSlot slotKey="builder_below" />

      {showPhotoModal && (
        <PhotoUploaderModal
          currentPhoto={data.personal.profilePhoto}
          onApply={(url) => updatePersonal('profilePhoto', url)}
          onClose={() => setShowPhotoModal(false)}
        />
      )}

      {showFullPreviewModal && activeTemplate && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Full A4 Biodata Preview"
        >
          <div className="relative max-w-4xl w-full bg-white rounded-2xl p-4 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#EAE0E2] pb-3">
              <h3 className="font-display text-2xl font-bold text-[#650624]">
                A4 Print Preview — {activeTemplate.name}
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
                  onClick={() => setShowFullPreviewModal(false)}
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
