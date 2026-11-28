import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { CLUB_KITS, HAIR_COLORS, SKIN_TONES } from '../game/levels';
import { HairStyle, HeroProfile } from '../game/types';

interface CustomizeModalProps {
  hero: HeroProfile;
  onSave: (hero: HeroProfile) => void;
  onClose: () => void;
}

const HAIR_STYLES: { id: HairStyle; label: string }[] = [
  { id: 'short', label: 'قصير كلاسيكي' },
  { id: 'mohawk', label: 'موهوك عصري' },
  { id: 'afro', label: 'كثيف (أفرو)' },
  { id: 'headband', label: 'عصابة رأس' },
];

const NUMBERS = [7, 9, 10, 11, 19, 21];

export const CustomizeModal: React.FC<CustomizeModalProps> = ({
  hero,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<HeroProfile>({ ...hero });

  const update = (patch: Partial<HeroProfile>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onSave(next);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/80">
      <div className="max-w-lg w-full max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-slate-950">
          <h2 className="text-xl font-black text-white">تخصيص مظهر البطل والنادي</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {/* Player Name */}
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-2">
              اسم اللاعب على القميص
            </label>
            <input
              type="text"
              maxLength={18}
              value={draft.name}
              onChange={(e) => update({ name: e.target.value || 'البطل' })}
              className="w-full rounded-xl bg-slate-950 border border-white/15 px-4 py-2.5 text-white font-bold text-sm focus:outline-2 focus:outline-amber-400"
            />
          </div>

          {/* Squad Number */}
          <div>
            <span className="block text-xs font-bold text-slate-300 mb-2">
              رقم القميص
            </span>
            <div className="grid grid-cols-6 gap-2">
              {NUMBERS.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => update({ number: num })}
                  className={`py-2 rounded-xl font-score font-bold text-base border cursor-pointer transition-colors ${
                    draft.number === num
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-200 border-white/10 hover:bg-slate-800'
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>
          </div>

          {/* Club Kit */}
          <div>
            <span className="block text-xs font-bold text-slate-300 mb-2">
              طقم النادي
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CLUB_KITS.map((kit) => {
                const active = draft.kitId === kit.id;
                return (
                  <button
                    key={kit.id}
                    type="button"
                    onClick={() => update({ kitId: kit.id })}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      active
                        ? 'bg-slate-800 border-amber-400 text-white'
                        : 'bg-slate-950 border-white/10 text-slate-300 hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-5 h-5 rounded-full border border-white/25 inline-block shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${kit.primary} 50%, ${kit.secondary} 50%)`,
                        }}
                      />
                      <span>{kit.nameAr}</span>
                    </div>
                    {active && <Check className="w-4 h-4 text-amber-400" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hair Style */}
          <div>
            <span className="block text-xs font-bold text-slate-300 mb-2">
              تسريحة الشعر
            </span>
            <div className="grid grid-cols-2 gap-2">
              {HAIR_STYLES.map((hs) => (
                <button
                  key={hs.id}
                  type="button"
                  onClick={() => update({ hairStyle: hs.id })}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    draft.hairStyle === hs.id
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-200 border-white/10 hover:bg-slate-800'
                  }`}
                >
                  {hs.label}
                </button>
              ))}
            </div>
          </div>

          {/* Skin Tone & Hair Color */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-bold text-slate-300 mb-2">
                لون البشرة
              </span>
              <div className="flex items-center gap-2">
                {SKIN_TONES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label="اختيار لون البشرة"
                    onClick={() => update({ skinColor: c })}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                      draft.skinColor === c
                        ? 'border-amber-400 scale-110'
                        : 'border-white/20'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-slate-300 mb-2">
                لون الشعر
              </span>
              <div className="flex items-center gap-2">
                {HAIR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label="اختيار لون الشعر"
                    onClick={() => update({ hairColor: c })}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                      draft.hairColor === c
                        ? 'border-amber-400 scale-110'
                        : 'border-white/20'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/10 bg-slate-950">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer transition-colors"
          >
            حفظ والعودة
          </button>
        </div>
      </div>
    </div>
  );
};
