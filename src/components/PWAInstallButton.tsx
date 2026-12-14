import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { audioEngine } from '../three/audio';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleAction = async () => {
    audioEngine.playUIClick();
    if (isInstallable) {
      const result = await install();
      if (result === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <>
      {isInstalled ? (
        <div
          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs font-bold uppercase tracking-wider ${className}`}
        >
          <Check className="w-4 h-4 shrink-0" />
          {!compact && <span className="hidden sm:inline">App Installed</span>}
        </div>
      ) : (
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={handleAction}
          aria-label="Install App and Create Shortcut"
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#111419]/90 border border-[#d4af37]/50 hover:border-[#d4af37] text-amber-300 text-xs font-bold uppercase tracking-wider transition-colors ${className}`}
        >
          <Download className="w-4 h-4 shrink-0" />
          {!compact && <span className="hidden sm:inline">Install / Shortcut</span>}
          {compact && <span>Install / Create Shortcut</span>}
        </motion.button>
      )}

      <AnimatePresence>
        {showGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 pointer-events-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="w-full max-w-md rounded-2xl bg-[#11151b] border border-[#d4af37]/45 shadow-2xl overflow-hidden text-stone-100"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-stone-800 bg-[#0d1015]">
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-5 h-5 text-amber-400" />
                  <h3 className="text-base font-black tracking-wide">
                    INSTALL &amp; CREATE SHORTCUT
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close Install Guide"
                  className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs sm:text-sm">
                <div className="flex items-center gap-3.5 p-3 rounded-xl bg-[#161b24] border border-stone-800">
                  <img
                    src="/pwa-192x192.png"
                    alt="Real Pool 3D Icon"
                    className="w-12 h-12 rounded-xl border border-[#d4af37]/50 shrink-0"
                  />
                  <div>
                    <div className="font-black text-stone-100">RealPool3D Pro Tour</div>
                    <div className="text-xs text-stone-400">
                      Fullscreen offline-ready app with Quick 8-Ball, Online &amp; Practice shortcuts.
                    </div>
                  </div>
                </div>

                {isInIframe && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-200 space-y-2">
                    <div className="font-bold flex items-center gap-1.5">
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      Preview Frame Detected
                    </div>
                    <p className="text-stone-300 leading-relaxed">
                      Browser install prompts require opening the app directly in its own browser tab (outside an embedded preview frame).
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-stone-950 font-black uppercase text-[11px]"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Link Copied!' : 'Copy Direct App URL'}
                    </button>
                  </div>
                )}

                {isIOS ? (
                  <ol className="space-y-2.5 text-xs text-stone-300">
                    <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#161b24]">
                      <Share className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#161b24]">
                      <PlusSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        2. Scroll and select <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                      </span>
                    </li>
                  </ol>
                ) : (
                  <ol className="space-y-2.5 text-xs text-stone-300">
                    <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#161b24]">
                      <MoreVertical className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>{isAndroid ? 'Android Chrome:' : 'Chrome / Edge:'}</strong> Open browser menu (<strong>⋮</strong>) and choose{' '}
                        <strong>{isAndroid ? 'Add to Home screen / Install app' : 'Install RealPool3D'}</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#161b24]">
                      <PlusSquare className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Desktop Shortcut:</strong> In Chrome menu choose{' '}
                        <strong>Cast, save, and share → Create shortcut…</strong> (check <em>Open as window</em>).
                      </span>
                    </li>
                  </ol>
                )}

                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="w-full py-2.5 rounded-xl bg-[#d4af37] hover:bg-[#e5c150] text-stone-950 font-black text-xs uppercase tracking-widest"
                >
                  Got It
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
