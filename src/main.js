import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/instrument-sans';
import './style.css';
import { createFilm } from './film.js';

const filmSection = document.getElementById('film');
const canvas = document.getElementById('film-canvas');
const scrim = document.querySelector('.scrim');
const chapters = [...document.querySelectorAll('.chapter')].map((el) => ({
  el,
  from: Number(el.dataset.from),
  to: Number(el.dataset.to),
}));
const railDots = [...document.querySelectorAll('.rail li')].map((el) => ({ el, at: Number(el.dataset.at) }));
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

document.getElementById('year').textContent = new Date().getFullYear();

// Scroll progress through the film (0..1) mapped to scenes.
// The film rests on each scene while its words are on screen, then flies to the next.
//            rest      fly        rest      fly        rest      fly        rest
const STOPS = [0, 0.05, 0.27, 0.41, 0.6, 0.74, 0.93, 1];

function frameFor(p, keys) {
  const f = [keys[0], keys[0], keys[1], keys[1], keys[2], keys[2], keys[3], keys[3]];
  for (let i = 0; i < STOPS.length - 1; i++) {
    if (p <= STOPS[i + 1]) {
      const t = (p - STOPS[i]) / (STOPS[i + 1] - STOPS[i]);
      const eased = t * t * (3 - 2 * t);
      return f[i] + (f[i + 1] - f[i]) * eased;
    }
  }
  return keys[3];
}

function progress() {
  const rect = filmSection.getBoundingClientRect();
  const span = rect.height - window.innerHeight;
  return span > 0 ? Math.min(1, Math.max(0, -rect.top / span)) : 0;
}

let film = null;
let shown = 0; // the frame on screen, eased towards the target so scrubbing feels fluid
let target = 0;
let pointerX = 0;
let pointerY = 0;

function updateWords(p) {
  let anyBody = false;
  for (const c of chapters) {
    const on = p >= c.from && p <= c.to;
    c.el.classList.toggle('is-on', on);
    if (on && c.from > 0) anyBody = true;
  }
  // Heavier shading only while a block of text is up; the flights stay clear.
  scrim.style.setProperty('--scrim', anyBody ? '1' : p < 0.08 ? '0.6' : '0.12');
  let here = 0;
  railDots.forEach((d, i) => {
    if (p >= d.at - 0.1) here = i;
  });
  railDots.forEach((d, i) => d.el.classList.toggle('is-here', i === here));
}

function tick() {
  const p = progress();
  updateWords(p);
  if (film) {
    target = frameFor(p, film.keys);
    shown = reduced ? target : shown + (target - shown) * 0.16;
    if (Math.abs(target - shown) < 0.05) shown = target;
    film.show(shown);
    if (!reduced) {
      // A few pixels of drift with the pointer gives the scene depth.
      canvas.style.transform = `translate3d(${(-pointerX * 0.9).toFixed(2)}%, ${(-pointerY * 0.7).toFixed(2)}%, 0)`;
    }
  }
  requestAnimationFrame(tick);
}

window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  pointerX = (e.clientX / window.innerWidth) * 2 - 1;
  pointerY = (e.clientY / window.innerHeight) * 2 - 1;
});

// Menu links jump to a point in the film rather than to an element.
for (const link of document.querySelectorAll('[data-p]')) {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    const span = filmSection.offsetHeight - window.innerHeight;
    const top = filmSection.offsetTop + span * Number(link.dataset.p);
    window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  });
}

createFilm(canvas)
  .then((f) => {
    film = f;
    if (f.night) document.documentElement.style.setProperty('--night', f.night);
    shown = frameFor(progress(), f.keys);
  })
  .catch((err) => {
    // Without frames the page is still a readable document on the night-sky colour.
    console.error('Film could not start:', err.message);
    document.documentElement.classList.add('no-film');
  });

requestAnimationFrame(tick);
