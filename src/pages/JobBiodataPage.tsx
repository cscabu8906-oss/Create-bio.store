import React from 'react';
import { SeoHead } from '../components/layout/SeoHead';
import { JobBiodataStudio } from '../components/biodata/JobBiodataStudio';

export const JobBiodataPage: React.FC = () => {
  return (
    <div>
      <SeoHead
        title="Job Biodata Maker Online — CreateBio"
        description="Build an executive A4 job biodata with structured academic qualification tables, work experience, skills, AI career objective generator, and formal declaration."
      />
      <JobBiodataStudio />
    </div>
  );
};
