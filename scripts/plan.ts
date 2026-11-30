import { R } from '../src/logic.ts';

// 面の 設計図（build-levels と audit が 共有）。 1 ワールド = 5 面。
export interface Plan {
  sizes: number[]; // 盤の 大きさ（面ごと）
  kinds: string; // 使える ヒントの しるし（w みず s ひとつ e はし m まんなか b ふね x いわ d 長さ数字）
  need: Record<number, number>; // 面（0 始まり）→ その 面で なければ 解けない 手筋
  dens: number[]; // ヒントの マスの 数の めやす（盤の マス数に対する 割合）。これ以下まで 抜く（抜けない ときは そこで 止まる）
  rocks?: number[]; // いわの 数
  hide?: number[]; // かくれる 数字の 数（行・列の 合計の 上限）
}
/** 盤の 大きさ → ふねの 長さごとの 数（fleet[k-1] = 長さ k） */
export const FLEETS: Record<number, number[]> = {
  5: [2, 1, 1],
  6: [3, 2, 1],
  7: [3, 2, 1, 1],
  8: [3, 2, 2, 1],
};
export const PLAN: Plan[] = [
  { sizes: [5, 5, 6, 6, 6], kinds: 'wseb', need: { 0: R.DONE }, dens: [0.4, 0.34, 0.34, 0.3, 0.26] },
  { sizes: [6, 6, 6, 7, 7], kinds: 'wsebm', need: { 0: R.MAXLEN }, dens: [0.3, 0.26, 0.22, 0.24, 0.2] },
  { sizes: [7, 7, 7, 7, 7], kinds: 'wsebm', need: { 0: R.TOOLONG }, dens: [0.24, 0.22, 0.2, 0.18, 0.16] },
  { sizes: [7, 7, 7, 8, 8], kinds: 'wsebm', need: { 0: R.FLEET }, dens: [0.22, 0.2, 0.18, 0.17, 0.15] },
  { sizes: [7, 8, 8, 8, 8], kinds: 'wsebm', need: { 0: R.LINE }, dens: [0.2, 0.18, 0.16, 0.15, 0.14] },
  { sizes: [8, 8, 8, 8, 8], kinds: 'wsebmx', need: { 0: R.ROCK }, dens: [0.16, 0.14, 0.12, 0.1, 0.09], rocks: [3, 3, 3, 3, 3] },
  { sizes: [8, 8, 8, 8, 8], kinds: 'wsebmxd', need: { 0: R.LEN }, dens: [0.14, 0.12, 0.1, 0.09, 0.08], rocks: [3, 3, 4, 4, 4] },
  { sizes: [8, 8, 8, 8, 8], kinds: 'wsebmxd', need: { 0: R.TOTAL, 3: R.TRY, 4: R.TRY }, dens: [0.16, 0.15, 0.14, 0.12, 0.1], rocks: [2, 2, 2, 2, 2], hide: [2, 2, 3, 3, 4] },
];
