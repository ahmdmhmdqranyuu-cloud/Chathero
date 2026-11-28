import React from 'react';
import { Play, Trophy, UserCheck, Volume2, VolumeX } from 'lucide-react';
import { GameProgress } from '../game/types';
import { LEVELS } from '../game/levels';

interface TitleScreenProps {
  progress: GameProgress;
  muted: boolean;
  onStartContinue: () => void;
  onOpenCareer: () => void;
  onOpenCustomize: () => void;
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  progress,
  muted,
  onStartContinue,
  onOpenCareer,
  onOpenCustomize,
  onToggleMute,
}) => {
  const totalStars = Object.values(progress.starsByLevel).reduce((acc, v) => acc + v, 0);
  const maxStars = LEVELS.length * 3;
  const hasStarted = totalStars > 0 || progress.unlockedLevelId > 1;
  const nextLevel = LEVELS.find((l) => l.id === progress.unlockedLevelId) || LEVELS[0];

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Top subtle scrim + minimal audio button */}
      <div className="flex items-center justify-between px-6 py-5 bg-gradient-to-b from-slate-950/85 via-slate-950/35 to-transparent">
        <div className="flex items-center gap-3 text-sm text-slate-200 pointer-events-auto">
          <span className="font-bold text-amber-400">{progress.hero.name}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-score tabular-nums text-slate-300">#{progress.hero.number}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-score tabular-nums text-amber-300">
            ★ {totalStars}/{maxStars}
          </span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="tabular-nums text-slate-300">{progress.totalGoals} هدف</span>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
          className="pointer-events-auto flex items-center justify-center w-11 h-11 rounded-xl bg-slate-950/80 border border-white/15 text-slate-100 hover:bg-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>
      </div>

      {/* Center Hero Lockup over calm negative space */}
      <div className="flex flex-col items-center justify-center px-6 text-center pointer-events-auto">
        <div className="max-w-xl w-full rounded-2xl bg-slate-950/78 border border-white/15 px-7 py-8 shadow-2xl">
          {/* Bespoke inline SVG Score! Hero Crest & Wordmark */}
          <div className="flex justify-center mb-4">
            <svg
              viewBox="0 0 360 118"
              className="w-72 sm:w-80 h-auto"
              role="img"
              aria-label="شعار اسكور هيرو"
            >
              <defs>
                <linearGradient id="shGold" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fde047" />
                  <stop offset="50%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#d97706" />
                </linearGradient>
                <linearGradient id="shShield" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1e293b" />
                  <stop offset="100%" stopColor="#0f172a" />
                </linearGradient>
              </defs>
              {/* Shield Crest */}
              <path
                d="M180 6 L216 18 L212 52 C210 68 196 80 180 88 C164 80 150 68 148 52 L144 18 Z"
                fill="url(#shShield)"
                stroke="url(#shGold)"
                strokeWidth="3.5"
              />
              {/* Curved trajectory arc inside crest */}
              <path
                d="M156 58 Q174 26 202 32"
                fill="none"
                stroke="#facc15"
                strokeWidth="3"
                strokeDasharray="5 4"
                strokeLinecap="round"
              />
              {/* Football circle */}
              <circle cx="202" cy="32" r="7.5" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
              <polygon points="202,27 206,30 204.5,35 199.5,35 198,30" fill="#0f172a" />
              {/* Star */}
              <polygon
                points="180,50 183.5,58 192,58.8 185.5,64.5 187.5,73 180,68.2 172.5,73 174.5,64.5 168,58.8 176.5,58"
                fill="url(#shGold)"
              />
              {/* Wordmark */}
              <text
                x="180"
                y="111"
                textAnchor="middle"
                fill="#f8fafc"
                fontFamily="Chakra Petch, Cairo, sans-serif"
                fontWeight="700"
                fontSize="24"
                letterSpacing="3"
              >
                SCORE! HERO
              </text>
            </svg>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white mb-2">
            اسكور هيرو الأصلية
          </h1>
          <p className="text-sm sm:text-base text-slate-300 mb-6 leading-relaxed">
            {hasStarted
              ? `الحلقة القادمة: ${nextLevel.titleAr} · ${nextLevel.seasonNameAr}`
              : 'ارسم مسار الكرة، اصنع التمريرات الحاسمة، وسجّل أهدافاً مقوسة لا تُصد'}
          </p>

          {/* Primary Action & Secondary Actions */}
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={onStartContinue}
              className="w-full py-3.5 px-6 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 font-extrabold text-lg flex items-center justify-center gap-2.5 shadow-lg transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
            >
              <Play className="w-5 h-5 fill-slate-950" />
              <span>{hasStarted ? 'متابعة المسيرة' : 'ابدأ المسيرة'}</span>
            </button>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onOpenCareer}
                className="py-2.5 px-4 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                <span>المواسم والحلقات</span>
              </button>

              <button
                type="button"
                onClick={onOpenCustomize}
                className="py-2.5 px-4 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
                <span>تخصيص البطل</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom single flat control hint */}
      <div className="px-6 py-4 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent text-center">
        <p className="text-xs sm:text-sm text-slate-300 font-medium">
          اسحب للرسم والتمرير · قوّس المسار للالتفاف · Enter للبدء · R للتراجع · Esc للإيقاف
        </p>
      </div>
    </div>
  );
};
