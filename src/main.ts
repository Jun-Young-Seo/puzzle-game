import './style.css';
import { Sfx } from './audio/sfx';
import { Game } from './game';
import { PUZZLES } from './puzzles';
import { Stage } from './render/stage';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// iOS Safari: 핀치/더블탭으로 페이지 자체가 확대되는 것을 막는다
for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick'])
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

const stage = new Stage($('stage'));
const sfx = new Sfx();
let game: Game | null = null;
let current = -1;

const cleared = new Set<string>(JSON.parse(localStorage.getItem('gulsoe.cleared') ?? '[]'));
const saveCleared = () => localStorage.setItem('gulsoe.cleared', JSON.stringify([...cleared]));

// ───────── 안내 말풍선 ─────────
let coachTimer = 0;
function coach(text: string, ms = 4200): void {
  const el = $('coach');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(coachTimer);
  coachTimer = window.setTimeout(() => el.classList.remove('show'), ms);
}

const ICON_SOUND_ON =
  '<svg viewBox="0 0 24 24"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 010 7"/><path d="M18.5 5.5a9 9 0 010 13"/></svg>';
const ICON_SOUND_OFF =
  '<svg viewBox="0 0 24 24"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
const renderSound = () => ($('btn-sound').innerHTML = sfx.muted ? ICON_SOUND_OFF : ICON_SOUND_ON);

// ───────── 화면 전환 ─────────
function renderList(): void {
  const list = $('list');
  list.innerHTML = '';
  PUZZLES.forEach((p, i) => {
    const li = document.createElement('li');
    const done = cleared.has(p.id);
    li.innerHTML = `
      <button class="${done ? 'done' : ''}">
        <span class="num">${done ? '✓' : i + 1}</span>
        <span class="txt"><span class="t"></span><span class="d"></span></span>
        <svg class="go" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>
      </button>`;
    li.querySelector('.t')!.textContent = p.title;
    li.querySelector('.d')!.textContent = p.blurb;
    li.querySelector('button')!.addEventListener('click', () => play(i));
    list.appendChild(li);
  });
}

function showMenu(): void {
  game?.dispose();
  $('win').hidden = true;
  $('hud').hidden = true;
  $('menu').hidden = false;
  renderList();
  // 메뉴 배경: 아직 안 푼 첫 퍼즐을 천천히 돌려서 보여준다
  const next = PUZZLES.find((p) => !cleared.has(p.id)) ?? PUZZLES[1];
  frameMenu();
  game = new Game(next, stage, sfx, { coach: () => {}, moves: () => {}, solved: () => {} }, { showcase: true });
  current = -1;
}

function play(i: number): void {
  sfx.unlock(); // iOS: 첫 터치 안에서 오디오를 깨운다
  game?.dispose();
  current = i;
  const def = PUZZLES[i];
  $('menu').hidden = true;
  $('win').hidden = true;
  $('hud').hidden = false;
  $('pz-title').textContent = def.title;
  $('pz-goal').textContent = def.goalText;
  $('coach').classList.remove('show');
  // 가로 화면: 위쪽 제목과 오른쪽 도구 막대를 피해서 살짝 왼쪽 아래로
  const landscape = window.innerWidth > window.innerHeight && window.innerHeight < 540;
  stage.setFrame(landscape ? 0.46 : 0.5, landscape ? 0.56 : 0.5, 1);
  game = new Game(def, stage, sfx, {
    coach: (t) => coach(t),
    moves: (_n, canUndo) => (($('btn-undo') as HTMLButtonElement).disabled = !canUndo),
    solved: ({ moves, seconds }) => {
      cleared.add(def.id);
      saveCleared();
      const m = Math.floor(seconds / 60), s = seconds % 60;
      $('win-title').textContent = def.title;
      $('win-stats').textContent = `${moves}번 움직여서 · ${m ? `${m}분 ` : ''}${s}초`;
      ($('btn-next') as HTMLButtonElement).textContent = i + 1 < PUZZLES.length ? '다음 퍼즐' : '처음 화면으로';
      $('win').hidden = false;
    },
  });
  game.start();
}

/** 메뉴에선 퍼즐을 제목과 목록 사이 빈 공간에 둔다 */
function frameMenu(): void {
  const landscape = window.innerWidth > window.innerHeight && window.innerHeight < 540;
  if (landscape) stage.setFrame(0.3, 0.55, 1.15);
  else stage.setFrame(0.5, 0.4, 1.3);
}
window.addEventListener('resize', () => {
  if (current < 0) frameMenu();
});

$('btn-back').addEventListener('click', showMenu);
$('btn-list').addEventListener('click', showMenu);
$('btn-next').addEventListener('click', () => (current + 1 < PUZZLES.length ? play(current + 1) : showMenu()));
$('btn-undo').addEventListener('click', () => game?.undo());
$('btn-reset').addEventListener('click', () => game?.reset());
$('btn-hint').addEventListener('click', () => {
  if (game) coach(game.hint(), 5200);
});
$('btn-sound').addEventListener('click', () => {
  sfx.unlock();
  sfx.setMuted(!sfx.muted);
  renderSound();
});

renderSound();
showMenu();

// 자동 테스트·디버그용 핸들
(window as unknown as { __gulsoe: unknown }).__gulsoe = {
  get game() {
    return game;
  },
  play,
  showMenu,
  stage,
};
