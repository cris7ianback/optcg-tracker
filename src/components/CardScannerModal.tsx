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
import type { Worker } from 'tesseract.js';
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
 * from noisy OCR output, fixing common OCR substitutions (0/O/Q, I/L/1, S/5, B/8, Z/2).
 */
function extractOptcgCode(rawText: string): string | null {
  const upper = rawText.toUpperCase().replace(/[—–_.:|]/g, '-');

  const fixDigits = (s: string) =>
    s
      .replace(/[OQ]/g, '0')
      .replace(/[IL]/g, '1')
      .replace(/Z/g, '2')
      .replace(/S/g, '5')
      .replace(/G/g, '6')
      .replace(/B/g, '8');

  const normalizePrefix = (raw: string): string | null => {
    const p = raw.replace(/\s+/g, '');
    if (/^PR[B8]$/.test(p)) return 'PRB';
    if (/^[O0Q]P$/.test(p)) return 'OP';
    if (/^E[B8]$/.test(p)) return 'EB';
    if (/^[S5]T$/.test(p)) return 'ST';
    return null;
  };

  // Match set codes like OP05-119, 0P05 119, ST01-001, 5T01-001, EB01-006, PRB01-001
  // No strict leading \b because rarity letters (SR, SEC, R, C) often touch the code on the card
  const setRegex =
    /(PR[B8]|[O0Q]P|E[B8]|[S5]T)\s*([0-9OQLISZBG]{2})\s*[- ]?\s*([0-9OQLISZBG]{3})/g;
  let match: RegExpExecArray | null;
  while ((match = setRegex.exec(upper)) !== null) {
    const prefix = normalizePrefix(match[1]);
    if (!prefix) continue;
    const setNum = fixDigits(match[2]);
    const cardNum = fixDigits(match[3]);
    if (/^\d{2}$/.test(setNum) && /^\d{3}$/.test(cardNum)) {
      return `${prefix}${setNum}-${cardNum}`;
    }
  }

  // Match Promo codes like P-001, P 045
  const promoRegex = /(?:^|[^A-Z0-9])P\s*[- ]\s*([0-9OQLISZBG]{3})(?:[^0-9]|$)/g;
  while ((match = promoRegex.exec(upper)) !== null) {
    const cardNum = fixDigits(match[1]);
    if (/^\d{3}$/.test(cardNum)) {
      return `P-${cardNum}`;
    }
  }

  return null;
}

/**
 * Normalizes manual user input (e.g. "OP05119" -> "OP05-119", "p001" -> "P-001").
 */
function normalizeManualCode(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/\s+/g, '');
  const m = cleaned.match(/^(PRB|OP|EB|ST)(\d{2})(\d{3})$/);
  if (m) return `${m[1]}${m[2]}-${m[3]}`;
  const p = cleaned.match(/^P(\d{3})$/);
  if (p) return `P-${p[1]}`;
  return cleaned;
}

function preprocessCanvas(
  source: HTMLVideoElement | HTMLImageElement,
  cropRegion: { sx: number; sy: number; sw: number; sh: number },
  mode: 'normal' | 'invert' | 'binary'
): HTMLCanvasElement {
  // Cap output width to ~900px so OCR is both sharp and fast on mobile
  const targetW = Math.min(900, Math.max(360, Math.round(cropRegion.sw * 1.8)));
  const scale = targetW / Math.max(1, cropRegion.sw);
  const targetH = Math.max(90, Math.round(cropRegion.sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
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

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;

  // Compute mean luminance for adaptive thresholding in binary mode
  let lumSum = 0;
  const grays = new Uint8Array(d.length / 4);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    grays[j] = g;
    lumSum += g;
  }
  const meanLum = lumSum / Math.max(1, grays.length);

  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    let gray = grays[j];
    if (mode === 'invert') {
      gray = 255 - gray;
      gray = Math.min(255, Math.max(0, (gray - 128) * 1.75 + 128));
    } else if (mode === 'binary') {
      // If dark border with white text, invert so text is black on white
      const darkBg = meanLum < 120;
      const val = darkBg ? 255 - gray : gray;
      const threshold = darkBg ? 255 - meanLum - 18 : meanLum - 18;
      gray = val > threshold ? 255 : 0;
    } else {
      gray = Math.min(255, Math.max(0, (gray - 128) * 1.7 + 128));
    }
    d[i] = gray;
    d[i + 1] = gray;
    d[i + 2] = gray;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * Computes the exact source-video crop matching the on-screen centered guide box
 * even when <video> uses object-cover with a different aspect ratio (e.g. iPhone portrait camera).
 */
function computeVideoGuideCrop(video: HTMLVideoElement) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const rect = video.getBoundingClientRect();
  const cw = rect.width || 16;
  const ch = rect.height || 10;

  const videoAspect = vw / vh;
  const containerAspect = cw / ch;

  let visX = 0;
  let visY = 0;
  let visW = vw;
  let visH = vh;

  if (videoAspect > containerAspect) {
    // Video is wider than container -> left/right cropped by object-cover
    visW = vh * containerAspect;
    visX = (vw - visW) / 2;
  } else {
    // Video is taller than container -> top/bottom cropped by object-cover
    visH = vw / containerAspect;
    visY = (vh - visH) / 2;
  }

  // Match the on-screen yellow targeting box (74% width x 38% height centered)
  const sw = visW * 0.74;
  const sh = visH * 0.38;
  const sx = visX + (visW - sw) / 2;
  const sy = visY + (visH - sh) / 2;
  return { sx, sy, sw, sh };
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
  const workerRef = useRef<Worker | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'unavailable'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [statusText, setStatusText] = useState<string>(
    'Apuntá al código en la esquina inferior derecha (ej. OP05-119)'
  );
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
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

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      void workerRef.current.terminate().catch(() => {});
      workerRef.current = null;
    }
  }, []);

  // Start rear camera when modal opens
  useEffect(() => {
    if (!open) {
      stopCamera();
      terminateWorker();
      return;
    }

    let cancelled = false;
    setCameraState('starting');
    setCameraError(null);
    setPreviewDataUrl(null);
    setStatusText('Apuntá de cerca al código (ej. OP05-119) o tocá "Foto"');

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraState('unavailable');
          setCameraError('Tu navegador no permite cámara en vivo. Usá el botón "Foto" abajo.');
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

        // Enable gentle 1.6x optical zoom if supported by the phone's rear camera
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          try {
            const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
              zoom?: { min: number; max: number };
            };
            if (caps.zoom && caps.zoom.max >= 1.5) {
              const targetZoom = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 1.6));
              await videoTrack.applyConstraints({
                advanced: [{ zoom: targetZoom } as MediaTrackConstraintSet],
              });
            }
          } catch {
            // Ignore zoom constraint errors on unsupported devices
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('ready');
      } catch {
        if (!cancelled) {
          setCameraState('unavailable');
          setCameraError(
            'No se pudo abrir la cámara en vivo (revisá permisos). Podés usar el botón "Foto" abajo.'
          );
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
      terminateWorker();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, stopCamera, terminateWorker]);

  // Lookup variants whenever codeInput changes
  useEffect(() => {
    const normalized = normalizeManualCode(codeInput);
    if (normalized.length < 5) {
      setMatches([]);
      return;
    }
    let cancelled = false;
    setSearchingCode(true);
    findCardVariantsByCode(normalized, language, sets).then((res) => {
      if (cancelled) return;
      setMatches(res);
      setSearchingCode(false);
    });
    return () => {
      cancelled = true;
    };
  }, [codeInput, language, sets]);

  const getOrCreateWorker = async (): Promise<Worker> => {
    if (workerRef.current) return workerRef.current;
    const { createWorker, PSM } = await import('tesseract.js');
    const worker = await createWorker('eng');
    await worker.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ',
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    });
    workerRef.current = worker;
    return worker;
  };

  const runOcrPasses = async (
    source: HTMLVideoElement | HTMLImageElement,
    regions: Array<{ sx: number; sy: number; sw: number; sh: number }>
  ) => {
    setScanning(true);
    setStatusText('Leyendo código (la primera vez carga el motor OCR)...');

    try {
      const worker = await getOrCreateWorker();
      const { PSM } = await import('tesseract.js');

      let foundCode: string | null = null;
      let lastRawText = '';

      for (let rIdx = 0; rIdx < regions.length && !foundCode; rIdx++) {
        const region = regions[rIdx];
        const passes = [
          { mode: 'binary' as const, psm: PSM.SINGLE_BLOCK },
          { mode: 'invert' as const, psm: PSM.SINGLE_BLOCK },
          { mode: 'normal' as const, psm: PSM.SPARSE_TEXT },
        ];

        for (let pIdx = 0; pIdx < passes.length && !foundCode; pIdx++) {
          const { mode, psm } = passes[pIdx];
          const canvas = preprocessCanvas(source, region, mode);
          if (rIdx === 0 && pIdx === 0) {
            try {
              setPreviewDataUrl(canvas.toDataURL('image/jpeg', 0.7));
            } catch {
              // Ignore preview errors
            }
          }
          await worker.setParameters({ tessedit_pageseg_mode: psm });
          const res = await worker.recognize(canvas);
          const raw = res.data.text.trim();
          if (raw) lastRawText = raw;
          foundCode = extractOptcgCode(raw);
        }
      }

      if (foundCode) {
        setCodeInput(foundCode);
        setStatusText(`¡Código detectado: ${foundCode}! Elegí tu variante abajo.`);
      } else {
        const snippet = lastRawText.replace(/\s+/g, ' ').slice(0, 28);
        setStatusText(
          snippet
            ? `Leyó "${snippet}" pero no reconoció código. Acercá más al código (ej. OP05-119) o editalo abajo.`
            : 'No se leyó texto claro. Acercá bien la cámara al código sin reflejos o escribí el código abajo.'
        );
      }
    } catch {
      terminateWorker();
      setStatusText(
        'Error al cargar el lector OCR (revisá tu conexión). Podés escribir el código manualmente abajo.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleScanLive = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setStatusText('Esperá un segundo a que cargue la cámara o usá "Foto".');
      return;
    }

    const guideCrop = computeVideoGuideCrop(video);
    await runOcrPasses(video, [guideCrop]);
  };

  const handleFilePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        // Pass 1: Bottom-right corner (standard card photo), Pass 2: Center band, Pass 3: Full image
        await runOcrPasses(img, [
          { sx: w * 0.4, sy: h * 0.65, sw: w * 0.6, sh: h * 0.35 },
          { sx: w * 0.1, sy: h * 0.3, sw: w * 0.8, sh: h * 0.4 },
          { sx: 0, sy: 0, sw: w, sh: h },
        ]);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatusText('No se pudo leer la foto seleccionada.');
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
        className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
              <ScanLine className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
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
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              {/* Targeting guide box (matches 74% x 38% computeVideoGuideCrop) */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[38%] w-[74%] rounded-xl border-2 border-amber-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
                  <div className="flex h-full items-end justify-center pb-1">
                    <span className="rounded bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      Acercá el código aquí (ej. OP05-119)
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
            className="ohara-tactile flex flex-1 items-center justify-center gap-2 rounded-full border-emerald-700/30 bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)] disabled:opacity-45"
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
            className="ohara-tactile inline-flex items-center gap-1.5 rounded-full border-[var(--border-soft)] bg-[var(--bg-subtle)] px-4 py-2.5 text-xs font-bold text-[var(--text-primary)] disabled:opacity-50"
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

        {/* Status + Crop preview */}
        <div className="mt-2.5 flex items-center justify-center gap-2.5">
          {previewDataUrl && (
            <img
              src={previewDataUrl}
              alt="Recorte escaneado"
              className="h-8 w-20 shrink-0 rounded-md border border-[var(--border-soft)] object-cover"
            />
          )}
          <p className="text-center text-[11px] text-[var(--text-muted)]">{statusText}</p>
        </div>

        {/* Editable detected code */}
        <div className="mt-4">
          <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
            Código detectado (también podés escribirlo directo, ej: OP05119)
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
                    <span className="tabular-nums w-6 text-center text-sm font-black text-[var(--text-primary)]">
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
            No encontramos ninguna carta con el código <strong>{normalizeManualCode(codeInput)}</strong> en {language}.
          </p>
        ) : null}
      </div>
    </div>
  );
}
