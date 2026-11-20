import React from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { SiteHeader } from './components/layout/SiteHeader';
import { SiteFooter } from './components/layout/SiteFooter';
import { GoogleIntegrations } from './components/layout/GoogleIntegrations';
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

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <GoogleIntegrations />
        <div className="min-h-screen flex flex-col bg-white text-neutral-900">
          <SiteHeader />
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
        </div>
      </AppProvider>
    </BrowserRouter>
  );
}
