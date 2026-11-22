import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { apiRequest } from './api';
import { trackAnalyticsEvent } from './analytics';
import type { AiLanguage, BiodataContent } from '../types/biodata';

export interface PdfExportResult {
  fileName: string;
  pdfDataUrl: string;
  byteSize: number;
}

export interface AutoSavePdfOptions {
  fileName: string;
  pdfDataUrl: string;
  existingBiodataId?: number;
  profilePayload?: {
    title: string;
    templateSlug: string;
    language: AiLanguage;
    data: BiodataContent;
  };
}

export interface AutoSavePdfResult {
  savedBiodataId?: number;
  savedFileId?: number;
  profileSaveError?: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

/**
 * Exports an A4 DOM node (794x1123) into a high-resolution A4 PDF file.
 * Uses html-to-image (SVG foreignObject) so complex Bengali & Hindi OpenType
 * ligatures render identically to the browser's live DOM without garbling.
 * Returns the serialized PDF payload so signed-in users can persist it automatically.
 */
export async function exportBiodataToPdf(
  elementId: string,
  fileName: string
): Promise<PdfExportResult> {
  const node = document.getElementById(elementId);
  if (!node) {
    throw new Error('Preview sheet not ready for PDF export.');
  }

  const dataUrl = await toPng(node, {
    quality: 1,
    pixelRatio: 2,
    backgroundColor: '#ffffff',
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  pdf.addImage(dataUrl, 'PNG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');

  const safeName =
    fileName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'marriage-biodata';

  const outputName = `${safeName}-createbio.pdf`;
  const pdfBuffer = pdf.output('arraybuffer');
  const pdfBase64 = arrayBufferToBase64(pdfBuffer);
  const pdfDataUrl = `data:application/pdf;base64,${pdfBase64}`;

  pdf.save(outputName);
  trackAnalyticsEvent('biodata_pdf_exported', { element_id: elementId });

  return {
    fileName: outputName,
    pdfDataUrl,
    byteSize: pdfBuffer.byteLength,
  };
}

/**
 * Automatically saves (or updates) the user's biodata profile and uploads the
 * exported PDF document to protected account storage on the server.
 */
export async function persistExportedBiodataAndPdf(
  options: AutoSavePdfOptions
): Promise<AutoSavePdfResult> {
  let savedBiodataId = options.existingBiodataId;
  let profileSaveError: string | undefined;

  if (options.profilePayload) {
    try {
      if (savedBiodataId) {
        await apiRequest(`/api/biodatas/${savedBiodataId}`, {
          method: 'PUT',
          body: JSON.stringify(options.profilePayload),
        });
      } else {
        const res = await apiRequest<{ biodata: { id: number } }>('/api/biodatas', {
          method: 'POST',
          body: JSON.stringify(options.profilePayload),
        });
        savedBiodataId = res.biodata.id;
      }
    } catch (err) {
      profileSaveError =
        err instanceof Error ? err.message : 'Could not auto-save biodata profile.';
    }
  }

  const fileRes = await apiRequest<{ file: { id: number } }>('/api/files/upload', {
    method: 'POST',
    body: JSON.stringify({
      category: 'document',
      originalName: options.fileName,
      mimeType: 'application/pdf',
      base64Data: options.pdfDataUrl,
      biodataId: savedBiodataId ?? null,
    }),
  });

  return {
    savedBiodataId,
    savedFileId: fileRes.file.id,
    profileSaveError,
  };
}
