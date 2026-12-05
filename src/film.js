// The Higgsfield film, played by scrolling.
// Frames live in public/media/film/lg (desktop) and /sm (phones) as f_0001.webp ...
// with one manifest.json describing them (made by `npm run frames`).

const pad = (n) => String(n).padStart(4, '0');

export async function createFilm(canvas) {
  const res = await fetch('/media/film/manifest.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`film manifest missing (HTTP ${res.status})`);
  const manifest = await res.json();
  if (!Number.isInteger(manifest.count) || manifest.count < 2 || !Array.isArray(manifest.keys)) {
    throw new Error('film manifest needs "count" and "keys"');
  }

  const small = window.matchMedia('(max-width: 820px)').matches;
  const dir = small ? 'sm' : 'lg';
  const ctx = canvas.getContext('2d');
  const frames = new Array(manifest.count);
  let drawn = -1;
  let wanted = 0;

  function load(i) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        frames[i] = img;
        resolve(true);
      };
      img.onerror = () => resolve(false);
      img.src = `/media/film/${dir}/f_${pad(i + 1)}.webp`;
    });
  }

  if (!(await load(0))) throw new Error('first film frame did not load');

  function nearestLoaded(i) {
    for (let d = 0; d < frames.length; d++) {
      if (frames[i - d]) return i - d;
      if (frames[i + d]) return i + d;
    }
    return 0;
  }

  function draw(i) {
    wanted = i;
    const idx = nearestLoaded(i);
    if (idx === drawn) return;
    const img = frames[idx];
    drawn = idx;
    const cw = canvas.width;
    const ch = canvas.height;
    const scale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    // The subjects sit right of centre in every scene, so tall screens crop around that point.
    const focusX = 0.6;
    const dx = Math.min(0, Math.max(cw - dw, cw / 2 - dw * focusX));
    ctx.drawImage(img, dx, (ch - dh) / 2, dw, dh);
  }

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    drawn = -1;
    draw(wanted);
  }
  size();
  window.addEventListener('resize', size);

  // Load the rest in playback order, a few at a time.
  (async () => {
    const batch = 8;
    for (let i = 1; i < frames.length; i += batch) {
      const jobs = [];
      for (let j = i; j < Math.min(i + batch, frames.length); j++) jobs.push(load(j));
      await Promise.all(jobs);
      drawn = -1;
      draw(wanted);
    }
  })();

  return {
    count: manifest.count,
    keys: manifest.keys, // frame index of each scene's resting point
    night: manifest.night,
    show(frame) {
      draw(Math.min(frames.length - 1, Math.max(0, Math.round(frame))));
    },
  };
}
