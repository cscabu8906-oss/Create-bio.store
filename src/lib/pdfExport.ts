import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { trackAnalyticsEvent } from './analytics';

/**
 * Exports an A4 DOM node (794x1123) into a high-resolution A4 PDF file.
 * Uses html-to-image (SVG foreignObject) so complex Bengali & Hindi OpenType
 * ligatures render identically to the browser's live DOM without garbling.
 */
export async function exportBiodataToPdf(elementId: string, fileName: string): Promise<void> {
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

  pdf.save(`${safeName}-createbio.pdf`);
  trackAnalyticsEvent('biodata_pdf_exported', { element_id: elementId });
}
