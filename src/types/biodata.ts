export type PlanTier = 'free' | 'premium';

export type TemplateLayout =
  | 'classic-framed'
  | 'royal-arch'
  | 'editorial-centered'
  | 'two-column-sidebar'
  | 'modern-resume'
  | 'minimal-clean'
  | 'dark-luxury'
  | 'floral-corner';

export type TemplateMotif =
  | 'none'
  | 'gold-filigree'
  | 'floral-vine'
  | 'geometric-lattice'
  | 'alpana-heritage'
  | 'minimal-rule';

export interface BiodataTemplate {
  id: string;
  slug: string;
  name: string;
  category: 'Traditional' | 'Modern' | 'Royal' | 'Minimalist' | 'Cultural' | 'Floral';
  tier: PlanTier;
  layout: TemplateLayout;
  motif: TemplateMotif;
  description: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedColor: string;
  fontHeading: 'cormorant' | 'playfair' | 'jakarta';
  fontBody: 'jakarta' | 'serif';
  isActive: boolean;
}

export interface PersonalDetails {
  fullName: string;
  gender: string;
  dateOfBirth: string;
  age: string;
  height: string;
  weight?: string;
  religion: string;
  caste?: string;
  motherTongue: string;
  maritalStatus: string;
  nationality: string;
  bloodGroup?: string;
  profilePhoto?: string;
  headerGreeting?: string;
  documentTitle?: string;
}

export interface EducationCareerDetails {
  highestQualification: string;
  college: string;
  university: string;
  profession: string;
  companyName: string;
  jobLocation: string;
  annualIncome: string;
  workExperience: string;
}

export interface FamilyDetails {
  fatherName: string;
  fatherOccupation: string;
  motherName: string;
  motherOccupation: string;
  brothersCount?: string;
  sistersCount?: string;
  familyType?: string;
  familyValues?: string;
  familyLocation: string;
}

export interface LifestyleDetails {
  hobbies: string;
  interests: string;
  foodPreferences?: string;
  languagesKnown: string;
  aboutMe: string;
  partnerPreferences?: string;
}

export interface ContactDetails {
  contactPerson: string;
  mobileNumber: string;
  email: string;
  city: string;
  state: string;
  country: string;
  address?: string;
}

export interface JobEducationRow {
  id: string;
  degree: string;
  institution: string;
  year: string;
  score: string;
}

export interface JobExperienceRow {
  id: string;
  role: string;
  company: string;
  duration: string;
  highlights: string;
}

export type JobBiodataStyle =
  | 'executive-slate'
  | 'classic-burgundy'
  | 'minimal-ink'
  | 'academic-emerald';

export interface JobBiodataData {
  documentTitle: string;
  style: JobBiodataStyle;
  fullName: string;
  targetRole: string;
  profilePhoto?: string;
  objective: string;
  isFresher: boolean;
  dateOfBirth: string;
  age: string;
  gender: string;
  nationality: string;
  maritalStatus?: string;
  languagesKnown: string;
  fatherName?: string;
  mobileNumber: string;
  email: string;
  city: string;
  state: string;
  country: string;
  address?: string;
  skills: string;
  certifications?: string;
  education: JobEducationRow[];
  experience: JobExperienceRow[];
  includeDeclaration: boolean;
  declarationText: string;
  declarationPlace?: string;
}

export interface BiodataContent {
  personal: PersonalDetails;
  educationCareer: EducationCareerDetails;
  family: FamilyDetails;
  lifestyle: LifestyleDetails;
  contact: ContactDetails;
  jobProfile?: JobBiodataData;
}

export interface BiodataRecord {
  id: number;
  user_id: number;
  title: string;
  template_slug: string;
  language: 'English' | 'Bengali' | 'Hindi';
  data: BiodataContent;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  plan: PlanTier;
  ai_credits_used: number;
  ai_credits_limit: number;
  consent_given: boolean;
  created_at: string;
}

export interface PricingConfig {
  currency: string;
  currencySymbol: string;
  freePrice: number;
  premiumMonthlyPrice: number;
  premiumLifetimePrice: number;
  freeAiLimit: number;
  premiumAiLimit: number;
  freeMaxBiodatas: number;
  premiumMaxBiodatas: number;
}

export type AiTaskType =
  | 'about_me'
  | 'rewrite_elegant'
  | 'family_intro'
  | 'education_career'
  | 'partner_pref'
  | 'grammar_fix'
  | 'professional_tone'
  | 'intro_variants'
  | 'job_objective';

export type AiStyleTone =
  | 'Simple'
  | 'Traditional'
  | 'Modern'
  | 'Professional'
  | 'Elegant'
  | 'Premium';

export type AiLanguage = 'English' | 'Bengali' | 'Hindi';

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
  category: string;
  sort_order: number;
}

export interface AdPlacement {
  id: number;
  slot_key: string;
  slot_name: string;
  ad_client: string;
  ad_slot_id: string;
  is_enabled: boolean;
}
