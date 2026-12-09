// The software constellation at the end of the flight: one glowing cluster per product round a
// central hub, joined by threads of light, with bright pulses (the "agents") running the threads.
// Each cluster has a name tag drawn as ordinary HTML, so it stays sharp and can be clicked.
import * as THREE from '../vendor/three.module.min.js';

const DOT_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;
  attribute float aNode;
  uniform float uTime, uArrive, uScale, uHot;
  uniform vec3 uHub;
  varying float vAlpha;
  varying float vSeed;
  varying float vHot;
  void main() {
    // Each cluster blooms out of the hub as the plane arrives, the far dots last.
    float grow = smoothstep(aSeed * 0.45, 0.55 + aSeed * 0.45, uArrive);
    vec3 p = mix(uHub, position, grow);
    p += 0.035 * vec3(sin(uTime * 0.7 + aSeed * 40.0), cos(uTime * 0.6 + aSeed * 31.0), sin(uTime * 0.5 + aSeed * 17.0));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float twinkle = 0.72 + 0.28 * sin(uTime * (1.2 + aSeed * 2.5) + aSeed * 60.0);
    vHot = 1.0 - step(0.5, abs(aNode - uHot));
    vAlpha = uArrive * twinkle * (0.55 + 0.45 * vHot);
    vSeed = aSeed;
    gl_PointSize = aSize * (1.0 + 0.35 * vHot) * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const DOT_FRAG = /* glsl */ `
  uniform vec3 uCool, uWarm;
  varying float vAlpha;
  varying float vSeed;
  varying float vHot;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float core = smoothstep(0.45, 0.0, d);
    float haze = smoothstep(1.0, 0.0, d);
    vec3 col = mix(uCool, uWarm, vSeed) + vec3(0.25, 0.2, 0.1) * vHot;
    gl_FragColor = vec4(col * (core * 1.1 + haze * 0.28), 1.0) * vAlpha;
  }
`;
const LINE_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uArrive;
  uniform vec3 uHub;
  varying float vA;
  void main() {
    float grow = smoothstep(aSeed * 0.45, 0.55 + aSeed * 0.45, uArrive);
    vA = grow * uArrive;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(uHub, position, grow), 1.0);
  }
`;
const LINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStrength;
  varying float vA;
  void main() { gl_FragColor = vec4(uColor * uStrength * vA, 1.0); }
`;

// A fixed stream of numbers, so the constellation is the same on every visit.
function stream(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/**
 * nodes: [{ name, href (optional), tint }] - the first entry is the hub, the rest ring round it.
 * tagLayer: the HTML element the name tags are added to.
 */
export function createConstellation(nodes, tagLayer) {
  const rand = stream(20261209);
  const gauss = () => (rand() + rand() + rand() + rand() - 2) / 2;
  const group = new THREE.Group();
  const hub = new THREE.Vector3(0, 0, 0);
  const ring = nodes.length - 1;
  const centres = nodes.map((n, i) => {
    if (i === 0) return hub.clone();
    const a = Math.PI / 2 + ((i - 1) / ring) * Math.PI * 2;
    return new THREE.Vector3(gauss() * 0.9, Math.sin(a) * 2.4, Math.cos(a) * 3.05);
  });

  // Dots
  const PER = 340;
  const pos = [];
  const size = [];
  const seed = [];
  const node = [];
  const tint = [];
  const dots = [];
  centres.forEach((c, i) => {
    const count = i === 0 ? 140 : PER;
    const spread = i === 0 ? 0.42 : 0.72;
    const mine = [];
    for (let k = 0; k < count; k++) {
      const v = new THREE.Vector3(gauss(), gauss() * 0.8, gauss()).multiplyScalar(spread).add(c);
      mine.push(v);
      pos.push(v.x, v.y, v.z);
      const s = rand();
      size.push(k < 8 ? 0.46 : 0.1 + 0.2 * s * s);
      seed.push(rand());
      node.push(i);
    }
    dots.push(mine);
  });
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  dotGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  dotGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  dotGeo.setAttribute('aNode', new THREE.Float32BufferAttribute(node, 1));
  const shared = { uTime: { value: 0 }, uArrive: { value: 0 }, uHub: { value: hub } };
  const dotMat = new THREE.ShaderMaterial({
    vertexShader: DOT_VERT,
    fragmentShader: DOT_FRAG,
    uniforms: {
      ...shared,
      uScale: { value: 800 },
      uHot: { value: -1 },
      uCool: { value: new THREE.Color('#ff6a2b') },
      uWarm: { value: new THREE.Color('#ffd98a') },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  // A pool of dusk behind everything, so the lights read against the bright horizon.
  const shadeCanvas = document.createElement('canvas');
  shadeCanvas.width = shadeCanvas.height = 128;
  const sg = shadeCanvas.getContext('2d');
  const grad = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(30,8,3,0.82)');
  grad.addColorStop(0.55, 'rgba(30,8,3,0.5)');
  grad.addColorStop(1, 'rgba(30,8,3,0)');
  sg.fillStyle = grad;
  sg.fillRect(0, 0, 128, 128);
  const shade = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(shadeCanvas), transparent: true, depthWrite: false }));
  shade.scale.set(17, 12, 1);
  shade.position.set(1.5, 0, 0);
  shade.renderOrder = -1;
  group.add(shade);

  const points = new THREE.Points(dotGeo, dotMat);
  points.frustumCulled = false;
  group.add(points);

  // Threads: each dot to a near neighbour inside its cluster, and each cluster to the hub.
  const lp = [];
  const ls = [];
  dots.forEach((mine) => {
    mine.forEach((a, k) => {
      let best = -1;
      let bestD = 1e9;
      for (let j = 0; j < 9; j++) {
        const o = Math.floor(rand() * mine.length);
        const d = a.distanceToSquared(mine[o]);
        if (o !== k && d < bestD) {
          bestD = d;
          best = o;
        }
      }
      if (best < 0 || k % 3 === 2) return;
      const b = mine[best];
      const s = rand();
      lp.push(a.x, a.y, a.z, b.x, b.y, b.z);
      ls.push(s, s);
    });
  });
  const routes = [];
  for (let i = 1; i < centres.length; i++) {
    const mid = hub.clone().lerp(centres[i], 0.5).add(new THREE.Vector3(0.5 + rand() * 0.4, gauss() * 0.3, gauss() * 0.3));
    const curve = new THREE.QuadraticBezierCurve3(hub, mid, centres[i]);
    routes.push(curve);
    const pts = curve.getPoints(28);
    for (let k = 0; k < pts.length - 1; k++) {
      lp.push(pts[k].x, pts[k].y, pts[k].z, pts[k + 1].x, pts[k + 1].y, pts[k + 1].z);
      ls.push(k / 60, (k + 1) / 60);
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  lineGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(ls, 1));
  const lines = new THREE.LineSegments(
    lineGeo,
    new THREE.ShaderMaterial({
      vertexShader: LINE_VERT,
      fragmentShader: LINE_FRAG,
      uniforms: { ...shared, uColor: { value: new THREE.Color('#ffb060') }, uStrength: { value: 0.3 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  lines.frustumCulled = false;
  group.add(lines);

  // Agents: bright pulses that run out from the hub to a product and back.
  const AGENTS = routes.length * 2;
  const agentPos = new Float32Array(AGENTS * 3);
  const agentGeo = new THREE.BufferGeometry();
  agentGeo.setAttribute('position', new THREE.BufferAttribute(agentPos, 3));
  agentGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(new Array(AGENTS).fill(0.5), 1));
  agentGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(new Array(AGENTS).fill(0), 1));
  agentGeo.setAttribute('aNode', new THREE.Float32BufferAttribute(new Array(AGENTS).fill(-5), 1));
  const agentMat = dotMat.clone();
  agentMat.uniforms.uCool.value = new THREE.Color('#fff1c9');
  agentMat.uniforms.uWarm.value = new THREE.Color('#fff1c9');
  agentMat.uniforms.uHub = shared.uHub;
  const agents = new THREE.Points(agentGeo, agentMat);
  agents.frustumCulled = false;
  group.add(agents);
  const agentInfo = Array.from({ length: AGENTS }, (_, i) => ({ route: i % routes.length, phase: rand(), pace: 0.11 + rand() * 0.07 }));

  // Name tags
  const tags = nodes.map((n, i) => {
    const el = document.createElement(n.href ? 'a' : 'span');
    el.className = 'tag' + (i === 0 ? ' tag-hub' : '');
    el.textContent = n.name;
    if (n.href) {
      el.href = n.href;
      if (/^https?:/.test(n.href)) {
        el.target = '_blank'; // other sites open in a new tab; our own pages stay in this one
        el.rel = 'noopener';
      }
    }
    el.addEventListener('pointerenter', () => (hot = i));
    el.addEventListener('pointerleave', () => (hot = -1));
    el.addEventListener('focus', () => (hot = i));
    el.addEventListener('blur', () => (hot = -1));
    tagLayer.appendChild(el);
    return el;
  });
  let hot = -1;
  const v = new THREE.Vector3();

  return {
    group,
    update(arrive, time, camera, pixelHeight, reduced, onStage = true) {
      group.visible = arrive > 0.001;
      tagLayer.style.opacity = String(THREE.MathUtils.smoothstep(arrive, 0.75, 1));
      // Tags go away with the flight, so they cannot sit unseen over the sections below and catch clicks.
      tagLayer.style.visibility = arrive > 0.75 && onStage ? 'visible' : 'hidden';
      if (!group.visible) return;
      const t = reduced ? 0 : time;
      shared.uTime.value = t;
      shared.uArrive.value = arrive;
      shade.material.opacity = arrive;
      const scale = pixelHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
      dotMat.uniforms.uScale.value = scale;
      dotMat.uniforms.uHot.value = hot;
      agentMat.uniforms.uScale.value = scale;
      agentMat.uniforms.uTime.value = 0;
      agentMat.uniforms.uArrive.value = arrive >= 0.999 ? 1 : 0;
      group.rotation.x = reduced ? 0 : Math.sin(time * 0.17) * 0.05;
      group.rotation.y = reduced ? 0 : Math.sin(time * 0.13) * 0.1;

      agentInfo.forEach((a, i) => {
        const u = Math.abs((((t * a.pace + a.phase) % 1) * 2) - 1); // out and back
        routes[a.route].getPoint(u, v);
        agentPos.set([v.x, v.y, v.z], i * 3);
      });
      agentGeo.attributes.position.needsUpdate = true;

      // Pin each tag beside its cluster.
      group.updateMatrixWorld();
      centres.forEach((c, i) => {
        v.copy(c).applyMatrix4(group.matrixWorld).project(camera);
        const x = (v.x * 0.5 + 0.5) * window.innerWidth;
        const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
        tags[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      });
    },
  };
}
