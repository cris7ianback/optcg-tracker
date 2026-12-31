import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, Share2, X } from 'lucide-react';
import {
  buildShareUrl,
  formatPlainTextShareList,
  getSavedShareNickname,
  saveShareNickname,
  type ShareListType,
} from '../services/shareService';
import type { PriceMap } from '../services/priceService';
import type { CardLanguage, FlattenedVariant } from '../types/tcg';

interface ShareModalProps {
  open: boolean;
  type: ShareListType;
  language: CardLanguage;
  setCode?: string;
  setName?: string;
  items: FlattenedVariant[];
  prices: PriceMap;
  onClose: () => void;
  onPreview: (urlHash: string) => void;
}

export function ShareModal({
  open,
  type,
  language,
  setCode,
  setName,
  items,
  prices,
  onClose,
  onPreview,
}: ShareModalProps) {
  const [nickname, setNickname] = useState(getSavedShareNickname);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const title = useMemo(() => {
    const who = nickname.trim();
    if (type === 'wishlist') {
      return who ? `Cartas buscadas de ${who}` : 'Mis cartas buscadas (★)';
    }
    if (type === 'duplicates') {
      const setLabel = setCode ? ` — ${setCode}` : '';
      return who
        ? `Repetidas para cambio/venta de ${who}${setLabel}`
        : `Mis repetidas para cambio/venta${setLabel}`;
    }
    const setLabel = setCode ? `${setCode}${setName ? ` · ${setName}` : ''}` : 'Mi colección';
    return who ? `Faltantes de ${who} — ${setLabel}` : `Cartas que me faltan — ${setLabel}`;
  }, [type, nickname, setCode, setName]);

  const shareUrl = useMemo(() => {
    return buildShareUrl({
      type,
      language,
      setCode,
      setName,
      ownerName: nickname.trim() || undefined,
      ids: items.map((i) => i.variantId),
    });
  }, [type, language, setCode, setName, nickname, items]);

  if (!open) return null;

  const handleNicknameChange = (val: string) => {
    setNickname(val);
    saveShareNickname(val);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback prompt
      window.prompt('Copiá este link:', shareUrl);
    }
  };

  const handleCopyText = async () => {
    const text = formatPlainTextShareList(title, items, prices, shareUrl);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      window.prompt('Copiá la lista:', text);
    }
  };

  const handleNativeShare = async () => {
    const subtitle =
      type === 'duplicates'
        ? 'Mirá las cartas repetidas que tengo para cambio/venta en Biblioteca Ohara:'
        : 'Mirá las fotos de las cartas que busco en Biblioteca Ohara:';
    const shareText = `📚 ${title} (${items.length} cartas)\n${subtitle}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or unsupported — fall through to WhatsApp link
      }
    }
    const waUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleOpenPreview = () => {
    const hashIdx = shareUrl.indexOf('#');
    if (hashIdx >= 0) {
      onPreview(shareUrl.slice(hashIdx));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border-2 border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Share2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                {type === 'wishlist'
                  ? 'Compartir buscadas'
                  : type === 'duplicates'
                  ? 'Compartir repetidas (Trade)'
                  : 'Compartir faltantes'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {items.length} {items.length === 1 ? 'carta' : 'cartas'} · Idioma {language}
                {setCode ? ` · ${setCode}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Optional nickname */}
        <div className="mt-4">
          <label className="mb-1.5 block text-[11px] font-semibold text-[var(--text-secondary)]">
            Tu nombre o apodo (opcional)
          </label>
          <input
            type="text"
            value={nickname}
            onChange={(e) => handleNicknameChange(e.target.value)}
            maxLength={32}
            placeholder="Ej: Cristian"
            className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:border-[var(--accent)]"
          />
          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            Tus amigos verán: <strong className="text-[var(--text-primary)]">{title}</strong>
          </p>
        </div>

        {/* Action buttons */}
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="ohara-tactile inline-flex items-center justify-center gap-2 rounded-full border-emerald-700/30 bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)]"
          >
            {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copiedLink ? '¡Link copiado!' : 'Copiar link'}
          </button>

          <button
            type="button"
            onClick={handleNativeShare}
            className="ohara-tactile inline-flex items-center justify-center gap-2 rounded-full border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <Share2 className="h-4 w-4 text-[var(--accent)]" />
            WhatsApp / Apps
          </button>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {copiedText ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <FileText className="h-3.5 w-3.5" />}
            {copiedText ? 'Lista copiada' : 'Copiar lista en texto'}
          </button>

          <button
            type="button"
            onClick={handleOpenPreview}
            className="inline-flex items-center justify-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            title="Ver cómo lo verán tus amigos"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Vista previa
          </button>
        </div>
      </div>
    </div>
  );
}
