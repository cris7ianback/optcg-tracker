import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  ScanLine,
  Star,
  X,
} from 'lucide-react';
import { findCardVariantsByCode } from '../services/optcgApi';
import type { CardLanguage, CardSet, FlattenedVariant } from '../types/tcg';

interface CardScannerModalProps {
  open: boolean;
  language: CardLanguage;
  sets: CardSet[];
  onClose: () => void;
  getQuantity: (variantId: string, language: CardLanguage) => number;
  adjustQuantity: (variantId: string, language: CardLanguage, delta: number) => Promise<void>;
  isWishlisted: (variantId: string, language: CardLanguage) => boolean;
  toggleWishlist: (variantId: string, language: CardLanguage) => void;
}

/**
 * Extracts and normalizes a One Piece TCG card code (e.g. OP05-119, EB01-006, ST01-001, PRB01-001, P-001)
 * from noisy OCR output, fixing common OCR substitutions (O->0, I/l->1, S->5).
 */
function extractOptcgCode(rawText: string): string | null {
  const upper = rawText.toUpperCase().replace(/[—–_]/g, '-');
  // Look for patterns like OP05-119, OPO5-119, ST01-001, EB01-006, PRB01-001, P-001
  const regex = /\b(PRB|OP|EB|ST|P)\s*([0-9OILS]{0,2})\s*[- ]?\s*([0-9OILS]{3})\b/g;
  const fixDigits = (s: string) =>
    s.replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5');

  let match: RegExpExecArray | null;
  while ((match = regex.exec(upper)) !== null) {
    const prefix = match[1];
    const setNum = fixDigits(match[2] ?? '');
    const cardNum = fixDigits(match[3]);

    if (prefix === 'P') {
      if (setNum === '') return `P-${cardNum}`;
      continue;
    }
    if (setNum.length === 2) {
      return `${prefix}${setNum}-${cardNum}`;
    }
  }
  return null;
}

function preprocessCanvas(
  source: HTMLVideoElement | HTMLImageElement,
  cropRegion: { sx: number; sy: number; sw: number; sh: number },
  invert: boolean
): HTMLCanvasElement {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(160, Math.round(cropRegion.sw * scale));
  canvas.height = Math.max(60, Math.round(cropRegion.sh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(
    source,
    cropRegion.sx,
    cropRegion.sy,
    cropRegion.sw,
    cropRegion.sh,
    0,
    0,
    canvas.width,
    canvas.height
  );

  // Convert to high-contrast grayscale for cleaner OCR on card borders
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    let gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (invert) gray = 255 - gray;
    // Contrast stretch
    gray = Math.min(255, Math.max(0, (gray - 128) * 1.65 + 128));
    d[i] = gray;
    d[i + 1] = gray;
    d[i + 2] = gray;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export function CardScannerModal({
  open,
  language,
  sets,
  onClose,
  getQuantity,
  adjustQuantity,
  isWishlisted,
  toggleWishlist,
}: CardScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'unavailable'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [statusText, setStatusText] = useState<string>('Apuntá al código de la carta (ej. OP05-119)');
  const [codeInput, setCodeInput] = useState('');
  const [matches, setMatches] = useState<FlattenedVariant[]>([]);
  const [searchingCode, setSearchingCode] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  // Start rear camera when modal opens
  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraState('starting');
    setCameraError(null);
    setStatusText('Apuntá al código en la esquina inferior derecha de la carta');

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraState('unavailable');
          setCameraError('Tu navegador no permite cámara en vivo. Podés subir una foto.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('ready');
      } catch {
        if (!cancelled) {
          setCameraState('unavailable');
          setCameraError('No se pudo abrir la cámara. Podés sacar o elegir una foto abajo.');
        }
      }
    })();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      stopCamera();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, stopCamera]);

  // Lookup variants whenever codeInput changes
  useEffect(() => {
    const cleaned = codeInput.trim().toUpperCase();
    if (cleaned.length < 5) {
      setMatches([]);
      return;
    }
    let cancelled = false;
    setSearchingCode(true);
    findCardVariantsByCode(cleaned, language, sets).then((res) => {
      if (cancelled) return;
      setMatches(res);
      setSearchingCode(false);
    });
    return () => {
      cancelled = true;
    };
  }, [codeInput, language, sets]);

  const runOcrOnElement = async (
    source: HTMLVideoElement | HTMLImageElement,
    cropRegion: { sx: number; sy: number; sw: number; sh: number }
  ) => {
    setScanning(true);
    setStatusText('Leyendo código (la primera vez descarga el motor OCR)...');

    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      await worker.setParameters({
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ',
      });

      // Pass 1: normal high-contrast
      const canvas1 = preprocessCanvas(source, cropRegion, false);
      const res1 = await worker.recognize(canvas1);
      let code = extractOptcgCode(res1.data.text);

      // Pass 2: inverted contrast (for white code on dark card border)
      if (!code) {
        const canvas2 = preprocessCanvas(source, cropRegion, true);
        const res2 = await worker.recognize(canvas2);
        code = extractOptcgCode(res2.data.text);
      }

      await worker.terminate();

      if (code) {
        setCodeInput(code);
        setStatusText(`¡Código detectado: ${code}! Elegí tu variante abajo.`);
      } else {
        setStatusText(
          'No se pudo leer claro el código. Acercá la cámara, evitá reflejos o escribí el código abajo.'
        );
      }
    } catch {
      setStatusText('Error al ejecutar OCR. Podés escribir el código manualmente abajo.');
    } finally {
      setScanning(false);
    }
  };

  const handleScanLive = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    // Crop the central horizontal guide box (68% width x 28% height centered)
    const sw = video.videoWidth * 0.68;
    const sh = video.videoHeight * 0.28;
    const sx = (video.videoWidth - sw) / 2;
    const sy = (video.videoHeight - sh) / 2;

    await runOcrOnElement(video, { sx, sy, sw, sh });
  };

  const handleFilePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        // Scan bottom-right 50% x 30% first, then full image if needed
        await runOcrOnElement(img, {
          sx: img.naturalWidth * 0.4,
          sy: img.naturalHeight * 0.68,
          sw: img.naturalWidth * 0.6,
          sh: img.naturalHeight * 0.32,
        });
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.src = url;
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
              <ScanLine className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-black text-[var(--text-primary)]">
                Escáner de cartas
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Leé el código impreso (OP05-119) · {language}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            aria-label="Cerrar escáner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative mt-4 aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-stone-950">
          {cameraState !== 'unavailable' ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              {/* Targeting guide box */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[34%] w-[70%] rounded-xl border-2 border-amber-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
                  <div className="flex h-full items-end justify-center pb-1">
                    <span className="rounded bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      Encuadrá el código (ej. OP05-119)
                    </span>
                  </div>
                </div>
              </div>
              {cameraState === 'starting' && (
                <div className="absolute inset-0 flex items-center justify-center bg-stone-950/75 text-xs text-stone-300">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-400" />
                  Iniciando cámara...
                </div>
              )}
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-5 text-center text-xs text-stone-300">
              <Camera className="mb-2 h-7 w-7 text-stone-500" />
              <p>{cameraError}</p>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={handleScanLive}
            disabled={scanning || cameraState !== 'ready'}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)] shadow-xs transition hover:opacity-90 disabled:opacity-45"
          >
            {scanning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            {scanning ? 'Leyendo...' : 'Escanear código'}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-50"
          >
            <ImageIcon className="h-4 w-4" />
            Foto
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFilePhoto}
            className="hidden"
          />
        </div>

        <p className="mt-2.5 text-center text-[11px] text-[var(--text-muted)]">{statusText}</p>

        {/* Editable detected code */}
        <div className="mt-4">
          <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
            Código detectado (podés editarlo si hace falta)
          </label>
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="Ej: OP05-119, OP17-045, ST01-001"
            className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3.5 py-2 text-sm font-bold tracking-wider text-[var(--text-primary)] uppercase outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* Matched Variants List */}
        {searchingCode ? (
          <div className="mt-4 flex items-center justify-center gap-2 py-6 text-xs text-[var(--text-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
            Buscando variantes...
          </div>
        ) : matches.length > 0 ? (
          <div className="mt-4 space-y-2">
            <p className="text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              {matches[0].card.name} · {matches.length} variante{matches.length > 1 ? 's' : ''}
            </p>
            {matches.map(({ card, variant, variantId }) => {
              const qty = getQuantity(variantId, language);
              const wished = isWishlisted(variantId, language);
              return (
                <div
                  key={variantId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {variant.imageUrl && (
                      <img
                        src={variant.imageUrl}
                        alt={variant.label}
                        referrerPolicy="no-referrer"
                        className="h-14 w-10 shrink-0 rounded-md border border-[var(--border-soft)] object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {variant.label}
                      </p>
                      <p className="truncate text-[10px] text-[var(--text-muted)]">
                        {card.setId} · {variantId}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleWishlist(variantId, language)}
                      className={[
                        'flex h-8 w-8 items-center justify-center rounded-xl border transition',
                        wished
                          ? 'border-[var(--accent-warm)] bg-[var(--accent-warm-soft)] text-[var(--accent-warm)]'
                          : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-muted)]',
                      ].join(' ')}
                      aria-label="Buscada"
                    >
                      <Star className={`h-3.5 w-3.5 ${wished ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustQuantity(variantId, language, -1)}
                      disabled={qty === 0}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] disabled:opacity-30"
                      aria-label="Restar"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm font-black text-[var(--text-primary)]">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustQuantity(variantId, language, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)]"
                      aria-label="Sumar"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : codeInput.trim().length >= 5 ? (
          <p className="mt-4 text-center text-xs text-[var(--text-muted)]">
            No encontramos ninguna carta con el código <strong>{codeInput.trim()}</strong> en {language}.
          </p>
        ) : null}
      </div>
    </div>
  );
}
