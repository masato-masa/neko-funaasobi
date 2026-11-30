// 監査（npm test）。実装 A（src/logic.ts: 手筋の推論 + 深さ優先）と、まったく別の 実装 B
// （この ファイル: マスを 左上から 順に ふね / みずと きめて いく 全探索）が 一致することを 確かめる。
//   一致させるもの: 解の数（1）・解・でたらめ成功率（行ごとの ならべ方の 数）
// そのうえで 面の 並び・各 ワールドの 手筋の 必須性・ヒント完走（途中・まちがいの あと）・まちがい検出を 測る。
import { readFileSync } from 'node:fs';
import { R, RULE_BY_ID, WORLD_TEXT, errorsOf, hintFor, humanSolve, isSolved, levelAllow, puzOf, randomLog10, solveAll, uiVal, type LevelDef } from '../src/logic.ts';
import { mulberry32 } from '../src/rng.ts';
import { FLEETS, PLAN } from './plan.ts';
import { hardOf } from './hard.ts';

const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { name: string; levels: LevelDef[] }[];
const fails: string[] = [];
const ok = (cond: boolean, msg: string): void => {
  if (!cond) fails.push(msg);
};

// ====== 実装 B ======
/** 全部の 解（'#' / '.' の 文字列）。左上から 1 マスずつ きめ、その 場で 確かめられる 条件（ななめ・曲がり・長さ・行列の 数）で 枝を 切る。 */
function solveB(d: LevelDef, limit = 3): string[] {
  const n = d.n;
  const N = n * n;
  const Lmax = d.fleet.reduce((m, k, i) => (k > 0 ? i + 1 : m), 0);
  const T = d.fleet.reduce((s, k, i) => s + k * (i + 1), 0);
  const g = new Array<number>(N).fill(0);
  const rowC = new Array<number>(n).fill(0);
  const colC = new Array<number>(n).fill(0);
  let total = 0;
  const sols: string[] = [];
  const boat = (r: number, c: number): boolean => r >= 0 && c >= 0 && r < n && c < n && g[r * n + c] === 1;
  const finalOk = (): boolean => {
    if (total !== T) return false;
    const cnt: number[] = new Array(Lmax + 2).fill(0);
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        if (!boat(r, c)) continue;
        if (boat(r, c - 1) || boat(r - 1, c)) continue;
        let len = 1;
        if (boat(r, c + 1)) while (boat(r, c + len)) len++;
        else while (boat(r + len, c)) len++;
        if (len > Lmax) return false;
        cnt[len]!++;
      }
    for (let k = 1; k <= Lmax; k++) if (cnt[k] !== d.fleet[k - 1]) return false;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const ch = d.giv[r * n + c]!;
        const u = boat(r - 1, c);
        const dn = boat(r + 1, c);
        const l = boat(r, c - 1);
        const rt = boat(r, c + 1);
        if (ch === 's' && (u || dn || l || rt)) return false;
        if (ch === 'U' && !(u && !dn && !l && !rt)) return false;
        if (ch === 'D' && !(dn && !u && !l && !rt)) return false;
        if (ch === 'L' && !(l && !u && !dn && !rt)) return false;
        if (ch === 'R' && !(rt && !u && !dn && !l)) return false;
        if (ch === 'm' && !((l && rt && !u && !dn) || (u && dn && !l && !rt))) return false;
        if (ch >= '2' && ch <= '9') {
          let a = 1;
          for (let k = 1; boat(r, c - k); k++) a++;
          for (let k = 1; boat(r, c + k); k++) a++;
          let b = 1;
          for (let k = 1; boat(r - k, c); k++) b++;
          for (let k = 1; boat(r + k, c); k++) b++;
          if (Math.max(a, b) !== Number(ch)) return false;
        }
      }
    return true;
  };
  const rec = (i: number): void => {
    if (sols.length >= limit) return;
    if (i === N) {
      if (finalOk()) sols.push(g.map((v) => (v ? '#' : '.')).join(''));
      return;
    }
    const r = Math.floor(i / n);
    const c = i % n;
    const ch = d.giv[i]!;
    const mustWater = ch === 'w' || ch === 'x';
    const mustBoat = ch !== '.' && !mustWater;
    for (const v of [1, 0]) {
      if (v === 1 && mustWater) continue;
      if (v === 0 && mustBoat) continue;
      if (v === 1) {
        if (boat(r - 1, c - 1) || boat(r - 1, c + 1)) continue;
        if (boat(r, c - 1) && boat(r - 1, c)) continue;
        let h = 1;
        while (boat(r, c - h)) h++;
        let w = 1;
        while (boat(r - w, c)) w++;
        if (h > Lmax || w > Lmax) continue;
        if (total + 1 > T) continue;
        if (d.rows[r]! >= 0 && rowC[r]! + 1 > d.rows[r]!) continue;
        if (d.cols[c]! >= 0 && colC[c]! + 1 > d.cols[c]!) continue;
      }
      g[i] = v;
      rowC[r]! += v;
      colC[c]! += v;
      total += v;
      let good = true;
      if (d.rows[r]! >= 0 && rowC[r]! + (n - 1 - c) < d.rows[r]!) good = false;
      if (d.cols[c]! >= 0 && colC[c]! + (n - 1 - r) < d.cols[c]!) good = false;
      if (good && c === n - 1 && d.rows[r]! >= 0 && rowC[r] !== d.rows[r]) good = false;
      if (good && r === n - 1 && d.cols[c]! >= 0 && colC[c] !== d.cols[c]) good = false;
      if (good) rec(i + 1);
      g[i] = 0;
      rowC[r]! -= v;
      colC[c]! -= v;
      total -= v;
    }
  };
  rec(0);
  return sols;
}

/** B の でたらめ成功率: 行ごとの C(あいている マス, 必要な 数) を BigInt で 正確に かけて 常用対数 */
function oddsB(d: LevelDef): number {
  const n = d.n;
  let prod = 1n;
  for (let r = 0; r < n; r++) {
    let free = 0;
    let gb = 0;
    for (let c = 0; c < n; c++) {
      const ch = d.giv[r * n + c]!;
      if (ch === '.') free++;
      else if (ch !== 'w' && ch !== 'x') gb++;
    }
    if (d.rows[r]! < 0) {
      prod *= 1n << BigInt(free);
      continue;
    }
    const need = d.rows[r]! - gb;
    let num = 1n;
    for (let k = 0; k < need; k++) num = (num * BigInt(free - k)) / BigInt(k + 1);
    prod *= num;
  }
  const s = prod.toString();
  const lead = Number(s.slice(0, 15)) / 10 ** Math.min(14, s.length - 1);
  return s.length - 1 + Math.log10(lead);
}

// ====== 面の 検査 ======
const tbl: string[][] = [];
ok(worlds.length === 8, `ワールド数 ${worlds.length}`);
let total = 0;
const worldOdds: number[][] = [];
const hardRows: string[] = [];
let hintMax = 0;
let fallback = 0;
let mistakeRuns = 0;
let partialRuns = 0;
let falseAlarm = 0;
let falseTrials = 0;
let diagDetected = 0;
let diagTrials = 0;
let cntDetected = 0;
let cntTrials = 0;
let longText = 0;
const rnd = mulberry32(777);

worlds.forEach((w, wi) => {
  const pl = PLAN[wi]!;
  ok(w.levels.length === 5, `W${wi + 1} の 面数 ${w.levels.length}`);
  let prev: LevelDef | null = null;
  const odds: number[] = [];
  w.levels.forEach((l, li) => {
    total++;
    const id = `${wi + 1}-${li + 1}`;
    ok(l.id === id, `id ${l.id} != ${id}`);
    const n = l.n;
    const N = n * n;
    ok(n === pl.sizes[li], `${id} n=${n}`);
    ok(l.sol.length === N && l.giv.length === N && l.rows.length === n && l.cols.length === n, `${id} 長さ`);
    ok(JSON.stringify(l.fleet) === JSON.stringify(FLEETS[n]), `${id} 船団`);
    const p = puzOf(l);
    // 正解を 独立に 数えなおす
    const sb = (r: number, c: number): boolean => r >= 0 && c >= 0 && r < n && c < n && l.sol[r * n + c] === '#';
    for (let r = 0; r < n; r++) {
      let cnt = 0;
      for (let c = 0; c < n; c++) if (sb(r, c)) cnt++;
      ok(l.rows[r] === -1 || l.rows[r] === cnt, `${id} 行 ${r} の 数字`);
    }
    for (let c = 0; c < n; c++) {
      let cnt = 0;
      for (let r = 0; r < n; r++) if (sb(r, c)) cnt++;
      ok(l.cols[c] === -1 || l.cols[c] === cnt, `${id} 列 ${c} の 数字`);
    }
    const hidden = l.rows.filter((x) => x < 0).length + l.cols.filter((x) => x < 0).length;
    ok(pl.hide ? hidden <= pl.hide[li]! : hidden === 0, `${id} かくれた 数字の 数 ${hidden}`);
    // ヒントの マスが 正解と 合う・使える しるしだけ
    let rocks = 0;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const ch = l.giv[r * n + c]!;
        const isB = sb(r, c);
        const u = sb(r - 1, c);
        const dn = sb(r + 1, c);
        const lf = sb(r, c - 1);
        const rt = sb(r, c + 1);
        if (ch === '.') continue;
        const kind = ch === 'w' ? 'w' : ch === 'x' ? 'x' : ch === 's' ? 's' : 'UDLR'.includes(ch) ? 'e' : ch === 'm' ? 'm' : ch === 'b' ? 'b' : 'd';
        ok(pl.kinds.includes(kind), `${id} 使えない しるし ${ch}`);
        if (ch === 'w' || ch === 'x') ok(!isB, `${id} みずの ヒントが ふねの 上`);
        else ok(isB, `${id} ふねの ヒントが みずの 上`);
        if (ch === 'x') rocks++;
        if (ch === 's') ok(!u && !dn && !lf && !rt, `${id} s`);
        if (ch === 'U') ok(u && !dn && !lf && !rt, `${id} U`);
        if (ch === 'D') ok(dn && !u && !lf && !rt, `${id} D`);
        if (ch === 'L') ok(lf && !u && !dn && !rt, `${id} L`);
        if (ch === 'R') ok(rt && !u && !dn && !lf, `${id} R`);
        if (ch === 'm') ok((lf && rt && !u && !dn) || (u && dn && !lf && !rt), `${id} m`);
        if (ch >= '2' && ch <= '9') {
          let a = 1;
          for (let k = 1; sb(r, c - k); k++) a++;
          for (let k = 1; sb(r, c + k); k++) a++;
          let b = 1;
          for (let k = 1; sb(r - k, c); k++) b++;
          for (let k = 1; sb(r + k, c); k++) b++;
          ok(Math.max(a, b) === Number(ch), `${id} 長さの 数字`);
        }
      }
    ok(rocks === (pl.rocks?.[li] ?? 0), `${id} いわの 数 ${rocks}`);
    // A / B の 解
    const a = solveAll(p, 2);
    const b = solveB(l);
    ok(a.length === 1, `${id} A の 解の数 ${a.length}`);
    ok(b.length === 1, `${id} B の 解の数 ${b.length}`);
    ok(a[0] === l.sol && b[0] === l.sol, `${id} 解が 一致しない`);
    // でたらめ成功率
    const oa = randomLog10(p);
    const ob = oddsB(l);
    ok(Math.abs(oa - ob) < 1e-6, `${id} でたらめ成功率 A=${oa} B=${ob}`);
    odds.push(oa);
    // 手筋: そのワールドで 使える 手筋だけで 解ける・必須性
    const allow = levelAllow(wi, li);
    const hs = humanSolve(p, allow);
    ok(hs.solved, `${id} 手筋だけで 解けない`);
    ok(JSON.stringify(Object.keys(hs.used).map(Number).sort((x, y) => x - y)) === JSON.stringify(l.use), `${id} use が 保存と ちがう`);
    const need = pl.need[li];
    if (need !== undefined) {
      ok((hs.used[need] ?? 0) >= 1, `${id} で ${RULE_BY_ID[need]!.name} を 使わない`);
      ok(!humanSolve(p, allow, new Set([need])).solved, `${id} は ${RULE_BY_ID[need]!.name} なしでも 解ける`);
    }
    // 世界の 外の 手筋は つかわない
    for (const r of l.use) ok(((allow >> r) & 1) === 1, `${id} まだ 出ない 手筋 ${RULE_BY_ID[r]!.name} を 使う`);
    if (li > 0) ok(l.use.includes(R.TRY) === (wi === 7 && li >= 3) || wi !== 7 || li < 3, `${id} ためしてみる`);
    // ワールド内の 単調（盤 → ヒントの 量）
    const gc = (d: LevelDef): number => [...d.giv].filter((c) => c !== '.' && c !== 'x').length + d.rows.filter((x) => x < 0).length + d.cols.filter((x) => x < 0).length;
    if (prev) {
      ok(l.n >= prev.n, `${id} ワールド内で 盤が 小さくなった`);
      if (l.n === prev.n) ok(gc(l) <= gc(prev), `${id} 同じ 盤で ヒントが ふえた（${gc(prev)} → ${gc(l)}）`);
    }
    prev = l;
    // ヒント: 最初から 手筋だけで 最後まで
    {
      const val = uiVal(p);
      let hints = 0;
      for (; hints < 300 && !isSolved(p, val); hints++) {
        const h = hintFor(p, val, l.sol, allow);
        if (h.kind !== 'move') {
          fails.push(`${id} ヒント ${h.kind}`);
          break;
        }
        if (h.rule < 0) fallback++;
        if (h.text.length + h.name.length > 90) longText++;
        ok(h.boats.every((c) => l.sol[c] === '#' && val[c] !== 2) && h.water.every((c) => l.sol[c] === '.' && val[c] !== 1), `${id} ヒントが 正解と ちがう`);
        for (const c of h.boats) val[c] = 2;
        for (const c of h.water) val[c] = 1;
      }
      ok(isSolved(p, val), `${id} ヒントで 完走できない`);
      hintMax = Math.max(hintMax, hints);
    }
    // ヒント: 途中の 正しい 状態 / まちがいの あと から
    for (let r = 0; r < 8; r++) {
      const val = uiVal(p);
      const partial = r % 2 === 0;
      for (let i = 0; i < N; i++) if (val[i] === 0 && rnd() < 0.3) val[i] = l.sol[i] === '#' ? 2 : 1;
      if (!partial) {
        for (let m = 0; m < 1 + Math.floor(rnd() * 3); m++) {
          const c = Math.floor(rnd() * N);
          if (l.giv[c] !== '.') continue;
          val[c] = l.sol[c] === '#' ? 1 : 2;
        }
        mistakeRuns++;
      } else partialRuns++;
      let guard = 0;
      for (; guard < 300 && !isSolved(p, val); guard++) {
        const h = hintFor(p, val, l.sol, allow);
        if (h.kind === 'done') break;
        if (h.kind === 'mistake') {
          ok(!partial, `${id} 正しい 途中なのに まちがい と 言った`);
          for (const c of h.cells) val[c] = 0;
          continue;
        }
        if (h.rule < 0) fallback++;
        for (const c of h.boats) val[c] = 2;
        for (const c of h.water) val[c] = 1;
      }
      ok(isSolved(p, val), `${id} 途中 / まちがいの あとから 完走できない`);
    }
    // まちがい検出: 正解に 向かう 途中の 状態では 赤が 出ない
    for (let r = 0; r < 25; r++) {
      const val = uiVal(p);
      for (let i = 0; i < N; i++) if (val[i] === 0 && rnd() < 0.6) val[i] = l.sol[i] === '#' ? 2 : rnd() < 0.5 ? 1 : 0;
      falseTrials++;
      const e = errorsOf(p, val);
      if (e.cells.size || e.lines.size) falseAlarm++;
    }
    // ななめに ふれる ふねは 赤に なる
    for (let r = 0; r < 6; r++) {
      const val = new Int8Array(N);
      const rr = Math.floor(rnd() * (n - 1));
      const cc = Math.floor(rnd() * (n - 1));
      const a1 = rr * n + cc;
      const a2 = (rr + 1) * n + cc + 1;
      val[a1] = 2;
      val[a2] = 2;
      diagTrials++;
      const e = errorsOf(p, val);
      if (e.cells.has(a1) && e.cells.has(a2)) diagDetected++;
    }
    // 数字より 多い 行は その 数字が 赤に なる
    for (let r = 0; r < 4; r++) {
      const row = Math.floor(rnd() * n);
      const cl = l.rows[row]!;
      if (cl < 0 || cl + 1 > n) continue;
      const val = new Int8Array(N);
      for (let c = 0; c < cl + 1; c++) val[row * n + c] = 2;
      cntTrials++;
      if (errorsOf(p, val).lines.has(row)) cntDetected++;
    }
  });
  for (let k = 1; k < odds.length; k++) ok(odds[k]! >= odds[k - 1]! - 0.5, `W${wi + 1}-${k + 1} でたらめ成功率が 前の 面より 下がった（${odds[k - 1]!.toFixed(2)} → ${odds[k]!.toFixed(2)}）`);
  worldOdds.push(odds);
  // 難しさの 山: どの 面も そのワールドの 最終面の 1.25 倍を こえない
  const hs = w.levels.map((l) => hardOf(l));
  hs.forEach((h, k) => {
    const l = w.levels[k]!;
    const pl2 = w.levels[k - 1];
    if (pl2 && pl2.n === l.n) ok(h >= hs[k - 1]! * 0.5, `${l.id} 難しさが 前の 面より 大きく 下がった（${hs[k - 1]!.toFixed(1)} → ${h.toFixed(1)}）`);
    ok(h <= hs[hs.length - 1]! * 1.25, `${l.id} 難しさが 最終面を こえる 山（${h.toFixed(1)} > 最終面 ${hs[hs.length - 1]!.toFixed(1)} × 1.25）`);
  });
  hardRows.push(`W${wi + 1}: ${hs.map((h) => h.toFixed(1)).join(' ')}`);
  tbl.push([`W${wi + 1} ${WORLD_TEXT[wi]!.name}`, w.levels.map((l) => l.n).join(','), w.levels.map((l) => [...l.giv].filter((c) => c !== '.').length).join(','), w.levels.map((l) => l.use.length).join(',')]);
});

// でたらめ成功率: ワールド順に 下がる（5 面の 平均 = 常用対数の 平均 が 上がる）
const meanLog = worldOdds.map((o) => o.reduce((x, y) => x + y, 0) / o.length);
for (let i = 1; i < meanLog.length; i++) ok(meanLog[i]! > meanLog[i - 1]!, `でたらめ成功率が W${i} → W${i + 1} で 下がらない（${meanLog[i - 1]!.toFixed(2)} → ${meanLog[i]!.toFixed(2)}）`);
ok(falseAlarm === 0, `正しい 途中の 状態で 赤が 出た ${falseAlarm} 回`);
ok(diagDetected === diagTrials, `ななめを 赤に できない ${diagTrials - diagDetected}`);
ok(cntDetected === cntTrials, `数字の 超過を 赤に できない ${cntTrials - cntDetected}`);
ok(fallback === 0, `手筋で 進めず 正解から 教えた ヒント ${fallback} 回`);
ok(longText === 0, `ヒントの 文が 長すぎる ${longText} 回`);
ok(total === 40, `面の 数 ${total}`);

console.log('ワールド | 盤 | しるし数 | 使った 手筋の 数');
for (const r of tbl) console.log(r.join(' | '));
console.log('難しさ（重みつきの 手筋の 回数）:');
for (const r of hardRows) console.log('  ' + r);
console.log('でたらめ成功率（1 / 10^x の x, 5 面の 平均）:', meanLog.map((x) => x.toFixed(2)).join(' → '));
console.log(`ヒント完走 最大 ${hintMax} 回 / 途中 ${partialRuns} 回・まちがいの あと ${mistakeRuns} 回 / 手筋で 進めず ${fallback} / 偽の 赤 ${falseAlarm}/${falseTrials} / ななめ検出 ${diagDetected}/${diagTrials} / 数字超過 検出 ${cntDetected}/${cntTrials}`);
if (fails.length) {
  console.log(`\n失敗 ${fails.length} 件`);
  for (const f of fails.slice(0, 40)) console.log(' ×', f);
  process.exit(1);
}
console.log('\nすべて OK');
