import { getLevel, nextLevelId, worldIndexOf, ALL_LEVELS } from '../../levels.ts';
import { WORLD_TEXT, errorsOf, fleetCounts, hintFor, isFixed, isSolved, levelAllow, puzOf, tipFor, uiVal, type Errs, type Hint } from '../../logic.ts';
import { NO_CONN, catFace, fleetIcon, hullCell, rockCell, waveCell, type Conn, type Kind } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { Stroke, type Env } from '../touch.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 64; // 1 マスの最大（px）
const MIN_T = 22;
const GUT = 0.72; // 数字の 余白（マス単位）
const SVGNS = 'http://www.w3.org/2000/svg';
const HINT = '#ff9d2e';
export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const n = level.n;
  const wi = worldIndexOf(level.id);
  const li = Number(level.id.split('-')[1]) - 1;
  const next = nextLevelId(level.id);
  const noMotion = reduced();
  const P = puzOf(level);
  const allow = levelAllow(wi, li);
  const kinds = WORLD_TEXT[wi]!.kinds;

  // ---- 状態 ----
  let st = uiVal(P);
  let undoStack: Uint8Array[] = [];
  let stash: { cur: Uint8Array; undo: Uint8Array[] } | null = null;
  let cleared = false;
  let disposed = false;
  let hintsUsed = 0;
  let curHint: Hint | null = null;
  let hintStage = 1; // 1 = どの あたりか だけ、2 = 答えの マスまで
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  let t = 36;
  let gl = 28;
  let gt = 28;
  let brush: 1 | 2 = 2;
  let errs: Errs = { cells: new Set(), lines: new Set() };
  const saved = deps.store.progress(level.id);
  if (saved && saved.s.length === P.N) {
    for (let i = 0; i < P.N; i++) if (!isFixed(P, i)) st[i] = Number(saved.s[i]);
    hintsUsed = saved.h;
  }
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar"><span class="stat fleet" aria-label="残りの船"></span></div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。マスをタップかなぞって船・水をぬる"></svg></div><p class="msg" aria-live="polite"></p></div>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <div class="mode" role="group" aria-label="ぬるもの">
          <button class="mode-btn" type="button" data-brush="1" aria-pressed="false">水</button>
          <button class="mode-btn" type="button" data-brush="2" aria-pressed="true">船</button>
        </div>
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">船が全部揃った！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-btn quiet again-btn" type="button">もう一度</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(sel2: string): T => root.querySelector<T>(sel2)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  const fleetEl = q('.fleet');
  if (!next) q('.next-btn').setAttribute('hidden', '');

  const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent?.appendChild(e);
    return e;
  };
  // レイヤー: 床 → みず → ふね → まちがい → ヒント → 数字
  const gBg = mk('g', { class: 'l-bg' }, board);
  const gWater = mk('g', { class: 'l-water', 'pointer-events': 'none' }, board);
  const gShip = mk('g', { class: 'l-ship', 'pointer-events': 'none' }, board);
  const gErr = mk('g', { class: 'l-err', 'pointer-events': 'none' }, board);
  const gHint = mk('g', { class: 'l-hint', 'pointer-events': 'none' }, board);
  const gClue = mk('g', { class: 'l-clue', 'pointer-events': 'none' }, board);
  const cx = (i: number): number => gl + ((i % n) + 0.5) * t;
  const cy = (i: number): number => gt + (Math.floor(i / n) + 0.5) * t;
  const ox = (i: number): number => gl + (i % n) * t;
  const oy = (i: number): number => gt + Math.floor(i / n) * t;
  const boatAt = (i: number): boolean => i >= 0 && st[i] === 2;

  // ---- 描く ----
  const drawFloor = (): void => {
    gBg.replaceChildren();
    mk('rect', { x: gl - 3, y: gt - 3, width: n * t + 6, height: n * t + 6, rx: 10, fill: '#a9d3e6' }, gBg);
    for (let i = 0; i < P.N; i++) mk('rect', { x: ox(i) + 1, y: oy(i) + 1, width: t - 2, height: t - 2, rx: Math.max(3, t * 0.14), fill: '#f0f9fd', 'data-role': 'cell', 'data-cell': i }, gBg);
  };
  const drawWater = (): void => {
    gWater.replaceChildren();
    for (let i = 0; i < P.N; i++) {
      const g = P.giv[i]!;
      if (g === 'x') {
        const e = mk('g', { transform: `translate(${ox(i)} ${oy(i)})`, 'data-role': 'rock', 'data-cell': i }, gWater);
        e.innerHTML = `<rect x="1" y="1" width="${t - 2}" height="${t - 2}" rx="${Math.max(3, t * 0.14)}" fill="#d9dde0" />${rockCell(t)}`;
      } else if (st[i] === 1) {
        const fixed = g === 'w';
        const e = mk('g', { transform: `translate(${ox(i)} ${oy(i)})`, 'data-role': fixed ? 'giv-water' : 'water', 'data-cell': i }, gWater);
        e.innerHTML = `<rect x="1" y="1" width="${t - 2}" height="${t - 2}" rx="${Math.max(3, t * 0.14)}" fill="${fixed ? '#a6d2e6' : '#c3e6f4'}" />${waveCell(t)}`;
      }
    }
  };
  const drawShips = (): void => {
    gShip.replaceChildren();
    for (let i = 0; i < P.N; i++) {
      if (!boatAt(i)) continue;
      const r = Math.floor(i / n);
      const c = i % n;
      const g = P.giv[i]!;
      const conn: Conn = { u: boatAt(r > 0 ? i - n : -1), d: boatAt(r < n - 1 ? i + n : -1), l: boatAt(c > 0 ? i - 1 : -1), r: boatAt(c < n - 1 ? i + 1 : -1) };
      if (g === 'U') conn.u = true;
      else if (g === 'D') conn.d = true;
      else if (g === 'L') conn.l = true;
      else if (g === 'R') conn.r = true;
      const kind: Kind = g === 's' ? 'single' : 'UDLR'.includes(g) && g !== '.' ? 'end' : g === 'm' ? 'mid' : g >= '2' && g <= '9' ? 'label' : 'plain';
      const variant = (r * 3 + c * 5 + (r ^ c)) % 4;
      const grp = mk('g', { transform: `translate(${ox(i)} ${oy(i)})`, class: 'pc', 'data-role': g === '.' ? 'boat' : 'giv-boat', 'data-cell': i }, gShip);
      grp.innerHTML = `<g class="pc-in">${hullCell(t, kind === 'mid' ? NO_CONN : conn, kind, variant, g !== '.', kind === 'label' ? Number(g) : 0)}</g>`;
    }
  };
  const drawClues = (): void => {
    gClue.replaceChildren();
    const fs = Math.max(11, t * 0.5);
    const lineCount = (L: number): number => P.lines[L]!.filter((c) => st[c] === 2).length;
    for (let L = 0; L < 2 * n; L++) {
      const c = L < n ? P.rows[L]! : P.cols[L - n]!;
      const k = L < n ? L : L - n;
      const x = L < n ? gl / 2 : gl + (k + 0.5) * t;
      const y = L < n ? gt + (k + 0.5) * t : gt / 2;
      const cur = lineCount(L);
      const cls = c < 0 ? 'clue hid' : errs.lines.has(L) || cur > c ? 'clue over' : cur === c ? 'clue done' : 'clue';
      const el = mk('text', { x, y: y + 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': fs, class: cls, 'data-role': L < n ? 'clue-r' : 'clue-c', 'data-i': k }, gClue);
      el.textContent = c < 0 ? '?' : String(c);
    }
  };
  const drawErrors = (): void => {
    gErr.replaceChildren();
    for (const i of errs.cells) mk('rect', { x: ox(i) + 1.5, y: oy(i) + 1.5, width: t - 3, height: t - 3, rx: Math.max(3, t * 0.14), fill: '#e5484d', 'fill-opacity': 0.14, stroke: '#d12f3a', 'stroke-width': 2.4, class: 'err-in', 'data-role': 'err', 'data-cell': i }, gErr);
  };
  const clearHint = (): void => {
    window.clearTimeout(hintTimer);
    curHint = null;
    gHint.replaceChildren();
  };
  const ring = (i: number, role: string, dash: boolean, fill: boolean): void => {
    mk('rect', { x: ox(i) + 1.5, y: oy(i) + 1.5, width: t - 3, height: t - 3, rx: Math.max(3, t * 0.14), fill: fill ? HINT : 'none', 'fill-opacity': fill ? 0.3 : 0, stroke: HINT, 'stroke-width': 2.8, 'stroke-dasharray': dash ? '6 4' : '0', class: 'hint-ring', 'data-role': role, 'data-cell': i }, gHint);
  };
  const drawHint = (): void => {
    gHint.replaceChildren();
    const h = curHint;
    if (!h || h.kind === 'done') return;
    if (h.kind === 'mistake') {
      for (const i of h.cells) ring(i, 'hint-mistake', false, true);
      return;
    }
    for (const i of h.cells) ring(i, 'hint-why', true, false);
    for (const L of h.lines) {
      const k = L < n ? L : L - n;
      const x = L < n ? gl / 2 : gl + (k + 0.5) * t;
      const y = L < n ? gt + (k + 0.5) * t : gt / 2;
      mk('circle', { cx: x, cy: y, r: Math.max(11, t * 0.5), fill: 'none', stroke: HINT, 'stroke-width': 2.6, 'stroke-dasharray': '5 4', class: 'hint-ring', 'data-role': 'hint-line', 'data-line': L }, gHint);
    }
    if (hintStage < 2) return;
    for (const i of h.boats) ring(i, 'hint-boat', false, true);
    for (const i of h.water) {
      ring(i, 'hint-water', false, false);
      const e = mk('g', { transform: `translate(${ox(i)} ${oy(i)})`, class: 'hint-ring', opacity: 0.9 }, gHint);
      e.innerHTML = waveCell(t).replace(/#6aa9cc/g, HINT);
    }
  };
  const drawFleet = (): void => {
    const cnt = fleetCounts(P, st);
    let html = '<span class="stat-label">残り</span>';
    for (let k = P.Lmax; k >= 1; k--) {
      const left = P.fleet[k - 1]! - cnt[k]!;
      if (!P.fleet[k - 1]) continue;
      html += `<span class="fl${left === 0 ? ' done' : left < 0 ? ' over' : ''}" data-len="${k}" data-left="${left}">${fleetIcon(k)}<b class="fl-n">×${Math.max(0, left)}</b></span>`;
    }
    fleetEl.innerHTML = html;
  };
  const layout = (): void => {
    const w = wrap.clientWidth - 2;
    const h = wrap.clientHeight - msgEl.offsetHeight - 6;
    t = Math.max(MIN_T, Math.min(MAX_T, Math.floor(Math.min(w, h) / (n + GUT))));
    gl = Math.round(t * GUT);
    gt = Math.round(t * GUT);
    const W = gl + n * t + 2;
    const H = gt + n * t + 2;
    stage.style.width = `${W}px`;
    stage.style.height = `${H}px`;
    board.setAttribute('width', String(W));
    board.setAttribute('height', String(H));
    board.setAttribute('viewBox', `0 0 ${W} ${H}`);
    board.dataset.t = String(t);
    board.dataset.n = String(n);
    board.dataset.gx = String(gl);
    board.dataset.gy = String(gt);
    drawFloor();
    redraw();
  };
  const redraw = (): void => {
    drawWater();
    drawShips();
    drawClues();
    drawErrors();
    drawHint();
    drawFleet();
  };

  // ---- 表示 ----
  const baseMsg = (): string => tipFor(wi, li, level.use);
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  const boatsOnly = (): Int8Array => Int8Array.from(st, (v) => (v === 2 ? 2 : 0));
  const refresh = (): void => {
    errs = errorsOf(P, st);
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    redraw();
  };
  const persist = (): void => {
    if (cleared) return;
    const base = uiVal(P);
    if (st.every((v, i) => v === base[i]) && hintsUsed === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { s: Array.from(st).join(''), h: hintsUsed });
  };

  // ---- クリア ----
  const win = (): void => {
    cleared = true;
    clearHint();
    window.clearTimeout(noteTimer);
    setMsg('');
    for (let i = 0; i < P.N; i++) if (st[i] === 0) st[i] = 1;
    const stn = deps.store.record(level.id, hintsUsed);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    let k = 0;
    for (const grp of Array.from(gShip.querySelectorAll<SVGGElement>('.pc-in'))) {
      grp.classList.add('win');
      grp.style.setProperty('--wd', `${(k++ % 8) * 60 + 300}ms`);
    }
    later(() => sfx.clear(), noMotion ? 0 : 400);
    if (!noMotion) {
      for (let i = 0; i < 14; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.top = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.4 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        stage.appendChild(sp);
      }
    }
    srEl.textContent = '船が全部揃ったよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(stn);
      q('.message-sub').textContent = hintsUsed ? `ヒント ${hintsUsed} 回` : 'ヒントなし';
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1400);
  };

  // ---- 書きこみ ----
  const snap = (): void => {
    undoStack.push(Uint8Array.from(st));
    if (undoStack.length > 300) undoStack.shift();
    stash = null;
  };
  const afterEdit = (v: number): void => {
    const eb = errs.cells.size + errs.lines.size;
    refresh();
    persist();
    if (isSolved(P, boatsOnly())) {
      win();
      return;
    }
    if (v === 2) sfx.boat(st.reduce((a, x) => a + (x === 2 ? 1 : 0), 0));
    else if (v === 1) sfx.water();
    else sfx.erase();
    const now = errs.cells.size + errs.lines.size;
    if (now) {
      if (now > eb || !msgEl.classList.contains('note')) {
        setMsg('ルールに合わないところがあるよ（赤いところ）', true);
        if (now > eb) sfx.wrong();
      }
    } else if (msgEl.classList.contains('note')) setMsg(baseMsg());
  };

  // ---- ポインタ ----（判定は ui/touch.ts。測定は scripts/touch-sim.ts）
  let stroke: Stroke | null = null;
  let downId = -1;
  let snapped = false;
  const env: Env = {
    t: 36,
    n,
    brush: 2,
    editable: (i) => !isFixed(P, i) && !cleared,
    get: (i) => st[i]!,
    set: (i, v) => {
      if (cleared) return;
      if (!snapped) {
        if (curHint) clearHint();
        snap();
        snapped = true;
      }
      st[i] = v;
      afterEdit(v);
    },
  };
  const local = (ev: PointerEvent): [number, number] => {
    const r = board.getBoundingClientRect();
    return [ev.clientX - r.left - gl, ev.clientY - r.top - gt];
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || stroke || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    ev.preventDefault();
    env.t = t;
    env.brush = brush;
    const [x, y] = local(ev);
    snapped = false;
    stroke = new Stroke(env, x, y);
    downId = ev.pointerId;
    try {
      board.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
  };
  const onMove = (ev: PointerEvent): void => {
    const d = stroke;
    if (!d || ev.pointerId !== downId || cleared) return;
    const evs = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [];
    for (const e2 of evs.length ? evs : [ev]) {
      const [x, y] = local(e2);
      d.move(x, y);
    }
  };
  const onUp = (ev: PointerEvent): void => {
    const d = stroke;
    if (!d || ev.pointerId !== downId) return;
    stroke = null;
    const [x, y] = local(ev);
    const i = cleared ? -1 : d.up(x, y);
    if (i < 0) return;
    if (curHint) clearHint();
    snap();
    st[i] = st[i] === brush ? 0 : brush;
    afterEdit(st[i]!);
  };
  const onCancel = (ev: PointerEvent): void => {
    if (stroke && ev.pointerId === downId) stroke = null;
  };

  const restore = (s2: Uint8Array): void => {
    st = Int8Array.from(s2);
    refresh();
    persist();
    if (errs.cells.size || errs.lines.size) setMsg('ルールに合わないところがあるよ（赤いところ）', true);
    else setMsg(baseMsg());
  };
  const undo = (): void => {
    if (cleared) return;
    clearHint();
    if (undoStack.length) restore(undoStack.pop()!);
    else if (stash) {
      const sh = stash;
      undoStack = sh.undo;
      stash = null;
      restore(sh.cur);
    } else return;
    sfx.back();
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    const base = uiVal(P);
    if (st.every((v, i) => v === base[i])) return;
    stash = { cur: Uint8Array.from(st), undo: undoStack };
    undoStack = [];
    sfx.back();
    restore(Uint8Array.from(base));
  };
  const armHint = (): void => {
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      clearHint();
      setMsg(baseMsg());
    }, 12000);
  };
  // 1 段目で 教える 範囲（行・列の 番号）。答えの マスは 言わない
  const rangeText = (h: Extract<Hint, { kind: 'move' }>): string => {
    const rows = new Set<number>();
    const cols = new Set<number>();
    for (const L of h.lines) (L < n ? rows : cols).add((L < n ? L : L - n) + 1);
    if (!rows.size && !cols.size) {
      for (const i of h.cells) {
        rows.add(Math.floor(i / n) + 1);
        cols.add((i % n) + 1);
      }
      if (rows.size > 2 && cols.size > 2) return 'オレンジの輪のあたり';
      if (rows.size <= cols.size) cols.clear();
      else rows.clear();
    }
    const parts = [...[...rows].sort((a, b) => a - b).map((r) => `${r} 行目`), ...[...cols].sort((a, b) => a - b).map((c) => `${c} 列目`)];
    return parts.join('と ');
  };
  // ヒントは 2 段。1 回目 = どの あたりを 見るか と 手筋の 名前、もう 1 回 おすと 答えの マス。2 段目は ヒントの 数に 数えない。
  const doHint = (): void => {
    if (cleared) return;
    if (curHint && curHint.kind === 'move' && hintStage === 1) {
      hintStage = 2;
      sfx.hint();
      setMsg(`${curHint.name} ― ${curHint.text}`, true);
      drawHint();
      armHint();
      return;
    }
    clearHint();
    const h = hintFor(P, st, level.sol, allow);
    if (h.kind === 'done') return;
    sfx.hint();
    hintsUsed++;
    curHint = h;
    hintStage = h.kind === 'move' && h.rule >= 0 && (h.cells.length || h.lines.length) ? 1 : 2;
    if (h.kind === 'move') setMsg(hintStage === 1 ? `手筋「${h.name}」― ${rangeText(h)}を見てみよう（オレンジの輪）。もう一度押すと答え` : `${h.name} ― ${h.text}`, true);
    else setMsg(h.text, true);
    drawHint();
    persist();
    armHint();
  };

  // もどすを おしつづけると 連続で もどる
  let holdTimer = 0;
  let holdRepeat = false;
  const stopHold = (): void => {
    window.clearTimeout(holdTimer);
    window.clearInterval(holdTimer);
  };
  const onHoldDown = (ev: PointerEvent): void => {
    if (!(ev.target as HTMLElement).closest('.undo-btn') || undoBtn.disabled) return;
    holdRepeat = false;
    stopHold();
    holdTimer = window.setTimeout(() => {
      holdRepeat = true;
      undo();
      holdTimer = window.setInterval(() => {
        if (undoBtn.disabled) stopHold();
        else undo();
      }, 110);
    }, 420);
  };

  const setBrush = (b: 1 | 2): void => {
    brush = b;
    env.brush = b;
    root.querySelectorAll<HTMLElement>('.mode-btn').forEach((e) => e.setAttribute('aria-pressed', String(Number(e.dataset.brush) === b)));
  };
  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    if (el.closest('.undo-btn') && holdRepeat) {
      holdRepeat = false;
      return;
    }
    const mb = el.closest<HTMLElement>('.mode-btn');
    if (mb) setBrush(Number(mb.dataset.brush) === 1 ? 1 : 2);
    else if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet(kinds);
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) doHint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.again-btn')) deps.go({ screen: 'play', levelId: level.id });
    else if (el.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (document.querySelector('.overlay:not([hidden]):not(.game-message)') || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === 'z') undo();
    else if (ev.key === 'x') setBrush(brush === 2 ? 1 : 2);
  };

  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onCancel);
  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onHoldDown);
  root.addEventListener('pointerup', stopHold);
  root.addEventListener('pointercancel', stopHold);
  document.addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  layout();
  errs = errorsOf(P, st);
  refresh();
  setMsg(baseMsg());
  void catFace;

  return () => {
    disposed = true;
    stopHold();
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    ro.disconnect();
    document.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointerdown', onHoldDown);
    root.removeEventListener('pointerup', stopHold);
    root.removeEventListener('pointercancel', stopHold);
  };
}
