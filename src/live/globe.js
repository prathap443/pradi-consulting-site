// The globe on the opening screen: continents as dots, and a lit route from Hyderabad to London.
// It hangs in the sky ahead of the plane, half sunk in the clouds, and falls away as the flight begins.
import * as THREE from '../vendor/three.module.min.js';
import { LAND } from './globe-land.js';

const RADIUS = 12.5;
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
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vW = world.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const BODY_FRAG = /* glsl */ `
  uniform vec3 uBody, uRim, uSunDir;
  uniform float uFade, uSink0, uSink1;
  varying vec3 vN;
  varying vec3 vW;
  void main() {
    vec3 n = normalize(vN);
    float f = 1.0 - max(dot(n, normalize(cameraPosition - vW)), 0.0);
    float rim = pow(f, 2.6);
    float lit = 0.5 + 0.5 * dot(n, uSunDir);
    vec3 col = mix(uBody * (0.7 + 0.5 * lit), uRim, rim * (0.3 + 0.7 * lit));
    float a = (0.9 + 0.1 * rim) * smoothstep(uSink0, uSink1, vW.y) * uFade;
    gl_FragColor = vec4(col, a);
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

  // The body: a dark sphere with a lit rim, so the dots read against the bright sky.
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS * 0.994, 96, 64),
    new THREE.ShaderMaterial({
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...shared,
        uBody: { value: new THREE.Color('#3a2470') },
        uRim: { value: new THREE.Color('#ffd9a0') },
        uSunDir: { value: new THREE.Vector3(1, 0.2, 0) },
      },
    })
  );
  body.renderOrder = 1;
  group.add(body);

  // Land
  const raw = atob(LAND);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const ll = new Int16Array(bytes.buffer);
  const count = ll.length / 2;
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const tNone = new Float32Array(count).fill(-1);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    onSphere(ll[i * 2] / 100, ll[i * 2 + 1] / 100, RADIUS, v);
    pos.set([v.x, v.y, v.z], i * 3);
    size[i] = 0.2;
  }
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
  const land = points(pos, size, tNone, dotUniforms('#fff3dc', '#fff3dc', 0.92), THREE.NormalBlending);
  land.renderOrder = 2;
  spin.add(land);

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
    v.multiplyScalar(RADIUS * (1.012 + 0.16 * Math.sin(Math.PI * t)));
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

  return {
    group,
    // p: scroll progress. The globe is only part of the opening.
    update(p, time, camera, sunDir, pixelHeight, reduced) {
      const wide = THREE.MathUtils.smoothstep(camera.aspect, 0.7, 1.5); // sits nearer the middle on narrow screens
      const leave = THREE.MathUtils.smoothstep(p, 0.03, 0.13);
      const fade = 1 - THREE.MathUtils.smoothstep(p, 0.06, 0.125);
      group.visible = fade > 0.001;
      if (!group.visible) return;
      group.position.set(64, 6.6 - leave * 14, THREE.MathUtils.lerp(-43, -47, wide) - leave * 4);
      group.scale.setScalar(THREE.MathUtils.lerp(0.6, 1, wide));
      shared.uFade.value = fade;

      // Tilt the north towards the camera, and turn so the route's midpoint faces it.
      toCam.copy(camera.position).sub(group.position);
      const yaw = Math.atan2(-toCam.z, toCam.x);
      toCam.y = 0;
      toCam.normalize();
      axis.crossVectors(up, toCam).normalize();
      group.quaternion.setFromAxisAngle(axis, 0.62);
      spin.rotation.y = yaw - midLon + (reduced ? 0 : Math.sin(time * 0.12) * 0.16) - leave * 0.5;

      const scale = pixelHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
      land.material.uniforms.uScale.value = scale;
      route.material.uniforms.uScale.value = scale;
      // The light runs the route, rests, and runs again.
      route.material.uniforms.uHead.value = reduced ? 1 : Math.min(((time * 0.22) % 1.45) / 1.0, 1.25);
      body.material.uniforms.uSunDir.value.copy(sunDir);
    },
  };
}
