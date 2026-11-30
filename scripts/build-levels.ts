// 面を 作って src/levels.json に 書く。  npm run levels   （引数 1〜8: そのワールドだけ → scripts/lv-w<n>.tmp.json / combine: 合わせて levels.json）
// 面の番号（ワールド・面）→ 種 → 同じ 面。 ふねを ならべた 正解を 先に 作り、ヒントの マス（と 数字）を すこしずつ 抜いて、
// 「その ワールドで 使える 手筋だけで 解ける」まま めやすの 量に ちかづける。 条件に 合う 候補を K 個 集めて、ヒントの 量が 単調に なる ものを 選ぶ。
import { readFileSync, writeFileSync } from 'node:fs';
import { RULE_BY_ID, WORLD_TEXT, humanSolve, levelAllow, puzOf, randomLog10, solveAll, type LevelDef } from '../src/logic.ts';
import { hash2, mulberry32 } from '../src/rng.ts';
import { FLEETS, PLAN, type Plan } from './plan.ts';
import { hardOf } from './hard.ts';

const K = Number(process.env.K ?? 80);
const ODDS_W = Number(process.env.ODDS_W ?? 1.5);
const GROW8 = Number(process.env.GROW8 ?? 1.5); // 最終 ワールドは「ためしてみる」の 山へ なだらかに のぼる ため 大きめ
const GROW = 1.12; // 同じ 盤の 中で、前の 面より これだけ 難しく したい（重み。条件では ない）

function place(n: number, fleet: number[], rnd: () => number): boolean[] | null {
  const lens: number[] = [];
  fleet.forEach((c, i) => {
    for (let k = 0; k < c; k++) lens.push(i + 1);
  });
  lens.sort((a, b) => b - a);
  const g = new Array<boolean>(n * n).fill(false);
  for (const L of lens) {
    const opts: number[][] = [];
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        for (const horiz of [true, false]) {
          if (L === 1 && !horiz) continue;
          const cells: number[] = [];
          let ok = true;
          for (let k = 0; k < L && ok; k++) {
            const rr = r + (horiz ? 0 : k);
            const cc = c + (horiz ? k : 0);
            if (rr >= n || cc >= n) ok = false;
            else cells.push(rr * n + cc);
          }
          if (!ok) continue;
          for (const x of cells) {
            const xr = Math.floor(x / n);
            const xc = x % n;
            for (let dr = -1; dr <= 1; dr++)
              for (let dc = -1; dc <= 1; dc++) {
                const yr = xr + dr;
                const yc = xc + dc;
                if (yr >= 0 && yc >= 0 && yr < n && yc < n && g[yr * n + yc]) ok = false;
              }
          }
          if (ok) opts.push(cells);
        }
    if (!opts.length) return null;
    for (const x of opts[Math.floor(rnd() * opts.length)]!) g[x] = true;
  }
  return g;
}

interface Cand {
  def: LevelDef;
  dens: number;
  hard: number;
  odds: number; // でたらめ成功率（常用対数）
  nGiv: number;
}
const why: Record<string, number> = {};
const no = (k: string): null => {
  why[k] = (why[k] ?? 0) + 1;
  return null;
};
const givCount = (d: LevelDef): number => [...d.giv].filter((c) => c !== '.' && c !== 'x').length + d.rows.filter((x) => x < 0).length + d.cols.filter((x) => x < 0).length;

function attempt(w: number, j: number, pl: Plan, rnd: () => number): Cand | null {
  const n = pl.sizes[j]!;
  const N = n * n;
  const fleet = FLEETS[n]!;
  const allow = levelAllow(w, j);
  const ship = place(n, fleet, rnd);
  if (!ship) return no('place');
  const rows = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (ship[r * n + c] ? 1 : 0)).reduce((a: number, b: number) => a + b, 0));
  const cols = Array.from({ length: n }, (_, c) => Array.from({ length: n }, (_, r) => (ship[r * n + c] ? 1 : 0)).reduce((a: number, b: number) => a + b, 0));
  const at = (r: number, c: number): boolean => r >= 0 && c >= 0 && r < n && c < n && ship[r * n + c]!;
  const lenAt = new Array<number>(N).fill(0);
  for (let i = 0; i < N; i++) {
    if (!ship[i]) continue;
    const r = Math.floor(i / n);
    const c = i % n;
    let a = 1;
    for (let k = 1; at(r, c - k); k++) a++;
    for (let k = 1; at(r, c + k); k++) a++;
    let b = 1;
    for (let k = 1; at(r - k, c); k++) b++;
    for (let k = 1; at(r + k, c); k++) b++;
    lenAt[i] = Math.max(a, b);
  }
  const kinds = pl.kinds;
  const giv = new Array<string>(N).fill('.');
  const sol = ship.map((b) => (b ? '#' : '.')).join('');
  const cand: { t: 'g' | 'h'; i: number }[] = [];
  const water: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!ship[i]) {
      water.push(i);
      continue;
    }
    const r = Math.floor(i / n);
    const c = i % n;
    const u = at(r - 1, c);
    const d = at(r + 1, c);
    const l = at(r, c - 1);
    const rr = at(r, c + 1);
    let ch = 'b';
    if (!u && !d && !l && !rr) ch = kinds.includes('s') ? 's' : 'b';
    else if ((u && d) || (l && rr)) ch = kinds.includes('m') ? 'm' : 'b';
    else if (kinds.includes('e')) ch = u ? 'U' : d ? 'D' : l ? 'L' : 'R';
    if (kinds.includes('d') && lenAt[i]! >= 2 && rnd() < 0.5) ch = String(lenAt[i]);
    giv[i] = ch;
    cand.push({ t: 'g', i });
  }
  const rocks = pl.rocks?.[j] ?? 0;
  const wShuf = water.slice();
  for (let k = wShuf.length - 1; k > 0; k--) {
    const q = Math.floor(rnd() * (k + 1));
    [wShuf[k], wShuf[q]] = [wShuf[q]!, wShuf[k]!];
  }
  wShuf.forEach((i, k) => {
    if (k < rocks) giv[i] = 'x';
    else {
      giv[i] = 'w';
      cand.push({ t: 'g', i });
    }
  });
  let hideLeft = pl.hide?.[j] ?? 0;
  if (hideLeft) for (let k = 0; k < 2 * n; k++) cand.push({ t: 'h', i: k });
  for (let k = cand.length - 1; k > 0; k--) {
    const q = Math.floor(rnd() * (k + 1));
    [cand[k], cand[q]] = [cand[q]!, cand[k]!];
  }
  let def: LevelDef = { id: `${w + 1}-${j + 1}`, n, sol, rows, cols, fleet, giv: giv.join(''), use: [] };
  if (!humanSolve(puzOf(def), allow).solved) return no('full-unsolvable');
  const target = Math.round(pl.dens[j]! * N);
  for (const it of cand) {
    if (givCount(def) <= target) break;
    let tr: LevelDef;
    if (it.t === 'g') tr = { ...def, giv: def.giv.slice(0, it.i) + '.' + def.giv.slice(it.i + 1) };
    else {
      if (hideLeft <= 0) continue;
      const isRow = it.i < n;
      tr = isRow ? { ...def, rows: def.rows.map((x, k) => (k === it.i ? -1 : x)) } : { ...def, cols: def.cols.map((x, k) => (k === it.i - n ? -1 : x)) };
    }
    if (humanSolve(puzOf(tr), allow).solved) {
      def = tr;
      if (it.t === 'h') hideLeft--;
    }
  }
  const p = puzOf(def);
  const hs = humanSolve(p, allow);
  if (!hs.solved) return no('unsolved');
  const need = pl.need[j];
  if (need !== undefined) {
    if ((hs.used[need] ?? 0) < 1 || humanSolve(p, allow, new Set([need])).solved) return no('need');
  }
  def = { ...def, use: Object.keys(hs.used).map(Number).sort((a, b) => a - b) };
  return { def, dens: givCount(def) / N, hard: hardOf(def), odds: randomLog10(p), nGiv: givCount(def) };
}

const arg = process.argv[2] ?? '';
if (arg === 'combine') {
  const all = [1, 2, 3, 4, 5, 6, 7, 8].map((w) => JSON.parse(readFileSync(new URL(`./lv-w${w}.tmp.json`, import.meta.url), 'utf8')));
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(all));
  console.log('combined');
  process.exit(0);
}
const out: { name: string; levels: LevelDef[] }[] = [];
const seen = new Set<string>();
const t00 = Date.now();
for (let w = 0; w < PLAN.length; w++) {
  if (/^[1-8]$/.test(arg) && Number(arg) !== w + 1) continue;
  const pl = PLAN[w]!;
  const levels: LevelDef[] = [];
  let prev = null as Cand | null;
  for (let j = 0; j < 5; j++) {
    const rnd = mulberry32(hash2(w * 10 + j + 1, 20261130));
    const cands: Cand[] = [];
    let tries = 0;
    const t0 = Date.now();
    while (cands.length < K && tries < Number(process.env.MAXTRIES ?? 3000)) {
      tries++;
      const a = attempt(w, j, pl, rnd);
      if (!a) continue;
      if (seen.has(a.def.sol)) continue;
      cands.push(a);
    }
    if (!cands.length) throw new Error(`W${w + 1}-${j + 1} が 作れない（n=${pl.sizes[j]}）${JSON.stringify(why)}`);
    const same: boolean = !!prev && prev.def.n === pl.sizes[j];
    let pool: Cand[] = same ? cands.filter((c) => c.dens <= prev!.dens + 1e-9) : cands;
    if (!pool.length) pool = [cands.slice().sort((a, b) => a.dens - b.dens)[0]!];
    const odds0 = prev ? prev.odds : NaN;
    const hmin = Math.min(...pool.map((c) => c.hard));
    const cost = (c: Cand): number => {
      const dc = Math.abs(c.dens - pl.dens[j]!) * 6;
      if (!prev) return dc + 0.7 * Math.log(c.hard / hmin);
      // 同じ ワールドの 中で でたらめ成功率が 前の 面より 上がる ほうへ（重み。条件では ない）
      const inv = prev && !isNaN(odds0) ? ODDS_W * Math.max(0, odds0 - c.odds) : 0;
      const drop = 2 * Math.max(0, Math.log(prev.hard / c.hard)); // 難しさが 前の 面より 下がる のも 避ける
      return dc + inv + drop + Math.abs(Math.log(c.hard / (prev.hard * (same ? (w === 7 ? GROW8 : GROW) : 1.2))));
    };
    if (process.env.DBG) console.log('  候補の 難:', pool.map((c) => `${c.hard.toFixed(0)}/${c.nGiv}`).sort().join(' '));
    pool.sort((a, b) => cost(a) - cost(b));
    const pick = pool[0]!;
    seen.add(pick.def.sol);
    prev = pick;
    levels.push(pick.def);
    console.log(`${w + 1}-${j + 1} n=${pick.def.n} ヒント=${pick.nGiv} 量=${pick.dens.toFixed(2)} 難=${pick.hard.toFixed(1)} tries=${tries} ${(Date.now() - t0) / 1000}s ${pick.def.use.map((r) => RULE_BY_ID[r]!.name).join(',')}`);
    const sols = solveAll(puzOf(pick.def), 2);
    if (sols.length !== 1 || sols[0] !== pick.def.sol) throw new Error(`解が ${sols.length} 個`);
  }
  out.push({ name: WORLD_TEXT[w]!.name, levels });
  if (/^[1-8]$/.test(arg)) writeFileSync(new URL(`./lv-w${arg}.tmp.json`, import.meta.url), JSON.stringify(out[0]));
}
if (!/^[1-8]$/.test(arg)) writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(out));
console.log('done', (Date.now() - t00) / 1000, 's', JSON.stringify(why));
