// 絵はすべてコード製の SVG（画像ファイルは持たない）。
// ふね = 木の 船体に 猫が のっている。つながった マスは 船体が つながって 1 隻に 見える。

export const INK = '#3b2a3c';
const CAT_COLORS = ['#f0a35a', '#cfc8d8', '#fff6e6', '#5b4a5e'];
const wrap = (w: number, h: number, body: string, cls = ''): string => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" class="${cls}">${body}</svg>`;

export interface Conn {
  u: boolean;
  d: boolean;
  l: boolean;
  r: boolean;
}
export const NO_CONN: Conn = { u: false, d: false, l: false, r: false };

/** 角丸の 四角（四隅の 半径が 別々） */
function rr(x0: number, y0: number, x1: number, y1: number, tl: number, tr: number, br: number, bl: number): string {
  return `M${x0 + tl} ${y0} H${x1 - tr} ${tr ? `A${tr} ${tr} 0 0 1 ${x1} ${y0 + tr}` : ''} V${y1 - br} ${br ? `A${br} ${br} 0 0 1 ${x1 - br} ${y1}` : ''} H${x0 + bl} ${bl ? `A${bl} ${bl} 0 0 1 ${x0} ${y1 - bl}` : ''} V${y0 + tl} ${tl ? `A${tl} ${tl} 0 0 1 ${x0 + tl} ${y0}` : ''} Z`;
}

/** 猫の 顔（中心 cx,cy・半径 s） */
export function catFace(cx: number, cy: number, s: number, variant: number): string {
  const col = CAT_COLORS[variant % CAT_COLORS.length]!;
  const dark = variant % CAT_COLORS.length === 3;
  const eye = dark ? '#fff6d8' : INK;
  const stroke = dark ? '#2a1c2c' : '#6d5a78';
  return (
    `<path d="M${cx - s * 0.95} ${cy - s * 0.15} L${cx - s * 0.8} ${cy - s * 1.15} L${cx - s * 0.1} ${cy - s * 0.7} Z M${cx + s * 0.95} ${cy - s * 0.15} L${cx + s * 0.8} ${cy - s * 1.15} L${cx + s * 0.1} ${cy - s * 0.7} Z" fill="${col}" stroke="${stroke}" stroke-width="${Math.max(0.8, s * 0.13)}" stroke-linejoin="round" />` +
    `<circle cx="${cx}" cy="${cy}" r="${s}" fill="${col}" stroke="${stroke}" stroke-width="${Math.max(0.8, s * 0.14)}" />` +
    `<circle cx="${cx - s * 0.38}" cy="${cy - s * 0.08}" r="${s * 0.14}" fill="${eye}" /><circle cx="${cx + s * 0.38}" cy="${cy - s * 0.08}" r="${s * 0.14}" fill="${eye}" />` +
    `<path d="M${cx - s * 0.14} ${cy + s * 0.2} h${s * 0.28} l${-s * 0.14} ${s * 0.18} z" fill="#f08aa0" />`
  );
}

export type Kind = 'plain' | 'single' | 'end' | 'mid' | 'label';
/** ふねの 1 マス（0,0 〜 t,t）。conn = つながって いる 向き。fixed = ヒントの マス（濃い ふち） */
export function hullCell(t: number, conn: Conn, kind: Kind, variant: number, fixed: boolean, label = 0, cat = true): string {
  const m = t * 0.1;
  const x0 = conn.l ? 0 : m;
  const x1 = conn.r ? t : t - m;
  const y0 = conn.u ? 0 : m;
  const y1 = conn.d ? t : t - m;
  const R = t * 0.36;
  let tl = !conn.u && !conn.l ? R : 0;
  let tr = !conn.u && !conn.r ? R : 0;
  let br = !conn.d && !conn.r ? R : 0;
  let bl = !conn.d && !conn.l ? R : 0;
  if (kind === 'mid') tl = tr = br = bl = t * 0.08;
  const fill = fixed ? '#c98c55' : '#dfa86c';
  const edge = fixed ? '#5b3b24' : '#a56f3e';
  let o = `<path d="${rr(x0, y0, x1, y1, tl, tr, br, bl)}" fill="${fill}" stroke="${edge}" stroke-width="${Math.max(1.2, t * (fixed ? 0.075 : 0.06))}" stroke-linejoin="round" />`;
  // 船体の 板
  o += `<path d="M${x0 + t * 0.14} ${t * 0.5} H${x1 - t * 0.14}" stroke="${edge}" stroke-opacity="0.25" stroke-width="${Math.max(1, t * 0.05)}" stroke-linecap="round" />`;
  if (cat) o += catFace(t / 2, t * 0.46, t * 0.25, variant);
  if (kind === 'label') {
    o += `<circle cx="${t * 0.8}" cy="${t * 0.22}" r="${t * 0.19}" fill="#fff" stroke="${edge}" stroke-width="${Math.max(1, t * 0.05)}" />`;
    o += `<text x="${t * 0.8}" y="${t * 0.22 + t * 0.001}" text-anchor="middle" dominant-baseline="central" font-size="${t * 0.27}" font-weight="800" fill="${INK}">${label}</text>`;
  }
  return o;
}

export const waveCell = (t: number): string => {
  const a = t * 0.2;
  const y = t * 0.52;
  return `<path d="M${a} ${y} q${t * 0.15} ${-t * 0.16} ${t * 0.3} 0 t${t * 0.3} 0" fill="none" stroke="#6aa9cc" stroke-width="${Math.max(1.4, t * 0.08)}" stroke-linecap="round" />`;
};
export const rockCell = (t: number): string =>
  `<path d="M${t * 0.14} ${t * 0.8} Q${t * 0.08} ${t * 0.52} ${t * 0.26} ${t * 0.36} Q${t * 0.42} ${t * 0.2} ${t * 0.62} ${t * 0.26} Q${t * 0.9} ${t * 0.32} ${t * 0.88} ${t * 0.58} Q${t * 0.92} ${t * 0.8} ${t * 0.74} ${t * 0.84} Z" fill="#9b948f" stroke="#6b6560" stroke-width="${Math.max(1.2, t * 0.06)}" stroke-linejoin="round" />` +
  `<path d="M${t * 0.3} ${t * 0.46} Q${t * 0.4} ${t * 0.38} ${t * 0.54} ${t * 0.4}" fill="none" stroke="#c9c3be" stroke-width="${Math.max(1, t * 0.05)}" stroke-linecap="round" />`;

/** ヘルプ・凡例用の 絵（100×100 の 1 マス） */
export function pieceSvg(kind: string, cls = 'lg-svg'): string {
  const T = 100;
  let body = '';
  const bg = `<rect x="2" y="2" width="96" height="96" rx="16" fill="#eaf6fb" stroke="#bcd9e6" stroke-width="3" />`;
  if (kind === 'water') body = bg + waveCell(T);
  else if (kind === 'ship') body = bg + hullCell(T, NO_CONN, 'plain', 0, false);
  else if (kind === 'single') body = bg + hullCell(T, NO_CONN, 'single', 1, true);
  else if (kind === 'end') body = bg + hullCell(T, { ...NO_CONN, r: true }, 'end', 2, true);
  else if (kind === 'mid') body = bg + hullCell(T, NO_CONN, 'mid', 3, true);
  else if (kind === 'rock') body = bg + rockCell(T);
  else if (kind === 'label') body = bg + hullCell(T, { ...NO_CONN, l: true }, 'label', 0, true, 3);
  return wrap(100, 100, body, cls);
}

/** ふねの 一覧用の 小さな 絵（長さ k の 横ならび） */
export function fleetIcon(k: number, s = 13): string {
  let o = '';
  for (let i = 0; i < k; i++) o += `<g transform="translate(${i * s} 0)">${hullCell(s, { u: false, d: false, l: i > 0, r: i < k - 1 }, 'plain', i, false, 0, false)}</g>`;
  const w = k * s;
  return `<svg class="fl-svg" viewBox="0 0 ${w} ${s}" width="${w}" height="${s}" aria-hidden="true">${o}</svg>`;
}

/** あそびかた用: 4×4 の 小さな 例 */
export function demoSvg(): string {
  const s = 26;
  const o0 = 10;
  const cells: [number, number, Conn, Kind][] = [
    [0, 0, { ...NO_CONN, r: true }, 'plain'],
    [0, 1, { ...NO_CONN, l: true, r: true }, 'plain'],
    [0, 2, { ...NO_CONN, l: true }, 'plain'],
    [2, 0, NO_CONN, 'single'],
    [2, 3, { ...NO_CONN, d: true }, 'plain'],
    [3, 3, { ...NO_CONN, u: true }, 'plain'],
  ];
  let o = `<rect x="2" y="2" width="116" height="116" rx="12" fill="#eaf6fb" stroke="#bcd9e6" stroke-width="2" />`;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o += `<rect x="${o0 + c * s + 1}" y="${o0 + r * s + 1}" width="${s - 2}" height="${s - 2}" rx="5" fill="#f4fbfe" />`;
  cells.forEach(([r, c, cn, k], i) => {
    o += `<g transform="translate(${o0 + c * s} ${o0 + r * s})">${hullCell(s, cn, k, i, false)}</g>`;
  });
  return `<svg viewBox="0 0 120 120" class="demo" aria-hidden="true">${o}</svg>`;
}

/** アプリアイコン: 海と 猫の ふね */
export function iconSvg(): string {
  let o = `<rect width="100" height="100" fill="#f6f5ef" />`;
  o += `<rect x="8" y="8" width="84" height="84" rx="18" fill="#cfe9f4" stroke="#9fcbe0" stroke-width="4" />`;
  o += `<path d="M14 70 q9 -8 18 0 t18 0 t18 0 t18 0" fill="none" stroke="#6aa9cc" stroke-width="4" stroke-linecap="round" />`;
  o += `<path d="M14 82 q9 -8 18 0 t18 0 t18 0 t18 0" fill="none" stroke="#8cc0dc" stroke-width="4" stroke-linecap="round" />`;
  o += `<g transform="translate(16 33)">${hullCell(34, { ...NO_CONN, r: true }, 'plain', 0, false)}</g>`;
  o += `<g transform="translate(50 33)">${hullCell(34, { ...NO_CONN, l: true }, 'plain', 1, false)}</g>`;
  return o;
}

/** ホームの 絵: 海に うかぶ 猫の ふね。ゆらゆら（CSS） */
export function heroHtml(): string {
  let o = `<rect x="6" y="6" width="288" height="288" rx="26" fill="#cfe9f4" stroke="#9fcbe0" stroke-width="6" />`;
  for (const y of [90, 160, 230]) o += `<path d="M24 ${y} q18 -14 36 0 t36 0 t36 0 t36 0 t36 0 t36 0 t36 0 t36 0" fill="none" stroke="#a6d2e6" stroke-width="6" stroke-linecap="round" />`;
  const boat = (x: number, y: number, k: number, s: number, delay: number, v0: number): void => {
    let b = '';
    for (let i = 0; i < k; i++) b += `<g transform="translate(${i * s} 0)">${hullCell(s, { u: false, d: false, l: i > 0, r: i < k - 1 }, 'plain', v0 + i, false)}</g>`;
    o += `<g class="hero-tw" style="animation-delay:${delay}s"><g transform="translate(${x} ${y})">${b}</g></g>`;
  };
  boat(40, 56, 3, 52, 0, 0);
  boat(150, 126, 2, 52, 0.5, 1);
  boat(48, 196, 1, 52, 1, 2);
  boat(170, 232, 1, 40, 1.5, 3);
  return `<div class="hero" role="img" aria-label="海に うかぶ 猫の ふねの 絵"><svg class="hero-svg" viewBox="0 0 300 300">${o}</svg></div>`;
}
