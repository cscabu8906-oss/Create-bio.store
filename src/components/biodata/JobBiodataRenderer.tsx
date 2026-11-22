import React from 'react';
import type { AiLanguage, JobBiodataData, JobBiodataStyle } from '../../types/biodata';

interface JobRendererProps {
  data: JobBiodataData;
  language?: AiLanguage;
  id?: string;
}

const STYLE_THEMES: Record<
  JobBiodataStyle,
  {
    primary: string;
    accent: string;
    surface: string;
    border: string;
    text: string;
    muted: string;
  }
> = {
  'executive-slate': {
    primary: '#0F172A',
    accent: '#1E40AF',
    surface: '#F8FAFC',
    border: '#CBD5E1',
    text: '#0F172A',
    muted: '#475569',
  },
  'classic-burgundy': {
    primary: '#650624',
    accent: '#A30D3B',
    surface: '#FDF4F6',
    border: '#E5D3D8',
    text: '#1E1619',
    muted: '#6B545B',
  },
  'minimal-ink': {
    primary: '#111827',
    accent: '#374151',
    surface: '#F9FAFB',
    border: '#D1D5DB',
    text: '#111827',
    muted: '#4B5563',
  },
  'academic-emerald': {
    primary: '#064E3B',
    accent: '#047857',
    surface: '#F0FDF4',
    border: '#BBF7D0',
    text: '#0D2920',
    muted: '#3F6255',
  },
};

const LABELS: Record<
  AiLanguage,
  {
    defaultHeading: string;
    objective: string;
    experience: string;
    fresherNote: string;
    education: string;
    degree: string;
    institution: string;
    year: string;
    score: string;
    skills: string;
    certifications: string;
    personal: string;
    dob: string;
    age: string;
    gender: string;
    nationality: string;
    maritalStatus: string;
    languages: string;
    fatherName: string;
    address: string;
    declaration: string;
    place: string;
    date: string;
    signature: string;
  }
> = {
  English: {
    defaultHeading: 'Job Biodata',
    objective: 'Career Objective',
    experience: 'Work Experience',
    fresherNote: 'Fresher — Eager to contribute strong academic foundations and practical skills.',
    education: 'Academic Qualifications',
    degree: 'Qualification / Degree',
    institution: 'Institution / Board / University',
    year: 'Year',
    score: 'Marks / CGPA',
    skills: 'Core Skills & Competencies',
    certifications: 'Certifications & Training',
    personal: 'Personal Particulars',
    dob: 'Date of Birth',
    age: 'Age',
    gender: 'Gender',
    nationality: 'Nationality',
    maritalStatus: 'Marital Status',
    languages: 'Languages Known',
    fatherName: "Father's Name",
    address: 'Correspondence Address',
    declaration: 'Declaration',
    place: 'Place',
    date: 'Date',
    signature: 'Signature',
  },
  Bengali: {
    defaultHeading: 'চাকরির জীবনবৃত্তান্ত',
    objective: 'পেশাগত লক্ষ্য',
    experience: 'কর্মঅভিজ্ঞতা',
    fresherNote: 'ফ্রেশার — অর্জিত শিক্ষাগত যোগ্যতা ও দক্ষতা পেশাগত ক্ষেত্রে প্রয়োগ করতে আগ্রহী।',
    education: 'শিক্ষাগত যোগ্যতা',
    degree: 'পরীক্ষা / ডিগ্রি',
    institution: 'প্রতিষ্ঠান / বোর্ড / বিশ্ববিদ্যালয়',
    year: 'পাশের সাল',
    score: 'নম্বর / সিজিপিএ',
    skills: 'মূল দক্ষতা',
    certifications: 'সার্টিফিকেট ও প্রশিক্ষণ',
    personal: 'ব্যক্তিগত বিবরণ',
    dob: 'জন্ম তারিখ',
    age: 'বয়স',
    gender: 'লিঙ্গ',
    nationality: 'জাতীয়তা',
    maritalStatus: 'বৈবাহিক অবস্থা',
    languages: 'জানা ভাষা',
    fatherName: 'পিতার নাম',
    address: 'যোগাযোগের ঠিকানা',
    declaration: 'ঘোষণাপত্র',
    place: 'স্থান',
    date: 'তারিখ',
    signature: 'স্বাক্ষর',
  },
  Hindi: {
    defaultHeading: 'नौकरी बायोडाटा',
    objective: 'करियर उद्देश्य',
    experience: 'कार्य अनुभव',
    fresherNote: 'फ्रेशर — अपनी शैक्षणिक योग्यता और कौशल के साथ योगदान देने के लिए तत्पर।',
    education: 'शैक्षणिक योग्यता',
    degree: 'डिग्री / परीक्षा',
    institution: 'संस्थान / बोर्ड / विश्वविद्यालय',
    year: 'वर्ष',
    score: 'अंक / सीजीपीए',
    skills: 'प्रमुख कौशल',
    certifications: 'प्रमाणपत्र एवं प्रशिक्षण',
    personal: 'व्यक्तिगत विवरण',
    dob: 'जन्म तिथि',
    age: 'आयु',
    gender: 'लिंग',
    nationality: 'राष्ट्रीयता',
    maritalStatus: 'वैवाहिक स्थिति',
    languages: 'ज्ञात भाषाएं',
    fatherName: 'पिता का नाम',
    address: 'पत्राचार का पता',
    declaration: 'घोषणा',
    place: 'स्थान',
    date: 'दिनांक',
    signature: 'हस्ताक्षर',
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'JB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const JobBiodataRenderer: React.FC<JobRendererProps> = ({
  data,
  language = 'English',
  id,
}) => {
  const L = LABELS[language];
  const theme = STYLE_THEMES[data.style] || STYLE_THEMES['executive-slate'];
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [data.profilePhoto]);

  const bodyFontClass =
    language === 'Bengali'
      ? 'font-[Noto_Sans_Bengali,Plus_Jakarta_Sans,sans-serif]'
      : language === 'Hindi'
      ? 'font-[Noto_Sans_Devanagari,Plus_Jakarta_Sans,sans-serif]'
      : 'font-[Plus_Jakarta_Sans,sans-serif]';

  const heading = data.documentTitle?.trim() || L.defaultHeading;
  const locationLine = [data.city, data.state, data.country].filter(Boolean).join(', ');
  const contactLine = [data.mobileNumber, data.email, locationLine].filter(Boolean);

  const eduRows = data.education.filter(
    (r) => r.degree.trim() || r.institution.trim() || r.year.trim() || r.score.trim()
  );
  const expRows = data.experience.filter(
    (r) => r.role.trim() || r.company.trim() || r.duration.trim() || r.highlights.trim()
  );

  const personalItems: Array<[string, string]> = [
    [L.dob, data.dateOfBirth],
    [L.age, data.age],
    [L.gender, data.gender],
    [L.nationality, data.nationality],
    [L.maritalStatus, data.maritalStatus || ''],
    [L.languages, data.languagesKnown],
    [L.fatherName, data.fatherName || ''],
    [L.address, data.address || ''],
  ].filter((pair): pair is [string, string] => Boolean(pair[1] && pair[1].trim()));

  return (
    <div
      id={id}
      className={`print-only-sheet relative w-[794px] min-h-[1123px] mx-auto bg-white shadow-md p-11 flex flex-col justify-between ${bodyFontClass}`}
      style={{ color: theme.text }}
    >
      <div className="flex flex-col gap-6">
        {/* Top Executive Header */}
        <header
          className="flex items-start justify-between gap-6 pb-5"
          style={{ borderBottom: `2px solid ${theme.primary}` }}
        >
          <div className="flex flex-col gap-1.5 flex-1 min-w-0">
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: theme.accent, margin: 0, lineHeight: 1.4 }}
            >
              {heading}
            </p>
            <h1
              className="text-3xl font-bold tracking-tight break-words"
              style={{ color: theme.primary, margin: 0, lineHeight: 1.2 }}
            >
              {data.fullName || 'Candidate Full Name'}
            </h1>
            {data.targetRole && (
              <p
                className="text-sm font-semibold break-words"
                style={{ color: theme.muted, margin: 0, lineHeight: 1.4 }}
              >
                {data.targetRole}
              </p>
            )}
            {contactLine.length > 0 && (
              <p
                className="text-xs pt-1 leading-relaxed break-words"
                style={{ color: theme.muted, margin: 0 }}
              >
                {contactLine.join('  ·  ')}
              </p>
            )}
          </div>

          <div
            className="w-24 h-28 shrink-0 rounded-lg overflow-hidden flex items-center justify-center"
            style={{
              border: `1.5px solid ${theme.border}`,
              backgroundColor: theme.surface,
            }}
          >
            {data.profilePhoto && !imgError ? (
              <img
                src={data.profilePhoto}
                alt={data.fullName || 'Applicant portrait'}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xl font-bold tracking-wider" style={{ color: theme.primary }}>
                {getInitials(data.fullName || 'Job Bio')}
              </span>
            )}
          </div>
        </header>

        {/* Career Objective */}
        {data.objective.trim() && (
          <section
            className="rounded-lg px-4 py-3"
            style={{ backgroundColor: theme.surface, border: `1px solid ${theme.border}` }}
          >
            <h2
              className="text-xs font-bold uppercase tracking-wider mb-1"
              style={{ color: theme.accent }}
            >
              {L.objective}
            </h2>
            <p className="text-[12.5px] leading-relaxed" style={{ color: theme.text }}>
              {data.objective}
            </p>
          </section>
        )}

        {/* Academic Qualifications Table */}
        {eduRows.length > 0 && (
          <section className="space-y-2.5">
            <h2
              className="text-xs font-bold uppercase tracking-wider pb-1"
              style={{ color: theme.primary, borderBottom: `1px solid ${theme.border}` }}
            >
              {L.education}
            </h2>
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr style={{ backgroundColor: theme.surface }}>
                  <th
                    className="py-2 px-3 font-semibold border"
                    style={{ borderColor: theme.border, color: theme.primary }}
                  >
                    {L.degree}
                  </th>
                  <th
                    className="py-2 px-3 font-semibold border"
                    style={{ borderColor: theme.border, color: theme.primary }}
                  >
                    {L.institution}
                  </th>
                  <th
                    className="py-2 px-3 font-semibold border w-20"
                    style={{ borderColor: theme.border, color: theme.primary }}
                  >
                    {L.year}
                  </th>
                  <th
                    className="py-2 px-3 font-semibold border w-24"
                    style={{ borderColor: theme.border, color: theme.primary }}
                  >
                    {L.score}
                  </th>
                </tr>
              </thead>
              <tbody>
                {eduRows.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 px-3 border font-medium" style={{ borderColor: theme.border }}>
                      {row.degree || '—'}
                    </td>
                    <td className="py-2 px-3 border" style={{ borderColor: theme.border }}>
                      {row.institution || '—'}
                    </td>
                    <td
                      className="py-2 px-3 border tabular-nums"
                      style={{ borderColor: theme.border }}
                    >
                      {row.year || '—'}
                    </td>
                    <td
                      className="py-2 px-3 border tabular-nums"
                      style={{ borderColor: theme.border }}
                    >
                      {row.score || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Work Experience */}
        {(data.isFresher || expRows.length > 0) && (
          <section className="space-y-2.5">
            <h2
              className="text-xs font-bold uppercase tracking-wider pb-1"
              style={{ color: theme.primary, borderBottom: `1px solid ${theme.border}` }}
            >
              {L.experience}
            </h2>
            {data.isFresher ? (
              <p className="text-[12.5px]" style={{ color: theme.muted }}>
                {L.fresherNote}
              </p>
            ) : (
              <div className="space-y-3">
                {expRows.map((exp) => (
                  <div key={exp.id} className="space-y-0.5">
                    <div className="flex items-baseline justify-between gap-4">
                      <p className="text-[13px] font-semibold" style={{ color: theme.primary }}>
                        {[exp.role, exp.company].filter(Boolean).join(' — ')}
                      </p>
                      {exp.duration && (
                        <span
                          className="text-[11.5px] font-medium tabular-nums shrink-0"
                          style={{ color: theme.muted }}
                        >
                          {exp.duration}
                        </span>
                      )}
                    </div>
                    {exp.highlights && (
                      <p className="text-[12px] leading-relaxed" style={{ color: theme.text }}>
                        {exp.highlights}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Skills & Certifications */}
        {(data.skills.trim() || data.certifications?.trim()) && (
          <div className="grid grid-cols-12 gap-6">
            {data.skills.trim() && (
              <section className={data.certifications?.trim() ? 'col-span-7 space-y-2' : 'col-span-12 space-y-2'}>
                <h2
                  className="text-xs font-bold uppercase tracking-wider pb-1"
                  style={{ color: theme.primary, borderBottom: `1px solid ${theme.border}` }}
                >
                  {L.skills}
                </h2>
                <p className="text-[12.5px] leading-relaxed">{data.skills}</p>
              </section>
            )}

            {data.certifications?.trim() && (
              <section className={data.skills.trim() ? 'col-span-5 space-y-2' : 'col-span-12 space-y-2'}>
                <h2
                  className="text-xs font-bold uppercase tracking-wider pb-1"
                  style={{ color: theme.primary, borderBottom: `1px solid ${theme.border}` }}
                >
                  {L.certifications}
                </h2>
                <p className="text-[12.5px] leading-relaxed">{data.certifications}</p>
              </section>
            )}
          </div>
        )}

        {/* Personal Particulars */}
        {personalItems.length > 0 && (
          <section className="space-y-2.5">
            <h2
              className="text-xs font-bold uppercase tracking-wider pb-1"
              style={{ color: theme.primary, borderBottom: `1px solid ${theme.border}` }}
            >
              {L.personal}
            </h2>
            <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 text-[12px]">
              {personalItems.map(([label, val]) => (
                <div key={label} className="grid grid-cols-12 gap-2">
                  <span className="col-span-5 font-medium" style={{ color: theme.muted }}>
                    {label}
                  </span>
                  <span className="col-span-7 font-medium break-words">{val}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Formal Declaration Footer */}
      {data.includeDeclaration && (
        <footer className="pt-6 mt-6" style={{ borderTop: `1px solid ${theme.border}` }}>
          <h2
            className="text-[11px] font-bold uppercase tracking-wider mb-1.5"
            style={{ color: theme.primary, margin: '0 0 6px 0', lineHeight: 1.4 }}
          >
            {L.declaration}
          </h2>
          <p
            className="text-[11.5px] leading-relaxed"
            style={{ color: theme.muted, margin: 0, lineHeight: 1.55 }}
          >
            {data.declarationText}
          </p>
          <div className="flex items-end justify-between gap-8 pt-7 text-xs">
            <div className="flex flex-col gap-2 min-w-0" style={{ color: theme.muted }}>
              <p className="break-words" style={{ margin: 0, lineHeight: 1.45 }}>
                {L.place}:{' '}
                <span className="font-medium" style={{ color: theme.text }}>
                  {data.declarationPlace || data.city || '__________________'}
                </span>
              </p>
              <p style={{ margin: 0, lineHeight: 1.45 }}>
                {L.date}:{' '}
                <span className="font-medium tabular-nums" style={{ color: theme.text }}>
                  __________________
                </span>
              </p>
            </div>
            <div className="flex flex-col items-end text-right shrink-0 gap-2 min-w-[180px] max-w-[320px]">
              <p
                className="font-semibold w-full text-right break-words whitespace-normal"
                style={{ color: theme.primary, margin: 0, lineHeight: 1.5 }}
              >
                {data.fullName || '__________________'}
              </p>
              <p
                className="text-[11px] pt-1.5 min-w-[140px] text-right"
                style={{
                  color: theme.muted,
                  margin: 0,
                  lineHeight: 1.4,
                  borderTop: `1px solid ${theme.border}`,
                }}
              >
                ({L.signature})
              </p>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};
