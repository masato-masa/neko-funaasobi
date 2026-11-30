// 遊びかた・設定・開発者メニュー。素の DOM で、開くときに作って body に足し、閉じるときに外す。
import { demoSvg, pieceSvg } from './art.ts';
import { isOn, setOn } from './sfx.ts';
import type { Progress } from './storage.ts';

function openSheet(body: string, wire?: (root: HTMLElement, close: () => void) => void): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="sheet">${body}</div>`;
  document.body.appendChild(overlay);
  const close = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === overlay || t.closest('.sheet-close')) close();
  });
  wire?.(overlay, close);
}

export function openHelpSheet(kinds = 'wseb'): void {
  const cell = (svg: string, name: string, how: string): string => `<div class="lg-cell"><span class="lg-pic">${svg}</span><span class="lg-name">${name}</span><span class="lg-how">${how}</span></div>`;
  const items = [
    cell(pieceSvg('water'), 'みず', 'ふねなし'),
    cell(pieceSvg('single'), 'ひとつ', '1 マス'),
    cell(pieceSvg('end'), 'はし', 'のびる'),
  ];
  if (kinds.includes('m')) items.push(cell(pieceSvg('mid'), 'まんなか', '両どなり'));
  if (kinds.includes('x')) items.push(cell(pieceSvg('rock'), 'いわ', 'おけない'));
  if (kinds.includes('d')) items.push(cell(pieceSvg('label'), '数字', 'その 長さ'));
  openSheet(
    `<h2 class="sheet-title">遊びかた</h2>
     <ul class="help-list">
       <li>まわりの <b>数字</b> = その 行・列の ふねの マスの 数。</li>
       <li>ふねは <b>まっすぐ</b>。ななめも ふくめて、ほかの ふねに <b>ふれない</b>。</li>
       <li>「ふね」と「みず」を 切りかえて、マスを タップ。<b>なぞる</b>と まとめて 塗れる。</li>
     </ul>
     ${demoSvg()}
     <div class="lg-grid" style="grid-template-columns:repeat(${items.length > 4 ? 3 : items.length}, minmax(0, 1fr))">${items.join('')}</div>
     <button class="sheet-btn sheet-close" type="button">とじる</button>`,
  );
}

export function openSettingsSheet(): void {
  openSheet(
    `<h2 class="sheet-title">設定</h2>
     <div class="sheet-row static">
       <span>効果音</span>
       <button class="switch mute-toggle" type="button" role="switch" aria-checked="${isOn()}" aria-label="効果音の入切"></button>
     </div>
     <button class="sheet-btn sheet-close" type="button">とじる</button>`,
    (root) => {
      const t = root.querySelector<HTMLButtonElement>('.mute-toggle')!;
      t.addEventListener('click', () => {
        const next = !isOn();
        setOn(next);
        t.setAttribute('aria-checked', String(next));
      });
    },
  );
}

export function openDevSheet(store: Progress, refresh: () => void): void {
  openSheet(
    `<h2 class="sheet-title">テストツール</h2>
     <p class="dev-note">本番では使わない、動作確認用のボタンです。</p>
     <button class="sheet-row unlock-all" type="button">全ステージ開放</button>
     <button class="sheet-row danger clear-all" type="button">きろくを ぜんぶ けす</button>
     <p class="dev-status"></p>
     <button class="sheet-link sheet-close" type="button">とじる</button>`,
    (root) => {
      const status = root.querySelector<HTMLElement>('.dev-status')!;
      root.querySelector('.unlock-all')!.addEventListener('click', () => {
        store.unlockAll();
        status.textContent = '全ステージを開放しました。';
        refresh();
      });
      root.querySelector('.clear-all')!.addEventListener('click', () => {
        if (!window.confirm('きろくを ぜんぶ けしますか？')) return;
        store.clear();
        status.textContent = 'きろくを消しました。';
        refresh();
      });
    },
  );
}
