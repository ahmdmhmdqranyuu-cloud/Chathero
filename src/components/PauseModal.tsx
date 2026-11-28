import React from 'react';
import { Home, Play, RotateCcw, Trophy, UserCheck, Volume2, VolumeX } from 'lucide-react';

interface PauseModalProps {
  muted: boolean;
  onResume: () => void;
  onRestart: () => void;
  onOpenCareer: () => void;
  onOpenCustomize: () => void;
  onToggleMute: () => void;
  onBackToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  muted,
  onResume,
  onRestart,
  onOpenCareer,
  onOpenCustomize,
  onToggleMute,
  onBackToTitle,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/75">
      <div className="max-w-sm w-full rounded-2xl bg-slate-900 border border-white/15 p-6 shadow-2xl">
        <h2 className="text-2xl font-black text-white text-center mb-5">إيقاف مؤقت</h2>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Play className="w-4 h-4 fill-slate-950" />
            <span>استئناف اللعب</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>إعادة المستوى</span>
          </button>

          <button
            type="button"
            onClick={onOpenCareer}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer transition-colors"
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>المواسم والحلقات</span>
          </button>

          <button
            type="button"
            onClick={onOpenCustomize}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer transition-colors"
          >
            <UserCheck className="w-4 h-4 text-sky-400" />
            <span>تخصيص البطل</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span>{muted ? 'تشغيل الصوت' : 'كتم الصوت'}</span>
          </button>

          <button
            type="button"
            onClick={onBackToTitle}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-300 font-bold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer transition-colors mt-1"
          >
            <Home className="w-4 h-4" />
            <span>القائمة الرئيسية</span>
          </button>
        </div>
      </div>
    </div>
  );
};
