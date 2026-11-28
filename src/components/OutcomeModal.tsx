import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Film,
  RotateCcw,
  Star,
  Undo2,
} from 'lucide-react';
import { FailReason, LevelDef, PlayOutcome } from '../game/types';

interface OutcomeModalProps {
  level: LevelDef;
  outcome: PlayOutcome;
  canRewind: boolean;
  isReplaying: boolean;
  hasNextLevel: boolean;
  onRewind: () => void;
  onRestart: () => void;
  onReplay: () => void;
  onNextLevel: () => void;
  onOpenCareer: () => void;
}

const FAIL_LABELS: Record<FailReason, { title: string; detail: string }> = {
  saved: {
    title: 'تصدى لها الحارس!',
    detail: 'قرأ الحارس اتجاه الكرة — حاول التسديد في الزاوية العليا أو استخدام التقويس.',
  },
  intercepted: {
    title: 'اعترضها المدافع!',
    detail: 'مرّر في المساحة الخالية أو قوّس الكرة لتلتف من خلف المدافعين.',
  },
  post_out: {
    title: 'ارتدت من القائم!',
    detail: 'كادت أن تسكن الشباك! عدّل زاوية التسديد قليلاً.',
  },
  wide: {
    title: 'بجانب القائم!',
    detail: 'مرت الكرة خارج المرمى — خفف التقويس أو صوّب داخل الإطار.',
  },
  over: {
    title: 'فوق العارضة!',
    detail: 'السحبة كانت عالية جداً — اجعل نهاية السحبة داخل ارتفاع المرمى.',
  },
  out_of_bounds: {
    title: 'ضاعت التمريرة!',
    detail: 'لم تصل الكرة لأي زميل — مرّر بالقرب من أحد اللاعبين أو نحو المرمى.',
  },
};

export const OutcomeModal: React.FC<OutcomeModalProps> = ({
  level,
  outcome,
  canRewind,
  isReplaying,
  hasNextLevel,
  onRewind,
  onRestart,
  onReplay,
  onNextLevel,
  onOpenCareer,
}) => {
  if (isReplaying) {
    return (
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-30 rounded-xl bg-slate-950/90 border border-amber-400/40 px-4 py-2 flex items-center gap-2">
        <Film className="w-4 h-4 text-amber-400" />
        <span className="text-sm font-bold text-amber-300">إعادة اللقطة التلفزيونية</span>
      </div>
    );
  }

  if (outcome.isGoal) {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/60">
        <div className="max-w-md w-full rounded-2xl bg-slate-950/95 border border-amber-400/35 p-6 shadow-2xl text-center">
          <div className="text-xs font-bold text-amber-400 mb-1">
            {level.seasonNameAr} · الحلقة {level.episode}
          </div>
          <h2 className="text-3xl font-black text-white mb-4">هدف رائع!</h2>

          {/* Stars earned */}
          <div className="flex items-center justify-center gap-3 mb-5">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`p-2 rounded-full border ${
                  s <= outcome.starsEarned
                    ? 'bg-amber-500/15 border-amber-400/50'
                    : 'bg-slate-900 border-white/10'
                }`}
              >
                <Star
                  className={`w-8 h-8 ${
                    s <= outcome.starsEarned
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-slate-700'
                  }`}
                />
              </div>
            ))}
          </div>

          {/* Match updated score */}
          <div className="flex items-center justify-center gap-3 text-sm font-bold text-slate-200 mb-5 py-2 rounded-xl bg-slate-900/90 border border-white/10">
            <span>{level.heroTeamNameAr}</span>
            <span className="font-score text-lg text-emerald-400 tabular-nums">
              {level.scoreHome + 1} - {level.scoreAway}
            </span>
            <span>{level.opponentNameAr}</span>
          </div>

          {/* 3 Objectives breakdown */}
          <div className="space-y-2 text-right mb-6">
            {level.objectives.map((obj) => {
              const done = outcome.completedObjectiveIds.includes(obj.id);
              return (
                <div
                  key={obj.id}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-sm ${
                    done
                      ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
                      : 'bg-slate-900/60 border-white/5 text-slate-400'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-600 shrink-0" />
                  )}
                  <span>{obj.descriptionAr}</span>
                </div>
              );
            })}
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2.5">
            {hasNextLevel ? (
              <button
                type="button"
                onClick={onNextLevel}
                className="w-full py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>الحلقة التالية</span>
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenCareer}
                className="w-full py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-base cursor-pointer transition-colors"
              >
                تهانينا! تصفح سجل البطولة
              </button>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onReplay}
                className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer transition-colors"
              >
                <Film className="w-4 h-4 text-sky-400" />
                <span>إعادة اللقطة</span>
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-slate-300" />
                <span>إعادة المستوى</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Fail state
  const failInfo = FAIL_LABELS[outcome.failReason || 'wide'];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/55">
      <div className="max-w-sm w-full rounded-2xl bg-slate-950/95 border border-rose-500/35 p-6 shadow-2xl text-center">
        <h2 className="text-2xl font-black text-rose-400 mb-2">{failInfo.title}</h2>
        <p className="text-sm text-slate-300 leading-relaxed mb-6">{failInfo.detail}</p>

        <div className="flex flex-col gap-2.5">
          {canRewind && (
            <button
              type="button"
              onClick={onRewind}
              className="w-full py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Undo2 className="w-5 h-5" />
              <span>تراجع خطوة وجرّب مجدداً</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>إعادة اللقطة من البداية</span>
          </button>
        </div>
      </div>
    </div>
  );
};
