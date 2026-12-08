import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronUp,
  Coins,
  Download,
  Image as ImageIcon,
  Magnet,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { ProcessedCutout, processRunnerCutout } from './game/cutoutProcessor';
import {
  CameraMode,
  GameStatus,
  HudSnapshot,
  RunnerController,
  RunnerViewport,
} from './game/RunnerViewport';
import { soundFX } from './game/soundEffects';

const STORAGE_KEY = 'turbo_run_3d_stats_v1';

interface SavedStats {
  highScore: number;
  bestDistance: number;
  totalCoins: number;
  muted: boolean;
  cameraMode: CameraMode;
}

function loadSavedStats(): SavedStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedStats>;
      return {
        highScore: Number(parsed.highScore) || 0,
        bestDistance: Number(parsed.bestDistance) || 0,
        totalCoins: Number(parsed.totalCoins) || 0,
        muted: Boolean(parsed.muted),
        cameraMode:
          parsed.cameraMode === 'front' || parsed.cameraMode === 'side34' || parsed.cameraMode === 'chase'
            ? parsed.cameraMode
            : 'chase',
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return {
    highScore: 0,
    bestDistance: 0,
    totalCoins: 0,
    muted: false,
    cameraMode: 'chase',
  };
}

function saveStats(stats: SavedStats) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage write failure
  }
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Atrás 3D',
  side34: '3/4 Lateral',
  front: 'Fuga Frontal',
};

export default function App() {
  const [cutout, setCutout] = useState<ProcessedCutout | null>(null);
  const [cutoutError, setCutoutError] = useState(false);
  const [webglError, setWebglError] = useState(false);

  const initialStats = useRef<SavedStats>(loadSavedStats());
  const [savedStats, setSavedStats] = useState<SavedStats>(initialStats.current);
  const [status, setStatus] = useState<GameStatus>('menu');
  const [cameraMode, setCameraMode] = useState<CameraMode>(initialStats.current.cameraMode);
  const [muted, setMuted] = useState<boolean>(initialStats.current.muted);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showCutoutModal, setShowCutoutModal] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    distance: 0,
    coins: 0,
    speedKmh: 26,
    magnetLeft: 0,
    shieldActive: false,
    doubleLeft: 0,
    comboMessage: null,
  });

  const controllerRef = useRef<RunnerController | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Sync mute on mount
  useEffect(() => {
    soundFX.setMuted(muted);
  }, [muted]);

  // Process background removal on mount
  useEffect(() => {
    let active = true;
    processRunnerCutout()
      .then((res) => {
        if (active) setCutout(res);
      })
      .catch(() => {
        if (active) setCutoutError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleControllerReady = useCallback((ctrl: RunnerController) => {
    controllerRef.current = ctrl;
  }, []);

  const startGame = useCallback(() => {
    setIsNewRecord(false);
    controllerRef.current?.resetRun();
    setStatus('playing');
  }, []);

  const togglePause = useCallback(() => {
    setStatus((prev) => {
      if (prev === 'playing') return 'paused';
      if (prev === 'paused') return 'playing';
      return prev;
    });
  }, []);

  const cycleCamera = useCallback(() => {
    setCameraMode((prev) => {
      const next: CameraMode = prev === 'chase' ? 'side34' : prev === 'side34' ? 'front' : 'chase';
      setSavedStats((s) => {
        const updated = { ...s, cameraMode: next };
        saveStats(updated);
        return updated;
      });
      return next;
    });
  }, []);

  const selectCamera = useCallback((mode: CameraMode) => {
    setCameraMode(mode);
    setSavedStats((s) => {
      const updated = { ...s, cameraMode: mode };
      saveStats(updated);
      return updated;
    });
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundFX.setMuted(next);
      setSavedStats((s) => {
        const updated = { ...s, muted: next };
        saveStats(updated);
        return updated;
      });
      return next;
    });
  }, []);

  const handleGameOver = useCallback((finalStats: { score: number; distance: number; coins: number }) => {
    setHud((prev) => ({
      ...prev,
      score: finalStats.score,
      distance: finalStats.distance,
      coins: finalStats.coins,
    }));

    setSavedStats((prev) => {
      const beatRecord = finalStats.score > prev.highScore;
      setIsNewRecord(beatRecord);
      const updated: SavedStats = {
        ...prev,
        highScore: Math.max(prev.highScore, finalStats.score),
        bestDistance: Math.max(prev.bestDistance, finalStats.distance),
        totalCoins: prev.totalCoins + finalStats.coins,
      };
      saveStats(updated);
      return updated;
    });

    setStatus('gameover');
  }, []);

  const handleDownloadPng = useCallback(() => {
    if (!cutout) return;
    const link = document.createElement('a');
    link.href = cutout.fullDataUrl;
    link.download = 'personagem_sem_fundo.png';
    link.click();
  }, [cutout]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showCutoutModal) {
        if (e.key === 'Escape') setShowCutoutModal(false);
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        cycleCamera();
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        toggleMute();
        return;
      }

      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (status === 'playing' || status === 'paused') {
          togglePause();
        }
        return;
      }

      if (status === 'menu' || status === 'gameover') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          startGame();
        }
        return;
      }

      if (status !== 'playing' || e.repeat) return;

      switch (e.key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          controllerRef.current?.moveLeft();
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          controllerRef.current?.moveRight();
          break;
        case 'ArrowUp':
        case 'w':
        case 'W':
        case ' ':
          e.preventDefault();
          controllerRef.current?.jump();
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          e.preventDefault();
          controllerRef.current?.slide();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, showCutoutModal, startGame, togglePause, cycleCamera, toggleMute]);

  // Instant Touch / Pointer swipe controls on viewport
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (status !== 'playing') return;
    touchStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (status !== 'playing' || !touchStartRef.current) return;
    const dx = e.clientX - touchStartRef.current.x;
    const dy = e.clientY - touchStartRef.current.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < 20) return;

    touchStartRef.current = null;
    if (absX > absY) {
      if (dx < 0) controllerRef.current?.moveLeft();
      else controllerRef.current?.moveRight();
    } else {
      if (dy < 0) controllerRef.current?.jump();
      else controllerRef.current?.slide();
    }
  };

  const onPointerUp = () => {
    touchStartRef.current = null;
  };

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-slate-950 text-slate-50"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {/* Full-Viewport 3D WebGL Canvas */}
      {cutout && !webglError ? (
        <RunnerViewport
          cutout={cutout}
          status={status}
          cameraMode={cameraMode}
          onHudUpdate={setHud}
          onGameOver={handleGameOver}
          onControllerReady={handleControllerReady}
          onContextError={() => setWebglError(true)}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-slate-950 p-6 text-center">
          {cutoutError || webglError ? (
            <div className="max-w-md bg-slate-900 border border-white/10 rounded-xl p-6 space-y-3">
              <h1 className="font-display text-2xl font-bold text-white">Turbo Run 3D</h1>
              <p className="text-sm text-slate-300">
                {webglError
                  ? 'Seu navegador não pôde iniciar o renderizador 3D WebGL.'
                  : 'Não foi possível carregar a imagem recortada do personagem.'}
              </p>
              {cutout && (
                <img
                  src={cutout.fullDataUrl}
                  alt="Personagem sem fundo"
                  referrerPolicy="no-referrer"
                  className="mx-auto h-56 object-contain"
                />
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="font-display text-xl font-bold tracking-wide text-amber-400">
                Turbo Run 3D
              </p>
              <p className="text-sm text-slate-400">Removendo fundo e preparando pista 3D...</p>
            </div>
          )}
        </div>
      )}

      {/* Top HUD Bar (Score & Runner Portrait Top-Left, Actions Top-Right) */}
      {cutout && (
        <header className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex items-start justify-between gap-4">
          {/* Top-Left: Runner Portrait + Live Metrics */}
          <div className="pointer-events-auto flex items-center gap-3.5 bg-slate-950/88 border border-white/12 rounded-xl px-3.5 py-2.5 shadow-lg">
            <div className="w-11 h-11 rounded-lg bg-sky-500/20 border border-sky-400/30 overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src={cutout.portraitDataUrl}
                alt="Corredor"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="flex items-center gap-5">
              <div>
                <div className="text-[11px] font-medium text-slate-400 leading-none mb-1">
                  Pontuação
                </div>
                <div className="font-mono text-lg font-bold text-white tabular-nums leading-none">
                  {hud.score.toLocaleString('pt-BR')}
                </div>
              </div>

              <div className="h-7 w-px bg-white/10" aria-hidden="true" />

              <div>
                <div className="text-[11px] font-medium text-slate-400 leading-none mb-1">
                  Distância
                </div>
                <div className="font-mono text-base font-semibold text-sky-300 tabular-nums leading-none">
                  {hud.distance} m
                </div>
              </div>

              <div className="h-7 w-px bg-white/10" aria-hidden="true" />

              <div className="flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="font-mono text-base font-bold text-amber-300 tabular-nums leading-none">
                  {hud.coins}
                </span>
              </div>
            </div>
          </div>

          {/* Top-Right: Quick Utility Controls */}
          <div className="pointer-events-auto flex items-center gap-2">
            {(status === 'playing' || status === 'paused') && (
              <button
                type="button"
                onClick={togglePause}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-950/88 border border-white/12 text-slate-100 hover:bg-slate-900 transition-colors text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                title="Pausar (P)"
              >
                {status === 'paused' ? <Play className="w-4 h-4 text-amber-400" /> : <Pause className="w-4 h-4" />}
                <span className="hidden sm:inline">{status === 'paused' ? 'Retomar' : 'Pausar'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleMute}
              className="p-2.5 rounded-xl bg-slate-950/88 border border-white/12 text-slate-100 hover:bg-slate-900 transition-colors cursor-pointer"
              title={muted ? 'Ativar som (M)' : 'Silenciar som (M)'}
              aria-label={muted ? 'Ativar som' : 'Silenciar som'}
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>
          </div>
        </header>
      )}

      {/* Center-Top Floating Power-Up / Combo Banner (Zero viewport obstruction) */}
      {status === 'playing' && (hud.comboMessage || hud.magnetLeft > 0 || hud.shieldActive || hud.doubleLeft > 0) && (
        <div className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
          {hud.comboMessage && (
            <div className="bg-amber-500 text-slate-950 font-display font-bold text-sm px-4 py-1.5 rounded-lg shadow-lg">
              {hud.comboMessage}
            </div>
          )}
          <div className="flex items-center gap-3">
            {hud.shieldActive && (
              <div className="flex items-center gap-1.5 bg-slate-950/90 border border-sky-400/40 text-sky-300 text-xs font-semibold px-3 py-1.5 rounded-lg">
                <Shield className="w-3.5 h-3.5" />
                <span>Escudo</span>
              </div>
            )}
            {hud.magnetLeft > 0 && (
              <div className="flex items-center gap-1.5 bg-slate-950/90 border border-rose-400/40 text-rose-300 text-xs font-semibold px-3 py-1.5 rounded-lg tabular-nums">
                <Magnet className="w-3.5 h-3.5" />
                <span>{hud.magnetLeft}s</span>
              </div>
            )}
            {hud.doubleLeft > 0 && (
              <div className="flex items-center gap-1.5 bg-slate-950/90 border border-amber-400/40 text-amber-300 text-xs font-semibold px-3 py-1.5 rounded-lg tabular-nums">
                <Zap className="w-3.5 h-3.5" />
                <span>2x · {hud.doubleLeft}s</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Start / Title Overlay (Positioned cleanly on left on desktop so 3D child stands unobstructed in center-right) */}
      {cutout && status === 'menu' && (
        <aside className="absolute z-20 bottom-5 left-4 right-4 md:right-auto md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:left-6 md:w-[372px] bg-slate-950/90 border border-white/12 rounded-2xl p-6 shadow-2xl">
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white text-balance">
                Turbo Run 3D
              </h1>
              <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                Desvie das vans, salte barreiras e deslize sob os arcos pela Avenida do Sol.
              </p>
            </div>

            {/* Clean unboxed metadata stats (no pill enclosures) */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 pt-1 border-t border-white/10">
              <span>
                Recorde <strong className="font-mono text-white tabular-nums">{savedStats.highScore.toLocaleString('pt-BR')}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Melhor distância <strong className="font-mono text-sky-300 tabular-nums">{savedStats.bestDistance} m</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Moedas <strong className="font-mono text-amber-300 tabular-nums">{savedStats.totalCoins}</strong>
              </span>
            </div>

            {/* Camera Perspective Selector */}
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                <span>Ângulo da câmera</span>
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 rounded-xl border border-white/8">
                {(['chase', 'side34', 'front'] as CameraMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => selectCamera(mode)}
                    className={`px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      cameraMode === mode
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {CAMERA_LABELS[mode]}
                  </button>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={startGame}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base transition-colors cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Correr Agora</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCutoutModal(true)}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-sky-400" />
                <span>Ver Recorte sem Fundo / Baixar PNG</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Pause Modal */}
      {status === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-sm bg-slate-950/95 border border-white/12 rounded-2xl p-6 text-center space-y-5 shadow-2xl">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Jogo Pausado</h2>
              <p className="text-sm text-slate-400 mt-1">
                {hud.score.toLocaleString('pt-BR')} pts · {hud.distance} m · {hud.coins} moedas
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Continuar Corrida</span>
              </button>
              <button
                type="button"
                onClick={startGame}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 text-sm font-semibold cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reiniciar</span>
              </button>
              <button
                type="button"
                onClick={() => setStatus('menu')}
                className="w-full py-2 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
              >
                Voltar ao Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {status === 'gameover' && (
        <div className="absolute inset-x-4 bottom-6 md:inset-auto md:left-6 md:top-1/2 md:-translate-y-1/2 z-30 md:w-[372px]">
          <div className="bg-slate-950/92 border border-white/12 rounded-2xl p-6 space-y-5 shadow-2xl">
            <div className="space-y-1">
              {isNewRecord && (
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                  <Trophy className="w-4 h-4" />
                  <span>Novo Recorde Pessoal</span>
                </div>
              )}
              <h2 className="font-display text-2xl font-bold text-white">Fim de Corrida</h2>
              <p className="text-sm text-slate-400">
                Continue correndo para superar seu recorde na Avenida do Sol.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 py-3 border-y border-white/10">
              <div>
                <div className="text-[11px] text-slate-400">Pontos</div>
                <div className="font-mono text-lg font-bold text-white tabular-nums">
                  {hud.score.toLocaleString('pt-BR')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Distância</div>
                <div className="font-mono text-lg font-bold text-sky-300 tabular-nums">
                  {hud.distance} m
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Moedas</div>
                <div className="font-mono text-lg font-bold text-amber-300 tabular-nums">
                  +{hud.coins}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={startGame}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Jogar Novamente</span>
              </button>
              <button
                type="button"
                onClick={() => setStatus('menu')}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Menu Inicial
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock during Gameplay */}
      {cutout && status === 'playing' && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center w-auto max-w-[94vw]">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="pointer-events-auto mb-1.5 flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-950/88 border border-white/12 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Mostrar Controles' : 'Ocultar Controles'}</span>
          </button>

          {!dockCollapsed && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 bg-slate-950/88 border border-white/12 rounded-2xl px-4 py-2.5 shadow-xl">
              {/* Touch/Click action buttons for effortless play on mobile & mouse */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => controllerRef.current?.moveLeft()}
                  className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-100 cursor-pointer"
                  aria-label="Mover para esquerda"
                  title="Esquerda (A / ←)"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.jump()}
                  className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-100 cursor-pointer"
                  aria-label="Pular"
                  title="Pular (W / ↑ / Espaço)"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.slide()}
                  className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-100 cursor-pointer"
                  aria-label="Abaixar e deslizar"
                  title="Abaixar (S / ↓)"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.moveRight()}
                  className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-100 cursor-pointer"
                  aria-label="Mover para direita"
                  title="Direita (D / →)"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="hidden sm:block h-6 w-px bg-white/10" aria-hidden="true" />

              {/* Camera Mode Tabs */}
              <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-white/8">
                {(['chase', 'side34', 'front'] as CameraMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => selectCamera(mode)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      cameraMode === mode
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {CAMERA_LABELS[mode]}
                  </button>
                ))}
              </div>

              <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400 pl-1">
                <span>{hud.speedKmh} km/h</span>
                <span aria-hidden="true">·</span>
                <span>C: Câmera</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Background Removal Comparison & Download Modal */}
      {cutout && showCutoutModal && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-2xl bg-slate-950 border border-white/12 rounded-2xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-400" />
                  <span>Recorte do Personagem sem Fundo</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Fundo removido automaticamente em PNG transparente para correr na pista 3D.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCutoutModal(false)}
                className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
                aria-label="Fechar janela"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-white/10 rounded-xl p-3 space-y-2">
                <div className="text-xs font-medium text-slate-400">Foto Original</div>
                <div className="h-64 rounded-lg overflow-hidden bg-slate-950 flex items-center justify-center">
                  <img
                    src="/assets/aistudio/20261201_091630_f110f786.jpg"
                    alt="Foto original enviada"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
              </div>

              <div className="bg-slate-900 border border-white/10 rounded-xl p-3 space-y-2">
                <div className="text-xs font-medium text-emerald-400">Fundo Removido (PNG Transparente)</div>
                <div className="h-64 rounded-lg overflow-hidden flex items-center justify-center bg-slate-950 bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:14px_14px]">
                  <img
                    src={cutout.fullDataUrl}
                    alt="Personagem com fundo removido"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain p-2"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowCutoutModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Voltar ao Jogo
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Baixar PNG sem Fundo</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
