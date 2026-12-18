import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus, RotateCw, X } from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useI18n } from '../i18n';

interface AvatarCropperModalProps {
  imageSrc: string | null;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

const VIEWPORT_SIZE = 272;
const OUTPUT_SIZE = 256;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

export const AvatarCropperModal: React.FC<AvatarCropperModalProps> = ({
  imageSrc,
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);

  const [imgLoaded, setImgLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const getEffectiveDimensions = useCallback((img: HTMLImageElement, rot: number) => {
    const swapped = Math.abs(rot % 180) === 90;
    return {
      effW: swapped ? img.naturalHeight : img.naturalWidth,
      effH: swapped ? img.naturalWidth : img.naturalHeight,
    };
  }, []);

  const clampOffset = useCallback(
    (x: number, y: number, targetZoom: number, targetRot: number) => {
      const img = imgRef.current;
      if (!img) return { x: 0, y: 0 };
      const { effW, effH } = getEffectiveDimensions(img, targetRot);
      if (effW <= 0 || effH <= 0) return { x: 0, y: 0 };

      const baseScale = Math.max(VIEWPORT_SIZE / effW, VIEWPORT_SIZE / effH);
      const drawW = effW * baseScale * targetZoom;
      const drawH = effH * baseScale * targetZoom;

      const maxX = Math.max(0, (drawW - VIEWPORT_SIZE) / 2);
      const maxY = Math.max(0, (drawH - VIEWPORT_SIZE) / 2);

      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [getEffectiveDimensions]
  );

  useEffect(() => {
    if (!imageSrc) return;
    setImgLoaded(false);
    setLoadError(false);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    pointersRef.current.clear();

    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.onerror = () => {
      imgRef.current = null;
      setLoadError(true);
    };
    img.src = imageSrc;
  }, [imageSrc]);

  // Redraw crisp preview canvas whenever image, zoom, rotation, offset, or drag state changes
  useEffect(() => {
    if (!imgLoaded || !imgRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = imgRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = VIEWPORT_SIZE * dpr;
    canvas.height = VIEWPORT_SIZE * dpr;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, VIEWPORT_SIZE, VIEWPORT_SIZE);

    const { effW, effH } = getEffectiveDimensions(img, rotation);
    const baseScale = Math.max(VIEWPORT_SIZE / effW, VIEWPORT_SIZE / effH);
    const scale = baseScale * zoom;

    // Draw image with pan, rotation, zoom
    ctx.save();
    ctx.translate(VIEWPORT_SIZE / 2 + offset.x, VIEWPORT_SIZE / 2 + offset.y);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();

    // Circular aperture overlay mask
    const radius = VIEWPORT_SIZE / 2 - 4;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEWPORT_SIZE, VIEWPORT_SIZE);
    ctx.arc(VIEWPORT_SIZE / 2, VIEWPORT_SIZE / 2, radius, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
    ctx.fill('evenodd');
    ctx.restore();

    // Crisp circular border
    ctx.beginPath();
    ctx.arc(VIEWPORT_SIZE / 2, VIEWPORT_SIZE / 2, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle positioning guide lines while dragging
    if (isDragging) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(VIEWPORT_SIZE / 2, VIEWPORT_SIZE / 2, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 1;
      const third = VIEWPORT_SIZE / 3;
      ctx.beginPath();
      ctx.moveTo(third, 0);
      ctx.lineTo(third, VIEWPORT_SIZE);
      ctx.moveTo(third * 2, 0);
      ctx.lineTo(third * 2, VIEWPORT_SIZE);
      ctx.moveTo(0, third);
      ctx.lineTo(VIEWPORT_SIZE, third);
      ctx.moveTo(0, third * 2);
      ctx.lineTo(VIEWPORT_SIZE, third * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [imgLoaded, zoom, rotation, offset, isDragging, getEffectiveDimensions]);

  useBodyScrollLock(Boolean(imageSrc));
  useBackHandler(Boolean(imageSrc), onCancel, BACK_PRIORITY.SUBMODAL);

  if (!imageSrc) return null;

  const applyZoom = (nextZoom: number) => {
    const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(nextZoom.toFixed(3))));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom, rotation));
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setOffset((prev) => clampOffset(prev.x, prev.y, zoom, nextRot));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsDragging(true);

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartZoomRef.current = zoom;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const prevPoint = pointersRef.current.get(e.pointerId);
    if (!prevPoint) return;

    const dx = e.clientX - prevPoint.x;
    const dy = e.clientY - prevPoint.y;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartDistRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / pinchStartDistRef.current;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, pinchStartZoomRef.current * ratio));
      setZoom(nextZoom);
      setOffset((curr) => clampOffset(curr.x, curr.y, nextZoom, rotation));
      return;
    }

    if (pointersRef.current.size === 1) {
      setOffset((curr) => clampOffset(curr.x + dx, curr.y + dy, zoom, rotation));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      setIsDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.12 : -0.12;
    applyZoom(zoom + step);
  };

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img) return;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = OUTPUT_SIZE;
    outCanvas.height = OUTPUT_SIZE;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;

    const { effW, effH } = getEffectiveDimensions(img, rotation);
    const baseScale = Math.max(VIEWPORT_SIZE / effW, VIEWPORT_SIZE / effH);
    const ratio = OUTPUT_SIZE / VIEWPORT_SIZE;
    const scale = baseScale * zoom * ratio;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    ctx.save();
    ctx.translate(OUTPUT_SIZE / 2 + offset.x * ratio, OUTPUT_SIZE / 2 + offset.y * ratio);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();

    const dataUrl = outCanvas.toDataURL('image/jpeg', 0.86);
    onConfirm(dataUrl);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/75 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-cropper-title"
    >
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <h3 id="avatar-cropper-title" className="text-base font-bold text-slate-900">
            {t('Обрізка фото профілю', 'Crop profile photo')}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('Скасувати обрізку', 'Cancel crop')}
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loadError ? (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-center text-xs text-rose-700 font-medium">
              {t(
                'Не вдалося відкрити зображення. Оберіть інше фото у форматі JPG, PNG або WebP.',
                'Failed to open the image. Choose another JPG, PNG, or WebP photo.'
              )}
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500 text-center">
                {t(
                  'Пересувайте фото пальцем і змінюйте масштаб, щоб налаштувати кадр у колі.',
                  'Drag the photo and adjust zoom to frame it inside the circle.'
                )}
              </p>

              {/* Interactive Touch & Mouse Crop Viewport */}
              <div className="flex justify-center">
                <div
                  className="relative rounded-2xl overflow-hidden bg-slate-900 shadow-inner"
                  style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
                >
                  <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onWheel={handleWheel}
                    className="w-full h-full block touch-none select-none cursor-grab active:cursor-grabbing"
                  />
                </div>
              </div>

              {/* Zoom & Rotate Controls */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyZoom(zoom - 0.25)}
                    disabled={zoom <= MIN_ZOOM}
                    aria-label={t('Зменшити масштаб', 'Zoom out')}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200 disabled:opacity-40 transition shrink-0"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <input
                    type="range"
                    min={MIN_ZOOM}
                    max={MAX_ZOOM}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => applyZoom(parseFloat(e.target.value))}
                    aria-label={t('Масштаб фото', 'Photo zoom')}
                    className="flex-1 accent-[#0D7A72] h-2 cursor-pointer"
                  />

                  <button
                    type="button"
                    onClick={() => applyZoom(zoom + 0.25)}
                    disabled={zoom >= MAX_ZOOM}
                    aria-label={t('Збільшити масштаб', 'Zoom in')}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200 disabled:opacity-40 transition shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleRotate}
                    aria-label={t('Повернути фото на 90 градусів', 'Rotate photo 90 degrees')}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200 transition shrink-0"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-3 pt-1 pb-safe">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[48px] px-4 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition"
            >
              {t('Скасувати', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={!imgLoaded || loadError}
              onClick={handleConfirm}
              className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#16A34A] text-white text-sm font-semibold hover:bg-[#15803D] disabled:opacity-50 active:scale-[0.98] transition inline-flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>{t('Готово', 'Done')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
