import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import {
  initGoogleAnalytics,
  normalizeGaId,
  syncGscVerificationMeta,
  trackPageView,
} from '../../lib/analytics';

export const GoogleIntegrations: React.FC = () => {
  const { site } = useApp();
  const location = useLocation();
  const lastTrackedRef = useRef<string>('');

  useEffect(() => {
    syncGscVerificationMeta(site.gscVerificationCode || '');
  }, [site.gscVerificationCode]);

  const initialHandledRef = useRef(false);

  useEffect(() => {
    if (!site.gaEnabled || !site.gaMeasurementId) return;
    if (location.pathname.startsWith('/admin')) return;

    const gaId = initGoogleAnalytics(site.gaMeasurementId);
    if (!gaId) return;

    const fullPath = `${location.pathname}${location.search}`;
    const key = `${gaId}:${fullPath}`;

    if (!initialHandledRef.current && window.__CB_GA_SERVER_ID === gaId) {
      initialHandledRef.current = true;
      lastTrackedRef.current = key;
      return;
    }
    initialHandledRef.current = true;

    if (lastTrackedRef.current === key) return;
    lastTrackedRef.current = key;

    // Defer slightly so SeoHead updates document.title before page_view fires
    const timer = window.setTimeout(() => {
      const normalized = normalizeGaId(gaId);
      if (normalized) {
        trackPageView(normalized, fullPath, document.title);
      }
    }, 50);

    return () => window.clearTimeout(timer);
  }, [site.gaEnabled, site.gaMeasurementId, location.pathname, location.search]);

  return null;
};
