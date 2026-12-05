// The globe on the opening screen: the Earth from space, with a lit route from Hyderabad to London.
// It hangs in the sky ahead of the plane, half sunk in the clouds, and falls away as the flight begins.
import * as THREE from '../vendor/three.module.min.js';

const RADIUS = 14;
// Where the route starts and ends: [latitude, longitude] in degrees.
const FROM = [17.38, 78.49]; // Hyderabad
const TO = [51.51, -0.13]; // London

function onSphere(lat, lon, r, out = new THREE.Vector3()) {
  const a = (lat * Math.PI) / 180;
  const o = (lon * Math.PI) / 180;
  return out.set(Math.cos(a) * Math.cos(o) * r, Math.sin(a) * r, -Math.cos(a) * Math.sin(o) * r);
}

const DOT_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aT;      // 0..1 along the route; -1 for land dots and city markers
  uniform float uFade, uScale, uHead, uSink0, uSink1;
  varying float vAlpha;
  varying float vHot;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 n = normalize(mat3(modelMatrix) * normalize(position));
    float facing = dot(n, normalize(cameraPosition - world.xyz));
    float front = smoothstep(-0.12, 0.3, facing);
    float hot = 0.0;
    if (aT >= 0.0) {
      float d = aT - uHead;
      hot = exp(-d * d * 260.0) + 0.5 * exp(-d * d * 30.0) * step(d, 0.0); // a bright head with a tail behind it
    }
    vHot = hot;
    vAlpha = mix(0.07, 1.0, front) * smoothstep(uSink0, uSink1, world.y) * uFade;
    vec4 mv = viewMatrix * world;
    gl_PointSize = aSize * (1.0 + min(hot, 1.0) * 0.9) * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const DOT_FRAG = /* glsl */ `
  uniform vec3 uColor, uHotColor;
  uniform float uBase;
  varying float vAlpha;
  varying float vHot;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float disc = smoothstep(0.5, 0.32, d);
    vec3 col = mix(uColor, uHotColor, clamp(vHot, 0.0, 1.0));
    gl_FragColor = vec4(col, disc * vAlpha * (uBase + vHot));
  }
`;
const BODY_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vW;
  varying vec2 vUv;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vW = world.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
// The planet: day side, city lights on the night side, drifting clouds, a glint on the sea, and a blue edge of air.
const BODY_FRAG = /* glsl */ `
  uniform sampler2D uDay, uNightTex, uMasks; // uMasks: red = clouds, green = water
  uniform vec3 uLight, uAir, uWarm;
  uniform float uFade, uSink0, uSink1, uTime, uReady;
  varying vec3 vN;
  varying vec3 vW;
  varying vec2 vUv;
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vW);
    float ndl = dot(n, uLight);
    float dayAmt = smoothstep(-0.18, 0.3, ndl);
    vec3 day = texture2D(uDay, vUv).rgb;
    float water = texture2D(uMasks, vUv).g;
    float cloud = texture2D(uMasks, vUv + vec2(uTime * 0.0012, 0.0)).r;
    cloud = smoothstep(0.02, 0.75, cloud);
    float shadow = texture2D(uMasks, vUv + vec2(uTime * 0.0012 - 0.004, 0.003)).r;
    vec3 surf = day * (1.0 - 0.35 * shadow) * 1.12;
    surf = mix(surf, vec3(1.0), cloud * 0.92);
    vec3 col = surf * (0.035 + 1.0 * dayAmt) * mix(vec3(1.0), uWarm, 0.5 * (1.0 - dayAmt) + 0.12);
    float glint = pow(max(dot(reflect(-uLight, n), v), 0.0), 28.0);
    col += uWarm * glint * water * (1.0 - cloud) * 0.55;
    vec3 lights = texture2D(uNightTex, vUv).rgb;
    col += lights * vec3(1.0, 0.78, 0.5) * (1.0 - dayAmt) * (1.0 - cloud) * 1.5;
    float f = 1.0 - max(dot(n, v), 0.0);
    col += uAir * pow(f, 2.2) * (0.18 + 0.95 * dayAmt);
    col = mix(vec3(0.05, 0.07, 0.16), col, uReady);
    gl_FragColor = vec4(col, smoothstep(uSink0, uSink1, vW.y) * uFade);
  }
`;
const HALO_FRAG = /* glsl */ `
  uniform vec3 uLight, uAir;
  uniform float uFade, uSink0, uSink1;
  varying vec3 vN;
  varying vec3 vW;
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vW);
    float k = clamp(-dot(n, v) / 0.5, 0.0, 1.0); // 0 at the outer edge of the glow, 1 against the planet
    float lit = 0.3 + 0.7 * smoothstep(-0.5, 0.6, dot(n, uLight));
    gl_FragColor = vec4(uAir, pow(k, 3.0) * 0.85 * lit * smoothstep(uSink0, uSink1, vW.y) * uFade);
  }
`;

export function createGlobe() {
  const group = new THREE.Group(); // positioned and tilted towards the camera
  const spin = new THREE.Group(); // turned so the route faces the camera
  group.add(spin);

  const shared = {
    uFade: { value: 1 },
    uSink0: { value: -1.5 },
    uSink1: { value: 5.5 },
  };

  // The planet and its halo of air.
  const light = new THREE.Vector3(1, 0.3, 0);
  const air = new THREE.Color('#5fa8ff');
  const loader = new THREE.TextureLoader();
  let loaded = 0;
  const map = (file) =>
    loader.load(file, (t) => {
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (++loaded === 3) body.material.uniforms.uReady.value = 1;
    });
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS, 128, 80),
    new THREE.ShaderMaterial({
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
      transparent: true,
      uniforms: {
        ...shared,
        uDay: { value: map('/live/earth/day.webp') },
        uNightTex: { value: map('/live/earth/night.webp') },
        uMasks: { value: map('/live/earth/clouds-water.webp') },
        uLight: { value: light },
        uAir: { value: air },
        uWarm: { value: new THREE.Color('#ffd9a8') },
        uTime: { value: 0 },
        uReady: { value: 0 },
      },
    })
  );
  body.renderOrder = 1;
  spin.add(body);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS * 1.16, 96, 64),
    new THREE.ShaderMaterial({
      vertexShader: BODY_VERT,
      fragmentShader: HALO_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: { ...shared, uLight: { value: light }, uAir: { value: air } },
    })
  );
  halo.renderOrder = 0;
  group.add(halo);

  const v = new THREE.Vector3();
  const dotUniforms = (color, hot, base) => ({
    ...shared,
    uScale: { value: 800 },
    uHead: { value: 0 },
    uBase: { value: base },
    uColor: { value: new THREE.Color(color) },
    uHotColor: { value: new THREE.Color(hot) },
  });
  const points = (positions, sizes, ts, uniforms, blending) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aT', new THREE.BufferAttribute(ts, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: DOT_VERT,
      fragmentShader: DOT_FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending,
    });
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    return p;
  };

  // The route: a great-circle arc lifted off the surface, plus a marker at each end.
  const a = onSphere(FROM[0], FROM[1], 1).clone();
  const b = onSphere(TO[0], TO[1], 1).clone();
  const omega = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
  const STEPS = 150;
  const rp = new Float32Array((STEPS + 2) * 3);
  const rs = new Float32Array(STEPS + 2);
  const rt = new Float32Array(STEPS + 2);
  for (let i = 0; i < STEPS; i++) {
    const t = i / (STEPS - 1);
    const k0 = Math.sin((1 - t) * omega) / Math.sin(omega);
    const k1 = Math.sin(t * omega) / Math.sin(omega);
    v.copy(a).multiplyScalar(k0).addScaledVector(b, k1).normalize();
    v.multiplyScalar(RADIUS * (1.012 + 0.13 * Math.sin(Math.PI * t)));
    rp.set([v.x, v.y, v.z], i * 3);
    rs[i] = 0.26;
    rt[i] = t;
  }
  [a, b].forEach((c, i) => {
    v.copy(c).multiplyScalar(RADIUS * 1.012);
    rp.set([v.x, v.y, v.z], (STEPS + i) * 3);
    rs[STEPS + i] = 0.6;
    rt[STEPS + i] = i; // the markers flare as the light leaves one and reaches the other
  });
  const route = points(rp, rs, rt, dotUniforms('#ffc56b', '#fffbe9', 0.62), THREE.AdditiveBlending);
  route.renderOrder = 3;
  spin.add(route);

  const midLon = ((FROM[1] + TO[1]) / 2) * (Math.PI / 180);
  const toCam = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();

  // Turning it by hand: move the mouse across the Earth and the surface follows, then coasts and drifts back.
  const hand = { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, x: 0, y: 0, cx: 0, cy: 0, r: 0, over: false, idle: 10, shown: false };
  const centre = new THREE.Vector3();
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return; // a finger on a phone is scrolling, not turning
    const dx = e.clientX - hand.x;
    const dy = e.clientY - hand.y;
    hand.x = e.clientX;
    hand.y = e.clientY;
    const wasOver = hand.over;
    hand.over = hand.shown && hand.r > 0 && Math.hypot(e.clientX - hand.cx, e.clientY - hand.cy) < hand.r * 1.04;
    if (hand.over !== wasOver) document.documentElement.classList.toggle('on-globe', hand.over);
    if (hand.over && wasOver) {
      hand.vYaw = dx / hand.r;
      hand.vPitch = dy / hand.r;
      hand.yaw += hand.vYaw;
      hand.pitch = THREE.MathUtils.clamp(hand.pitch + hand.vPitch, -0.75, 0.6);
      hand.idle = 0;
    }
  });

  return {
    group,
    // p: scroll progress. The globe is only part of the opening.
    update(p, time, camera, sunDir, pixelHeight, reduced, dt = 0.016) {
      const wide = THREE.MathUtils.smoothstep(camera.aspect, 0.7, 1.5); // sits nearer the middle on narrow screens
      const leave = THREE.MathUtils.smoothstep(p, 0.03, 0.13);
      const fade = 1 - THREE.MathUtils.smoothstep(p, 0.06, 0.125);
      group.visible = fade > 0.001;
      hand.shown = fade > 0.5;
      if (!hand.shown && hand.over) {
        hand.over = false;
        document.documentElement.classList.remove('on-globe');
      }
      if (!group.visible) return;

      // Coast after the mouse lets go, then ease back to face the route.
      hand.idle += dt;
      if (hand.idle > 0.05) {
        hand.yaw += hand.vYaw;
        hand.pitch = THREE.MathUtils.clamp(hand.pitch + hand.vPitch, -0.75, 0.6);
        const drag = Math.pow(0.04, dt);
        hand.vYaw *= drag;
        hand.vPitch *= drag;
      }
      if (hand.idle > 2.5 && !hand.over) {
        hand.yaw = Math.atan2(Math.sin(hand.yaw), Math.cos(hand.yaw)); // the short way round
        const back = 1 - Math.pow(0.35, dt);
        hand.yaw -= hand.yaw * back;
        hand.pitch -= hand.pitch * back;
      }
      group.position.set(64, 6.6 - leave * 14, THREE.MathUtils.lerp(-43, -47, wide) - leave * 4);
      group.scale.setScalar(THREE.MathUtils.lerp(0.6, 1, wide));
      shared.uFade.value = fade;

      // Tilt the north towards the camera, and turn so the route's midpoint faces it.
      toCam.copy(camera.position).sub(group.position);
      const yaw = Math.atan2(-toCam.z, toCam.x);
      toCam.y = 0;
      toCam.normalize();
      axis.crossVectors(up, toCam).normalize();
      group.quaternion.setFromAxisAngle(axis, 0.62 + hand.pitch);
      spin.rotation.y = yaw - midLon + (reduced ? 0 : Math.sin(time * 0.12) * 0.16) - leave * 0.5 + hand.yaw;

      const scale = pixelHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
      // Where the Earth is on screen, for the mouse test above.
      const dist = camera.position.distanceTo(group.position);
      centre.copy(group.position).project(camera);
      hand.cx = (centre.x * 0.5 + 0.5) * window.innerWidth;
      hand.cy = (-centre.y * 0.5 + 0.5) * window.innerHeight;
      hand.r = (RADIUS * group.scale.x * (window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360)))) / dist;
      route.material.uniforms.uScale.value = scale;
      // The light runs the route, rests, and runs again.
      route.material.uniforms.uHead.value = reduced ? 1 : Math.min(((time * 0.22) % 1.45) / 1.0, 1.25);
      // Lit from over the viewer's right shoulder, so most of the face is in daylight with night at one edge.
      right.crossVectors(toCam, up).normalize();
      light.copy(toCam).multiplyScalar(0.55).addScaledVector(right, -0.75).addScaledVector(up, 0.35).normalize();
      body.material.uniforms.uTime.value = time;
    },
  };
}
