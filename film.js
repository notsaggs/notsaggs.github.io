// The promo videos. A click on a project's screen brings that screen closer and its
// video plays right there. At the end, or on a scroll, the screen goes back to its place.
import { stage, clamp, ease, isSmall, reduced } from './content.js';
import { sound } from './sound.js';

const t = (en, es) => `<span lang="en">${en}</span><span lang="es">${es}</span>`;
const root = document.documentElement, HOVER = matchMedia('(hover: hover)').matches;
document.head.insertAdjacentHTML('beforeend', `<style>
  #play { position: absolute; left: 0; top: 0; z-index: 3; }
  #play[hidden] { display: none; }
  #play:focus-visible, .still:focus-visible { outline: none; }
  .cue { position: absolute; left: var(--x, 0); top: var(--y, 100%); translate: 14px calc(-100% - 14px); display: inline-flex; align-items: center; gap: 9px; padding: 7px 13px; background: #000; color: #fff; font-size: .9375rem; line-height: 1.3; white-space: nowrap; transition: background .2s, color .2s; }
  .cue::before { content: ""; width: 9px; height: 11px; background: currentColor; clip-path: polygon(0 0, 100% 50%, 0 100%); }
  @media (hover: hover) { #play:hover .cue, .still:hover .cue { background: #fff; color: #000; } }
  #play:focus-visible .cue, .still:focus-visible .cue { outline: 2px solid #fff; outline-offset: 3px; }
  .still { position: relative; flex: 1 0 100%; max-width: 760px; } .still img, video.still { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; }
  @media (max-width: 860px) { .cue { translate: 9px calc(-100% - 9px); padding: 5px 10px; font-size: .8125rem; } }

  #film { position: absolute; z-index: 4; left: 0; top: 0; display: block; background: #000; opacity: 0; pointer-events: none; transition: opacity .12s; cursor: pointer; }
  #film.up { opacity: 1; pointer-events: auto; transition-duration: .35s; }
  #deck { position: absolute; z-index: 4; left: 0; top: 0; opacity: 0; visibility: hidden; transition: opacity .2s, visibility 0s .2s; font-size: .9375rem; }
  #deck.up { opacity: 1; visibility: visible; transition: opacity .4s; }
  #deck input { appearance: none; display: block; width: 100%; height: 24px; margin: 0; background: linear-gradient(90deg, #fff var(--at, 0%), #444 0) center / 100% 2px no-repeat; cursor: pointer; }
  #deck input::-webkit-slider-thumb { appearance: none; width: 3px; height: 14px; background: #fff; border: 0; border-radius: 0; } #deck input::-moz-range-thumb { width: 3px; height: 14px; background: #fff; border: 0; border-radius: 0; }
  #deck.loading input { animation: wait .7s ease-in-out infinite alternate; }
  #deck div { display: flex; align-items: center; gap: 22px; } #deck time { white-space: nowrap; color: #b5b5b5; font-variant-numeric: tabular-nums; margin-right: auto; }
  #deck button { flex: none; white-space: nowrap; min-height: 44px; min-width: 44px; color: #b5b5b5; text-align: left; transition: color .2s; } #deck button:hover { color: #fff; } #deck button + button { min-width: 0; }
  @media (max-width: 860px) { #deck { padding-inline: var(--pad); } #deck div { gap: 18px; } }

  /* the page steps aside; the sound and language buttons stay */
  html.watching { overflow: hidden; }
  .top a, #rail { transition: opacity .3s, visibility 0s, color .2s; }
  .watching .top a, .watching #rail { opacity: 0; visibility: hidden; transition: opacity .3s, visibility 0s .3s; }
  .watching .panel.on > * { clip-path: inset(0 0 100% 0); translate: 0 26px; transition: clip-path .3s ease-in, translate .3s ease-in; }
</style>`);

const video = Object.assign(document.createElement('video'), { id: 'film', playsInline: true, preload: 'none' });
video.setAttribute('playsinline', '');
const deck = document.createElement('div');
deck.id = 'deck'; deck.setAttribute('role', 'group');
deck.innerHTML = `<input type="range" min="0" max="1000" value="0" aria-label="Time"><div><button type="button"></button><time></time><button type="button">${t('Full screen', 'Ampliar')}</button><button type="button">${t('Close', 'Cerrar')}</button></div>`;
const line = deck.querySelector('input'), time = deck.querySelector('time'), [pause, whole, leave] = deck.querySelectorAll('button');

const button = document.createElement('button');
button.type = 'button'; button.id = 'play'; button.hidden = true;
button.innerHTML = `<span class="cue">${t('Play video', 'Ver video')}</span>`;
const cue = button.firstChild;

let current = null, playing = null, aim = 0, v = 0, tall = false, opened = 0, pushed = 0, settled = 0, laid = '', wrote = '';
const px = (n) => `${n.toFixed(1)}px`, clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const film = {
  on: false, live: false, video, // live: its first picture has arrived
  mount(after) { after.after(button, video, deck); },

  // where the screen ends up, in pixels
  target() {
    const W = stage.clientWidth, H = stage.clientHeight, small = isSmall(), top = small ? 56 : 68, foot = 84, shape = tall ? 9 / 16 : 16 / 9;
    const w = Math.min(small ? W : W * .93, (H - top - foot) * shape), h = w / shape;
    return { x: (W - w) / 2, y: top + (H - top - foot - h) / 2, w, h };
  },
  // called on every frame; returns how close the screen is, 0..1
  step(dt) {
    if (!film.on) return 0;
    v = reduced ? aim : clamp(v + (aim ? dt / 1.25 : -dt / .95));
    if (!film.live && video.readyState > 1 && video.videoWidth) film.live = true;
    if (v === 1) settled += dt; else settled = 0;
    video.classList.toggle('up', v === 1 && film.live); deck.classList.toggle('up', !!aim && v > .7); deck.classList.toggle('loading', !!aim && video.readyState < 3);
    if (!aim) video.volume = v;
    const T = film.target(), now = [T.x, T.y, T.w, T.h].map(px).join();
    if (now !== laid) {
      laid = now; settled = 0; video.style.transform = `translate(${px(T.x)}, ${px(T.y)})`; video.style.width = px(T.w); video.style.height = px(T.h);
      const wide = Math.max(T.w, Math.min(stage.clientWidth, 340)); deck.style.transform = `translate(${px((stage.clientWidth - wide) / 2)}, ${px(T.y + T.h + 4)})`; deck.style.width = px(wide);
    }
    const D = video.duration || 0, said = `${clock(video.currentTime)} / ${clock(D)}`;
    if (D && document.activeElement !== line) line.value = video.currentTime / D * 1000;
    line.style.setProperty('--at', `${D ? video.currentTime / D * 100 : 0}%`);
    if (said !== wrote) { wrote = said; time.textContent = said; line.setAttribute('aria-valuetext', said); }
    if (!aim && v === 0) end();
    return ease(v);
  },
  // once the video itself covers the screen, a phone has nothing left to draw
  resting: () => film.on && settled > .5 && film.live && isSmall(),
  close() { if (aim) { aim = 0; video.classList.remove('up'); } },
  // puts the button over the screen: its four corners, from the top left, clockwise
  place(project, corners) {
    current = project?.promo && corners && !film.on ? project : null;
    if (button.hidden === !!current) button.hidden = !current;
    if (!current) return;
    const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]), x = Math.min(...xs), y = Math.min(...ys);
    button.style.transform = `translate(${px(x)}, ${px(y)})`;
    button.style.width = px(Math.max(...xs) - x); button.style.height = px(Math.max(...ys) - y);
    button.style.clipPath = `polygon(${corners.map(([a, b]) => `${px(a - x)} ${px(b - y)}`).join(', ')})`;
    cue.style.setProperty('--x', px(corners[3][0] - x)); cue.style.setProperty('--y', px(corners[3][1] - y));
  },
  hover: () => HOVER && !button.hidden && button.matches(':hover'),
  // without WebGL the picture is the button, and the video takes its place
  still(project) {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'still';
    el.innerHTML = `<img src="${project.img}" alt="" loading="lazy"><span class="cue">${t('Play video', 'Ver video')}</span>`;
    el.onclick = () => { const clip = Object.assign(document.createElement('video'), { src: file(project), className: 'still', controls: true, playsInline: true }); el.replaceWith(clip); clip.play().catch(() => {}); clip.focus(); };
    return el;
  },
};

const file = (project, upright) => `promo/${project.id}${upright ? '-tall' : isSmall() && !project.tall ? '-small' : ''}.mp4`;
const label = () => { pause.innerHTML = video.paused ? t('Play', 'Seguir') : t('Pause', 'Pausar'); };
const toggle = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
const panels = (inert) => document.querySelectorAll('.panel').forEach((el) => { el.inert = inert; });

function open(project) {
  playing = project; aim = 1; v = 0; settled = 0; pushed = 0; opened = performance.now();
  tall = !!project.tall && isSmall() && innerHeight > innerWidth;
  film.on = true; film.live = false; button.hidden = true;
  deck.setAttribute('aria-label', project.name); video.setAttribute('aria-label', project.name);
  video.src = file(project, tall); video.volume = 1;
  video.muted = !sound.on; // whoever turned the page off does not want a surprise
  sound.hush(true); video.play().catch(() => {});
  root.classList.add('watching'); panels(true); label();
}
function end() {
  film.on = film.live = false; playing = null; laid = '';
  video.pause(); video.removeAttribute('src'); video.load();
  root.classList.remove('watching'); panels(false); sound.hush(false);
  if (deck.contains(document.activeElement) || document.activeElement === document.body) { button.hidden = false; button.focus({ preventScroll: true, focusVisible: false }); }
}
button.onclick = () => current && open(current);
video.onplay = video.onpause = label;
video.onended = () => film.close();
video.onerror = () => { if (video.getAttribute('src')) film.close(); };
video.onclick = toggle; pause.onclick = toggle; leave.onclick = () => film.close();
line.oninput = () => { if (video.duration) video.currentTime = line.value / 1000 * video.duration; };
line.onchange = () => line.blur();
whole.onclick = () => { const go = video.requestFullscreen || video.webkitEnterFullscreen; go?.call(video); };
// native controls only while it fills the whole display
document.addEventListener('fullscreenchange', () => { video.controls = document.fullscreenElement === video; });
sound.changed = (on) => { if (film.on) video.muted = !on; };
stage.addEventListener('click', (e) => { if (film.on && v > .7 && !video.contains(e.target) && !deck.contains(e.target)) film.close(); });
addEventListener('wheel', (e) => { if (!film.on || document.fullscreenElement || performance.now() - opened < 900) return; pushed += Math.abs(e.deltaY); if (pushed > 60) film.close(); }, { passive: true });
addEventListener('keydown', (e) => {
  if (!film.on || document.fullscreenElement) return;
  const skip = { ArrowRight: 5, ArrowLeft: -5 }[e.key], own = e.target.closest?.('button, input');
  if (skip) { e.preventDefault(); video.currentTime = clamp(video.currentTime + skip, 0, video.duration || 0); } else if (e.key === 'Escape') film.close(); else if (e.key === ' ' && !own) { e.preventDefault(); toggle(); }
  if (e.key !== 'Tab' && !(own && [' ', 'Enter'].includes(e.key))) e.stopImmediatePropagation(); // the arrows belong to the video now
}, { capture: true });
