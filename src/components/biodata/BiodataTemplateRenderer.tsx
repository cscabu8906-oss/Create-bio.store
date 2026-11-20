import React from 'react';
import type { AiLanguage, BiodataContent, BiodataTemplate } from '../../types/biodata';

interface RendererProps {
  template: BiodataTemplate;
  data: BiodataContent;
  language?: AiLanguage;
  id?: string;
  isThumbnailPreview?: boolean;
}

const LABELS: Record<
  AiLanguage,
  {
    biodataTitle: string;
    personal: string;
    educationCareer: string;
    family: string;
    lifestyle: string;
    contact: string;
    dob: string;
    age: string;
    height: string;
    weight: string;
    religion: string;
    caste: string;
    motherTongue: string;
    maritalStatus: string;
    nationality: string;
    bloodGroup: string;
    qualification: string;
    college: string;
    university: string;
    profession: string;
    company: string;
    jobLocation: string;
    income: string;
    experience: string;
    father: string;
    mother: string;
    brothers: string;
    sisters: string;
    familyType: string;
    familyValues: string;
    familyLocation: string;
    hobbies: string;
    interests: string;
    diet: string;
    languages: string;
    aboutMe: string;
    partnerPref: string;
    contactPerson: string;
    mobile: string;
    email: string;
    location: string;
    address: string;
  }
> = {
  English: {
    biodataTitle: 'Marriage Biodata',
    personal: 'Personal Details',
    educationCareer: 'Education & Career',
    family: 'Family Background',
    lifestyle: 'Lifestyle & Personal Note',
    contact: 'Contact Details',
    dob: 'Date of Birth',
    age: 'Age',
    height: 'Height',
    weight: 'Weight',
    religion: 'Religion',
    caste: 'Community',
    motherTongue: 'Mother Tongue',
    maritalStatus: 'Marital Status',
    nationality: 'Nationality',
    bloodGroup: 'Blood Group',
    qualification: 'Highest Qualification',
    college: 'Institution / College',
    university: 'University',
    profession: 'Profession',
    company: 'Organization',
    jobLocation: 'Work Location',
    income: 'Annual Income',
    experience: 'Experience',
    father: "Father's Name & Occupation",
    mother: "Mother's Name & Occupation",
    brothers: 'Brothers',
    sisters: 'Sisters',
    familyType: 'Family Type',
    familyValues: 'Family Values',
    familyLocation: 'Family Residence',
    hobbies: 'Hobbies',
    interests: 'Interests',
    diet: 'Food Preference',
    languages: 'Languages Known',
    aboutMe: 'About Me',
    partnerPref: 'Partner Expectations',
    contactPerson: 'Contact Person',
    mobile: 'Mobile',
    email: 'Email',
    location: 'City / State / Country',
    address: 'Address',
  },
  Bengali: {
    biodataTitle: 'বিবাহের জীবনবৃত্তান্ত',
    personal: 'ব্যক্তিগত পরিচিতি',
    educationCareer: 'শিক্ষা ও কর্মজীবন',
    family: 'পারিবারিক পরিচিতি',
    lifestyle: 'জীবনধারা ও ব্যক্তিগত কথা',
    contact: 'যোগাযোগের ঠিকানা',
    dob: 'জন্ম তারিখ',
    age: 'বয়স',
    height: 'উচ্চতা',
    weight: 'ওজন',
    religion: 'ধর্ম',
    caste: 'সম্প্রদায়',
    motherTongue: 'মাতৃভাষা',
    maritalStatus: 'বৈবাহিক অবস্থা',
    nationality: 'জাতীয়তা',
    bloodGroup: 'রক্তের গ্রুপ',
    qualification: 'সর্বোচ্চ শিক্ষাগত যোগ্যতা',
    college: 'শিক্ষা প্রতিষ্ঠান',
    university: 'বিশ্ববিদ্যালয়',
    profession: 'পেশা',
    company: 'কর্মস্থল',
    jobLocation: 'কর্মস্থলের শহর',
    income: 'বার্ষিক আয়',
    experience: 'অভিজ্ঞতা',
    father: 'পিতার নাম ও পেশা',
    mother: 'মাতার নাম ও পেশা',
    brothers: 'ভাই',
    sisters: 'বোন',
    familyType: 'পরিবারের ধরন',
    familyValues: 'পারিবারিক মূল্যবোধ',
    familyLocation: 'পরিবারের নিবাস',
    hobbies: 'শখ',
    interests: 'আগ্রহ',
    diet: 'খাদ্যাভ্যাস',
    languages: 'জানা ভাষা',
    aboutMe: 'আমার সম্পর্কে',
    partnerPref: 'জীবনসঙ্গী প্রত্যাশা',
    contactPerson: 'যোগাযোগের ব্যক্তি',
    mobile: 'মোবাইল',
    email: 'ইমেইল',
    location: 'শহর / রাজ্য / দেশ',
    address: 'ঠিকানা',
  },
  Hindi: {
    biodataTitle: 'विवाह बायोडाटा',
    personal: 'व्यक्तिगत विवरण',
    educationCareer: 'शिक्षा एवं करियर',
    family: 'पारिवारिक परिचय',
    lifestyle: 'जीवनशैली एवं परिचय',
    contact: 'संपर्क विवरण',
    dob: 'जन्म तिथि',
    age: 'आयु',
    height: 'ऊंचाई',
    weight: 'वजन',
    religion: 'धर्म',
    caste: 'समुदाय',
    motherTongue: 'मातृभाषा',
    maritalStatus: 'वैवाहिक स्थिति',
    nationality: 'राष्ट्रीयता',
    bloodGroup: 'रक्त समूह',
    qualification: 'उच्चतम योग्यता',
    college: 'संस्थान / कॉलेज',
    university: 'विश्वविद्यालय',
    profession: 'व्यवसाय',
    company: 'संस्था / कंपनी',
    jobLocation: 'कार्य स्थान',
    income: 'वार्षिक आय',
    experience: 'अनुभव',
    father: 'पिता का नाम व व्यवसाय',
    mother: 'माता का नाम व व्यवसाय',
    brothers: 'भाई',
    sisters: 'बहन',
    familyType: 'परिवार का प्रकार',
    familyValues: 'पारिवारिक मूल्य',
    familyLocation: 'निवास स्थान',
    hobbies: 'शौक',
    interests: 'रुचियां',
    diet: 'खान-पान',
    languages: 'भाषाएं',
    aboutMe: 'मेरे बारे में',
    partnerPref: 'जीवनसाथी अपेक्षाएं',
    contactPerson: 'संपर्क व्यक्ति',
    mobile: 'मोबाइल',
    email: 'ईमेल',
    location: 'शहर / राज्य / देश',
    address: 'पता',
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const CornerOrnament: React.FC<{ color: string; motif: BiodataTemplate['motif'] }> = ({
  color,
  motif,
}) => {
  if (motif === 'none' || motif === 'minimal-rule') return null;

  if (motif === 'floral-vine') {
    return (
      <>
        {[
          'top-4 left-4',
          'top-4 right-4 scale-x-[-1]',
          'bottom-4 left-4 scale-y-[-1]',
          'bottom-4 right-4 scale-[-1]',
        ].map((pos, idx) => (
          <svg
            key={idx}
            viewBox="0 0 80 80"
            className={`w-14 h-14 absolute pointer-events-none opacity-80 ${pos}`}
            fill="none"
          >
            <path
              d="M6 70 C6 34, 34 6, 70 6"
              stroke={color}
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M14 48 C22 40, 22 28, 12 24 C20 20, 32 22, 34 32 C36 22, 46 14, 56 16"
              stroke={color}
              strokeWidth="1.2"
            />
            <circle cx="14" cy="14" r="3" fill={color} opacity="0.6" />
          </svg>
        ))}
      </>
    );
  }

  if (motif === 'geometric-lattice') {
    return (
      <>
        {[
          'top-3 left-3',
          'top-3 right-3 scale-x-[-1]',
          'bottom-3 left-3 scale-y-[-1]',
          'bottom-3 right-3 scale-[-1]',
        ].map((pos, idx) => (
          <svg
            key={idx}
            viewBox="0 0 64 64"
            className={`w-12 h-12 absolute pointer-events-none opacity-85 ${pos}`}
            fill="none"
          >
            <path d="M4 4 H56 V12 H12 V56 H4 Z" stroke={color} strokeWidth="1.4" />
            <path d="M18 18 L34 18 L18 34 Z" stroke={color} strokeWidth="1.1" />
          </svg>
        ))}
      </>
    );
  }

  if (motif === 'alpana-heritage') {
    return (
      <>
        {[
          'top-4 left-4',
          'top-4 right-4 scale-x-[-1]',
          'bottom-4 left-4 scale-y-[-1]',
          'bottom-4 right-4 scale-[-1]',
        ].map((pos, idx) => (
          <svg
            key={idx}
            viewBox="0 0 72 72"
            className={`w-14 h-14 absolute pointer-events-none opacity-80 ${pos}`}
            fill="none"
          >
            <path d="M6 6 C28 6, 6 28, 6 66" stroke={color} strokeWidth="1.5" />
            <path d="M6 6 C6 28, 28 6, 66 6" stroke={color} strokeWidth="1.5" />
            <circle cx="20" cy="20" r="4" stroke={color} strokeWidth="1.2" />
            <circle cx="34" cy="12" r="2" fill={color} />
            <circle cx="12" cy="34" r="2" fill={color} />
          </svg>
        ))}
      </>
    );
  }

  // Default gold-filigree
  return (
    <>
      {[
        'top-4 left-4',
        'top-4 right-4 scale-x-[-1]',
        'bottom-4 left-4 scale-y-[-1]',
        'bottom-4 right-4 scale-[-1]',
      ].map((pos, idx) => (
        <svg
          key={idx}
          viewBox="0 0 64 64"
          className={`w-12 h-12 absolute pointer-events-none opacity-85 ${pos}`}
          fill="none"
        >
          <path d="M4 4 H44 M4 4 V44" stroke={color} strokeWidth="1.8" />
          <path d="M10 10 H30 M10 10 V30" stroke={color} strokeWidth="1" />
          <path d="M10 10 L22 22" stroke={color} strokeWidth="1" />
          <circle cx="24" cy="24" r="2" fill={color} />
        </svg>
      ))}
    </>
  );
};

export const BiodataTemplateRenderer: React.FC<RendererProps> = ({
  template,
  data,
  language = 'English',
  id,
  isThumbnailPreview = false,
}) => {
  const L = LABELS[language];
  const { personal, educationCareer, family, lifestyle, contact } = data;
  const docTitle = personal.documentTitle?.trim() || L.biodataTitle;
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [personal.profilePhoto]);

  const headingFontClass =
    template.fontHeading === 'playfair'
      ? 'font-[Playfair_Display,Georgia,serif]'
      : template.fontHeading === 'cormorant'
      ? 'font-[Cormorant_Garamond,Georgia,serif]'
      : 'font-[Plus_Jakarta_Sans,sans-serif]';

  const bodyFontClass =
    language === 'Bengali'
      ? 'font-[Noto_Sans_Bengali,Plus_Jakarta_Sans,sans-serif]'
      : language === 'Hindi'
      ? 'font-[Noto_Sans_Devanagari,Plus_Jakarta_Sans,sans-serif]'
      : template.fontBody === 'serif'
      ? 'font-[Cormorant_Garamond,Georgia,serif]'
      : 'font-[Plus_Jakarta_Sans,sans-serif]';

  const filterRows = (rows: Array<[string, string | undefined]>): [string, string][] =>
    rows.filter((pair): pair is [string, string] => Boolean(pair[1] && pair[1].trim()));

  const personalRows = filterRows([
    [L.dob, personal.dateOfBirth],
    [L.age, personal.age],
    [L.height, personal.height],
    [L.weight, personal.weight],
    [L.religion, personal.religion],
    [L.caste, personal.caste],
    [L.motherTongue, personal.motherTongue],
    [L.maritalStatus, personal.maritalStatus],
    [L.nationality, personal.nationality],
    [L.bloodGroup, personal.bloodGroup],
  ]);

  const educationRows = filterRows([
    [L.qualification, educationCareer.highestQualification],
    [L.college, educationCareer.college],
    [L.university, educationCareer.university],
    [L.profession, educationCareer.profession],
    [L.company, educationCareer.companyName],
    [L.jobLocation, educationCareer.jobLocation],
    [L.income, educationCareer.annualIncome],
    [L.experience, educationCareer.workExperience],
  ]);

  const fatherFull = [family.fatherName, family.fatherOccupation].filter(Boolean).join(' — ');
  const motherFull = [family.motherName, family.motherOccupation].filter(Boolean).join(' — ');

  const familyRows = filterRows([
    [L.father, fatherFull],
    [L.mother, motherFull],
    [L.brothers, family.brothersCount],
    [L.sisters, family.sistersCount],
    [L.familyType, family.familyType],
    [L.familyValues, family.familyValues],
    [L.familyLocation, family.familyLocation],
  ]);

  const lifestyleRows = filterRows([
    [L.hobbies, lifestyle.hobbies],
    [L.interests, lifestyle.interests],
    [L.diet, lifestyle.foodPreferences],
    [L.languages, lifestyle.languagesKnown],
  ]);

  const cityState = [contact.city, contact.state, contact.country].filter(Boolean).join(', ');
  const contactRows = filterRows([
    [L.contactPerson, contact.contactPerson],
    [L.mobile, contact.mobileNumber],
    [L.email, contact.email],
    [L.location, cityState],
    [L.address, contact.address],
  ]);

  const PhotoBox = ({ sizeClass = 'w-32 h-40' }: { sizeClass?: string }) => (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden rounded-lg flex items-center justify-center`}
      style={{
        border: `2px solid ${template.accentColor}`,
        backgroundColor: template.surfaceColor,
      }}
    >
      {personal.profilePhoto && !imgError ? (
        <img
          src={personal.profilePhoto}
          alt={personal.fullName || 'Candidate portrait'}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span
          className={`${headingFontClass} text-3xl font-bold tracking-wider`}
          style={{ color: template.primaryColor }}
        >
          {getInitials(personal.fullName || 'CreateBio')}
        </span>
      )}
    </div>
  );

  const DetailGrid = ({
    rows,
    compact = false,
  }: {
    rows: string[][];
    compact?: boolean;
  }) => {
    if (rows.length === 0) return null;
    return (
      <div className={compact ? 'space-y-1.5 text-[12px]' : 'space-y-2 text-[12.5px]'}>
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-12 gap-2 leading-snug">
            <span
              className="col-span-5 font-medium"
              style={{ color: template.mutedColor }}
            >
              {label}
            </span>
            <span
              className="col-span-7 font-medium break-words"
              style={{ color: template.textColor }}
            >
              {value}
            </span>
          </div>
        ))}
      </div>
    );
  };

  const SectionHeading = ({ title }: { title: string }) => (
    <div
      className="pb-1 mb-2.5 flex items-center justify-between"
      style={{ borderBottom: `1px solid ${template.accentColor}66` }}
    >
      <h3
        className={`${headingFontClass} text-[15px] font-bold tracking-wide uppercase`}
        style={{ color: template.primaryColor }}
      >
        {title}
      </h3>
    </div>
  );

  // Two-column sidebar layout (Elegant Burgundy, Modern Blue, Royal Maroon)
  if (template.layout === 'two-column-sidebar') {
    const isDarkSidebar = template.slug === 'royal-maroon' || template.slug === 'modern-blue';
    const sidebarBg =
      template.slug === 'royal-maroon'
        ? '#6B0F2B'
        : template.slug === 'modern-blue'
        ? '#1E3A8A'
        : template.surfaceColor;
    const sidebarText = isDarkSidebar ? '#FFFFFF' : template.textColor;
    const sidebarMuted = isDarkSidebar ? 'rgba(255,255,255,0.78)' : template.mutedColor;

    return (
      <div
        id={id}
        className={`print-only-sheet relative w-[794px] min-h-[1123px] mx-auto shadow-md overflow-hidden grid grid-cols-12 ${bodyFontClass}`}
        style={{ backgroundColor: template.backgroundColor, color: template.textColor }}
      >
        {/* Left Sidebar */}
        <aside
          className="col-span-4 p-8 flex flex-col justify-between"
          style={{ backgroundColor: sidebarBg, color: sidebarText }}
        >
          <div className="space-y-6">
            <div className="flex flex-col items-center text-center space-y-4">
              <PhotoBox sizeClass="w-36 h-44" />
              <div>
                {personal.headerGreeting && (
                  <p className="text-[11px] tracking-wider mb-1" style={{ color: sidebarMuted }}>
                    {personal.headerGreeting}
                  </p>
                )}
                {isThumbnailPreview ? (
                  <p className={`${headingFontClass} text-2xl font-bold leading-tight`}>
                    {personal.fullName || 'Your Full Name'}
                  </p>
                ) : (
                  <h1 className={`${headingFontClass} text-2xl font-bold leading-tight`}>
                    {personal.fullName || 'Your Full Name'}
                  </h1>
                )}
                <p className="text-xs mt-1" style={{ color: sidebarMuted }}>
                  {educationCareer.profession || docTitle}
                </p>
              </div>
            </div>

            {personalRows.length > 0 && (
              <div className="pt-4 border-t border-white/20 space-y-2 text-[11.5px]">
                <p className="font-semibold uppercase tracking-wider text-[11px] opacity-85 mb-2">
                  {L.personal}
                </p>
                {personalRows.slice(0, 7).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <span style={{ color: sidebarMuted }}>{k}</span>
                    <span className="font-medium text-right">{v}</span>
                  </div>
                ))}
              </div>
            )}

            {contactRows.length > 0 && (
              <div className="pt-4 border-t border-white/20 space-y-2 text-[11.5px]">
                <p className="font-semibold uppercase tracking-wider text-[11px] opacity-85 mb-2">
                  {L.contact}
                </p>
                {contactRows.map(([k, v]) => (
                  <div key={k}>
                    <span className="block text-[10px]" style={{ color: sidebarMuted }}>
                      {k}
                    </span>
                    <span className="font-medium break-words">{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-[10px] opacity-60 pt-4">{docTitle}</p>
        </aside>

        {/* Right Content */}
        <main className="col-span-8 p-9 space-y-6">
          {lifestyle.aboutMe && (
            <section>
              <SectionHeading title={L.aboutMe} />
              <p className="text-[12.5px] leading-relaxed" style={{ color: template.textColor }}>
                {lifestyle.aboutMe}
              </p>
            </section>
          )}

          {educationRows.length > 0 && (
            <section>
              <SectionHeading title={L.educationCareer} />
              <DetailGrid rows={educationRows} />
            </section>
          )}

          {familyRows.length > 0 && (
            <section>
              <SectionHeading title={L.family} />
              <DetailGrid rows={familyRows} />
            </section>
          )}

          {lifestyleRows.length > 0 && (
            <section>
              <SectionHeading title={L.lifestyle} />
              <DetailGrid rows={lifestyleRows} />
            </section>
          )}

          {lifestyle.partnerPreferences && (
            <section>
              <SectionHeading title={L.partnerPref} />
              <p className="text-[12.5px] leading-relaxed" style={{ color: template.textColor }}>
                {lifestyle.partnerPreferences}
              </p>
            </section>
          )}
        </main>
      </div>
    );
  }

  // Standard Framed / Royal Arch / Editorial / Resume / Minimal / Dark / Floral
  const isFramed =
    template.layout === 'classic-framed' ||
    template.layout === 'royal-arch' ||
    template.layout === 'floral-corner' ||
    template.layout === 'dark-luxury';

  return (
    <div
      id={id}
      className={`print-only-sheet relative w-[794px] min-h-[1123px] mx-auto shadow-md overflow-hidden p-10 ${bodyFontClass}`}
      style={{ backgroundColor: template.backgroundColor, color: template.textColor }}
    >
      {/* Outer Ornamental Frame */}
      {isFramed && (
        <div
          className="absolute inset-5 pointer-events-none rounded-sm"
          style={{
            border: `2px solid ${template.accentColor}`,
            boxShadow: `inset 0 0 0 4px ${template.backgroundColor}, inset 0 0 0 5px ${template.accentColor}66`,
          }}
        />
      )}

      <CornerOrnament color={template.accentColor} motif={template.motif} />

      <div className="relative z-10 h-full flex flex-col justify-between p-4 space-y-6">
        {/* Header Band */}
        {template.layout === 'royal-arch' ? (
          <header
            className="rounded-t-[140px] rounded-b-xl px-8 py-6 text-center space-y-3"
            style={{
              backgroundColor: template.surfaceColor,
              border: `1px solid ${template.accentColor}66`,
            }}
          >
            {personal.headerGreeting && (
              <p className="text-xs font-medium tracking-wider" style={{ color: template.primaryColor }}>
                {personal.headerGreeting}
              </p>
            )}
            <p
              className="text-[11px] uppercase tracking-[0.22em] font-semibold"
              style={{ color: template.mutedColor }}
            >
              {docTitle}
            </p>
            <div className="flex flex-col items-center gap-3">
              <PhotoBox sizeClass="w-28 h-36" />
              <div>
                {isThumbnailPreview ? (
                  <p
                    className={`${headingFontClass} text-3xl font-bold tracking-tight`}
                    style={{ color: template.primaryColor }}
                  >
                    {personal.fullName || 'Your Full Name'}
                  </p>
                ) : (
                  <h1
                    className={`${headingFontClass} text-3xl font-bold tracking-tight`}
                    style={{ color: template.primaryColor }}
                  >
                    {personal.fullName || 'Your Full Name'}
                  </h1>
                )}
                {(educationCareer.profession || contact.city) && (
                  <p className="text-xs mt-1" style={{ color: template.mutedColor }}>
                    {[educationCareer.profession, contact.city].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </header>
        ) : template.layout === 'editorial-centered' ? (
          <header className="text-center pb-5 space-y-3" style={{ borderBottom: `1px solid ${template.accentColor}55` }}>
            {personal.headerGreeting && (
              <p className="text-xs font-medium" style={{ color: template.primaryColor }}>
                {personal.headerGreeting}
              </p>
            )}
            <p className="text-[11px] uppercase tracking-[0.25em]" style={{ color: template.mutedColor }}>
              {docTitle}
            </p>
            {isThumbnailPreview ? (
              <p
                className={`${headingFontClass} text-4xl font-bold`}
                style={{ color: template.primaryColor }}
              >
                {personal.fullName || 'Your Full Name'}
              </p>
            ) : (
              <h1
                className={`${headingFontClass} text-4xl font-bold`}
                style={{ color: template.primaryColor }}
              >
                {personal.fullName || 'Your Full Name'}
              </h1>
            )}
            <div className="flex justify-center pt-1">
              <PhotoBox sizeClass="w-28 h-34" />
            </div>
          </header>
        ) : (
          <header
            className="flex items-center justify-between gap-6 pb-5"
            style={{ borderBottom: `2px solid ${template.accentColor}66` }}
          >
            <div className="space-y-1.5">
              {personal.headerGreeting && (
                <p className="text-xs font-medium" style={{ color: template.accentColor }}>
                  {personal.headerGreeting}
                </p>
              )}
              <p
                className="text-[11px] uppercase tracking-[0.2em] font-semibold"
                style={{ color: template.mutedColor }}
              >
                {docTitle}
              </p>
              {isThumbnailPreview ? (
                <p
                  className={`${headingFontClass} text-3xl font-bold tracking-tight`}
                  style={{ color: template.primaryColor }}
                >
                  {personal.fullName || 'Your Full Name'}
                </p>
              ) : (
                <h1
                  className={`${headingFontClass} text-3xl font-bold tracking-tight`}
                  style={{ color: template.primaryColor }}
                >
                  {personal.fullName || 'Your Full Name'}
                </h1>
              )}
              {(educationCareer.profession || educationCareer.highestQualification) && (
                <p className="text-sm font-medium" style={{ color: template.mutedColor }}>
                  {[educationCareer.profession, educationCareer.highestQualification]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {cityState && (
                <p className="text-xs" style={{ color: template.mutedColor }}>
                  {cityState}
                </p>
              )}
            </div>
            <PhotoBox sizeClass="w-28 h-36" />
          </header>
        )}

        {/* About Me */}
        {lifestyle.aboutMe && (
          <section
            className="rounded-lg px-4 py-3"
            style={{ backgroundColor: template.surfaceColor }}
          >
            <h3
              className={`${headingFontClass} text-sm font-bold uppercase tracking-wide mb-1`}
              style={{ color: template.primaryColor }}
            >
              {L.aboutMe}
            </h3>
            <p className="text-[12.5px] leading-relaxed" style={{ color: template.textColor }}>
              {lifestyle.aboutMe}
            </p>
          </section>
        )}

        {/* Main 2-Column Body */}
        <div className="grid grid-cols-12 gap-7">
          <div className="col-span-6 space-y-5">
            {personalRows.length > 0 && (
              <section>
                <SectionHeading title={L.personal} />
                <DetailGrid rows={personalRows} compact />
              </section>
            )}

            {lifestyleRows.length > 0 && (
              <section>
                <SectionHeading title={L.lifestyle} />
                <DetailGrid rows={lifestyleRows} compact />
              </section>
            )}
          </div>

          <div className="col-span-6 space-y-5">
            {educationRows.length > 0 && (
              <section>
                <SectionHeading title={L.educationCareer} />
                <DetailGrid rows={educationRows} compact />
              </section>
            )}

            {familyRows.length > 0 && (
              <section>
                <SectionHeading title={L.family} />
                <DetailGrid rows={familyRows} compact />
              </section>
            )}
          </div>
        </div>

        {/* Partner Preferences */}
        {lifestyle.partnerPreferences && (
          <section>
            <SectionHeading title={L.partnerPref} />
            <p className="text-[12.5px] leading-relaxed" style={{ color: template.textColor }}>
              {lifestyle.partnerPreferences}
            </p>
          </section>
        )}

        {/* Contact Footer Band */}
        {contactRows.length > 0 && (
          <section
            className="rounded-lg p-4"
            style={{
              backgroundColor: template.surfaceColor,
              border: `1px solid ${template.accentColor}44`,
            }}
          >
            <SectionHeading title={L.contact} />
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12px]">
              {contactRows.map(([label, val]) => (
                <div key={label}>
                  <span className="font-medium mr-1.5" style={{ color: template.mutedColor }}>
                    {label}:
                  </span>
                  <span className="font-medium" style={{ color: template.textColor }}>
                    {val}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
