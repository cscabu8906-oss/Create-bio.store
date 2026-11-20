import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiRequest } from '../lib/api';
import { SeoHead } from '../components/layout/SeoHead';
import { BiodataBuilderWorkspace } from '../components/biodata/BiodataBuilderWorkspace';
import { JobBiodataStudio } from '../components/biodata/JobBiodataStudio';
import type { BiodataRecord } from '../types/biodata';

export const EditBiodataPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [record, setRecord] = useState<BiodataRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiRequest<{ biodata: BiodataRecord }>(`/api/biodatas/${id}`)
      .then((res) => setRecord(res.biodata))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load biodata.'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-neutral-600">
        Loading your saved biodata profile...
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-[#650624]">Profile Unavailable</h1>
        <p className="text-sm text-neutral-600">{error || 'Biodata record not found.'}</p>
        <Link
          to="/my-biodatas"
          className="inline-block px-5 py-2.5 rounded-lg bg-[#A30D3B] text-white text-sm font-medium"
        >
          Back to My Biodatas
        </Link>
      </div>
    );
  }

  return (
    <div>
      <SeoHead
        title={`Edit ${record.title} — CreateBio`}
        description="Edit and update your saved private marriage biodata profile."
        noindex
      />
      {record.data.jobProfile ? (
        <JobBiodataStudio
          existingBiodataId={record.id}
          initialJobData={record.data.jobProfile}
          initialLanguage={record.language}
        />
      ) : (
        <BiodataBuilderWorkspace
          existingBiodataId={record.id}
          initialData={record.data}
          initialTemplateSlug={record.template_slug}
          initialLanguage={record.language}
          initialTitle={record.title}
        />
      )}
    </div>
  );
};
