// Pradi Consulting: the whole flight, drawn live.
// One paper aeroplane, one morning-to-dusk sky, real-time clouds, two landmarks and four lanterns.
import * as THREE from '../vendor/three.module.min.js';
import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/instrument-sans';
import './style.css';
import { createGlobe } from './globe.js';
import { createClouds } from './clouds.js';

// Two views share this file: the home flight, and the universities guide (address ends #universities).
// index.html sets data-view on <html> before anything draws.
const VIEW = document.documentElement.dataset.view === 'unis' ? 'unis' : 'home';
const canvas = document.getElementById('gl');
const flight = document.getElementById(VIEW === 'unis' ? 'unis' : 'flight');

// Moving between the two views is a fresh load, so each starts cleanly at the top.
window.addEventListener('hashchange', () => {
  const wantsUnis = location.hash === '#universities';
  if (wantsUnis !== (VIEW === 'unis')) {
    window.scrollTo(0, 0);
    location.reload();
  }
});
// In-page links that should scroll without touching the address (which would switch views).
for (const link of document.querySelectorAll('[data-scroll]')) {
  link.addEventListener('click', (e) => {
    const target = document.getElementById(link.dataset.scroll);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth' });
  });
}
const scrim = document.getElementById('scrim');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = window.matchMedia('(max-width: 820px)').matches;

document.getElementById('year').textContent = new Date().getFullYear();

function start() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is not available');
  } catch (err) {
    // No 3D: the page falls back to a still image with every section laid out to read.
    console.error('Live scene could not start: ' + err.message);
    document.documentElement.classList.add('no-gl');
    return;
  }
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const clouds = createClouds(renderer);
  const U = clouds.uniforms;

  // ---------- The paper aeroplane, folded from four triangles ----------
  function paperPlane() {
    const N = [0, 0, 1.15]; // nose
    const L = [-0.82, 0.14, -0.95]; // left wing tip
    const R = [0.82, 0.14, -0.95];
    const Li = [-0.085, 0.0, -0.95]; // inner folds
    const Ri = [0.085, 0.0, -0.95];
    const K = [0, -0.3, -0.95]; // keel
    const tris = [N, L, Li, N, Ri, R, N, Li, K, N, K, Ri];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris.flat()), 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true })
    );
    // Fold lines, so the creases read even in flat light.
    mesh.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 1),
        new THREE.LineBasicMaterial({ color: 0x6c7696, transparent: true, opacity: 0.35 })
      )
    );
    return mesh;
  }

  const scene = new THREE.Scene();
  const plane = paperPlane();
  plane.scale.setScalar(0.62);
  const tilt = new THREE.Group(); // roll, pitch and bobbing
  const heading = new THREE.Group(); // position and direction of travel (+X)
  tilt.add(plane);
  heading.add(tilt);
  heading.rotation.y = Math.PI / 2;
  scene.add(heading);

  const sunLight = new THREE.DirectionalLight(0xffffff, 2);
  const glow = new THREE.DirectionalLight(0xffffff, 1); // sunlight coming through the paper from behind
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(sunLight, glow, hemi);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);

  // ---------- Landmarks: high-resolution cut-outs standing in the clouds ----------
  // near: the scroll position where the plane draws level. ahead: how far in front it sits at that moment.
  const TRAVEL = VIEW === 'unis' ? 250 : 115; // world units flown over the whole scroll
  const LANDMARKS =
    VIEW === 'unis'
      ? [
          { file: '/live/unis/greenwich.webp', near: 0.12, ahead: 14.5, side: -4.6, base: -1.5, width: 11, height: 7.3 },
          { file: '/live/unis/east-london.webp', near: 0.263, ahead: 14.5, side: -4.6, base: -1.5, width: 11, height: 7.3 },
          { file: '/live/unis/middlesex.webp', near: 0.406, ahead: 14.5, side: -4.6, base: -1.5, width: 11, height: 7.3 },
          { file: '/live/unis/hertfordshire.webp', near: 0.549, ahead: 14.5, side: -4.6, base: -1.5, width: 11, height: 7.3 },
          { file: '/live/unis/anglia-ruskin.webp', near: 0.692, ahead: 14.5, side: -4.6, base: -1.5, width: 11, height: 7.3 },
          { file: '/live/unis/coventry.webp', near: 0.835, ahead: 14.5, side: -4.6, base: -1.5, width: 11, height: 7.3 },
          { file: '/live/unis/birmingham-city.webp', near: 0.978, ahead: 14.5, side: -4.6, base: -1.5, width: 11, height: 7.3 },
        ]
      : [
          // A riverside town passed on the way, with moving leaves and water (live: true).
          {
            file: '/live/town.webp', near: 0.19, ahead: 6, side: -13, base: -2.3, width: 18, height: 11.95, live: true, appear: [0.085, 0.125],
            // People: [from x, y, to x, y, bow, height, hidden by wall, how many]. x and y run 0..1 from the picture's bottom-left.
            walk: [
              [0.345, 0.528, 0.59, 0.495, 0.022, 0.024, 0.3, 5], // near bridge
              [0.47, 0.695, 0.59, 0.69, 0.012, 0.014, 0.3, 3], // far bridge
              [0.268, 0.515, 0.392, 0.588, 0, 0.022, 0, 4], // quay in front of the houses
              [0.635, 0.52, 0.92, 0.5, -0.05, 0.022, 0, 4], // garden path
            ],
          },
          {
            file: '/live/uni.webp', near: 0.4, ahead: 17, side: -4.6, base: -1.5, width: 11, height: 7.3,
            walk: [
              [0.31, 0.405, 0.49, 0.455, 0, 0.024, 0, 4], // lawn path, left
              [0.52, 0.452, 0.7, 0.432, 0, 0.024, 0, 3], // lawn path, right
              [0.36, 0.476, 0.59, 0.482, 0, 0.019, 0, 4], // along the cloister
              [0.505, 0.458, 0.625, 0.492, 0, 0.021, 0, 3], // fountain to the great door
            ],
          },
          { file: '/live/city.webp', near: 0.66, ahead: 18, side: -5.2, base: -0.3, width: 11.25, height: 7.5 },
        ];
  const SLOTS = ['M0', 'M1']; // the shader draws two landmarks at a time: the two nearest ahead
  const loader = new THREE.TextureLoader();
  for (const L of LANDMARKS) {
    L.loaded = false;
    loader.load(
      L.file,
      (tex) => {
        tex.colorSpace = THREE.NoColorSpace;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        L.tex = tex;
        L.loaded = true;
      },
      undefined,
      () => console.error('Landmark image did not load: ' + L.file)
    );
  }

  // ---------- Lanterns: one per product, waiting at the top of the sky ----------
  function roundedSlab(w, h, d, r) {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: d,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 4,
      curveSegments: 10,
    });
    geo.translate(0, 0, -d / 2);
    return geo;
  }
  function glowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }
  const slabGeo = roundedSlab(0.5, 0.92, 0.1, 0.14);
  const halo = glowTexture();
  const LANTERNS = [
    { color: '#ffb84d', at: [3.0, 0.9, -2.4] }, // Roledone
    { color: '#ff7f6a', at: [4.6, 1.6, -1.0] }, // NutriEat
    { color: '#6ff29a', at: [4.2, 0.45, 0.7] }, // Nutri Gym
    { color: '#b99cff', at: [2.7, 1.3, 1.9] }, // Wellbeing
  ];
  const lanterns = new THREE.Group();
  for (const [i, L] of LANTERNS.entries()) {
    const col = new THREE.Color(L.color);
    const body = new THREE.Mesh(
      slabGeo,
      new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color('#ffffff'), 0.18), transparent: true })
    );
    const light = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: halo, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })
    );
    light.scale.setScalar(2.1);
    const g = new THREE.Group();
    g.add(light, body);
    g.position.set(...L.at);
    g.userData = { base: L.at, phase: i * 1.7, body, light };
    lanterns.add(g);
  }
  scene.add(lanterns);

  // ---------- The globe on the opening screen (home view only) ----------
  const globe = VIEW === 'home' ? createGlobe() : null;
  if (globe) scene.add(globe.group);

  // ---------- Light: one day, from first light to dusk ----------
  const c = (hex) => new THREE.Color(hex);
  const KEYS = [
    // first light
    { sunEl: 1.5, zen: c('#0b1450'), hor: c('#ff8a4a'), sun: c('#ffa466'), amb: c('#2f3a86'), night: 1, exp: 1.3 },
    // golden hour
    { sunEl: 10, zen: c('#2456b4'), hor: c('#ffc98c'), sun: c('#ffd7a3'), amb: c('#5d76bd'), night: 0, exp: 1.05 },
    // full day
    { sunEl: 24, zen: c('#1a55c6'), hor: c('#c6defc'), sun: c('#fff3e0'), amb: c('#7fa2e0'), night: 0, exp: 1.0 },
    // dusk
    { sunEl: -1.2, zen: c('#070c34'), hor: c('#f0864a'), sun: c('#ff8f5a'), amb: c('#252c74'), night: 1, exp: 1.05 },
  ];
  // Where in that day each part of the scroll sits (0 = first light, 1 = dusk).
  const DAY =
    VIEW === 'unis'
      ? [[0, 0.3], [0.3, 0.42], [0.7, 0.62], [1, 0.74]]
      : [[0, 0], [0.06, 0], [0.34, 0.36], [0.56, 0.62], [0.78, 0.68], [0.96, 1], [1, 1]];
  function lerpKey(t, field, out) {
    const x = Math.min(0.9999, Math.max(0, t)) * (KEYS.length - 1);
    const i = Math.floor(x);
    const f = x - i;
    const a = KEYS[i][field];
    const b = KEYS[i + 1][field];
    if (a.isColor) return out.copy(a).lerp(b, f);
    return a + (b - a) * f;
  }

  // Keyframed values along the scroll: [position, value] pairs, eased between.
  const CAM_ANGLE =
    VIEW === 'unis'
      ? [[0, 2.55], [0.12, 2.5], [0.192, 2.72], [0.263, 2.5], [0.335, 2.72], [0.406, 2.5], [0.478, 2.72], [0.549, 2.5], [0.621, 2.72], [0.692, 2.5], [0.763, 2.72], [0.835, 2.5], [0.906, 2.72], [0.978, 2.5], [1, 2.5]]
      : [[0, 2.5], [0.1, 2.5], [0.19, 1.7], [0.29, 2.62], [0.46, 2.5], [0.54, 2.75], [0.72, 2.55], [0.86, 2.75], [1, 2.9]];
  const CAM_RADIUS =
    VIEW === 'unis'
      ? [[0, 5.2], [1, 5.2]]
      : [[0, 4.6], [0.19, 4.2], [0.32, 5.4], [0.46, 5.0], [0.58, 5.6], [0.72, 5.2], [0.88, 6.2], [1, 6.6]];
  const CAM_HEIGHT =
    VIEW === 'unis'
      ? [[0, 0.6], [1, 0.6]]
      : [[0, 0.4], [0.19, 0.25], [0.32, 0.7], [0.46, 0.5], [0.58, 0.8], [0.72, 0.6], [0.88, 0.5], [1, 0.35]];
  function track(x, keys) {
    if (x <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const [x0, v0] = keys[i];
      const [x1, v1] = keys[i + 1];
      if (x <= x1) {
        const t = (x - x0) / (x1 - x0);
        return v0 + (v1 - v0) * t * t * (3 - 2 * t);
      }
    }
    return keys[keys.length - 1][1];
  }
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const mix = (a, b, t) => a + (b - a) * t;

  // ---------- Scroll, pointer, sizing ----------
  let p = 0; // eased scroll progress through the flight, 0..1
  let pTarget = 0;
  let px = 0;
  let py = 0;
  let pxT = 0;
  let pyT = 0;
  const pinned = location.hash === '#hq'; // fixed high quality, for checking the look
  let quality = pinned ? 0.62 : small ? 0.42 : 0.5; // cloud render scale, adapted to the device
  let steps = pinned ? 72 : small ? 40 : 56;
  let w = 1;
  let h = 1;

  function readScroll() {
    const rect = flight.getBoundingClientRect();
    const span = rect.height - window.innerHeight;
    pTarget = span > 0 ? Math.min(1, Math.max(0, -rect.top / span)) : 0;
  }
  window.addEventListener('scroll', readScroll, { passive: true });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pxT = (e.clientX / window.innerWidth) * 2 - 1;
    pyT = (e.clientY / window.innerHeight) * 2 - 1;
  });

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 52 : 36;
    // On wide screens the plane sits right of centre, leaving the left for words.
    if (w > 820) camera.setViewOffset(w, h, -w * 0.15, 0, w, h);
    else camera.setViewOffset(w, h, 0, h * 0.14, w, h);
    camera.updateProjectionMatrix();
    const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
    clouds.setSize(buf.x * quality, buf.y * quality);
    readScroll();
  }
  window.addEventListener('resize', resize);
  resize();

  // Menu links jump to a point in the flight rather than to an element.
  for (const link of document.querySelectorAll('[data-p]')) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const span = flight.offsetHeight - window.innerHeight;
      window.scrollTo({ top: flight.offsetTop + span * Number(link.dataset.p), behavior: reduced ? 'auto' : 'smooth' });
    });
  }

  const chapters = [...flight.querySelectorAll('[data-from]')].map((el) => ({
    el,
    from: Number(el.dataset.from),
    to: Number(el.dataset.to),
  }));

  // ---------- Frame loop ----------
  const clock = new THREE.Clock();
  const sunDir = new THREE.Vector3();
  const look = new THREE.Vector3();
  const planePos = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const white = new THREE.Color('#ffffff');
  let time = 0;
  let drift = 0;
  let frames = 0;
  let acc = 0;
  let running = true;

  function frame() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    time += reduced ? 0 : dt;

    const before = p;
    p += (pTarget - p) * (reduced ? 1 : 1 - Math.pow(0.004, dt));
    px += (pxT - px) * 0.06;
    py += (pyT - py) * 0.06;
    const speed = Math.abs(p - before) / Math.max(dt, 1e-3);

    // Light
    const day = track(p, DAY);
    const bright = 1 - Math.abs(day - 0.6) / 0.6; // 0 at first light and dusk, 1 mid-morning
    const el = (lerpKey(day, 'sunEl') * Math.PI) / 180;
    const az = -0.42; // the sun sits ahead and a little to the right of the flight path
    sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
    U.uSun.value.copy(sunDir);
    U.uClock.value = reduced ? 0 : time;
    lerpKey(day, 'sun', U.uSunCol.value);
    lerpKey(day, 'zen', U.uZenith.value);
    lerpKey(day, 'hor', U.uHorizon.value);
    lerpKey(day, 'amb', U.uAmbient.value);
    U.uFog.value.copy(U.uHorizon.value).lerp(U.uZenith.value, 0.45).lerp(U.uAmbient.value, 0.25);
    U.uNight.value = Math.max(0, 1 - Math.min(day, 1 - day) * 7);
    U.uExposure.value = lerpKey(day, 'exp');
    U.uSteps.value = steps;

    sunLight.position.copy(sunDir).multiplyScalar(10);
    sunLight.color.copy(U.uSunCol.value);
    sunLight.intensity = mix(5.0, 4.2, bright);
    glow.position.copy(sunDir).multiplyScalar(-10);
    glow.color.copy(U.uSunCol.value);
    glow.intensity = mix(3.4, 1.6, bright);
    hemi.color.copy(U.uZenith.value).lerp(white, mix(0.45, 0.7, bright));
    hemi.groundColor.copy(U.uAmbient.value).lerp(white, mix(0.35, 0.6, bright));
    hemi.intensity = mix(3.3, 2.9, bright);

    // The clouds stream past: faster when you scroll.
    drift += dt * (0.055 + Math.min(speed, 1.5) * 0.9) * (reduced ? 0 : 1);
    U.uDrift.value.set(-drift, 0, drift * 0.12);

    // Plane: cruising, climbing a little towards the lanterns at the end.
    const climb = VIEW === 'home' ? smooth(0.8, 1.0, p) : 0;
    planePos.set(0, 2.15 + climb * 0.5 + Math.sin(time * 0.9) * 0.05, 0);
    heading.position.copy(planePos);
    tilt.rotation.z = Math.sin(time * 0.7) * 0.06 - px * 0.38; // roll
    tilt.rotation.x = Math.sin(time * 0.5) * 0.03 - climb * 0.12 + py * 0.08; // pitch
    heading.rotation.y = Math.PI / 2 - px * 0.12;

    // Camera: behind the plane, a swing out to the side, then back behind for each landing.
    const angle = track(p, CAM_ANGLE) + px * 0.1; // radians around the plane; pi is directly behind
    const radius = track(p, CAM_RADIUS);
    const height = track(p, CAM_HEIGHT) - py * 0.25;
    const swing = VIEW === 'home' ? smooth(0.1, 0.25, p) : 1;
    camera.position.set(planePos.x + Math.cos(angle) * radius, planePos.y + height, planePos.z + Math.sin(angle) * radius);
    look.copy(planePos).add(tmpV.set(0.6 + climb * 1.2, mix(0.55, 0.25, swing) + climb * 0.5, 0));
    camera.lookAt(look);
    camera.updateMatrixWorld();

    // Landmarks slide towards the plane as it flies, and always face the camera.
    for (const L of LANDMARKS) L.x = L.ahead + (L.near - p) * TRAVEL;
    // The two nearest that have not yet passed behind the camera get the two drawing slots.
    const showing = LANDMARKS.filter((L) => L.loaded && L.x > -9).sort((a, b) => a.x - b.x).slice(0, SLOTS.length);
    SLOTS.forEach((slot, i) => {
      const L = showing[i];
      if (!L) {
        U['u' + slot + 'On'].value = 0;
        return;
      }
      U['u' + slot + 'Tex'].value = L.tex;
      U['u' + slot + 'Live'].value = L.live ? 1 : 0;
      for (let k = 0; k < 4; k++) {
        const w = L.walk && L.walk[k];
        U['u' + slot + 'Seg'].value[k].set(w ? w[0] : 0, w ? w[1] : 0, w ? w[2] : 0, w ? w[3] : 0);
        U['u' + slot + 'Info'].value[k].set(w ? w[4] : 0, w ? w[5] : 0, w ? w[6] : 0, w ? w[7] : 0);
      }
      U['u' + slot + 'Size'].value.set(L.width, L.height);
      const pos = U['u' + slot + 'Pos'].value.set(L.x, L.base, L.side);
      const n = U['u' + slot + 'Norm'].value.set(camera.position.x - pos.x, 0, camera.position.z - pos.z);
      if (n.lengthSq() > 1e-6) n.normalize();
      // Fades as it slips behind the camera. One with `appear` also waits for the globe to clear the sky.
      U['u' + slot + 'On'].value = smooth(-9, -4, L.x) * (L.appear ? smooth(L.appear[0], L.appear[1], p) : 1);
    });

    // Lanterns drift in for the last stretch and gather round the plane.
    const arrive = VIEW === 'home' ? smooth(0.8, 0.95, p) : 0;
    lanterns.visible = arrive > 0.001;
    lanterns.position.set(planePos.x + (1 - arrive) * 26, planePos.y, planePos.z);
    for (const g of lanterns.children) {
      const d = g.userData;
      g.position.y = d.base[1] + Math.sin(time * 0.6 + d.phase) * 0.12;
      g.rotation.y = -0.5 + Math.sin(time * 0.3 + d.phase) * 0.25;
      g.rotation.z = Math.sin(time * 0.4 + d.phase) * 0.08;
      d.body.material.opacity = arrive;
      d.light.material.opacity = arrive * (0.42 + 0.12 * Math.sin(time * 1.3 + d.phase));
    }

    if (globe) globe.update(p, time, camera, sunDir, renderer.domElement.height, reduced, dt);

    // Skip drawing once the flight has scrolled out of view behind the sections below.
    if (flight.getBoundingClientRect().bottom > 0) {
      renderer.clear();
      clouds.render(camera);
      renderer.clearDepth();
      renderer.render(scene, camera);
    }

    // Words
    let wordsUp = false;
    for (const ch of chapters) {
      const on = p >= ch.from && p <= ch.to;
      ch.el.classList.toggle('is-on', on);
      if (on && ch.from > 0.1) wordsUp = true;
    }
    scrim.style.opacity = wordsUp ? '1' : '0';

    // Adapt cloud quality to the device, checking once a second.
    frames++;
    acc += dt;
    if (acc >= 1) {
      const ms = (acc / frames) * 1000;
      if (pinned) {
        // leave quality alone
      } else if (ms > 26 && (quality > 0.34 || steps > 32)) {
        if (steps > 32) steps -= 6;
        else quality = Math.max(0.34, quality - 0.05);
        resize();
      } else if (ms < 13 && (quality < 0.66 || steps < 80)) {
        if (quality < 0.66) quality = Math.min(0.66, quality + 0.06);
        else steps += 8;
        resize();
      }
      frames = 0;
      acc = 0;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Stop drawing while the tab is hidden; nobody is watching and it saves the battery.
  document.addEventListener('visibilitychange', () => {
    const was = running;
    running = !document.hidden;
    if (running && !was) {
      clock.getDelta();
      requestAnimationFrame(frame);
    }
  });
}

start();
