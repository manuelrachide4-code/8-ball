import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Coins, ShoppingBag, X } from 'lucide-react';
import { CUSTOMIZATION_ITEMS } from '../game/catalog';
import { CustomizationItem, PlayerProfile } from '../game/types';

interface ShopModalProps {
  profile: PlayerProfile;
  onBuyOrEquip: (item: CustomizationItem) => void;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: CustomizationItem['category']; label: string }> = [
  { id: 'cue', label: 'Cues' },
  { id: 'table', label: 'Tables' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'balls', label: 'Ball Sets' },
  { id: 'avatar', label: 'Avatars' },
  { id: 'effect', label: 'Strike FX' },
];

export const ShopModal: React.FC<ShopModalProps> = ({
  profile,
  onBuyOrEquip,
  onClose,
}) => {
  const [cat, setCat] = useState<CustomizationItem['category']>('cue');
  const items = CUSTOMIZATION_ITEMS.filter((i) => i.category === cat);

  const getEquippedId = (category: CustomizationItem['category']) => {
    switch (category) {
      case 'cue': return profile.equipped.cue;
      case 'table': return profile.equipped.table;
      case 'lighting': return profile.equipped.lighting;
      case 'balls': return profile.equipped.balls;
      case 'avatar': return profile.equipped.avatar;
      case 'effect': return profile.equipped.effect;
    }
  };

  const equippedId = getEquippedId(cat);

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
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-[#11151b] border border-[#d4af37]/35 shadow-2xl overflow-hidden text-stone-100"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-[#0d1015]">
          <div className="flex items-center gap-3">
            <ShoppingBag className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-black tracking-wide">PRO SHOP & CUSTOMIZATION</h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-300 text-xs font-black tabular-nums">
              <Coins className="w-4 h-4" />
              {profile.coins}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Shop"
              className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-1.5 px-6 py-3 border-b border-stone-800 bg-[#141922]">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCat(c.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors ${
                cat === c.id
                  ? 'bg-[#d4af37] text-stone-950'
                  : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Item Grid */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {items.map((item) => {
            const owned = profile.unlockedIds.includes(item.id);
            const equipped = equippedId === item.id;
            const canAfford = profile.coins >= item.price;

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between p-4 rounded-xl border transition-colors ${
                  equipped
                    ? 'bg-[#17211d] border-emerald-400'
                    : 'bg-[#161b24] border-stone-800'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-6 h-6 rounded-full border border-white/20 shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${item.primaryColor} 50%, ${item.secondaryColor} 50%)`,
                        }}
                      />
                      <h3 className="font-bold text-sm text-stone-100">{item.name}</h3>
                    </div>
                    {equipped && (
                      <span className="flex items-center gap-1 text-[11px] font-black uppercase text-emerald-400">
                        <Check className="w-3.5 h-3.5" />
                        Equipped
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-stone-400 leading-relaxed">{item.description}</p>

                  {item.stats && (
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] tabular-nums">
                      <div className="bg-[#10141b] px-2 py-1 rounded text-stone-300">
                        PWR <strong className="text-amber-400">{item.stats.power}</strong>
                      </div>
                      <div className="bg-[#10141b] px-2 py-1 rounded text-stone-300">
                        AIM <strong className="text-sky-400">{item.stats.aim}</strong>
                      </div>
                      <div className="bg-[#10141b] px-2 py-1 rounded text-stone-300">
                        SPIN <strong className="text-emerald-400">{item.stats.spin}</strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-4">
                  {equipped ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2 rounded-lg bg-emerald-900/50 text-emerald-300 text-xs font-bold uppercase tracking-wider cursor-default"
                    >
                      Active
                    </button>
                  ) : owned ? (
                    <button
                      type="button"
                      onClick={() => onBuyOrEquip(item)}
                      className="w-full py-2 rounded-lg bg-stone-700 hover:bg-stone-600 text-white text-xs font-bold uppercase tracking-wider"
                    >
                      Equip
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onBuyOrEquip(item)}
                      className={`w-full py-2 rounded-lg text-xs font-black uppercase tracking-wider ${
                        canAfford
                          ? 'bg-[#d4af37] hover:bg-[#e5c150] text-stone-950'
                          : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      Unlock · {item.price} Coins
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    </motion.div>
  );
};
