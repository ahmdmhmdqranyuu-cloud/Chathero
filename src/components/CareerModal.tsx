import React from 'react';
import { Lock, Play, Star, X } from 'lucide-react';
import { LEVELS } from '../game/levels';
import { GameProgress } from '../game/types';

interface CareerModalProps {
  progress: GameProgress;
  onSelectLevel: (levelId: number) => void;
  onClose: () => void;
}

export const CareerModal: React.FC<CareerModalProps> = ({
  progress,
  onSelectLevel,
  onClose,
}) => {
  const seasons = [1, 2, 3];
  const totalStars = Object.values(progress.starsByLevel).reduce((a, b) => a + b, 0);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/85">
      <div className="max-w-4xl w-full max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-slate-950">
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white">خريطة المسيرة الاحترافية</h2>
            <p className="text-xs sm:text-sm text-slate-400">
              {progress.hero.name} · إجمالي النجوم:{' '}
              <span className="font-score text-amber-400 tabular-nums">
                {totalStars}/{LEVELS.length * 3}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Seasons List */}
        <div className="overflow-y-auto p-6 space-y-7">
          {seasons.map((seasonNum) => {
            const seasonLevels = LEVELS.filter((l) => l.season === seasonNum);
            const seasonTitle = seasonLevels[0]?.seasonNameAr || `الموسم ${seasonNum}`;
            return (
              <section key={seasonNum}>
                <h3 className="text-base font-extrabold text-amber-400 mb-3">
                  {seasonTitle}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {seasonLevels.map((lvl) => {
                    const unlocked = lvl.id <= progress.unlockedLevelId;
                    const stars = progress.starsByLevel[lvl.id] || 0;
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => onSelectLevel(lvl.id)}
                        className={`text-right rounded-xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                          unlocked
                            ? 'bg-slate-950/90 hover:bg-slate-800 border-white/15 hover:border-amber-400/50 cursor-pointer'
                            : 'bg-slate-950/40 border-white/5 opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                            <span className="font-score font-bold">الحلقة {lvl.episode}</span>
                            <span className="font-score tabular-nums">
                              {lvl.scoreHome}-{lvl.scoreAway} · {lvl.minute}&apos;
                            </span>
                          </div>
                          <div className="font-extrabold text-white text-sm mb-1">
                            {lvl.titleAr}
                          </div>
                          <p className="text-xs text-slate-400 line-clamp-2">
                            {lvl.subtitleAr}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-white/10">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3].map((s) => (
                              <Star
                                key={s}
                                className={`w-4 h-4 ${
                                  s <= stars
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-700'
                                }`}
                              />
                            ))}
                          </div>
                          {unlocked ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400">
                              <Play className="w-3.5 h-3.5 fill-amber-400" />
                              العب
                            </span>
                          ) : (
                            <Lock className="w-4 h-4 text-slate-500" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
