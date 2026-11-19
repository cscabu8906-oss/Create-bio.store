import React from 'react';
import { useApp } from '../../context/AppContext';

export const AdSlot: React.FC<{ slotKey: string }> = ({ slotKey }) => {
  const { user, site, ads } = useApp();

  // Never show advertisements on premium member pages
  if (user?.plan === 'premium') return null;

  // Keep AdSense disabled until global toggle, publisher ID, and slot approval are configured
  if (!site.adsenseGlobalEnabled || !site.adsensePublisherId) return null;

  const placement = ads.find((a) => a.slot_key === slotKey);
  if (!placement || !placement.is_enabled || !placement.ad_slot_id) return null;

  return (
    <aside
      aria-label="Sponsored placement"
      className="my-8 mx-auto max-w-4xl rounded-xl border border-[#EAE0E2] bg-[#FCF9F7] p-4 text-center no-print"
    >
      <p className="text-[11px] text-neutral-500 mb-2">Advertisement</p>
      <ins
        className="adsbygoogle block min-h-[90px]"
        data-ad-client={placement.ad_client || site.adsensePublisherId}
        data-ad-slot={placement.ad_slot_id}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
};
