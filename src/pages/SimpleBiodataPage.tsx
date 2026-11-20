import React from 'react';
import { SeoHead } from '../components/layout/SeoHead';
import { SimpleBiodataStudio } from '../components/biodata/SimpleBiodataStudio';

export const SimpleBiodataPage: React.FC = () => {
  return (
    <div>
      <SeoHead
        title="Modern Simple Biodata Creator — CreateBio"
        description="Create a clean, modern, single-page personal, career, or family A4 biodata in seconds with live preview, AI bio polish, and instant PDF download."
      />
      <SimpleBiodataStudio />
    </div>
  );
};
