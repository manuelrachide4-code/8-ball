import React from 'react';
import { motion } from 'motion/react';
import { BatteryCharging, Monitor, Settings, Smartphone, Volume2, X } from 'lucide-react';
import { GraphicsQuality, UserPreferences } from '../game/types';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  prefs: UserPreferences;
  onChange: (next: UserPreferences) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  prefs,
  onChange,
  onClose,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl bg-[#11151b] border border-stone-700 shadow-2xl overflow-hidden text-stone-100"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-[#0d1015]">
          <div className="flex items-center gap-3">
            <Settings className="w-5 h-5 text-sky-400" />
            <h2 className="text-lg font-black tracking-wide">SETTINGS</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
          {/* App Installation & Home-Screen Shortcut */}
          <div className="p-3.5 rounded-xl bg-[#161b24] border border-[#d4af37]/35 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-sm text-amber-300">
              <Smartphone className="w-4 h-4" />
              Install App &amp; Home Shortcut
            </div>
            <p className="text-xs text-stone-400">
              Install RealPool3D on Android or Desktop for fullscreen offline play and quick table shortcuts.
            </p>
            <PWAInstallButton compact className="w-full justify-center" />
          </div>

          {/* Graphics Quality */}
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-stone-400 mb-2">
              <Monitor className="w-4 h-4 text-sky-400" />
              Graphics Quality
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['high', 'medium', 'low'] as GraphicsQuality[]).map((q) => (
                <motion.button
                  key={q}
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => onChange({ ...prefs, graphicsQuality: q })}
                  className={`py-2 rounded-lg text-xs font-bold uppercase border ${
                    prefs.graphicsQuality === q
                      ? 'bg-sky-600 border-sky-400 text-white'
                      : 'bg-[#161b24] border-stone-700 text-stone-300'
                  }`}
                >
                  {q}
                </motion.button>
              ))}
            </div>
          </div>

          {/* Low Power / Battery Mode */}
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#161b24] border border-stone-800">
            <div className="flex items-center gap-3">
              <BatteryCharging className="w-5 h-5 text-emerald-400" />
              <div>
                <div className="font-bold text-sm">Android Low-Power Mode</div>
                <div className="text-xs text-stone-400">Caps pixel ratio &amp; saves battery</div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.lowPowerMode}
              onClick={() => onChange({ ...prefs, lowPowerMode: !prefs.lowPowerMode })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase ${
                prefs.lowPowerMode
                  ? 'bg-emerald-500 text-stone-950'
                  : 'bg-stone-800 text-stone-300'
              }`}
            >
              {prefs.lowPowerMode ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Audio */}
          <div className="space-y-3 p-3.5 rounded-xl bg-[#161b24] border border-stone-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Volume2 className="w-4 h-4 text-amber-400" />
                Sound Effects &amp; Crowd Applause
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.soundEnabled}
                onClick={() => onChange({ ...prefs, soundEnabled: !prefs.soundEnabled })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase ${
                  prefs.soundEnabled
                    ? 'bg-amber-500 text-stone-950'
                    : 'bg-stone-800 text-stone-300'
                }`}
              >
                {prefs.soundEnabled ? 'Enabled' : 'Muted'}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={prefs.soundVolume}
              aria-label="Sound effects volume"
              onChange={(e) => onChange({ ...prefs, soundVolume: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>

          {/* Aiming Guide Length */}
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-stone-400 mb-2">
              Trajectory Aim Guide
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['short', 'medium', 'pro'] as const).map((len) => (
                <motion.button
                  key={len}
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => onChange({ ...prefs, aimLineLength: len })}
                  className={`py-2 rounded-lg text-xs font-bold uppercase border ${
                    prefs.aimLineLength === len
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-[#161b24] border-stone-700 text-stone-300'
                  }`}
                >
                  {len}
                </motion.button>
              ))}
            </div>
          </div>

          {/* Sensitivity */}
          <div>
            <div className="flex justify-between text-xs font-bold uppercase tracking-widest text-stone-400 mb-1.5">
              <span>Aim Sensitivity</span>
              <span className="tabular-nums text-stone-200">{prefs.cameraSensitivity.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={prefs.cameraSensitivity}
              aria-label="Aim sensitivity"
              onChange={(e) => onChange({ ...prefs, cameraSensitivity: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
