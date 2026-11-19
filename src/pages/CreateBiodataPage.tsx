import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { SeoHead } from '../components/layout/SeoHead';
import { BiodataBuilderWorkspace } from '../components/biodata/BiodataBuilderWorkspace';

export const CreateBiodataPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const templateParam = searchParams.get('template') || undefined;

  return (
    <div>
      <SeoHead
        title="Create Marriage Biodata Online — CreateBio"
        description="Build your marriage biodata step-by-step with live A4 preview, photo cropping, AI writing assistant, and instant PDF download."
      />
      <BiodataBuilderWorkspace initialTemplateSlug={templateParam} />
    </div>
  );
};
