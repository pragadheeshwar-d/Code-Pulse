import React, { useState, useRef, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, Move, Check } from 'lucide-react';

interface PhotoCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

export const PhotoCropModal: React.FC<PhotoCropModalProps> = ({
  imageSrc,
  onCancel,
  onConfirm
}) => {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
    };
    img.src = imageSrc;
  }, [imageSrc]);

  const handlePointerDown = (e: React.PointerEvent) => {
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset({
      x: Math.max(-120, Math.min(120, dragStartRef.current.origX + dx)),
      y: Math.max(-120, Math.min(120, dragStartRef.current.origY + dy))
    });
  };

  const handlePointerUp = () => setDragging(false);

  const handleApply = () => {
    const img = imgRef.current;
    if (!img) {
      onConfirm(imageSrc);
      return;
    }

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onConfirm(imageSrc);
      return;
    }

    // Preview box is 224x224; scale offsets proportionally
    const scaleFactor = size / 224;
    const baseScale = Math.max(size / img.width, size / img.height) * zoom;
    const drawW = img.width * baseScale;
    const drawH = img.height * baseScale;
    const dx = (size - drawW) / 2 + offset.x * scaleFactor;
    const dy = (size - drawH) / 2 + offset.y * scaleFactor;

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, dx, dy, drawW, drawH);

    const out = canvas.toDataURL('image/webp', 0.9);
    onConfirm(out);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="glass-panel rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
            <Move className="w-4 h-4 text-[var(--accent)]" />
            <span>Crop &amp; Reposition Photo</span>
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close cropper"
            className="p-1 rounded-lg text-[var(--muted)] hover:text-[var(--text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="w-56 h-56 rounded-full overflow-hidden border-2 border-[var(--accent)] relative cursor-grab active:cursor-grabbing bg-[var(--surface)] select-none touch-none"
          >
            <img
              src={imageSrc}
              alt="Crop preview"
              draggable={false}
              className="w-full h-full object-cover pointer-events-none"
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
                transformOrigin: 'center center'
              }}
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <ZoomOut className="w-4 h-4 text-[var(--muted)] shrink-0" />
          <input
            type="range"
            min={1}
            max={2.5}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Zoom"
            className="w-full accent-[var(--accent)]"
          />
          <ZoomIn className="w-4 h-4 text-[var(--muted)] shrink-0" />
        </div>

        <p className="text-[11px] text-center text-[var(--muted)]">
          Drag the image to reposition, then click Apply.
        </p>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="liquid-btn glass-pill px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--text)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="liquid-btn px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Apply Photo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
