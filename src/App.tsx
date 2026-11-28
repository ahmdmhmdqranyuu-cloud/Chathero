import { useCallback, useEffect, useRef, useState } from 'react';
import { CareerModal } from './components/CareerModal';
import { CustomizeModal } from './components/CustomizeModal';
import { GameHUD } from './components/GameHUD';
import { OutcomeModal } from './components/OutcomeModal';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { soundEngine } from './game/audio';
import { DEFAULT_HERO, LEVELS } from './game/levels';
import { StadiumEngine } from './game/StadiumEngine';
import {
  GameProgress,
  GameScreen,
  HeroProfile,
  HudSnapshot,
  PlayModal,
  PlayOutcome,
} from './game/types';

const STORAGE_KEY = 'score_hero_original_ar_v1';

function loadProgress(): GameProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameProgress>;
      return {
        unlockedLevelId: parsed.unlockedLevelId ?? 1,
        starsByLevel: parsed.starsByLevel ?? {},
        objectivesByLevel: parsed.objectivesByLevel ?? {},
        hearts: parsed.hearts ?? 5,
        maxHearts: parsed.maxHearts ?? 5,
        coins: parsed.coins ?? 100,
        totalGoals: parsed.totalGoals ?? 0,
        totalAssists: parsed.totalAssists ?? 0,
        hero: { ...DEFAULT_HERO, ...(parsed.hero ?? {}) },
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    unlockedLevelId: 1,
    starsByLevel: {},
    objectivesByLevel: {},
    hearts: 5,
    maxHearts: 5,
    coins: 100,
    totalGoals: 0,
    totalAssists: 0,
    hero: { ...DEFAULT_HERO },
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StadiumEngine | null>(null);

  const [progress, setProgress] = useState<GameProgress>(() => loadProgress());
  const [screen, setScreen] = useState<GameScreen>('title');
  const [modal, setModal] = useState<PlayModal>('none');
  const [showCareer, setShowCareer] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [muted, setMuted] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);

  const [activeLevelId, setActiveLevelId] = useState<number>(1);
  const [outcome, setOutcome] = useState<PlayOutcome | null>(null);
  const [hud, setHud] = useState<HudSnapshot>({
    levelId: 1,
    passesUsed: 0,
    canRewind: false,
    rewindCount: 0,
    isAiming: false,
    isBallInFlight: false,
    aimTargetType: 'none',
    carrierIsHero: true,
  });

  // Persist progress
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore quota errors
    }
  }, [progress]);

  // Ref for outcome handler so engine never re-mounts
  const handleOutcomeRef = useRef<(res: PlayOutcome) => void>(() => {});
  handleOutcomeRef.current = (res: PlayOutcome) => {
    setOutcome(res);
    setIsReplaying(false);

    if (res.isGoal) {
      setModal('goal');
      // Play sequential star chimes
      for (let i = 0; i < res.starsEarned; i++) {
        window.setTimeout(() => soundEngine.playStar(i), 250 + i * 220);
      }

      setProgress((prev) => {
        const currentBest = prev.starsByLevel[activeLevelId] || 0;
        const prevObjs = prev.objectivesByLevel[activeLevelId] || [];
        const mergedObjs = Array.from(new Set([...prevObjs, ...res.completedObjectiveIds]));
        const nextUnlocked = Math.min(
          LEVELS.length,
          Math.max(prev.unlockedLevelId, activeLevelId + 1)
        );
        return {
          ...prev,
          unlockedLevelId: nextUnlocked,
          starsByLevel: {
            ...prev.starsByLevel,
            [activeLevelId]: Math.max(currentBest, res.starsEarned),
          },
          objectivesByLevel: {
            ...prev.objectivesByLevel,
            [activeLevelId]: mergedObjs,
          },
          coins: prev.coins + res.starsEarned * 25,
          totalGoals: prev.totalGoals + (res.heroScored ? 1 : 0),
          totalAssists: prev.totalAssists + (res.heroAssisted ? 1 : 0),
          hearts: prev.maxHearts, // replenish hearts on scoring!
        };
      });
    } else {
      setModal('fail');
      setProgress((prev) => ({
        ...prev,
        hearts: Math.max(1, prev.hearts - 1),
      }));
    }
  };

  // Mount Three.js StadiumEngine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new StadiumEngine(container, progress.hero, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onOutcome: (res) => handleOutcomeRef.current(res),
      onReplayEnd: () => {
        setIsReplaying(false);
        setModal('goal');
      },
      onContextLost: () => setWebglLost(true),
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep engine paused when any overlay modal is open during gameplay
  useEffect(() => {
    const isBlocked =
      screen !== 'playing' || modal === 'paused' || showCareer || showCustomize;
    engineRef.current?.setPaused(screen === 'playing' && isBlocked);
  }, [screen, modal, showCareer, showCustomize]);

  const startLevel = useCallback((levelId: number) => {
    soundEngine.playClick();
    setActiveLevelId(levelId);
    setOutcome(null);
    setModal('none');
    setIsReplaying(false);
    setShowCareer(false);
    setShowCustomize(false);
    setScreen('playing');
    engineRef.current?.startLevel(levelId);
  }, []);

  const handleStartContinue = useCallback(() => {
    const targetLevel = Math.min(LEVELS.length, progress.unlockedLevelId);
    startLevel(targetLevel);
  }, [progress.unlockedLevelId, startLevel]);

  const handleRewind = useCallback(() => {
    const ok = engineRef.current?.rewindStep();
    if (ok) {
      setOutcome(null);
      setModal('none');
    }
  }, []);

  const handleRestart = useCallback(() => {
    soundEngine.playClick();
    setOutcome(null);
    setModal('none');
    setIsReplaying(false);
    engineRef.current?.restartCurrentLevel();
  }, []);

  const handleReplay = useCallback(() => {
    soundEngine.playClick();
    setIsReplaying(true);
    setModal('none');
    engineRef.current?.startReplay();
  }, []);

  const handleBackToTitle = useCallback(() => {
    soundEngine.playClick();
    setModal('none');
    setOutcome(null);
    setIsReplaying(false);
    setShowCareer(false);
    setShowCustomize(false);
    setScreen('title');
    engineRef.current?.enterTitleMode();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleSaveHero = useCallback((hero: HeroProfile) => {
    setProgress((prev) => ({ ...prev, hero }));
    engineRef.current?.setHeroProfile(hero);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (screen === 'title' && !showCareer && !showCustomize) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStartContinue();
        }
      } else if (screen === 'playing') {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (showCareer) setShowCareer(false);
          else if (showCustomize) setShowCustomize(false);
          else if (modal === 'paused') setModal('none');
          else if (modal === 'none' && !isReplaying) setModal('paused');
        } else if (e.key === 'r' || e.key === 'R') {
          if (modal === 'none' || modal === 'fail') {
            handleRewind();
          }
        }
      }
      if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    modal,
    showCareer,
    showCustomize,
    isReplaying,
    handleStartContinue,
    handleRewind,
    handleToggleMute,
  ]);

  const activeLevel = LEVELS.find((l) => l.id === activeLevelId) || LEVELS[0];
  const hasNextLevel = activeLevelId < LEVELS.length;

  return (
    <div className="relative w-full h-full bg-slate-950 overflow-hidden">
      {/* Isolated Three.js WebGL Mount */}
      <div
        ref={mountRef}
        className="fixed inset-0 w-full h-full cursor-crosshair"
        aria-label="ملعب اسكور هيرو ثلاثي الأبعاد"
      />

      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950 p-6 text-center">
          <div className="max-w-md rounded-2xl bg-slate-900 border border-white/15 p-6">
            <h2 className="text-xl font-black text-white mb-2">تعذّر تشغيل العرض ثلاثي الأبعاد</h2>
            <p className="text-sm text-slate-300 mb-4">
              فقد المتصفح سياق الرسوميات WebGL. أعد تحميل الصفحة لاستئناف المباراة.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm cursor-pointer"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      )}

      {/* Title Screen */}
      {screen === 'title' && !showCareer && !showCustomize && (
        <TitleScreen
          progress={progress}
          muted={muted}
          onStartContinue={handleStartContinue}
          onOpenCareer={() => {
            soundEngine.playClick();
            setShowCareer(true);
          }}
          onOpenCustomize={() => {
            soundEngine.playClick();
            setShowCustomize(true);
          }}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Playing HUD */}
      {screen === 'playing' && (
        <GameHUD
          level={activeLevel}
          hud={hud}
          hearts={progress.hearts}
          maxHearts={progress.maxHearts}
          earnedStarsInLevel={progress.starsByLevel[activeLevel.id] || 0}
          muted={muted}
          onRewind={handleRewind}
          onRestart={handleRestart}
          onPause={() => {
            soundEngine.playClick();
            setModal('paused');
          }}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Outcome / Replay Overlay */}
      {screen === 'playing' && (modal === 'goal' || modal === 'fail' || isReplaying) && outcome && (
        <OutcomeModal
          level={activeLevel}
          outcome={outcome}
          canRewind={hud.canRewind}
          isReplaying={isReplaying}
          hasNextLevel={hasNextLevel}
          onRewind={handleRewind}
          onRestart={handleRestart}
          onReplay={handleReplay}
          onNextLevel={() => startLevel(activeLevelId + 1)}
          onOpenCareer={() => {
            setModal('none');
            setShowCareer(true);
          }}
        />
      )}

      {/* Pause Modal */}
      {screen === 'playing' && modal === 'paused' && !showCareer && !showCustomize && (
        <PauseModal
          muted={muted}
          onResume={() => {
            soundEngine.playClick();
            setModal('none');
          }}
          onRestart={handleRestart}
          onOpenCareer={() => {
            soundEngine.playClick();
            setShowCareer(true);
          }}
          onOpenCustomize={() => {
            soundEngine.playClick();
            setShowCustomize(true);
          }}
          onToggleMute={handleToggleMute}
          onBackToTitle={handleBackToTitle}
        />
      )}

      {/* Career Map Modal */}
      {showCareer && (
        <CareerModal
          progress={progress}
          onSelectLevel={startLevel}
          onClose={() => {
            soundEngine.playClick();
            setShowCareer(false);
          }}
        />
      )}

      {/* Hero Customize Modal */}
      {showCustomize && (
        <CustomizeModal
          hero={progress.hero}
          onSave={handleSaveHero}
          onClose={() => {
            soundEngine.playClick();
            setShowCustomize(false);
          }}
        />
      )}
    </div>
  );
}
