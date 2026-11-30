// ねこのふなあそび（海戦パズル系）の 論理。実装 A: 手筋ごとの 推論 + 深さ優先。
// 実装 B（マスを 順に きめる 全探索）は scripts/audit.ts にある。2 つが 解の数・解・でたらめ成功率で 一致することを 毎回 確かめる。
//
// 盤 n×n。各マスは 「ふね」か「みず」。
//   ルール 1: 行・列の 数字 = その 行・列に ある ふねの マスの 数（かくれている 数字は ない ことも ある）
//   ルール 2: ふねは まっすぐ（たて か よこ）。ななめも ふくめて、ほかの ふねに ふれない
//   ルール 3: ふねの 長さと 数は 決まっている（fleet[k-1] = 長さ k の ふねの 数）
//   ヒントの マス（giv）: w みず / x いわ（みずと おなじ） / s 1 マスの ふね / U D L R ふねの はし（その 向きに のびる） / m まんなか / b ふねの 一部 / 2〜5 その 長さの ふねの 一部
// 状態: val[c] = 0（まだ）/ 1（みず）/ 2（ふね）。 盤の 外は みず あつかい。

export interface LevelDef {
  id: string; // '1-1'
  n: number;
  sol: string; // n*n 文字。'#' ふね / '.' みず
  rows: number[]; // 行の 数字（-1 = かくれている）
  cols: number[];
  fleet: number[]; // fleet[k-1] = 長さ k の ふねの 数
  giv: string; // n*n 文字。ヒントの マス（'.' = なし）
  use: number[]; // 解くのに つかった 手筋
}

export const R = { DIAG: 0, DONE: 1, FILL: 2, SHAPE: 3, MAXLEN: 4, TOOLONG: 5, FLEET: 6, LINE: 7, ROCK: 8, LEN: 9, TOTAL: 10, TRY: 11 } as const;
export interface RuleMeta {
  id: number;
  name: string;
  text: string;
  world: number; // 登場する ワールド（0 始まり）
  w: number; // 難しさの 重み
}
export const RULES: RuleMeta[] = [
  { id: R.DIAG, name: 'ななめは みず', text: 'ふねの ななめ（かど）の マスは ほかの ふねに ふれる → みず', world: 0, w: 0.2 },
  { id: R.DONE, name: 'かずが そろった', text: '数字と おなじ 数の ふねが そろった → のこりは みず', world: 0, w: 0.4 },
  { id: R.FILL, name: 'のこりは ふね', text: 'あと 必要な 数と、あいている マスの 数が おなじ → ぜんぶ ふね', world: 0, w: 0.6 },
  { id: R.SHAPE, name: 'しるしの かたち', text: 'ふねの しるしから、となりの マスが ふねか みずか きまる', world: 0, w: 0.3 },
  { id: R.MAXLEN, name: 'いちばん ながい ふね', text: '一番 長い ふねの 長さに なった → りょうはしは みず', world: 1, w: 1.2 },
  { id: R.TOOLONG, name: 'ながすぎる', text: 'ここを ふねに すると、つながって 一番 長い ふねより 長くなる → みず', world: 2, w: 1.6 },
  { id: R.FLEET, name: 'のこりの ふね', text: '見つけた ふねを ひくと、のこりの ふねの 長さが わかる → のばす / とめる', world: 3, w: 2.2 },
  { id: R.LINE, name: 'ならびを しらべる', text: 'この 行（列）の ならべ方を ぜんぶ 考えると、どの ならべ方でも きまる マスが ある', world: 4, w: 3 },
  { id: R.ROCK, name: 'いわは みず', text: 'いわの マスには ふねを おけない', world: 5, w: 0.2 },
  { id: R.LEN, name: 'ながさの しるし', text: '数字の マスは、その 長さの ふねの 一部', world: 6, w: 1.4 },
  { id: R.TOTAL, name: 'ぜんぶの かず', text: 'ふねの マスの ぜんぶの 数から、かくれた 数字が わかる', world: 7, w: 1.4 },
  { id: R.TRY, name: 'ためしてみる', text: 'ここを ふねに（みずに）すると 進めて 矛盾する → 反対が 正しい', world: 7, w: 8 },
];
export const RULE_BY_ID: Record<number, RuleMeta> = Object.fromEntries(RULES.map((r) => [r.id, r]));
const ORDER: number[] = [R.ROCK, R.SHAPE, R.DIAG, R.DONE, R.FILL, R.MAXLEN, R.TOOLONG, R.LEN, R.FLEET, R.LINE];
export function allowOf(w: number, tryOk = false): number {
  let m = 0;
  for (const r of RULES) if (r.world <= w && (r.id !== R.TRY || tryOk)) m |= 1 << r.id;
  return m;
}
/** 面（ワールド wi・面 li、どちらも 0 始まり）で 使える 手筋。ためしてみるは W8 の 4・5 面目だけ。 */
export const levelAllow = (wi: number, li: number): number => allowOf(wi, wi === 7 && li >= 3);
export const ALL_RULES = RULES.reduce((m, r) => m | (1 << r.id), 0);
const on = (allow: number, r: number): boolean => ((allow >> r) & 1) === 1;

export interface WorldText {
  name: string;
  teach: string;
  kinds: string; // 出てくる ヒントの しるし
}
export const WORLD_TEXT: WorldText[] = [
  { name: 'うみと ふね', teach: '数字 = その 行・列の ふねの マスの 数。ふねは まっすぐで、ななめも ふくめて ほかの ふねに ふれない', kinds: 'wseb' },
  { name: 'ながい ふね', teach: '一番 長い ふねが できあがったら、そのりょうはしは みず', kinds: 'wsebm' },
  { name: 'ながすぎる', teach: 'ふねに すると 一番 長い ふねより 長くなる マスは みず', kinds: 'wsebm' },
  { name: 'のこりの ふね', teach: '見つけた ふねを 数えよう。のこりの ふねから、のばす・とめるが わかる', kinds: 'wsebm' },
  { name: 'ならびを しらべる', teach: '1 行（列）の ならべ方を 思いうかべて、どれでも ふねに なる マスを 見つけよう', kinds: 'wsebm' },
  { name: 'いわの うみ', teach: 'いわの マスには ふねを おけない（みずと おなじ）', kinds: 'wsebmx' },
  { name: 'ながさの しるし', teach: '数字の マスは、その 数の 長さの ふねの 一部', kinds: 'wsebmxd' },
  { name: 'きりの うみ', teach: '数字が かくれた 行・列は、ふねの ぜんぶの 数から わかる。むずかしい ときは「ためしてみる」', kinds: 'wsebmxd' },
];

// ---------------------------------------------------------------- 盤の 下ごしらえ
export interface Puz {
  n: number;
  N: number;
  rows: number[];
  cols: number[];
  fleet: number[];
  Lmax: number;
  T: number; // ふねの マスの 数（ぜんぶ）
  giv: string[];
  nb: Int16Array; // 上 下 左 右（なければ -1）
  dg: Int16Array; // 左上 右上 左下 右下
  lines: number[][]; // 0..n-1 = 行、n..2n-1 = 列
}
export function puzOf(def: LevelDef): Puz {
  const n = def.n;
  const N = n * n;
  const nb = new Int16Array(N * 4).fill(-1);
  const dg = new Int16Array(N * 4).fill(-1);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (r > 0) nb[i * 4] = i - n;
      if (r < n - 1) nb[i * 4 + 1] = i + n;
      if (c > 0) nb[i * 4 + 2] = i - 1;
      if (c < n - 1) nb[i * 4 + 3] = i + 1;
      if (r > 0 && c > 0) dg[i * 4] = i - n - 1;
      if (r > 0 && c < n - 1) dg[i * 4 + 1] = i - n + 1;
      if (r < n - 1 && c > 0) dg[i * 4 + 2] = i + n - 1;
      if (r < n - 1 && c < n - 1) dg[i * 4 + 3] = i + n + 1;
    }
  const lines: number[][] = [];
  for (let r = 0; r < n; r++) lines.push(Array.from({ length: n }, (_, c) => r * n + c));
  for (let c = 0; c < n; c++) lines.push(Array.from({ length: n }, (_, r) => r * n + c));
  const Lmax = def.fleet.reduce((m, k, i) => (k > 0 ? i + 1 : m), 0);
  const T = def.fleet.reduce((s, k, i) => s + k * (i + 1), 0);
  return { n, N, rows: def.rows, cols: def.cols, fleet: def.fleet, Lmax, T, giv: def.giv.split(''), nb, dg, lines };
}
const isPiece = (g: string): boolean => g !== '.' && g !== 'w' && g !== 'x';
const isDigit = (g: string): boolean => g >= '2' && g <= '9';

/** 解く ときの はじまりの 状態。しるしの マス（ふね）と みずだけ 置く。いわは 手筋「いわは みず」で みずに する。 */
export function initVal(p: Puz): Int8Array {
  const v = new Int8Array(p.N);
  for (let i = 0; i < p.N; i++) {
    const g = p.giv[i]!;
    if (g === 'w') v[i] = 1;
    else if (isPiece(g)) v[i] = 2;
  }
  return v;
}
/** 遊ぶ ときの はじまりの 状態（いわは はじめから みず）。 */
export function uiVal(p: Puz): Int8Array {
  const v = initVal(p);
  for (let i = 0; i < p.N; i++) if (p.giv[i] === 'x') v[i] = 1;
  return v;
}
export const isFixed = (p: Puz, i: number): boolean => p.giv[i] !== '.';

const stOf = (val: ArrayLike<number>, j: number): number => (j < 0 ? 1 : val[j]!);
/** となりの ようす: 0 みず（盤の 外も）/ 1 ふね / 2 まだ */
const nbSt = (val: ArrayLike<number>, j: number): number => (j < 0 ? 0 : val[j] === 1 ? 0 : val[j] === 2 ? 1 : 2);
const nbStates = (p: Puz, val: ArrayLike<number>, i: number): number[] => [nbSt(val, p.nb[i * 4]!), nbSt(val, p.nb[i * 4 + 1]!), nbSt(val, p.nb[i * 4 + 2]!), nbSt(val, p.nb[i * 4 + 3]!)];

/** しるしと となりの ようす（0 みず / 1 ふね / 2 まだ）が 両立するか */
export function pieceOk(g: string, nb: number[]): boolean {
  const [u, d, l, r] = nb as [number, number, number, number];
  switch (g) {
    case 's':
      return u !== 1 && d !== 1 && l !== 1 && r !== 1;
    case 'U':
      return u !== 0 && d !== 1 && l !== 1 && r !== 1;
    case 'D':
      return d !== 0 && u !== 1 && l !== 1 && r !== 1;
    case 'L':
      return l !== 0 && u !== 1 && d !== 1 && r !== 1;
    case 'R':
      return r !== 0 && u !== 1 && d !== 1 && l !== 1;
    case 'm':
      return (u !== 0 && d !== 0 && l !== 1 && r !== 1) || (l !== 0 && r !== 0 && u !== 1 && d !== 1);
    default:
      if (isDigit(g)) {
        // 長さ 1 は ありえない（数字は 2 以上）。1 マスでは おわれない → どれかの となりは みずでない
        return u !== 0 || d !== 0 || l !== 0 || r !== 0;
      }
      return true;
  }
}

// ---------------------------------------------------------------- ふねの かたまり
export interface Group {
  cells: number[];
  len: number;
  straight: boolean;
  horiz: boolean;
  ends: number[]; // はしの となり（盤の 中だけ）。長さ 1 は 上下左右
  open: number[]; // そのうち まだ きまっていない もの
  closed: boolean; // はしが ぜんぶ みず
}
export function groupsOf(p: Puz, val: ArrayLike<number>): { gid: Int16Array; list: Group[] } {
  const n = p.n;
  const gid = new Int16Array(p.N).fill(-1);
  const list: Group[] = [];
  for (let i = 0; i < p.N; i++) {
    if (val[i] !== 2 || gid[i]! >= 0) continue;
    const cells: number[] = [];
    const stack = [i];
    gid[i] = list.length;
    while (stack.length) {
      const c = stack.pop()!;
      cells.push(c);
      for (let d = 0; d < 4; d++) {
        const j = p.nb[c * 4 + d]!;
        if (j >= 0 && val[j] === 2 && gid[j]! < 0) {
          gid[j] = list.length;
          stack.push(j);
        }
      }
    }
    cells.sort((a, b) => a - b);
    const len = cells.length;
    let straight = true;
    let horiz = false;
    let ends: number[] = [];
    if (len === 1) {
      for (let d = 0; d < 4; d++) {
        const j = p.nb[i * 4 + d]!;
        if (j >= 0) ends.push(j);
      }
    } else {
      const sameRow = cells.every((c) => Math.floor(c / n) === Math.floor(cells[0]! / n));
      const sameCol = cells.every((c) => c % n === cells[0]! % n);
      straight = sameRow || sameCol;
      horiz = sameRow;
      if (straight) {
        const step = horiz ? 1 : n;
        const a = cells[0]! - step;
        const b = cells[len - 1]! + step;
        const inb = (x: number, ref: number): boolean => (horiz ? x >= 0 && Math.floor(x / n) === Math.floor(ref / n) : x >= 0 && x < p.N);
        if (inb(a, cells[0]!)) ends.push(a);
        if (inb(b, cells[len - 1]!)) ends.push(b);
      }
    }
    const open = ends.filter((e) => val[e] === 0);
    list.push({ cells, len, straight, horiz, ends, open, closed: straight && ends.every((e) => val[e] === 1) });
  }
  return { gid, list };
}

/** 行・列 L の 数字。かくれていて「ぜんぶの かず」が つかえる とき（かくれた 行・列が ちょうど 1 つ）は わりだす。 */
function clueOf(p: Puz, L: number, allowTotal: boolean): { c: number; derived: boolean } | null {
  const n = p.n;
  const arr = L < n ? p.rows : p.cols;
  const c = arr[L < n ? L : L - n]!;
  if (c >= 0) return { c, derived: false };
  if (!allowTotal) return null;
  let hidden = 0;
  let sum = 0;
  for (const x of arr) {
    if (x < 0) hidden++;
    else sum += x;
  }
  if (hidden !== 1) return null;
  return { c: p.T - sum, derived: true };
}

// ---------------------------------------------------------------- まちがい（矛盾）の 検出
/** この 状態が どんな 解とも あわない（矛盾）か。手筋の 推論が 正しければ、正解に 向かう 途中では 起きない。 */
function contra(p: Puz, val: ArrayLike<number>, allowTotal: boolean): boolean {
  const n = p.n;
  let boats = 0;
  let unk = 0;
  for (let i = 0; i < p.N; i++) {
    if (val[i] === 2) {
      boats++;
      for (let k = 0; k < 4; k++) {
        const j = p.dg[i * 4 + k]!;
        if (j >= 0 && val[j] === 2) return true;
      }
    } else if (val[i] === 0) unk++;
  }
  if (boats > p.T || boats + unk < p.T) return true;
  const { gid, list } = groupsOf(p, val);
  const cc: number[] = new Array(p.Lmax + 2).fill(0);
  for (const g of list) {
    if (!g.straight || g.len > p.Lmax) return true;
    if (g.closed) {
      cc[g.len]!++;
      if (cc[g.len]! > p.fleet[g.len - 1]!) return true;
    }
  }
  for (let i = 0; i < p.N; i++) {
    const g = p.giv[i]!;
    if (isPiece(g) && !pieceOk(g, nbStates(p, val, i))) return true;
    if (isDigit(g)) {
      const grp = list[gid[i]!];
      if (!grp) return true;
      const k = Number(g);
      if (grp.len > k || (grp.closed && grp.len !== k)) return true;
    }
  }
  for (let L = 0; L < 2 * n; L++) {
    const cl = clueOf(p, L, allowTotal);
    if (!cl) continue;
    let b = 0;
    let u = 0;
    for (const c of p.lines[L]!) {
      if (val[c] === 2) b++;
      else if (val[c] === 0) u++;
    }
    if (b > cl.c || b + u < cl.c) return true;
  }
  return false;
}

// ---------------------------------------------------------------- 手筋
export interface Inf {
  cell: number;
  v: 1 | 2;
  why: number[];
  lines?: number[]; // 理由に なった 数字（行 0..n-1・列 n..2n-1）
  text?: string;
  rule?: number;
}
export interface Step {
  rule: number;
  infs: Inf[];
}
type Out = Inf[];
const lineName = (p: Puz, L: number): string => (L < p.n ? 'この 行' : 'この 列');

function ruleRock(p: Puz, val: Int8Array, out: Out): void {
  for (let i = 0; i < p.N; i++) if (p.giv[i] === 'x' && val[i] === 0) out.push({ cell: i, v: 1, why: [i] });
}
function ruleShape(p: Puz, val: Int8Array, out: Out): void {
  for (let i = 0; i < p.N; i++) {
    const g = p.giv[i]!;
    if (!'sULDRm'.includes(g) || g === '.') continue;
    const nbs = [0, 1, 2, 3].map((d) => p.nb[i * 4 + d]!);
    const put = (d: number, v: 1 | 2): void => {
      const j = nbs[d]!;
      if (j >= 0 && val[j] === 0) out.push({ cell: j, v, why: [i] });
    };
    if (g === 's') for (let d = 0; d < 4; d++) put(d, 1);
    else if (g === 'm') {
      const st = nbStates(p, val, i);
      const h = st[2] !== 0 && st[3] !== 0 && st[0] !== 1 && st[1] !== 1;
      const v = st[0] !== 0 && st[1] !== 0 && st[2] !== 1 && st[3] !== 1;
      if (h && !v) {
        put(2, 2);
        put(3, 2);
        put(0, 1);
        put(1, 1);
      } else if (v && !h) {
        put(0, 2);
        put(1, 2);
        put(2, 1);
        put(3, 1);
      }
    } else {
      const open = g === 'U' ? 0 : g === 'D' ? 1 : g === 'L' ? 2 : 3;
      for (let d = 0; d < 4; d++) put(d, d === open ? 2 : 1);
    }
  }
}
function ruleDiag(p: Puz, val: Int8Array, out: Out): void {
  for (let i = 0; i < p.N; i++) {
    if (val[i] !== 2) continue;
    for (let k = 0; k < 4; k++) {
      const j = p.dg[i * 4 + k]!;
      if (j >= 0 && val[j] === 0) out.push({ cell: j, v: 1, why: [i] });
    }
  }
}
function ruleCount(p: Puz, val: Int8Array, out: Out, allowTotal: boolean, kind: 'done' | 'fill'): void {
  for (let L = 0; L < 2 * p.n; L++) {
    const cl = clueOf(p, L, allowTotal);
    if (!cl) continue;
    const cells = p.lines[L]!;
    let b = 0;
    const unk: number[] = [];
    for (const c of cells) {
      if (val[c] === 2) b++;
      else if (val[c] === 0) unk.push(c);
    }
    if (!unk.length) continue;
    const rule = cl.derived ? R.TOTAL : kind === 'done' ? R.DONE : R.FILL;
    const boatsHere = cells.filter((c) => val[c] === 2);
    if (kind === 'done' && b === cl.c) for (const c of unk) out.push({ cell: c, v: 1, why: boatsHere, lines: [L], rule, text: `${lineName(p, L)}は ふねが ${cl.c} こ そろった → のこりは みず` });
    if (kind === 'fill' && b + unk.length === cl.c) for (const c of unk) out.push({ cell: c, v: 2, why: boatsHere, lines: [L], rule, text: `${lineName(p, L)}は あと ${cl.c - b} こ。あいている マスも ${unk.length} こ → ぜんぶ ふね` });
  }
}
function ruleMaxlen(p: Puz, val: Int8Array, out: Out): void {
  const { list } = groupsOf(p, val);
  for (const g of list) if (g.straight && g.len === p.Lmax) for (const e of g.open) out.push({ cell: e, v: 1, why: g.cells, text: `ふねが 一番 長い ${p.Lmax} マスに なった → りょうはしは みず` });
}
function adjGroups(p: Puz, val: ArrayLike<number>, gid: Int16Array, list: Group[], i: number): Group[] {
  const seen: Group[] = [];
  for (let d = 0; d < 4; d++) {
    const j = p.nb[i * 4 + d]!;
    if (j >= 0 && val[j] === 2) {
      const g = list[gid[j]!]!;
      if (!seen.includes(g)) seen.push(g);
    }
  }
  return seen;
}
function ruleToolong(p: Puz, val: Int8Array, out: Out): void {
  const { gid, list } = groupsOf(p, val);
  for (let i = 0; i < p.N; i++) {
    if (val[i] !== 0) continue;
    const ag = adjGroups(p, val, gid, list, i);
    if (!ag.length) continue;
    const t = 1 + ag.reduce((s, g) => s + g.len, 0);
    if (t > p.Lmax) out.push({ cell: i, v: 1, why: ag.flatMap((g) => g.cells), text: `ここを ふねに すると ${t} マスに なる（一番 長い ふねは ${p.Lmax}） → みず` });
  }
}
function ruleFleet(p: Puz, val: Int8Array, out: Out): void {
  const { gid, list } = groupsOf(p, val);
  const avail: number[] = new Array(p.Lmax + 1).fill(0);
  for (let m = 1; m <= p.Lmax; m++) avail[m] = p.fleet[m - 1]!;
  for (const g of list) if (g.closed && g.len <= p.Lmax) avail[g.len]!--;
  let total = 0;
  let maxAvail = 0;
  for (let m = 1; m <= p.Lmax; m++) {
    if (avail[m]! > 0) {
      total += avail[m]!;
      maxAvail = m;
    }
  }
  const closedCells = list.filter((g) => g.closed).flatMap((g) => g.cells);
  if (total === 0) {
    for (let i = 0; i < p.N; i++) if (val[i] === 0) out.push({ cell: i, v: 1, why: closedCells, text: 'ふねは ぜんぶ 見つけた → のこりは みず' });
    return;
  }
  for (const g of list) {
    if (g.closed || !g.straight) continue;
    let mx = 0;
    let has = false;
    for (let m = g.len; m <= p.Lmax; m++)
      if (avail[m]! > 0) {
        mx = m;
        if (m === g.len) has = true;
      }
    if (!mx) continue;
    if (mx === g.len) for (const e of g.open) out.push({ cell: e, v: 1, why: g.cells, text: `のこりの ふねに ${g.len} マスより 長い ものは ない → ここで とまる` });
    else if (!has && g.open.length === 1) out.push({ cell: g.open[0]!, v: 2, why: g.cells, text: `のこりの ふねに ${g.len} マスの ものは ない → のびる` });
  }
  for (let i = 0; i < p.N; i++) {
    if (val[i] !== 0) continue;
    const ag = adjGroups(p, val, gid, list, i);
    if (!ag.length) continue;
    const t = 1 + ag.reduce((s, g) => s + g.len, 0);
    if (t > maxAvail) out.push({ cell: i, v: 1, why: ag.flatMap((g) => g.cells), text: `ここを ふねに すると ${t} マス。のこりの ふねは 最大 ${maxAvail} → みず` });
  }
}
function ruleLen(p: Puz, val: Int8Array, out: Out): void {
  const { gid, list } = groupsOf(p, val);
  const lab = new Map<Group, number>();
  for (let i = 0; i < p.N; i++) {
    const g = p.giv[i]!;
    if (isDigit(g) && val[i] === 2) lab.set(list[gid[i]!]!, Number(g));
  }
  for (const [g, k] of lab) {
    if (!g.straight) continue;
    if (g.len === k) for (const e of g.open) out.push({ cell: e, v: 1, why: g.cells, text: `数字の ふねは ${k} マス。そろった → りょうはしは みず` });
    else if (g.len < k && g.open.length === 1) out.push({ cell: g.open[0]!, v: 2, why: g.cells, text: `数字の ふねは ${k} マス。まだ たりない → のびる` });
  }
  for (let i = 0; i < p.N; i++) {
    if (val[i] !== 0) continue;
    const ag = adjGroups(p, val, gid, list, i);
    if (!ag.length) continue;
    const t = 1 + ag.reduce((s, g) => s + g.len, 0);
    for (const g of ag) {
      const k = lab.get(g);
      if (k !== undefined && t > k) out.push({ cell: i, v: 1, why: g.cells, text: `ここを ふねに すると ${t} マス。数字は ${k} → みず` });
    }
  }
}
function ruleLine(p: Puz, val: Int8Array, out: Out, allowTotal: boolean): void {
  const n = p.n;
  for (let L = 0; L < 2 * n; L++) {
    const cl = clueOf(p, L, allowTotal);
    if (!cl) continue;
    const cells = p.lines[L]!;
    const horiz = L < n;
    let b = 0;
    const unk: number[] = [];
    cells.forEach((c, k) => {
      if (val[c] === 2) b++;
      else if (val[c] === 0) unk.push(k);
    });
    const need = cl.c - b;
    if (need <= 0 || need >= unk.length) continue;
    // 線ごとの 垂直方向の となり（行なら 上下、列なら 左右）
    const perp = cells.map((c) => (horiz ? [p.nb[c * 4]!, p.nb[c * 4 + 1]!] : [p.nb[c * 4 + 2]!, p.nb[c * 4 + 3]!]));
    const times: number[] = new Array(unk.length).fill(0);
    let valid = 0;
    const h = new Uint8Array(cells.length);
    const check = (): boolean => {
      let k = 0;
      while (k < cells.length) {
        if (!h[k]) {
          k++;
          continue;
        }
        let e = k;
        while (e + 1 < cells.length && h[e + 1]) e++;
        const m = e - k + 1;
        if (m > p.Lmax) return false;
        if (m >= 2) for (let q = k; q <= e; q++) for (const j of perp[q]!) if (j >= 0 && val[j] === 2) return false;
        k = e + 1;
      }
      for (let q = 0; q < cells.length; q++) {
        const g = p.giv[cells[q]!]!;
        if (!isPiece(g)) continue;
        const along0 = q > 0 ? (h[q - 1] ? 1 : 0) : 0;
        const along1 = q < cells.length - 1 ? (h[q + 1] ? 1 : 0) : 0;
        const pa = nbSt(val, perp[q]![0]!);
        const pb = nbSt(val, perp[q]![1]!);
        if (!h[q]) continue;
        const nb = horiz ? [pa, pb, along0, along1] : [along0, along1, pa, pb];
        if (!pieceOk(g, nb)) return false;
        if (isDigit(g)) {
          // 数字の ふねの 長さ以上には ならない（この 線の ならびの 長さ）
          let a = q;
          let z = q;
          while (a > 0 && h[a - 1]) a--;
          while (z < cells.length - 1 && h[z + 1]) z++;
          if (z - a + 1 > Number(g)) return false;
        }
      }
      return true;
    };
    const rec = (idx: number, left: number): void => {
      if (left === 0) {
        if (check()) {
          valid++;
          for (let t = 0; t < unk.length; t++) if (h[unk[t]!]) times[t]!++;
        }
        return;
      }
      if (unk.length - idx < left) return;
      h[unk[idx]!] = 1;
      rec(idx + 1, left - 1);
      h[unk[idx]!] = 0;
      rec(idx + 1, left);
    };
    cells.forEach((c, k) => {
      h[k] = val[c] === 2 ? 1 : 0;
    });
    rec(0, need);
    if (valid === 0) continue;
    const rule = cl.derived ? R.TOTAL : R.LINE;
    unk.forEach((k, t) => {
      if (times[t] === valid) out.push({ cell: cells[k]!, v: 2, why: [], lines: [L], rule, text: `${lineName(p, L)}は あと ${need} こ。ならべ方を ぜんぶ 考えると ここは かならず ふね` });
      else if (times[t] === 0) out.push({ cell: cells[k]!, v: 1, why: [], lines: [L], rule, text: `${lineName(p, L)}は あと ${need} こ。ならべ方を ぜんぶ 考えると ここは かならず みず` });
    });
  }
}

const COLLECT: Record<number, (p: Puz, val: Int8Array, out: Out, allowTotal: boolean) => void> = {
  [R.ROCK]: ruleRock,
  [R.SHAPE]: ruleShape,
  [R.DIAG]: ruleDiag,
  [R.DONE]: (p, v, o, a) => ruleCount(p, v, o, a, 'done'),
  [R.FILL]: (p, v, o, a) => ruleCount(p, v, o, a, 'fill'),
  [R.MAXLEN]: ruleMaxlen,
  [R.TOOLONG]: ruleToolong,
  [R.LEN]: ruleLen,
  [R.FLEET]: ruleFleet,
  [R.LINE]: ruleLine,
};

export const CONTRA = 'contra' as const;
export type Found = Step | null | typeof CONTRA;

/** 手筋 1 つぶん（そのときの 全部）を 見つける。状態が かわる ものだけ。矛盾を 見つけたら CONTRA。 */
export function findStep(p: Puz, val: Int8Array, allow: number): Found {
  const allowTotal = on(allow, R.TOTAL);
  for (const rule of ORDER) {
    if (!on(allow, rule)) continue;
    const raw: Out = [];
    COLLECT[rule]!(p, val, raw, allowTotal);
    if (!raw.length) continue;
    const seen = new Map<number, Inf>();
    const infs: Inf[] = [];
    for (const f of raw) {
      const cur = val[f.cell]!;
      if (cur !== 0) {
        if (cur !== f.v) return CONTRA;
        continue;
      }
      const prev = seen.get(f.cell);
      if (prev) {
        if (prev.v !== f.v) return CONTRA;
        continue;
      }
      seen.set(f.cell, f);
      infs.push(f);
    }
    if (infs.length) return { rule: infs[0]!.rule ?? rule, infs };
  }
  if (on(allow, R.TRY)) return tryStep(p, val, allow & ~(1 << R.TRY));
  return null;
}
function tryStep(p: Puz, val: Int8Array, allow: number): Found {
  for (let i = 0; i < p.N; i++) {
    if (val[i] !== 0) continue;
    for (const v of [2, 1] as const) {
      const t = val.slice();
      t[i] = v;
      if (propagate(p, t, allow).contra) {
        const o: 1 | 2 = v === 2 ? 1 : 2;
        const word = v === 2 ? 'ふねに' : 'みずに';
        return { rule: R.TRY, infs: [{ cell: i, v: o, why: [i], text: `ここを ${word} すると 進めて 矛盾する → ${o === 1 ? 'みず' : 'ふね'}` }] };
      }
    }
  }
  return null;
}

export function applyStep(val: Int8Array, s: Step): void {
  for (const f of s.infs) val[f.cell] = f.v;
}

export function propagate(p: Puz, val: Int8Array, allow: number, trace?: Step[], onStep?: (s: Step) => boolean): { contra: boolean; used: Record<number, number> } {
  const used: Record<number, number> = {};
  const allowTotal = on(allow, R.TOTAL);
  for (let guard = 0; guard < 4000; guard++) {
    if (contra(p, val, allowTotal)) return { contra: true, used };
    const f = findStep(p, val, allow);
    if (f === null) break;
    if (f === CONTRA) return { contra: true, used };
    applyStep(val, f);
    used[f.rule] = (used[f.rule] ?? 0) + 1;
    trace?.push(f);
    if (onStep && onStep(f)) break;
  }
  return { contra: contra(p, val, allowTotal), used };
}

const decided = (p: Puz, val: ArrayLike<number>): boolean => {
  for (let i = 0; i < p.N; i++) if (val[i] === 0) return false;
  return true;
};

/** 手筋だけで（allow の 範囲で）最後まで 解けるか。used は 手筋ごとの 使った 回数 */
export function humanSolve(p: Puz, allow: number, disabled?: ReadonlySet<number>): { solved: boolean; used: Record<number, number>; val: Int8Array } {
  let a = allow;
  if (disabled) for (const r of disabled) a &= ~(1 << r);
  const val = initVal(p);
  const r = propagate(p, val, a);
  return { solved: !r.contra && decided(p, val) && validate(p, val), used: r.used, val };
}

// ---------------------------------------------------------------- 完成の 検算
/** 全体の 検算（実装 A 側）: val が 2 の マスを ふね、それ以外を みずと みて、すべての 条件を みたすか */
export function validate(p: Puz, val: ArrayLike<number>): boolean {
  const n = p.n;
  const boat = (i: number): boolean => i >= 0 && val[i] === 2;
  for (let i = 0; i < p.N; i++) {
    const g = p.giv[i]!;
    if ((g === 'w' || g === 'x') && boat(i)) return false;
    if (isPiece(g) && !boat(i)) return false;
  }
  let total = 0;
  for (let i = 0; i < p.N; i++) {
    if (!boat(i)) continue;
    total++;
    for (let k = 0; k < 4; k++) if (boat(p.dg[i * 4 + k]!)) return false;
  }
  const { gid, list } = groupsOf(p, val);
  const cnt: number[] = new Array(p.Lmax + 2).fill(0);
  for (const g of list) {
    if (!g.straight || g.len > p.Lmax) return false;
    cnt[g.len]!++;
  }
  for (let k = 1; k <= p.Lmax; k++) if (cnt[k] !== p.fleet[k - 1]) return false;
  if (total !== p.T) return false;
  for (let L = 0; L < 2 * n; L++) {
    const c = L < n ? p.rows[L]! : p.cols[L - n]!;
    if (c < 0) continue;
    let b = 0;
    for (const x of p.lines[L]!) if (boat(x)) b++;
    if (b !== c) return false;
  }
  for (let i = 0; i < p.N; i++) {
    const g = p.giv[i]!;
    if (isPiece(g) && !pieceOk(g, nbStates(p, val, i))) return false;
    if (isDigit(g) && list[gid[i]!]!.len !== Number(g)) return false;
  }
  return true;
}
export const isSolved = (p: Puz, val: ArrayLike<number>): boolean => validate(p, val);

/** 解を すべて（limit まで）。実装 A: 手筋の 伝播（ためしてみる 以外）+ 深さ優先。 */
export function solveAll(p: Puz, limit = 2): string[] {
  const sols: string[] = [];
  const allow = ALL_RULES & ~(1 << R.TRY);
  const rec = (val: Int8Array): void => {
    if (sols.length >= limit) return;
    if (propagate(p, val, allow).contra) return;
    let best = -1;
    let bu = 99;
    // いちばん あいている 数が 少ない 線の マスから 分岐
    for (let L = 0; L < 2 * p.n; L++) {
      let u = 0;
      let first = -1;
      for (const c of p.lines[L]!)
        if (val[c] === 0) {
          u++;
          if (first < 0) first = c;
        }
      if (u > 0 && u < bu) {
        bu = u;
        best = first;
      }
    }
    if (best < 0) {
      if (validate(p, val)) sols.push(Array.from(val, (v) => (v === 2 ? '#' : '.')).join(''));
      return;
    }
    for (const v of [2, 1]) {
      const nx = val.slice();
      nx[best] = v;
      rec(nx);
    }
  };
  rec(initVal(p));
  return sols;
}

// ---------------------------------------------------------------- まちがい検出
export interface Errs {
  cells: Set<number>;
  lines: Set<number>; // 赤くする 数字（行 0..n-1・列 n..2n-1）
}
/** ルールに 反することが たしかな マス・数字を 返す。正解に 向かう 途中の 状態では 何も 出さない（偽の 赤は 出さない）。 */
export function errorsOf(p: Puz, val: ArrayLike<number>): Errs {
  const n = p.n;
  const cells = new Set<number>();
  const lines = new Set<number>();
  for (let i = 0; i < p.N; i++) {
    if (val[i] !== 2) continue;
    for (let k = 0; k < 4; k++) {
      const j = p.dg[i * 4 + k]!;
      if (j >= 0 && val[j] === 2) {
        cells.add(i);
        cells.add(j);
      }
    }
  }
  const { gid, list } = groupsOf(p, val);
  const cc: number[] = new Array(p.Lmax + 2).fill(0);
  for (const g of list) {
    if (!g.straight || g.len > p.Lmax) for (const c of g.cells) cells.add(c);
    else {
        if (g.closed) cc[g.len]!++;
    }
  }
  for (const g of list) if (g.straight && g.len <= p.Lmax && g.closed && cc[g.len]! > p.fleet[g.len - 1]!) for (const c of g.cells) cells.add(c);
  for (let i = 0; i < p.N; i++) {
    const g = p.giv[i]!;
    if (isPiece(g) && val[i] === 2 && !pieceOk(g, nbStates(p, val, i))) cells.add(i);
    if (isDigit(g) && val[i] === 2) {
      const grp = list[gid[i]!];
      const k = Number(g);
      if (grp && (grp.len > k || (grp.closed && grp.len !== k))) for (const c of grp.cells) cells.add(c);
    }
  }
  for (let L = 0; L < 2 * n; L++) {
    const c = L < n ? p.rows[L]! : p.cols[L - n]!;
    if (c < 0) continue;
    let b = 0;
    let u = 0;
    for (const x of p.lines[L]!) {
      if (val[x] === 2) b++;
      else if (val[x] === 0) u++;
    }
    if (b > c || b + u < c) lines.add(L);
  }
  return { cells, lines };
}

// ---------------------------------------------------------------- ヒント
export type Hint =
  | { kind: 'done' }
  | { kind: 'mistake'; cells: number[]; text: string }
  | { kind: 'move'; rule: number; name: string; text: string; cells: number[]; lines: number[]; boats: number[]; water: number[] };

/** val = 今の 盤（0 / 1 / 2）。sol = 正解（'#' / '.'）。 */
export function hintFor(p: Puz, val: Int8Array, sol: string, allow: number): Hint {
  const boatsOnly = Int8Array.from(val, (v) => (v === 2 ? 2 : 0));
  if (isSolved(p, boatsOnly)) return { kind: 'done' };
  const wrong: number[] = [];
  for (let i = 0; i < p.N; i++) if ((val[i] === 2 && sol[i] !== '#') || (val[i] === 1 && sol[i] === '#')) wrong.push(i);
  if (wrong.length) {
    const wb = wrong.filter((i) => val[i] === 2);
    return { kind: 'mistake', cells: wrong, text: wb.length ? 'ここの ふねは ちがうみたい（オレンジの ところ）。けすか、もどして みて' : 'ここの みずは ちがうみたい。ここは ふねだよ' };
  }
  const cur = val.slice();
  const f = findStep(p, cur, allow);
  if (f && f !== CONTRA) {
    const m = RULE_BY_ID[f.rule]!;
    const text = f.infs[0]!.text ?? m.text;
    const why = [...new Set(f.infs.flatMap((x) => x.why))];
    const lines = [...new Set(f.infs.flatMap((x) => x.lines ?? []))];
    return {
      kind: 'move',
      rule: f.rule,
      name: m.name,
      text,
      cells: why,
      lines,
      boats: f.infs.filter((x) => x.v === 2).map((x) => x.cell),
      water: f.infs.filter((x) => x.v === 1).map((x) => x.cell),
    };
  }
  // 手筋で 進めない とき（ふつうは 起きない）: 正解の ふねを 1 つ 教える
  for (let i = 0; i < p.N; i++) if (sol[i] === '#' && val[i] !== 2) return { kind: 'move', rule: -1, name: 'ここは ふね', text: 'ここは ふねの 一部', cells: [], lines: [], boats: [i], water: [] };
  return { kind: 'done' };
}

// ---------------------------------------------------------------- でたらめ成功率
/** 行ごとに「数字どおりの 数だけ」ふねを でたらめに おいた とき 正解に なる 確率の 常用対数の 符号を かえた もの（= log10 場合の数）。
 *  ヒントの マスは きまっているので のぞく。数字が かくれた 行は 2^(あいている マス)。 */
export function randomLog10(p: Puz): number {
  const n = p.n;
  let s = 0;
  for (let r = 0; r < n; r++) {
    let free = 0;
    let gb = 0;
    for (let c = 0; c < n; c++) {
      const g = p.giv[r * n + c]!;
      if (g === '.') free++;
      else if (isPiece(g)) gb++;
    }
    const c = p.rows[r]!;
    if (c < 0) {
      s += free * Math.log10(2);
      continue;
    }
    const need = c - gb;
    if (need < 0 || need > free) return Infinity;
    for (let k = 0; k < need; k++) s += Math.log10((free - k) / (k + 1));
  }
  return s;
}

// ---------------------------------------------------------------- 画面用の 小道具
/** 今の 盤の ふねの かたまりごとの 長さの 数（長さ → 数）。ふねの 一覧の 表示に つかう */
export function fleetCounts(p: Puz, val: ArrayLike<number>): number[] {
  const { list } = groupsOf(p, val);
  const cnt: number[] = new Array(p.Lmax + 1).fill(0);
  for (const g of list) {
    // しるしから わかる 最低の 長さ（はし = 2、まんなか = 3、数字 = その 数）
    let eff = g.len;
    for (const c of g.cells) {
      const ch = p.giv[c]!;
      if ('UDLR'.includes(ch) && ch !== '.') eff = Math.max(eff, 2);
      else if (ch === 'm') eff = Math.max(eff, 3);
      else if (isDigit(ch)) eff = Math.max(eff, Number(ch));
    }
    if (eff === 1 && !g.closed) continue; // まだ 長さが わからない
    if (eff <= p.Lmax) cnt[eff]!++;
  }
  return cnt;
}

/** 面の 説明（1 面目は ワールドの 説明、2〜5 面目は その 面で 使う いちばん あたらしい 手筋）。 */
export function tipFor(wi: number, li: number, use: number[]): string {
  if (li === 0) return WORLD_TEXT[wi]!.teach;
  const cand = use.filter((r) => r !== R.DIAG && r !== R.ROCK && r !== R.SHAPE);
  if (!cand.length) return '';
  cand.sort((a, b) => RULE_BY_ID[b]!.world - RULE_BY_ID[a]!.world || b - a);
  return `手筋「${RULE_BY_ID[cand[0]!]!.name}」`;
}
export const WORLD_NAMES = WORLD_TEXT.map((w) => w.name);
