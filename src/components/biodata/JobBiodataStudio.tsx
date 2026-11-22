import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  Download,
  Eye,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DEFAULT_BIODATA_CONTENT } from '../../data/templates';
import { apiRequest } from '../../lib/api';
import { exportBiodataToPdf, persistExportedBiodataAndPdf } from '../../lib/pdfExport';
import type {
  AiLanguage,
  BiodataContent,
  JobBiodataData,
  JobBiodataStyle,
} from '../../types/biodata';
import { JobBiodataRenderer } from './JobBiodataRenderer';
import { PhotoUploaderModal } from './PhotoUploaderModal';

interface JobBiodataStudioProps {
  existingBiodataId?: number;
  initialJobData?: JobBiodataData;
  initialLanguage?: AiLanguage;
}

const DEFAULT_DECLARATIONS: Record<AiLanguage, string> = {
  English:
    'I hereby declare that all the information stated above is true and complete to the best of my knowledge and belief.',
  Bengali:
    'আমি এতদ্বারা ঘোষণা করছি যে উপরে প্রদত্ত সমস্ত তথ্য আমার জ্ঞান ও বিশ্বাসমতে সম্পূর্ণ সত্য এবং নির্ভুল।',
  Hindi:
    'मैं एतद्द्वारा घोषणा करता/करती हूं कि ऊपर दी गई सभी जानकारी मेरी सर्वोत्तम जानकारी और विश्वास के अनुसार सत्य और पूर्ण है।',
};

const DEFAULT_TITLES: Record<AiLanguage, string> = {
  English: 'Job Biodata',
  Bengali: 'চাকরির জীবনবৃত্তান্ত',
  Hindi: 'नौकरी बायोडाटा',
};

const STYLE_OPTIONS: Array<{ value: JobBiodataStyle; label: string }> = [
  { value: 'executive-slate', label: 'Executive Slate' },
  { value: 'classic-burgundy', label: 'Classic Burgundy' },
  { value: 'minimal-ink', label: 'Minimal Ink' },
  { value: 'academic-emerald', label: 'Academic Emerald' },
];

function createEmptyJobData(lang: AiLanguage = 'English'): JobBiodataData {
  return {
    documentTitle: DEFAULT_TITLES[lang],
    style: 'executive-slate',
    fullName: '',
    targetRole: '',
    profilePhoto: '',
    objective: '',
    isFresher: false,
    dateOfBirth: '',
    age: '',
    gender: 'Male',
    nationality: 'Indian',
    maritalStatus: '',
    languagesKnown: '',
    fatherName: '',
    mobileNumber: '',
    email: '',
    city: '',
    state: '',
    country: 'India',
    address: '',
    skills: '',
    certifications: '',
    education: [
      {
        id: 'edu-1',
        degree: '',
        institution: '',
        year: '',
        score: '',
      },
    ],
    experience: [
      {
        id: 'exp-1',
        role: '',
        company: '',
        duration: '',
        highlights: '',
      },
    ],
    includeDeclaration: true,
    declarationText: DEFAULT_DECLARATIONS[lang],
    declarationPlace: '',
  };
}

const SAMPLE_JOB_DATA: JobBiodataData = {
  documentTitle: 'Job Biodata',
  style: 'executive-slate',
  fullName: 'Rohan Bhattacharya',
  targetRole: 'Senior Accounts & Operations Executive',
  profilePhoto: '',
  objective:
    'Detail-oriented commerce graduate with 4+ years of accounting, GST reconciliation, and operations coordination experience seeking a growth-focused executive role.',
  isFresher: false,
  dateOfBirth: '1997-04-18',
  age: '29 Years',
  gender: 'Male',
  nationality: 'Indian',
  maritalStatus: 'Unmarried',
  languagesKnown: 'English, Bengali, Hindi',
  fatherName: 'Debabrata Bhattacharya',
  mobileNumber: '+91 98300 00000',
  email: 'rohan.bhattacharya.sample@example.com',
  city: 'Coochbehar',
  state: 'West Bengal',
  country: 'India',
  address: 'Station Road, Coochbehar, West Bengal - 736101',
  skills: 'Tally Prime, GST Filing, MS Excel (Advanced), Financial Reconciliation, Payroll Support',
  certifications: 'Certified Industrial Accountant (ICA), NISM Series V-A',
  education: [
    {
      id: 'edu-s1',
      degree: 'B.Com (Honours in Accounting & Finance)',
      institution: 'Cooch Behar Panchanan Barma University',
      year: '2018',
      score: '72.4%',
    },
    {
      id: 'edu-s2',
      degree: 'Higher Secondary (Commerce)',
      institution: 'WBCHSE',
      year: '2015',
      score: '81.0%',
    },
  ],
  experience: [
    {
      id: 'exp-s1',
      role: 'Accounts Executive',
      company: 'North Bengal Agro Logistics Pvt. Ltd.',
      duration: 'Jun 2022 – Present',
      highlights:
        'Managed monthly GST returns, vendor ledger reconciliation, invoicing, and audit readiness.',
    },
    {
      id: 'exp-s2',
      role: 'Junior Accountant',
      company: 'Sen & Associates Chartered Accountants',
      duration: 'Aug 2019 – May 2022',
      highlights:
        'Prepared trial balances, TDS filings, and client bookkeeping using Tally Prime.',
    },
  ],
  includeDeclaration: true,
  declarationText: DEFAULT_DECLARATIONS.English,
  declarationPlace: 'Coochbehar',
};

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
  return age > 0 && age < 100 ? `${age} Years` : '';
}

export const JobBiodataStudio: React.FC<JobBiodataStudioProps> = ({
  existingBiodataId,
  initialJobData,
  initialLanguage = 'English',
}) => {
  const { user, refreshUser } = useApp();
  const [biodataId, setBiodataId] = useState<number | undefined>(existingBiodataId);
  const [language, setLanguage] = useState<AiLanguage>(initialLanguage);
  const [job, setJob] = useState<JobBiodataData>(() => initialJobData || createEmptyJobData(initialLanguage));

  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showFullPreview, setShowFullPreview] = useState(false);

  const [aiConsent, setAiConsent] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const updateField = <K extends keyof JobBiodataData>(field: K, value: JobBiodataData[K]) => {
    setJob((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'dateOfBirth' && typeof value === 'string') {
        const computed = calculateAgeFromDob(value);
        if (computed) next.age = computed;
      }
      return next;
    });
  };

  const handleLanguageChange = (nextLang: AiLanguage) => {
    setLanguage(nextLang);
    setJob((prev) => ({
      ...prev,
      documentTitle: Object.values(DEFAULT_TITLES).includes(prev.documentTitle)
        ? DEFAULT_TITLES[nextLang]
        : prev.documentTitle,
      declarationText: Object.values(DEFAULT_DECLARATIONS).includes(prev.declarationText)
        ? DEFAULT_DECLARATIONS[nextLang]
        : prev.declarationText,
    }));
  };

  const addEducationRow = () => {
    setJob((prev) => ({
      ...prev,
      education: [
        ...prev.education,
        { id: `edu-${Date.now()}`, degree: '', institution: '', year: '', score: '' },
      ],
    }));
  };

  const updateEducationRow = (id: string, field: 'degree' | 'institution' | 'year' | 'score', value: string) => {
    setJob((prev) => ({
      ...prev,
      education: prev.education.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    }));
  };

  const removeEducationRow = (id: string) => {
    setJob((prev) => ({
      ...prev,
      education: prev.education.length > 1 ? prev.education.filter((r) => r.id !== id) : prev.education,
    }));
  };

  const addExperienceRow = () => {
    setJob((prev) => ({
      ...prev,
      experience: [
        ...prev.experience,
        { id: `exp-${Date.now()}`, role: '', company: '', duration: '', highlights: '' },
      ],
    }));
  };

  const updateExperienceRow = (
    id: string,
    field: 'role' | 'company' | 'duration' | 'highlights',
    value: string
  ) => {
    setJob((prev) => ({
      ...prev,
      experience: prev.experience.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    }));
  };

  const removeExperienceRow = (id: string) => {
    setJob((prev) => ({
      ...prev,
      experience: prev.experience.length > 1 ? prev.experience.filter((r) => r.id !== id) : prev.experience,
    }));
  };

  const handleGenerateObjective = async () => {
    setAiError('');
    if (!aiConsent) {
      setAiError('Please confirm consent above before generating your career objective.');
      return;
    }
    setAiLoading(true);
    try {
      const compactJobContext = {
        fullName: job.fullName,
        targetRole: job.targetRole,
        isFresher: job.isFresher ? 'Fresher' : 'Experienced',
        skills: job.skills,
        certifications: job.certifications,
        education: job.education
          .filter((e) => e.degree.trim())
          .map((e) => `${e.degree} (${e.institution} ${e.year})`.trim()),
        experience: job.isFresher
          ? []
          : job.experience
              .filter((e) => e.role.trim() || e.company.trim())
              .map((e) => `${e.role} at ${e.company} (${e.duration})`.trim()),
      };
      const res = await apiRequest<{ text: string }>('/api/ai/generate', {
        method: 'POST',
        retryOnGateway: true,
        body: JSON.stringify({
          taskType: 'job_objective',
          styleTone: 'Professional',
          language,
          sourceText: job.objective,
          biodataContext: {
            jobProfile: compactJobContext,
          },
          aiConsent: true,
        }),
      });
      updateField('objective', res.text);
      if (user) {
        await refreshUser();
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate career objective.');
    } finally {
      setAiLoading(false);
    }
  };

  const buildJobProfilePayload = () => {
    const wrappedContent: BiodataContent = {
      ...DEFAULT_BIODATA_CONTENT,
      personal: {
        ...DEFAULT_BIODATA_CONTENT.personal,
        fullName: job.fullName,
        gender: job.gender,
        dateOfBirth: job.dateOfBirth,
        age: job.age,
        nationality: job.nationality,
        maritalStatus: job.maritalStatus || '',
        profilePhoto: job.profilePhoto,
        documentTitle: job.documentTitle,
      },
      educationCareer: {
        ...DEFAULT_BIODATA_CONTENT.educationCareer,
        highestQualification: job.education[0]?.degree || '',
        profession: job.targetRole,
      },
      contact: {
        ...DEFAULT_BIODATA_CONTENT.contact,
        mobileNumber: job.mobileNumber,
        email: job.email,
        city: job.city,
        state: job.state,
        country: job.country,
        address: job.address,
      },
      jobProfile: job,
    };

    const safeName = job.fullName.trim() || 'Job Candidate';
    return {
      title: `${safeName} — ${job.targetRole.trim() || 'Job Biodata'}`,
      templateSlug: 'modern-professional',
      language,
      data: wrappedContent,
    };
  };

  const handleSave = async () => {
    setErrorMessage('');
    setStatusMessage('');
    if (!user) {
      setErrorMessage('Sign in to save your job biodata to your dashboard, or download PDF free anytime.');
      return;
    }
    if (!job.fullName.trim()) {
      setErrorMessage('Please enter your Full Name before saving.');
      return;
    }
    setSaving(true);
    try {
      const payload = buildJobProfilePayload();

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
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save job biodata.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    setErrorMessage('');
    setStatusMessage('');
    setExporting(true);
    try {
      const pdfResult = await exportBiodataToPdf(
        'job-biodata-print-target',
        job.fullName ? `${job.fullName}-job-biodata` : 'job-biodata'
      );
      if (user) {
        const persisted = await persistExportedBiodataAndPdf({
          fileName: pdfResult.fileName,
          pdfDataUrl: pdfResult.pdfDataUrl,
          existingBiodataId: biodataId,
          profilePayload: buildJobProfilePayload(),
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

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-8">
      {/* Workspace Mode & Action Bar */}
      <div className="no-print mb-6 rounded-xl border border-[#EAE0E2] bg-white p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {!existingBiodataId && (
            <div className="inline-flex items-center p-1 rounded-lg bg-[#FCF9F7] border border-[#EAE0E2]">
              <Link
                to="/simple-biodata"
                className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-600 hover:text-neutral-900 whitespace-nowrap shrink-0"
              >
                Modern Simple
              </Link>
              <span className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white text-[#A30D3B] shadow-sm whitespace-nowrap shrink-0">
                Job Biodata
              </span>
              <Link
                to="/create"
                className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-600 hover:text-neutral-900 whitespace-nowrap shrink-0"
              >
                Full 5-Step Builder
              </Link>
            </div>
          )}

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
            onClick={() => window.print()}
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
        {/* Left: Job Biodata Form */}
        <div className="no-print lg:col-span-6 rounded-2xl border border-[#EAE0E2] bg-white p-5 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#EAE0E2]">
            <div className="space-y-1">
              <h1 className="font-display text-3xl font-bold text-[#650624]">
                Job Biodata Maker
              </h1>
              <p className="text-xs text-neutral-600">
                Print-ready A4 career &amp; employment biodata with structured qualification table and
                declaration.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStatusMessage('Sample job biodata loaded');
                  setJob({ ...SAMPLE_JOB_DATA, style: job.style });
                }}
                className="px-3 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-700 hover:bg-[#FCF9F7] whitespace-nowrap"
              >
                Load Sample
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusMessage('Cleared draft');
                  setJob(createEmptyJobData(language));
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-600 hover:bg-[#FCF9F7] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Clear
              </button>
            </div>
          </div>

          {/* 01. Candidate & Target Role */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#650624]">
                01. Candidate &amp; Target Role
              </h2>
              <button
                type="button"
                onClick={() => setShowPhotoModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-700 hover:bg-[#FCF9F7]"
              >
                <Camera className="w-3.5 h-3.5" />
                {job.profilePhoto ? 'Change Photo' : 'Add Photo'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Full Name *</span>
                <input
                  type="text"
                  value={job.fullName}
                  onChange={(e) => updateField('fullName', e.target.value)}
                  placeholder="e.g., Rohan Bhattacharya"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Role / Post Applied For *</span>
                <input
                  type="text"
                  value={job.targetRole}
                  onChange={(e) => updateField('targetRole', e.target.value)}
                  placeholder="e.g., Accounts Executive / Software Engineer"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Document Heading</span>
                <input
                  type="text"
                  value={job.documentTitle}
                  onChange={(e) => updateField('documentTitle', e.target.value)}
                  placeholder="Job Biodata"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Mobile Number</span>
                <input
                  type="tel"
                  value={job.mobileNumber}
                  onChange={(e) => updateField('mobileNumber', e.target.value)}
                  placeholder="+91 98300 00000"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Email Address</span>
                <input
                  type="email"
                  value={job.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">City</span>
                  <input
                    type="text"
                    value={job.city}
                    onChange={(e) => updateField('city', e.target.value)}
                    placeholder="City"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Country</span>
                  <input
                    type="text"
                    value={job.country}
                    onChange={(e) => updateField('country', e.target.value)}
                    placeholder="India"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          </section>

          {/* 02. Career Objective + AI Writer */}
          <section className="space-y-3 pt-4 border-t border-[#EAE0E2]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#650624]">02. Career Objective</h2>
              <button
                type="button"
                onClick={handleGenerateObjective}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#A30D3B] border border-[#DFC6CD] bg-[#FDF4F6] hover:bg-[#FAE8ED] disabled:opacity-50 whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {aiLoading ? 'Generating...' : 'Generate Objective with AI'}
              </button>
            </div>

            <textarea
              rows={3}
              value={job.objective}
              onChange={(e) => updateField('objective', e.target.value)}
              placeholder="Write a 2–3 sentence career objective, or fill your target role & skills and click Generate Objective with AI..."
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
                Allow server-side AI assistant to draft my career objective from entered job facts.
              </span>
            </label>
            {aiError && <p className="text-xs text-red-700">{aiError}</p>}
          </section>

          {/* 03. Academic Qualifications */}
          <section className="space-y-3 pt-4 border-t border-[#EAE0E2]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#650624]">03. Academic Qualifications</h2>
              <button
                type="button"
                onClick={addEducationRow}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-700 hover:bg-[#FCF9F7]"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>

            <div className="space-y-3">
              {job.education.map((edu, index) => (
                <div
                  key={edu.id}
                  className="p-3.5 rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-600 tabular-nums">
                      Qualification #{index + 1}
                    </span>
                    {job.education.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeEducationRow(edu.id)}
                        className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <input
                      type="text"
                      value={edu.degree}
                      onChange={(e) => updateEducationRow(edu.id, 'degree', e.target.value)}
                      placeholder="Degree / Exam (e.g. B.Com, 12th)"
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 focus:border-[#A30D3B] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={edu.institution}
                      onChange={(e) => updateEducationRow(edu.id, 'institution', e.target.value)}
                      placeholder="University / Board / School"
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 focus:border-[#A30D3B] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={edu.year}
                      onChange={(e) => updateEducationRow(edu.id, 'year', e.target.value)}
                      placeholder="Passing Year (e.g. 2022)"
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 focus:border-[#A30D3B] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={edu.score}
                      onChange={(e) => updateEducationRow(edu.id, 'score', e.target.value)}
                      placeholder="Marks % / CGPA"
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 focus:border-[#A30D3B] focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 04. Work Experience */}
          <section className="space-y-3 pt-4 border-t border-[#EAE0E2]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#650624]">04. Work Experience</h2>
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#FCF9F7] border border-[#EAE0E2]">
                  <button
                    type="button"
                    onClick={() => updateField('isFresher', false)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                      !job.isFresher ? 'bg-white text-[#A30D3B] shadow-sm' : 'text-neutral-600'
                    }`}
                  >
                    Experienced
                  </button>
                  <button
                    type="button"
                    onClick={() => updateField('isFresher', true)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                      job.isFresher ? 'bg-white text-[#A30D3B] shadow-sm' : 'text-neutral-600'
                    }`}
                  >
                    Fresher
                  </button>
                </div>
                {!job.isFresher && (
                  <button
                    type="button"
                    onClick={addExperienceRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-700 hover:bg-[#FCF9F7]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Role
                  </button>
                )}
              </div>
            </div>

            {!job.isFresher && (
              <div className="space-y-3">
                {job.experience.map((exp, index) => (
                  <div
                    key={exp.id}
                    className="p-3.5 rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-neutral-600 tabular-nums">
                        Experience #{index + 1}
                      </span>
                      {job.experience.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeExperienceRow(exp.id)}
                          className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" /> Remove
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                      <input
                        type="text"
                        value={exp.role}
                        onChange={(e) => updateExperienceRow(exp.id, 'role', e.target.value)}
                        placeholder="Job Title"
                        className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 focus:border-[#A30D3B] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={exp.company}
                        onChange={(e) => updateExperienceRow(exp.id, 'company', e.target.value)}
                        placeholder="Company Name"
                        className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 focus:border-[#A30D3B] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={exp.duration}
                        onChange={(e) => updateExperienceRow(exp.id, 'duration', e.target.value)}
                        placeholder="Duration (e.g. 2022–Present)"
                        className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 focus:border-[#A30D3B] focus:outline-none"
                      />
                    </div>
                    <input
                      type="text"
                      value={exp.highlights}
                      onChange={(e) => updateExperienceRow(exp.id, 'highlights', e.target.value)}
                      placeholder="Key responsibilities or achievements (1–2 lines)"
                      className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2 text-sm focus:border-[#A30D3B] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 05. Skills, Personal Particulars & Declaration */}
          <section className="space-y-4 pt-4 border-t border-[#EAE0E2] text-sm">
            <h2 className="text-sm font-semibold text-[#650624]">
              05. Skills, Personal Info &amp; Declaration
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium text-neutral-800">Core Skills &amp; Software</span>
                <input
                  type="text"
                  value={job.skills}
                  onChange={(e) => updateField('skills', e.target.value)}
                  placeholder="e.g., MS Excel, Tally Prime, React, Customer Operations"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium text-neutral-800">Certifications (Optional)</span>
                <input
                  type="text"
                  value={job.certifications || ''}
                  onChange={(e) => updateField('certifications', e.target.value)}
                  placeholder="e.g., Google Data Analytics, AWS Cloud Practitioner"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Date of Birth</span>
                <input
                  type="date"
                  value={job.dateOfBirth}
                  onChange={(e) => updateField('dateOfBirth', e.target.value)}
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Age</span>
                  <input
                    type="text"
                    value={job.age}
                    onChange={(e) => updateField('age', e.target.value)}
                    placeholder="Auto"
                    className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-neutral-800">Gender</span>
                  <select
                    value={job.gender}
                    onChange={(e) => updateField('gender', e.target.value)}
                    className="w-full rounded-lg border border-[#EAE0E2] bg-white px-3 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
              </div>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Languages Known</span>
                <input
                  type="text"
                  value={job.languagesKnown}
                  onChange={(e) => updateField('languagesKnown', e.target.value)}
                  placeholder="e.g., English, Bengali, Hindi"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Father&apos;s Name (Optional)</span>
                <input
                  type="text"
                  value={job.fatherName || ''}
                  onChange={(e) => updateField('fatherName', e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Nationality</span>
                <input
                  type="text"
                  value={job.nationality}
                  onChange={(e) => updateField('nationality', e.target.value)}
                  placeholder="Indian"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-neutral-800">Marital Status (Optional)</span>
                <input
                  type="text"
                  value={job.maritalStatus || ''}
                  onChange={(e) => updateField('maritalStatus', e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium text-neutral-800">Correspondence Address</span>
                <input
                  type="text"
                  value={job.address || ''}
                  onChange={(e) => updateField('address', e.target.value)}
                  placeholder="Street, Town/City, State, Postal Code"
                  className="w-full rounded-lg border border-[#EAE0E2] px-3.5 py-2.5 focus:border-[#A30D3B] focus:outline-none"
                />
              </label>
            </div>

            <div className="pt-2 space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={job.includeDeclaration}
                  onChange={(e) => updateField('includeDeclaration', e.target.checked)}
                  className="accent-[#A30D3B] w-4 h-4"
                />
                <span>Include formal Declaration &amp; Signature footer</span>
              </label>
              {job.includeDeclaration && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={job.declarationText}
                    onChange={(e) => updateField('declarationText', e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-[#EAE0E2] px-3 py-2 text-xs focus:border-[#A30D3B] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={job.declarationPlace || ''}
                    onChange={(e) => updateField('declarationPlace', e.target.value)}
                    placeholder="Place (e.g. Coochbehar)"
                    className="rounded-lg border border-[#EAE0E2] px-3 py-2 text-xs focus:border-[#A30D3B] focus:outline-none"
                  />
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right: Style Swatch Strip + Live Sticky A4 Preview */}
        <div className="lg:col-span-6 space-y-4 lg:sticky lg:top-20">
          <div className="no-print rounded-xl border border-[#EAE0E2] bg-white p-3.5 space-y-3">
            <span className="text-xs font-semibold text-neutral-700 block">
              Executive A4 Layout Style
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STYLE_OPTIONS.map((opt) => {
                const active = job.style === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateField('style', opt.value)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[#A30D3B] bg-[#FDF4F6] text-[#A30D3B] font-semibold'
                        : 'border-[#EAE0E2] text-neutral-700 hover:bg-[#FCF9F7]'
                    }`}
                  >
                    {opt.label}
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
                <JobBiodataRenderer data={job} language={language} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Offscreen crisp 1:1 A4 sheet for PDF & Print */}
      <div className="fixed -left-[9999px] top-0 pointer-events-none print:static print:block">
        <JobBiodataRenderer id="job-biodata-print-target" data={job} language={language} />
      </div>

      {showPhotoModal && (
        <PhotoUploaderModal
          currentPhoto={job.profilePhoto}
          onApply={(url) => updateField('profilePhoto', url)}
          onClose={() => setShowPhotoModal(false)}
        />
      )}

      {showFullPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Full Job Biodata A4 Preview"
        >
          <div className="relative max-w-4xl w-full bg-white rounded-2xl p-4 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#EAE0E2] pb-3">
              <h3 className="font-display text-2xl font-bold text-[#650624]">
                A4 Preview — {job.documentTitle || 'Job Biodata'}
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
              <JobBiodataRenderer data={job} language={language} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
