import React from 'react';
import {
  Heart,
  Pause,
  RotateCcw,
  Star,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot, LevelDef } from '../game/types';

interface GameHUDProps {
  level: LevelDef;
  hud: HudSnapshot;
  hearts: number;
  maxHearts: number;
  earnedStarsInLevel: number;
  muted: boolean;
  onRewind: () => void;
  onRestart: () => void;
  onPause: () => void;
  onToggleMute: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  level,
  hud,
  hearts,
  maxHearts,
  earnedStarsInLevel,
  muted,
  onRewind,
  onRestart,
  onPause,
  onToggleMute,
}) => {
  const aimMessage = (() => {
    if (hud.isBallInFlight) return 'الكرة في الهواء...';
    if (hud.isAiming) {
      if (hud.aimTargetType === 'goal') {
        return hud.aimCurveLabel
          ? `تسديد نحو المرمى · ${hud.aimCurveLabel}`
          : 'تسديد مباشر نحو المرمى';
      }
      if (hud.aimTargetType === 'pass') {
        return `تمريرة إلى ${hud.aimTargetName ?? 'الزميل'}`;
      }
      if (hud.aimTargetType === 'through') {
        return `تمريرة بينية في المساحة لـ ${hud.aimTargetName ?? 'الزميل'}`;
      }
      return 'اسحب نحو زميل أو نحو المرمى...';
    }
    return level.hintAr;
  })();

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* Top Broadcast Scoreboard & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* Broadcast Match Bug (Left/Start in RTL) */}
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl bg-slate-950/90 border border-white/15 px-4 py-2.5 shadow-lg">
          <div className="flex items-center gap-2 text-sm font-bold">
            <span className="text-white">{level.heroTeamNameAr}</span>
            <span className="font-score text-lg px-2 py-0.5 rounded bg-slate-800 text-amber-400 tabular-nums">
              {level.scoreHome} - {level.scoreAway}
            </span>
            <span className="text-slate-300">{level.opponentNameAr}</span>
          </div>

          <span aria-hidden="true" className="text-slate-600">|</span>

          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span className="font-score tabular-nums text-emerald-400 font-bold">
              {level.minute}&apos;
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-bold text-slate-100 hidden sm:inline">
              ح{level.episode}: {level.titleAr}
            </span>
          </div>

          <span aria-hidden="true" className="text-slate-600 hidden md:inline">|</span>

          {/* Best stars + current passes */}
          <div className="hidden md:flex items-center gap-1.5">
            {[1, 2, 3].map((s) => (
              <Star
                key={s}
                className={`w-4 h-4 ${
                  s <= earnedStarsInLevel
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-slate-600'
                }`}
              />
            ))}
            <span className="text-xs text-slate-400 font-score tabular-nums mr-1">
              {hud.passesUsed} تمريرة
            </span>
          </div>
        </div>

        {/* Action Cluster (Right/End in RTL) */}
        <div className="pointer-events-auto flex items-center gap-2">
          {/* Hearts display */}
          <div
            className="flex items-center gap-1 rounded-xl bg-slate-950/90 border border-white/15 px-3 py-2"
            title="القلوب المتاحة"
          >
            <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
            <span className="font-score tabular-nums text-sm font-bold text-white">
              {hearts}/{maxHearts}
            </span>
          </div>

          {/* Rewind step */}
          <button
            type="button"
            onClick={onRewind}
            disabled={!hud.canRewind}
            title="تراجع خطوة (R)"
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
              hud.canRewind
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400 cursor-pointer'
                : 'bg-slate-950/75 text-slate-500 border-white/10 cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-4 h-4" />
            <span className="hidden sm:inline">تراجع</span>
          </button>

          {/* Restart level */}
          <button
            type="button"
            onClick={onRestart}
            title="إعادة المستوى"
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-white/15 text-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {/* Mute toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-white/15 text-slate-100 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Pause */}
          <button
            type="button"
            onClick={onPause}
            aria-label="إيقاف مؤقت"
            title="إيقاف مؤقت (Esc)"
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-white/15 text-slate-100 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Low-Occlusion Tactical Hint */}
      <div className="flex justify-center">
        <div className="rounded-xl bg-slate-950/85 border border-white/12 px-4 py-2 text-center max-w-2xl">
          <p className="text-xs sm:text-sm font-semibold text-slate-100">
            {aimMessage}
          </p>
        </div>
      </div>
    </div>
  );
};
