import React, { useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Clock, X } from 'lucide-react';
import { AppProvider, formatSessionCountdown, useApp } from './context/AppContext';
import { SiteHeader } from './components/layout/SiteHeader';
import { SiteFooter } from './components/layout/SiteFooter';
import { GoogleIntegrations } from './components/layout/GoogleIntegrations';
import { WhatsAppSupportWidget } from './components/layout/WhatsAppSupportWidget';
import { HomePage } from './pages/HomePage';
import { CreateBiodataPage } from './pages/CreateBiodataPage';
import { SimpleBiodataPage } from './pages/SimpleBiodataPage';
import { JobBiodataPage } from './pages/JobBiodataPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { TemplateDetailPage } from './pages/TemplateDetailPage';
import { AiWriterPage } from './pages/AiWriterPage';
import { PricingPage } from './pages/PricingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { MyBiodatasPage } from './pages/MyBiodatasPage';
import { EditBiodataPage } from './pages/EditBiodataPage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { FaqPage } from './pages/FaqPage';
import { PrivacyPolicyPage, RefundPolicyPage, TermsPage } from './pages/LegalPages';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

const NotFoundPage: React.FC = () => (
  <div className="mx-auto max-w-2xl px-4 py-20 text-center space-y-4">
    <h1 className="font-display text-4xl font-bold text-[#650624]">Page Not Found</h1>
    <p className="text-sm text-neutral-600">
      The page you are looking for does not exist on CreateBio.
    </p>
    <Link
      to="/"
      className="inline-block px-5 py-2.5 rounded-lg bg-[#A30D3B] text-white text-sm font-medium"
    >
      Return Home
    </Link>
  </div>
);

const SessionGuard: React.FC = () => {
  const {
    user,
    admin,
    authLoading,
    userSecondsLeft,
    adminSecondsLeft,
    userTimedOut,
    adminTimedOut,
    clearUserTimeoutNotice,
    keepUserSessionAlive,
    keepAdminSessionAlive,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const isAdminPanelRoute = location.pathname === '/admin';
  const isUserProtectedRoute =
    location.pathname.startsWith('/dashboard') ||
    location.pathname.startsWith('/my-biodatas') ||
    location.pathname.startsWith('/edit-biodata');

  useEffect(() => {
    if (authLoading) return;
    if (isAdminPanelRoute && !admin) {
      navigate(adminTimedOut ? '/admin/login?timeout=1' : '/admin/login', { replace: true });
      return;
    }
    if (isUserProtectedRoute && !user) {
      navigate(userTimedOut ? '/login?timeout=1' : '/login', { replace: true });
    }
  }, [
    authLoading,
    isAdminPanelRoute,
    isUserProtectedRoute,
    admin,
    user,
    adminTimedOut,
    userTimedOut,
    navigate,
  ]);

  const showAdminLowWarning =
    Boolean(admin) &&
    isAdminPanelRoute &&
    adminSecondsLeft !== null &&
    adminSecondsLeft > 0 &&
    adminSecondsLeft <= 120;

  const showUserLowWarning =
    Boolean(user) &&
    !isAdminPanelRoute &&
    userSecondsLeft !== null &&
    userSecondsLeft > 0 &&
    userSecondsLeft <= 120;

  const showPublicTimeoutNotice =
    !user &&
    userTimedOut &&
    !isUserProtectedRoute &&
    !isAdminPanelRoute &&
    location.pathname !== '/login' &&
    location.pathname !== '/admin/login';

  if (!showAdminLowWarning && !showUserLowWarning && !showPublicTimeoutNotice) {
    return null;
  }

  if (showAdminLowWarning) {
    return (
      <div className="bg-amber-50 border-b border-amber-200 text-amber-950 px-4 py-2.5 text-xs no-print">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 font-medium">
            <Clock className="w-3.5 h-3.5 text-amber-700" />
            Admin session will automatically log out in{' '}
            <strong className="font-mono tabular-nums">
              {formatSessionCountdown(adminSecondsLeft, 10)}
            </strong>{' '}
            due to inactivity.
          </span>
          <button
            type="button"
            onClick={() => keepAdminSessionAlive()}
            className="px-3 py-1 rounded-md bg-amber-900 text-white font-semibold hover:bg-amber-800"
          >
            Stay Signed In (Reset 10m)
          </button>
        </div>
      </div>
    );
  }

  if (showUserLowWarning) {
    return (
      <div className="bg-amber-50 border-b border-amber-200 text-amber-950 px-4 py-2.5 text-xs no-print">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 font-medium">
            <Clock className="w-3.5 h-3.5 text-amber-700" />
            Your session will automatically log out in{' '}
            <strong className="font-mono tabular-nums">
              {formatSessionCountdown(userSecondsLeft)}
            </strong>{' '}
            due to inactivity.
          </span>
          <button
            type="button"
            onClick={() => keepUserSessionAlive()}
            className="px-3 py-1 rounded-md bg-[#A30D3B] text-white font-semibold hover:bg-[#650624]"
          >
            Stay Signed In (Reset 20m)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#FDF2F5] border-b border-[#EAE0E2] text-[#650624] px-4 py-2.5 text-xs no-print">
      <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 font-medium">
          <Clock className="w-3.5 h-3.5" />
          You were automatically logged out after 20 minutes of inactivity.
        </span>
        <div className="flex items-center gap-2">
          <Link
            to="/login"
            onClick={() => clearUserTimeoutNotice()}
            className="px-3 py-1 rounded-md bg-[#A30D3B] text-white font-semibold hover:bg-[#650624]"
          >
            Sign In Again
          </Link>
          <button
            type="button"
            onClick={() => clearUserTimeoutNotice()}
            aria-label="Dismiss logout notice"
            className="p-1 text-neutral-500 hover:text-neutral-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <GoogleIntegrations />
        <div className="min-h-screen flex flex-col bg-white text-neutral-900">
          <SiteHeader />
          <SessionGuard />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/create" element={<CreateBiodataPage />} />
              <Route path="/simple-biodata" element={<SimpleBiodataPage />} />
              <Route path="/job-biodata" element={<JobBiodataPage />} />
              <Route path="/templates" element={<TemplatesPage />} />
              <Route path="/templates/:slug" element={<TemplateDetailPage />} />
              <Route path="/ai-writer" element={<AiWriterPage />} />
              <Route path="/pricing" element={<PricingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/my-biodatas" element={<MyBiodatasPage />} />
              <Route path="/edit-biodata/:id" element={<EditBiodataPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/faq" element={<FaqPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/terms-and-conditions" element={<TermsPage />} />
              <Route path="/refund-policy" element={<RefundPolicyPage />} />
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </main>
          <SiteFooter />
          <WhatsAppSupportWidget />
        </div>
      </AppProvider>
    </BrowserRouter>
  );
}
