import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { BIODATA_TEMPLATES, DEFAULT_BIODATA_CONTENT } from '../data/templates';
import { apiRequest } from '../lib/api';
import type {
  AdPlacement,
  BiodataContent,
  BiodataTemplate,
  FaqItem,
  PricingConfig,
  UserProfile,
} from '../types/biodata';

interface SiteConfig {
  siteName: string;
  domain: string;
  tagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  supportEmail: string;
  razorpayMode: string;
  adsenseGlobalEnabled: boolean;
  adsensePublisherId: string;
  gaEnabled: boolean;
  gaMeasurementId: string;
  gscVerificationCode: string;
  gscHtmlFileToken: string;
}

interface AdminProfile {
  id: number;
  name: string;
  email: string;
  role: string;
}

interface AppContextValue {
  user: UserProfile | null;
  admin: AdminProfile | null;
  authLoading: boolean;
  templates: BiodataTemplate[];
  pricing: PricingConfig;
  site: SiteConfig;
  faqs: FaqItem[];
  ads: AdPlacement[];
  draftContent: BiodataContent;
  draftTemplateSlug: string;
  draftLanguage: 'English' | 'Bengali' | 'Hindi';
  setDraftContent: React.Dispatch<React.SetStateAction<BiodataContent>>;
  setDraftTemplateSlug: (slug: string) => void;
  setDraftLanguage: (lang: 'English' | 'Bengali' | 'Hindi') => void;
  resetDraft: () => void;
  refreshUser: () => Promise<void>;
  refreshAdmin: () => Promise<void>;
  refreshConfig: () => Promise<void>;
  logoutUser: () => Promise<void>;
  logoutAdmin: () => Promise<void>;
}

const DEFAULT_PRICING: PricingConfig = {
  currency: 'INR',
  currencySymbol: '₹',
  freePrice: 0,
  premiumMonthlyPrice: 299,
  premiumLifetimePrice: 799,
  freeAiLimit: 5,
  premiumAiLimit: 100,
  freeMaxBiodatas: 2,
  premiumMaxBiodatas: 25,
};

const DEFAULT_SITE: SiteConfig = {
  siteName: 'CreateBio',
  domain: 'https://createbio.store',
  tagline: 'Your Story. Your Biodata. Beautifully Created.',
  heroHeadline: 'Your Story. Your Biodata. Beautifully Created.',
  heroSubheadline:
    'Compose culturally respectful, print-ready A4 personal, career, and family biodatas in English, Bengali, or Hindi with curated templates and an AI writing assistant.',
  supportEmail: 'support@createbio.store',
  razorpayMode: 'test',
  adsenseGlobalEnabled: false,
  adsensePublisherId: '',
  gaEnabled: true,
  gaMeasurementId: 'G-QZXZEYDCM3',
  gscVerificationCode: 'EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ',
  gscHtmlFileToken: '',
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

const DRAFT_STORAGE_KEY = 'createbio_guest_draft_v1';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [templates, setTemplates] = useState<BiodataTemplate[]>(BIODATA_TEMPLATES);
  const [pricing, setPricing] = useState<PricingConfig>(DEFAULT_PRICING);
  const [site, setSite] = useState<SiteConfig>(DEFAULT_SITE);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [ads, setAds] = useState<AdPlacement[]>([]);

  const [draftContent, setDraftContent] = useState<BiodataContent>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.content?.personal) {
          return parsed.content as BiodataContent;
        }
      }
    } catch {
      // ignore invalid storage
    }
    return DEFAULT_BIODATA_CONTENT;
  });

  const [draftTemplateSlug, setDraftTemplateSlug] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.templateSlug) return String(parsed.templateSlug);
      }
    } catch {
      // ignore
    }
    return 'classic-gold';
  });

  const [draftLanguage, setDraftLanguage] = useState<'English' | 'Bengali' | 'Hindi'>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (['English', 'Bengali', 'Hindi'].includes(parsed?.language)) {
          return parsed.language;
        }
      }
    } catch {
      // ignore
    }
    return 'English';
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          content: draftContent,
          templateSlug: draftTemplateSlug,
          language: draftLanguage,
        })
      );
    } catch {
      // ignore quota exceeded
    }
  }, [draftContent, draftTemplateSlug, draftLanguage]);

  const resetDraft = useCallback(() => {
    setDraftContent(DEFAULT_BIODATA_CONTENT);
    setDraftTemplateSlug('classic-gold');
    setDraftLanguage('English');
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: UserProfile | null }>('/api/auth/me');
      setUser(res.user);
    } catch {
      setUser(null);
    }
  }, []);

  const refreshAdmin = useCallback(async () => {
    try {
      const res = await apiRequest<{ admin: AdminProfile }>('/api/admin/me');
      setAdmin(res.admin);
    } catch {
      setAdmin(null);
    }
  }, []);

  const refreshConfig = useCallback(async () => {
    try {
      const [cfgRes, tplRes] = await Promise.all([
        apiRequest<{
          site: SiteConfig;
          pricing: PricingConfig;
          faqs: FaqItem[];
          ads: AdPlacement[];
        }>('/api/config'),
        apiRequest<{ templates: BiodataTemplate[] }>('/api/templates'),
      ]);
      if (cfgRes.site) setSite(cfgRes.site);
      if (cfgRes.pricing) setPricing(cfgRes.pricing);
      if (cfgRes.faqs) setFaqs(cfgRes.faqs);
      if (cfgRes.ads) setAds(cfgRes.ads);
      if (tplRes.templates?.length) setTemplates(tplRes.templates);
    } catch {
      // keep defaults if offline
    }
  }, []);

  useEffect(() => {
    Promise.all([refreshUser(), refreshAdmin(), refreshConfig()]).finally(() => {
      setAuthLoading(false);
    });
  }, [refreshUser, refreshAdmin, refreshConfig]);

  const logoutUser = useCallback(async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
  }, []);

  const logoutAdmin = useCallback(async () => {
    await apiRequest('/api/admin/logout', { method: 'POST' });
    setAdmin(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        admin,
        authLoading,
        templates,
        pricing,
        site,
        faqs,
        ads,
        draftContent,
        draftTemplateSlug,
        draftLanguage,
        setDraftContent,
        setDraftTemplateSlug,
        setDraftLanguage,
        resetDraft,
        refreshUser,
        refreshAdmin,
        refreshConfig,
        logoutUser,
        logoutAdmin,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
