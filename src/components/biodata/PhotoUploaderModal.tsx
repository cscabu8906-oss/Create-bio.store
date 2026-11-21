import React, { useRef, useState } from 'react';
import { Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';

interface PhotoUploaderModalProps {
  currentPhoto?: string;
  onApply: (dataUrl: string) => void;
  onClose: () => void;
}

const MAX_FILE_BYTES = 3 * 1024 * 1024; // 3 MB

export const PhotoUploaderModal: React.FC<PhotoUploaderModalProps> = ({
  currentPhoto,
  onApply,
  onClose,
}) => {
  const { user } = useApp();
  const [imageSrc, setImageSrc] = useState<string>(currentPhoto || '');
  const [selectedFileName, setSelectedFileName] = useState<string>('portrait.jpg');
  const [zoom, setZoom] = useState<number>(1);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [uploading, setUploading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const imgRef = useRef<HTMLImageElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please upload a JPG, PNG, or WebP portrait image.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('Image size must be 3 MB or smaller.');
      return;
    }

    setSelectedFileName(file.name || 'portrait.jpg');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageSrc(reader.result);
        setZoom(1);
        setOffsetX(0);
        setOffsetY(0);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCropAndApply = async () => {
    if (!imageSrc) {
      setError('Please select a photo first.');
      return;
    }
    const img = imgRef.current;
    let outputDataUrl = imageSrc;

    if (img) {
      const canvas = document.createElement('canvas');
      const outW = 400;
      const outH = 500;
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FCF9F7';
      ctx.fillRect(0, 0, outW, outH);

      const naturalW = img.naturalWidth || outW;
      const naturalH = img.naturalHeight || outH;
      const baseScale = Math.max(outW / naturalW, outH / naturalH);
      const drawW = naturalW * baseScale * zoom;
      const drawH = naturalH * baseScale * zoom;
      const drawX = (outW - drawW) / 2 + offsetX;
      const drawY = (outH - drawH) / 2 + offsetY;

      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      outputDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    }

    if (user && outputDataUrl.startsWith('data:image/')) {
      setUploading(true);
      setError('');
      try {
        const res = await apiRequest<{ file: { id: number; url: string } }>('/api/files/upload', {
          method: 'POST',
          body: JSON.stringify({
            category: 'portrait',
            originalName: selectedFileName,
            mimeType: 'image/jpeg',
            base64Data: outputDataUrl,
          }),
        });
        onApply(res.file.url);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to upload photo to server storage.');
      } finally {
        setUploading(false);
      }
      return;
    }

    onApply(outputDataUrl);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload and crop profile photo"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EAE0E2] p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between border-b border-[#EAE0E2] pb-3">
          <h2 className="font-display text-2xl font-bold text-[#650624]">
            Portrait Photo &amp; Crop
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#A30D3B]/40 bg-[#FDF2F5]/60 p-5 cursor-pointer hover:bg-[#FDF2F5] transition-colors">
          <Upload className="w-5 h-5 text-[#A30D3B]" />
          <span className="text-sm font-medium text-[#650624]">
            Choose JPG, PNG, or WebP (Max 3 MB)
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {error && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {imageSrc && (
          <div className="space-y-4">
            <div className="mx-auto w-48 h-60 rounded-xl overflow-hidden border border-[#EAE0E2] bg-[#FCF9F7] relative">
              <img
                ref={imgRef}
                src={imageSrc}
                alt="Portrait crop preview"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover select-none"
                style={{
                  transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="flex items-center gap-1 text-neutral-600 font-medium">
                  <ZoomIn className="w-3.5 h-3.5" /> Zoom ({zoom.toFixed(1)}x)
                </span>
                <input
                  type="range"
                  min={1}
                  max={2.4}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-[#A30D3B]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-neutral-600 font-medium block">Horizontal</span>
                <input
                  type="range"
                  min={-80}
                  max={80}
                  step={2}
                  value={offsetX}
                  onChange={(e) => setOffsetX(Number(e.target.value))}
                  className="w-full accent-[#A30D3B]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-neutral-600 font-medium block">Vertical</span>
                <input
                  type="range"
                  min={-80}
                  max={80}
                  step={2}
                  value={offsetY}
                  onChange={(e) => setOffsetY(Number(e.target.value))}
                  className="w-full accent-[#A30D3B]"
                />
              </label>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-[#EAE0E2]">
          <button
            type="button"
            onClick={() => {
              onApply('');
              onClose();
            }}
            className="text-sm text-neutral-600 hover:text-red-700 font-medium flex items-center gap-1"
          >
            <ZoomOut className="w-4 h-4" /> Remove Photo
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-neutral-700 border border-[#EAE0E2] rounded-lg hover:bg-neutral-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={handleCropAndApply}
              className="px-5 py-2 text-sm font-medium text-white bg-[#A30D3B] hover:bg-[#650624] rounded-lg disabled:opacity-60"
            >
              {uploading ? 'Saving Portrait...' : 'Apply Portrait'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
