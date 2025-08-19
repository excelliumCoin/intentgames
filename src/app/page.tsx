'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';

/**
 * Anoma Shrimp Quest – Hard mode
 * - 12x12 grid kare koyu panel içinde
 * - Ada görseli tam ekran arkaplan (public/island-bg.jpg)
 * - Bomba: skor 0 + başa dön + patlama/sarsma
 * - Ödül: 50/100/250 (tek seferlik)
 * - 2000 puanda kazan
 * - Rastgele tahta yalnızca client'ta üretilir (SSR hydration sorunu yok)
 */

// ===== Config =====
const ROWS = 12;
const COLS = 12;
const WIN_SCORE = 2000;

const REWARD_BUCKETS = [50, 100, 250] as const;
type RewardValue = (typeof REWARD_BUCKETS)[number];

const DIFFICULTY = { bomb: 0.18, reward: 0.32, weights: [0.55, 0.35, 0.1] };

// ===== Types =====
type Cell = { type: 'empty' } | { type: 'bomb' } | { type: 'reward'; value: RewardValue };
type Board = Cell[][];
type Pos = { r: number; c: number };

// ===== Helpers =====
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const keyOf = (r: number, c: number) => `${r}-${c}`;
const rnd = () => Math.random();

function pickWeighted<T>(items: T[], weights: number[]): T {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rnd() * total;
  for (let i = 0; i < items.length; i++) {
    x -= weights[i];
    if (x <= 0) return items[i];
  }
  return items[items.length - 1];
}

function emptyBoard(rows: number, cols: number): Board {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ type: 'empty' } as Cell)));
}

function generateBoard(rows: number, cols: number): Board {
  const board = emptyBoard(rows, cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 && c === 0) continue; // start safe
      const p = rnd();
      if (p < DIFFICULTY.bomb) board[r][c] = { type: 'bomb' };
      else if (p < DIFFICULTY.bomb + DIFFICULTY.reward) {
        const v = pickWeighted([...REWARD_BUCKETS], DIFFICULTY.weights);
        board[r][c] = { type: 'reward', value: v };
      } else board[r][c] = { type: 'empty' };
    }
  }
  return board;
}

// ===== Sprites =====
const SpriteShrimp: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <motion.div
    initial={{ rotate: -6, scale: 0.96 }}
    animate={{ rotate: [-8, 8, -8], scale: [0.96, 1.02, 0.96] }}
    transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
    className="pointer-events-none select-none"
    style={{ filter: 'drop-shadow(0 0 10px rgba(255,80,0,0.55)) drop-shadow(0 0 18px rgba(255,215,0,0.45))' }}
  >
    <Image src="/shrimp.png" alt="Shrimp" width={size} height={size} className="object-contain" />
  </motion.div>
);

const Explosion: React.FC = () => (
  <div className="absolute inset-0 pointer-events-none">
    <motion.div
      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-4/5 h-4/5 rounded-full bg-red-500/40 blur-sm"
      initial={{ scale: 0.3, opacity: 0.9 }}
      animate={{ scale: 1.6, opacity: 0 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
    />
    <motion.div
      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3/5 h-3/5 rounded-full border-2 border-amber-300/60"
      initial={{ scale: 0.5, opacity: 1 }}
      animate={{ scale: 1.8, opacity: 0 }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
    />
  </div>
);

// ===== Page =====
export default function Page() {
  const [board, setBoard] = useState<Board>(() => emptyBoard(ROWS, COLS));
  const [pos, setPos] = useState<Pos>({ r: 0, c: 0 });
  const [score, setScore] = useState(0);
  const [visited, setVisited] = useState<Set<string>>(new Set([keyOf(0, 0)]));
  const [claimed, setClaimed] = useState<Set<string>>(new Set());
  const [flash, setFlash] = useState<null | { kind: 'bomb' | 'reward'; value?: number }>(null);
  const [gameOver, setGameOver] = useState<null | 'win'>(null);
  const [boomKey, setBoomKey] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  // Client-only random board (avoid hydration mismatch)
  useEffect(() => { setBoard(generateBoard(ROWS, COLS)); }, []);

  const progress = Math.min(1, score / WIN_SCORE);
  const totalPotential = useMemo(() => {
    let t = 0;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        if (board[r][c].type === 'reward') t += (board[r][c] as Extract<Cell, { type: 'reward' }>).value;
    return t;
  }, [board]);

  const resetBoard = useCallback(() => {
    setBoard(generateBoard(ROWS, COLS));
    setPos({ r: 0, c: 0 });
    setVisited(new Set([keyOf(0, 0)]));
    setClaimed(new Set());
    setScore(0);
    setFlash(null);
    setGameOver(null);
  }, []);

  const reveal = useCallback((p: Pos) => {
    setVisited(prev => { const n = new Set(prev); n.add(keyOf(p.r, p.c)); return n; });
  }, []);

  const handleEnter = useCallback((p: Pos) => {
    const cell = board[p.r][p.c];
    reveal(p);

    if (cell.type === 'bomb') {
      setFlash({ kind: 'bomb' });
      setBoomKey(keyOf(p.r, p.c));
      setShake(true);
      setTimeout(() => setFlash(null), 1200);
      setTimeout(() => setBoomKey(null), 600);
      setTimeout(() => setShake(false), 300);
      setScore(0);
      setPos({ r: 0, c: 0 });
      return;
    }

    if (cell.type === 'reward') {
      const k = keyOf(p.r, p.c);
      setClaimed(prev => {
        if (prev.has(k)) return prev;
        const next = new Set(prev);
        next.add(k);
        setScore(s => s + cell.value);
        setFlash({ kind: 'reward', value: cell.value });
        setTimeout(() => setFlash(null), 1200);
        return next;
      });
    }

    setTimeout(() => {
      setScore(s => { if (s >= WIN_SCORE) setGameOver('win'); return s; });
    }, 0);
  }, [board, reveal]);

  const move = useCallback((dr: number, dc: number) => {
    if (gameOver) return;
    setPos(p => {
      const nr = clamp(p.r + dr, 0, ROWS - 1);
      const nc = clamp(p.c + dc, 0, COLS - 1);
      const np: Pos = { r: nr, c: nc };
      handleEnter(np);
      return np;
    });
  }, [handleEnter, gameOver]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const keys = ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D'];
      if (keys.includes(e.key)) e.preventDefault();
      switch (e.key) {
        case 'ArrowUp': case 'w': case 'W': move(-1, 0); break;
        case 'ArrowDown': case 's': case 'S': move(1, 0); break;
        case 'ArrowLeft': case 'a': case 'A': move(0, -1); break;
        case 'ArrowRight': case 'd': case 'D': move(0, 1); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  return (
    <main className="relative min-h-screen text-slate-100">
      {/* FULLSCREEN BACKGROUND */}
      <div aria-hidden className="absolute inset-0 z-0">
        <Image src="/island-bg.jpg" alt="Island Background" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-slate-900/40" />
      </div>

      {/* CONTENT WRAPPER */}
      <div className="relative z-10 flex w-full justify-center py-8">
        <div className="w-[min(94vw,900px)]">
          {/* Board Frame (dark panel including Title + HUD + Grid) */}
          <div className="relative rounded-2xl border border-white/10 bg-black/60 backdrop-blur-sm shadow-[0_20px_60px_rgba(0,0,0,0.45)] p-4">
            {/* Panel Header + HUD */}
            <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
              <h2 className="text-2xl font-bold flex items-center gap-2">
                <span role="img" aria-label="shrimp">🦐</span>
                Shrimp Quest
              </h2>
              <div className="flex items-center gap-4 flex-wrap">
                <div className="text-base font-semibold">
                  Score: <span className="tabular-nums">{score}</span>
                  <span className="opacity-70"> / {WIN_SCORE}</span>
                </div>
                <div className="w-40 h-2 rounded bg-black/30 overflow-hidden">
                  <div className="h-full bg-emerald-500 transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
                </div>
                <button onClick={resetBoard} className="px-3 py-1 rounded-xl bg-black/40 hover:bg-black/30 active:scale-[0.98] transition">
                  New Board
                </button>
              </div>
            </div>

            {/* Square Grid */}
            <motion.div
              className="grid aspect-square mx-auto"
              style={{
                width: 'min(88vw, 770px, calc(100vh - 1px))',
                display: 'grid',
                gridTemplateColumns: `repeat(${COLS}, 1fr)`,
                gridTemplateRows: `repeat(${ROWS}, 1fr)`,
              }}
              animate={shake ? { x: [0, -6, 6, 0], y: [0, 5, -5, 0] } : { x: 0, y: 0 }}
              transition={{ duration: 0.3 }}
            >
              {Array.from({ length: ROWS * COLS }).map((_, i) => {
                const r = Math.floor(i / COLS);
                const c = i % COLS;
                const isPlayer = pos.r === r && pos.c === c;
                const isDark = (r + c) % 2 === 0;
                const k = keyOf(r, c);
                const revealed = visited.has(k);
                const cell = board[r][c];
                const isClaimed = claimed.has(k);

                return (
                  <div
                    key={k}
                    className={`relative aspect-square border border-white/10 flex items-center justify-center ${isDark ? 'bg-black/30' : 'bg-black/40'}`}
                    style={{ borderColor: 'rgba(255,255,255,0.1)' }}
                  >
                    {isPlayer ? (
                      <SpriteShrimp size={36} />
                    ) : revealed ? (
                      cell.type === 'bomb' ? (
                        <span className="text-red-300">💣</span>
                      ) : cell.type === 'reward' ? (
                        <span className={`font-semibold ${isClaimed ? 'text-emerald-300' : 'text-emerald-200'}`}>+{cell.value}</span>
                      ) : null
                    ) : (
                      <span className="text-xs opacity-60">?</span>
                    )}

                    {boomKey === k && <Explosion />}
                  </div>
                );
              })}
            </motion.div>
          </div>

        </div>
      </div>

      {/* Toast */}
      <AnimatePresence>
        {flash && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={`fixed left-1/2 top-6 -translate-x-1/2 z-20 px-4 py-2 rounded-2xl text-base ${
              flash.kind === 'bomb' ? 'bg-red-500/30 text-red-200' : 'bg-emerald-500/30 text-emerald-200'
            }`}
          >
            {flash.kind === 'bomb' ? '💥Bomb! The score is reset and you are back to square one.' : `✨ +${flash.value} Point!`}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Win Modal */}
      <AnimatePresence>
        {gameOver === 'win' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 backdrop-blur-sm grid place-items-center p-4 z-50">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-slate-900/90 border border-white/10 rounded-2xl p-6 max-w-sm text-center">
              <div className="text-2xl font-bold mb-2">🏆 Congratulations!</div>
              <p className="mb-4">You reached a total of {WIN_SCORE}+ points. You won the game..</p>
              <button onClick={resetBoard} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500">Play Again</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
