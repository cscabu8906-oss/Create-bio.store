import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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

export const USER_SESSION_TIMEOUT_SECONDS = 20 * 60; // 20 minutes
export const ADMIN_SESSION_TIMEOUT_SECONDS = 10 * 60; // 10 minutes
export const SESSION_TIMEOUT_SECONDS = USER_SESSION_TIMEOUT_SECONDS;
const SESSION_PING_INTERVAL_MS = 30 * 1000; // Refresh server session at most once every 30s on active interaction

export function formatSessionCountdown(seconds: number | null, defaultMinutes = 20): string {
  if (seconds === null) return `${String(defaultMinutes).padStart(2, '0')}:00`;
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface SiteConfig {
  siteName: string;
  domain: string;
  tagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  supportEmail: string;
  whatsappEnabled: boolean;
  whatsappNumber: string;
  whatsappMessage: string;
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
  twoFactorEnabled?: boolean;
}

interface AppContextValue {
  user: UserProfile | null;
  admin: AdminProfile | null;
  authLoading: boolean;
  userSecondsLeft: number | null;
  adminSecondsLeft: number | null;
  userTimedOut: boolean;
  adminTimedOut: boolean;
  clearUserTimeoutNotice: () => void;
  clearAdminTimeoutNotice: () => void;
  keepUserSessionAlive: () => Promise<void>;
  keepAdminSessionAlive: () => Promise<void>;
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
  whatsappEnabled: true,
  whatsappNumber: '',
  whatsappMessage: 'Hi CreateBio Support, I need help with my biodata.',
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

function computeSecondsLeft(expiresAtIso: string | null): number | null {
  if (!expiresAtIso) return null;
  const targetMs = new Date(expiresAtIso).getTime();
  if (Number.isNaN(targetMs)) return null;
  return Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [userExpiresAt, setUserExpiresAt] = useState<string | null>(null);
  const [adminExpiresAt, setAdminExpiresAt] = useState<string | null>(null);
  const [userSecondsLeft, setUserSecondsLeft] = useState<number | null>(null);
  const [adminSecondsLeft, setAdminSecondsLeft] = useState<number | null>(null);
  const [userTimedOut, setUserTimedOut] = useState(false);
  const [adminTimedOut, setAdminTimedOut] = useState(false);

  const lastUserPingAtRef = useRef<number>(0);
  const lastAdminPingAtRef = useRef<number>(0);
  const userExpiringRef = useRef<boolean>(false);
  const adminExpiringRef = useRef<boolean>(false);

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

  const clearUserTimeoutNotice = useCallback(() => setUserTimedOut(false), []);
  const clearAdminTimeoutNotice = useCallback(() => setAdminTimedOut(false), []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiRequest<{
        user: UserProfile | null;
        sessionExpiresAt?: string | null;
        sessionExpired?: boolean;
      }>('/api/auth/me');
      setUser(res.user);
      if (res.user) {
        const exp =
          res.sessionExpiresAt ||
          new Date(Date.now() + USER_SESSION_TIMEOUT_SECONDS * 1000).toISOString();
        setUserExpiresAt(exp);
        setUserSecondsLeft(computeSecondsLeft(exp));
        setUserTimedOut(false);
        lastUserPingAtRef.current = Date.now();
        userExpiringRef.current = false;
      } else {
        setUserExpiresAt(null);
        setUserSecondsLeft(null);
        if (res.sessionExpired) {
          setUserTimedOut(true);
        }
      }
    } catch {
      setUser(null);
      setUserExpiresAt(null);
      setUserSecondsLeft(null);
    }
  }, []);

  const refreshAdmin = useCallback(async () => {
    try {
      const res = await apiRequest<{
        admin: AdminProfile;
        sessionExpiresAt?: string | null;
      }>('/api/admin/me');
      setAdmin(res.admin);
      const exp =
        res.sessionExpiresAt ||
        new Date(Date.now() + ADMIN_SESSION_TIMEOUT_SECONDS * 1000).toISOString();
      setAdminExpiresAt(exp);
      setAdminSecondsLeft(computeSecondsLeft(exp));
      setAdminTimedOut(false);
      lastAdminPingAtRef.current = Date.now();
      adminExpiringRef.current = false;
    } catch {
      setAdmin(null);
      setAdminExpiresAt(null);
      setAdminSecondsLeft(null);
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
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore errors if session already expired
    } finally {
      setUser(null);
      setUserExpiresAt(null);
      setUserSecondsLeft(null);
    }
  }, []);

  const logoutAdmin = useCallback(async () => {
    try {
      await apiRequest('/api/admin/logout', { method: 'POST' });
    } catch {
      // ignore errors if session already expired
    } finally {
      setAdmin(null);
      setAdminExpiresAt(null);
      setAdminSecondsLeft(null);
    }
  }, []);

  const keepUserSessionAlive = useCallback(async () => {
    if (!user) return;
    lastUserPingAtRef.current = Date.now();
    try {
      const res = await apiRequest<{ ok: boolean; sessionExpiresAt: string }>(
        '/api/auth/session-ping',
        { method: 'POST' }
      );
      if (res.sessionExpiresAt) {
        setUserExpiresAt(res.sessionExpiresAt);
        setUserSecondsLeft(computeSecondsLeft(res.sessionExpiresAt));
      }
    } catch {
      // 401 handler handles expiry event if session already elapsed
    }
  }, [user]);

  const keepAdminSessionAlive = useCallback(async () => {
    if (!admin) return;
    lastAdminPingAtRef.current = Date.now();
    try {
      const res = await apiRequest<{ ok: boolean; sessionExpiresAt: string }>(
        '/api/admin/session-ping',
        { method: 'POST' }
      );
      if (res.sessionExpiresAt) {
        setAdminExpiresAt(res.sessionExpiresAt);
        setAdminSecondsLeft(computeSecondsLeft(res.sessionExpiresAt));
      }
    } catch {
      // 401 handler handles expiry event if session already elapsed
    }
  }, [admin]);

  // Trigger automatic logout when wall-clock deadline is reached
  const triggerUserAutoLogout = useCallback(async () => {
    if (userExpiringRef.current) return;
    userExpiringRef.current = true;
    setUserTimedOut(true);
    await logoutUser();
  }, [logoutUser]);

  const triggerAdminAutoLogout = useCallback(async () => {
    if (adminExpiringRef.current) return;
    adminExpiringRef.current = true;
    setAdminTimedOut(true);
    await logoutAdmin();
  }, [logoutAdmin]);

  // Listen for 401 session-expired events from apiRequest
  useEffect(() => {
    const onExpired = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: 'user' | 'admin' }>).detail;
      if (detail?.scope === 'admin') {
        setAdmin(null);
        setAdminExpiresAt(null);
        setAdminSecondsLeft(null);
        setAdminTimedOut(true);
      } else {
        setUser(null);
        setUserExpiresAt(null);
        setUserSecondsLeft(null);
        setUserTimedOut(true);
      }
    };
    window.addEventListener('cb:session-expired', onExpired);
    return () => window.removeEventListener('cb:session-expired', onExpired);
  }, []);

  // Track real user/admin interaction and throttled keepalive ping every 30s of activity
  useEffect(() => {
    if (!user && !admin) return;

    const handleInteraction = () => {
      const now = Date.now();
      if (user && !userExpiringRef.current) {
        if (now - lastUserPingAtRef.current >= SESSION_PING_INTERVAL_MS) {
          keepUserSessionAlive();
        }
      }
      if (admin && !adminExpiringRef.current) {
        if (now - lastAdminPingAtRef.current >= SESSION_PING_INTERVAL_MS) {
          keepAdminSessionAlive();
        }
      }
    };

    const opts: AddEventListenerOptions = { passive: true };
    window.addEventListener('pointerdown', handleInteraction, opts);
    window.addEventListener('keydown', handleInteraction, opts);
    window.addEventListener('touchstart', handleInteraction, opts);
    window.addEventListener('scroll', handleInteraction, opts);

    return () => {
      window.removeEventListener('pointerdown', handleInteraction, opts);
      window.removeEventListener('keydown', handleInteraction, opts);
      window.removeEventListener('touchstart', handleInteraction, opts);
      window.removeEventListener('scroll', handleInteraction, opts);
    };
  }, [user, admin, keepUserSessionAlive, keepAdminSessionAlive]);

  // 1-second countdown ticker + tab visibility check for exact 20m user / 10m admin auto-logout
  useEffect(() => {
    if (!userExpiresAt && !adminExpiresAt) return;

    const evaluateTimers = () => {
      if (user && userExpiresAt) {
        const left = computeSecondsLeft(userExpiresAt);
        setUserSecondsLeft(left);
        if (left !== null && left <= 0) {
          triggerUserAutoLogout();
        }
      }
      if (admin && adminExpiresAt) {
        const left = computeSecondsLeft(adminExpiresAt);
        setAdminSecondsLeft(left);
        if (left !== null && left <= 0) {
          triggerAdminAutoLogout();
        }
      }
    };

    evaluateTimers();
    const interval = window.setInterval(evaluateTimers, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        evaluateTimers();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, admin, userExpiresAt, adminExpiresAt, triggerUserAutoLogout, triggerAdminAutoLogout]);

  return (
    <AppContext.Provider
      value={{
        user,
        admin,
        authLoading,
        userSecondsLeft,
        adminSecondsLeft,
        userTimedOut,
        adminTimedOut,
        clearUserTimeoutNotice,
        clearAdminTimeoutNotice,
        keepUserSessionAlive,
        keepAdminSessionAlive,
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
