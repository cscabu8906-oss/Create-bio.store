import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, Download, Edit3, Plus, Trash2 } from 'lucide-react';
import { formatSessionCountdown, useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { exportBiodataToPdf, persistExportedBiodataAndPdf } from '../lib/pdfExport';
import { SeoHead } from '../components/layout/SeoHead';
import { BiodataTemplateRenderer } from '../components/biodata/BiodataTemplateRenderer';
import { JobBiodataRenderer } from '../components/biodata/JobBiodataRenderer';
import type { BiodataRecord } from '../types/biodata';

export const MyBiodatasPage: React.FC = () => {
  const { user, authLoading, templates, userSecondsLeft, keepUserSessionAlive } = useApp();
  const navigate = useNavigate();
  const [items, setItems] = useState<BiodataRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportTarget, setExportTarget] = useState<BiodataRecord | null>(null);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const loadList = () => {
    setLoading(true);
    apiRequest<{ biodatas: BiodataRecord[] }>('/api/biodatas')
      .then((res) => setItems(res.biodatas))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load profiles.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login');
      return;
    }
    if (user) loadList();
  }, [user, authLoading, navigate]);

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/biodatas/${id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete profile.');
    }
  };

  const handleQuickDownload = async (record: BiodataRecord) => {
    setError('');
    setStatusMessage('');
    setExportTarget(record);
    setTimeout(async () => {
      try {
        const pdfResult = await exportBiodataToPdf('my-biodatas-export-sheet', record.title);
        await persistExportedBiodataAndPdf({
          fileName: pdfResult.fileName,
          pdfDataUrl: pdfResult.pdfDataUrl,
          existingBiodataId: record.id,
        });
        setStatusMessage(`PDF "${pdfResult.fileName}" downloaded & saved to your Dashboard documents.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to export PDF.');
      } finally {
        setExportTarget(null);
      }
    }, 150);
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-neutral-600">
        Loading your saved biodatas...
      </div>
    );
  }

  const exportTemplate = exportTarget
    ? templates.find((t) => t.slug === exportTarget.template_slug) || templates[0]
    : null;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <SeoHead
        title="My Saved Biodatas — CreateBio"
        description="Edit, download, or manage your private marriage biodata profiles."
        noindex
      />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE0E2] pb-5">
        <div>
          <h1 className="font-display text-4xl font-bold text-[#650624]">My Biodatas</h1>
          <p className="text-sm text-neutral-600 mt-1">
            Private to your account. Edit details anytime or export a fresh A4 PDF.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {userSecondsLeft !== null && (
            <button
              type="button"
              onClick={() => keepUserSessionAlive()}
              title="Click to reset the 20-minute inactivity timer"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border text-xs font-medium tabular-nums transition-colors ${
                userSecondsLeft <= 120
                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  : 'border-[#EAE0E2] bg-[#FCF9F7] text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#A30D3B]" />
              Auto-logout: {formatSessionCountdown(userSecondsLeft)}
            </button>
          )}
          <Link
            to="/create"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" /> New Biodata
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {statusMessage}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-[#EAE0E2] bg-[#FCF9F7] p-12 text-center space-y-3">
          <p className="text-neutral-700 font-medium">No saved biodata profiles found.</p>
          <Link
            to="/create"
            className="inline-block px-5 py-2.5 rounded-lg bg-[#A30D3B] text-white text-sm font-medium"
          >
            Create Your First Biodata
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-[#EAE0E2] bg-white p-6 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <span>{item.template_slug}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.language}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {new Date(item.updated_at).toLocaleDateString()}
                  </span>
                </div>
                <h2 className="font-display text-2xl font-bold text-neutral-900">{item.title}</h2>
                <p className="text-xs text-neutral-600">
                  {item.data.personal.fullName || 'Unnamed'}{' '}
                  {item.data.educationCareer.profession
                    ? `· ${item.data.educationCareer.profession}`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#EAE0E2]">
                <Link
                  to={`/edit-biodata/${item.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#EAE0E2] text-xs font-medium text-neutral-800 hover:bg-[#FCF9F7]"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </Link>
                <button
                  type="button"
                  onClick={() => handleQuickDownload(item)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#A30D3B] hover:bg-[#650624] text-white text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {exportTarget && (
        <div className="fixed -left-[9999px] top-0 pointer-events-none">
          {exportTarget.data.jobProfile ? (
            <JobBiodataRenderer
              id="my-biodatas-export-sheet"
              data={exportTarget.data.jobProfile}
              language={exportTarget.language}
            />
          ) : exportTemplate ? (
            <BiodataTemplateRenderer
              id="my-biodatas-export-sheet"
              template={exportTemplate}
              data={exportTarget.data}
              language={exportTarget.language}
            />
          ) : null}
        </div>
      )}
    </div>
  );
};
