import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

interface SeoHeadProps {
  title: string;
  description: string;
  noindex?: boolean;
}

export function SeoHead({ title, description, noindex = false }: SeoHeadProps) {
  const location = useLocation();

  useEffect(() => {
    document.title = title;

    const updateMeta = (selector: string, attrName: string, attrValue: string, content: string) => {
      let el = document.querySelector(selector) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    updateMeta('meta[name="description"]', 'name', 'description', description);
    updateMeta('meta[property="og:title"]', 'property', 'og:title', title);
    updateMeta('meta[property="og:description"]', 'property', 'og:description', description);
    updateMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    updateMeta('meta[name="twitter:description"]', 'name', 'twitter:description', description);

    if (noindex) {
      updateMeta('meta[name="robots"]', 'name', 'robots', 'noindex, nofollow');
    } else {
      updateMeta('meta[name="robots"]', 'name', 'robots', 'index, follow');
    }

    const canonicalHref = `${window.location.origin}${location.pathname}`;
    const bannerImage = `${window.location.origin}/assets/images/biodata_studio_banner_1795104748098.jpg`;
    updateMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);
    updateMeta('meta[property="og:image"]', 'property', 'og:image', bannerImage);
    updateMeta('meta[name="twitter:image"]', 'name', 'twitter:image', bannerImage);

    let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', canonicalHref);
  }, [title, description, noindex, location.pathname]);

  return null;
}
