// Real-time volumetric clouds and sky, with flat high-resolution "matte paintings" standing in them.
//
// Two passes:
//   1. Clouds and sky are ray-marched at reduced resolution into two buffers:
//        buffer 0 = the whole view as if no painting were there
//        buffer 1 = only the cloud in front of the nearest painting
//   2. A full-resolution pass samples the paintings at full sharpness and slots them between the two,
//      so cloud drifts in front of a painting while the painting itself stays crisp.
import * as THREE from '../vendor/three.module.min.js';

function makeNoiseTexture(size = 64) {
  const data = new Uint8Array(size * size * size);
  // Deterministic so the cloudscape is the same on every visit.
  let s = 1234567;
  for (let i = 0; i < data.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    data[i] = s >>> 24;
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RedFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

const vert = /* glsl */ `
  in vec3 position;
  in vec2 uv;
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Shared by both passes: camera ray, haze colour, and where a ray meets a painting.
const common = /* glsl */ `
  precision highp float;
  precision highp sampler3D;
  in vec2 vUv;

  uniform mat4 uCamWorld;
  uniform mat4 uInvProj;
  uniform vec3 uCamPos;
  uniform vec3 uFog;

  uniform vec3 uM0Pos;   // centre of the painting's base
  uniform vec3 uM0Norm;  // unit vector from the painting towards the camera
  uniform vec2 uM0Size;  // width, height in world units
  uniform float uM0On;
  uniform vec3 uM1Pos;
  uniform vec3 uM1Norm;
  uniform vec2 uM1Size;
  uniform float uM1On;

  vec3 viewRay() {
    vec2 ndc = vUv * 2.0 - 1.0;
    vec4 v = uInvProj * vec4(ndc, 1.0, 1.0);
    return normalize((uCamWorld * vec4(normalize(v.xyz / v.w), 0.0)).xyz);
  }

  // Distance along the ray to a painting, and where on it the ray lands. Negative t means a miss.
  float matteHit(vec3 P, vec3 N, vec2 size, float on, vec3 ro, vec3 rd, out vec2 uv) {
    uv = vec2(0.0);
    if (on <= 0.001) return -1.0;
    float dn = dot(rd, N);
    if (abs(dn) < 1e-4) return -1.0;
    float t = dot(P - ro, N) / dn;
    if (t <= 0.0) return -1.0;
    vec3 hit = ro + rd * t;
    vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), N));
    uv = vec2(dot(hit - P, R) / size.x + 0.5, (hit.y - P.y) / size.y);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return -1.0;
    return t;
  }

  // Colours are stored compressed (x / (1 + x)) so bright sun and cloud survive the buffer.
  vec3 pack(vec3 c) { return c / (1.0 + c); }
  vec3 unpack(vec3 c) { return c / max(1.0 - c, 1e-3); }
`;

const cloudFrag = /* glsl */ `
  ${common}
  layout(location = 0) out vec4 outAll;
  layout(location = 1) out vec4 outFront;

  uniform sampler3D uNoise;
  uniform vec3 uSun;
  uniform vec3 uSunCol;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uAmbient;
  uniform vec3 uDrift;
  uniform float uNight;
  uniform int uSteps;
  uniform float uFrame;

  const float Y0 = -1.7;   // bottom of the cloud layer
  const float Y1 = 1.25;   // top of the cloud layer
  const float MAXD = 70.0;

  float noise(vec3 x) {
    vec3 p = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return texture(uNoise, (p + f + 0.5) / 64.0).r;
  }

  float density(vec3 p, int oct) {
    vec3 q = p * 0.17 + uDrift;
    // Large shapes: where the cloud is.
    float base = 0.62 * noise(q) + 0.38 * noise(q * 2.03 + 7.1);
    float h = (p.y - Y0) / (Y1 - Y0);
    // A solid sea low in the layer, separate towers towards the top.
    float shape = smoothstep(0.0, 0.16, h) * smoothstep(1.0, 0.28, h);
    float d = base - mix(0.70, 0.34, shape);
    if (oct > 2) {
      // Billows: rounded lumps carved into the surface, cauliflower fashion.
      vec3 r = q * 4.3 + vec3(0.0, uDrift.x * 0.6, 0.0);
      float lump = 1.0 - abs(2.0 * noise(r) - 1.0);
      d -= (1.0 - lump) * 0.085;
      if (oct > 3) {
        float fine = 1.0 - abs(2.0 * noise(r * 2.6 + 3.3) - 1.0);
        d -= (1.0 - fine) * 0.04;
      }
    }
    return clamp(d * 8.5, 0.0, 1.0);
  }

  // How much sunlight reaches p: a short march towards the sun.
  float sunlight(vec3 p) {
    float d = density(p + uSun * 0.22, 2) * 0.9
            + density(p + uSun * 0.6, 2) * 1.1
            + density(p + uSun * 1.3, 2) * 1.4;
    return exp(-d * 2.1);
  }

  vec3 skyColor(vec3 rd) {
    float y = rd.y;
    // The warm band hugs the horizon and is strongest towards the sun.
    float toward = pow(max(dot(normalize(rd.xz), normalize(uSun.xz)), 0.0), 1.5);
    vec3 low = mix(mix(uZenith * 1.6, uHorizon, 0.22), uHorizon, toward * 0.9);
    vec3 c = mix(low, mix(low, uZenith, 0.62), smoothstep(0.0, 0.085, y));
    c = mix(c, uZenith, smoothstep(0.05, 0.36, y));
    // Below the horizon, through gaps in the cloud: the dim world underneath.
    c = mix(c, uAmbient * 0.5, smoothstep(0.0, -0.22, y));
    float sd = max(dot(rd, uSun), 0.0);
    c += uSunCol * (0.22 * pow(sd, 6.0) + 0.5 * pow(sd, 60.0));
    c += uSunCol * 7.0 * smoothstep(0.99962, 0.99988, sd);
    // Stars, fading out as the sun comes up.
    vec3 g = floor(rd * 240.0);
    float star = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    c += vec3(0.85, 0.92, 1.0) * 0.6 * step(0.9978, star) * uNight * smoothstep(0.12, 0.45, y);
    return c;
  }

  void main() {
    vec3 rd = viewRay();
    vec3 ro = uCamPos;
    vec3 col = skyColor(rd);

    // Distance to the nearest painting on this ray, if any.
    vec2 unused;
    float ta0 = matteHit(uM0Pos, uM0Norm, uM0Size, uM0On, ro, rd, unused);
    float ta1 = matteHit(uM1Pos, uM1Norm, uM1Size, uM1On, ro, rd, unused);
    float tm = ta0 > 0.0 && ta1 > 0.0 ? min(ta0, ta1) : max(ta0, ta1);

    // Where the view ray passes through the cloud layer.
    float inv = 1.0 / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y);
    float ta = (Y1 - ro.y) * inv;
    float tb = (Y0 - ro.y) * inv;
    float t0 = max(min(ta, tb), 0.0);
    float t1 = min(max(ta, tb), MAXD);

    vec4 sum = vec4(0.0);
    vec4 front = vec4(0.0);
    bool snapped = tm <= 0.0;
    if (t1 > t0) {
      // The start of each ray is jittered, differently every frame, so step lines turn into fine grain.
      float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.61803);
      float t = t0 + dither * max(0.08, 0.028 * t0);
      for (int i = 0; i < 96; i++) {
        if (i >= uSteps || sum.a > 0.985 || t > t1) break;
        // Remember the cloud gathered so far at the moment the ray reaches the painting.
        if (!snapped && t >= tm) { front = sum; snapped = true; }
        float dt = max(0.08, 0.028 * t);
        vec3 p = ro + rd * t;
        float d = density(p, t < 26.0 ? 4 : 3);
        if (d > 0.01) {
          float lit = sunlight(p);
          float h = clamp((p.y - Y0) / (Y1 - Y0), 0.0, 1.0);
          float sd = max(dot(rd, uSun), 0.0);
          // Shadowed cloud takes the sky's colour; sunlit cloud takes the sun's.
          vec3 c = uAmbient * (0.28 + 0.62 * h) + uSunCol * lit * (0.78 + 1.3 * pow(sd, 4.0));
          // Silver lining on thin edges when looking towards the sun.
          c += uSunCol * pow(sd, 10.0) * 1.2 * (1.0 - d) * lit;
          // Distant cloud melts into the haze.
          c = mix(c, uFog, 1.0 - exp(-0.0011 * t * t));
          float a = clamp(d * dt * 3.6, 0.0, 1.0) * (1.0 - sum.a);
          sum.rgb += c * a;
          sum.a += a;
        }
        t += dt;
      }
    }
    if (!snapped) front = sum;

    col = col * (1.0 - sum.a) + sum.rgb;
    outAll = vec4(pack(col), 1.0);
    outFront = vec4(pack(front.rgb), front.a);
  }
`;

const finishFrag = /* glsl */ `
  ${common}
  out vec4 outColor;

  uniform sampler2D uAll;
  uniform sampler2D uFront;
  uniform sampler2D uM0Tex;
  uniform sampler2D uM1Tex;
  uniform vec2 uTexel;
  uniform float uExposure;
  uniform float uClock;   // seconds, for the moving parts of a living painting
  uniform float uM0Live;  // 1 = swaying trees and running water; 2 = lights riding up and down the towers
  uniform float uM1Live;
  // People walking on a painting: up to four paths each. Seg = start.xy, end.xy on the picture (0..1).
  // Info = how far the path bows upward mid-way, a person's height, how much of them a wall hides, how many people.
  uniform vec4 uM0Seg[4];
  uniform vec4 uM0Info[4];
  uniform vec4 uM1Seg[4];
  uniform vec4 uM1Info[4];

  float rnd(float n) { return fract(sin(n * 127.1) * 43758.5453); }

  // Tiny figures strolling to and fro along each path. Returns their colour and how much they cover this pixel.
  vec4 walkers(vec2 uv, vec4 seg[4], vec4 info[4], float aspect) {
    vec4 acc = vec4(0.0);
    for (int p = 0; p < 4; p++) {
      float n = info[p].w;
      if (n < 0.5) continue;
      vec2 a = seg[p].xy;
      vec2 b = seg[p].zw;
      float len = length((b - a) * vec2(aspect, 1.0));
      for (int i = 0; i < 6; i++) {
        if (float(i) >= n) break;
        float id = float(p) * 7.0 + float(i) + a.x * 31.0;
        float r1 = rnd(id);
        float r2 = rnd(id + 3.7);
        float r3 = rnd(id + 9.1);
        float h = info[p].y * (0.86 + 0.28 * r3);
        float pace = h * (0.75 + 0.5 * r2) / (2.0 * len);            // about one body-height a second
        float t = abs(fract(uClock * pace + r1) * 2.0 - 1.0);
        vec2 c = mix(a, b, t) + vec2(0.0, info[p].x * 4.0 * t * (1.0 - t));
        if (info[p].z > 0.0 && uv.y < c.y) continue;                   // legs hidden behind the bridge wall
        vec2 q = uv - c;
        q.x *= aspect;
        q.y += info[p].z * h;
        if (abs(q.x) > h * 0.4 || q.y < 0.0 || q.y > h * 1.15) continue;
        q.y -= abs(sin(uClock * 6.5 + r1 * 20.0)) * 0.035 * h;         // the bob of a step
        float stride = sin(uClock * 6.5 + r1 * 20.0) * 0.07 * h * (1.0 - smoothstep(0.0, 0.4 * h, q.y));
        float body = 1.0 - smoothstep(0.75, 1.05, length(vec2((q.x - stride) / (0.15 * h), (q.y - 0.43 * h) / (0.43 * h))));
        float head = 1.0 - smoothstep(0.7, 1.1, length(q - vec2(0.0, 0.93 * h)) / (0.115 * h));
        vec3 cloth = r3 < 0.25 ? vec3(0.13, 0.19, 0.38) : r3 < 0.5 ? vec3(0.62, 0.17, 0.15) : r3 < 0.75 ? vec3(0.86, 0.8, 0.68) : vec3(0.1, 0.4, 0.42);
        if (q.y < 0.42 * h) cloth = mix(cloth, vec3(0.12, 0.11, 0.14), 0.75); // trousers
        vec3 rgb = mix(cloth, vec3(0.3, 0.2, 0.15), head);
        rgb *= 0.82 + 0.36 * smoothstep(0.1, -0.1, q.x / h);            // lit from the left, like the town
        float cover = max(body, head);
        acc.rgb = mix(acc.rgb, rgb, cover);
        acc.a = max(acc.a, cover);
      }
    }
    return acc;
  }

  // Five taps: softens the grain left by the low-resolution cloud pass.
  vec4 soft(sampler2D tex) {
    vec4 c = texture(tex, vUv) * 0.4;
    c += texture(tex, vUv + uTexel * vec2( 0.75,  0.75)) * 0.15;
    c += texture(tex, vUv + uTexel * vec2(-0.75,  0.75)) * 0.15;
    c += texture(tex, vUv + uTexel * vec2( 0.75, -0.75)) * 0.15;
    c += texture(tex, vUv + uTexel * vec2(-0.75, -0.75)) * 0.15;
    return c;
  }

  // A painting's colour on this ray, hazed by distance. Returned premultiplied by its opacity.
  vec4 paint(sampler2D tex, vec2 uv, float t, float on, float live, vec4 seg[4], vec4 info[4], float aspect) {
    if (t <= 0.0) return vec4(0.0);
    vec4 s = texture(tex, uv);
    if (live > 1.5) {
      // Lifts: wherever the paint is lit gold, bright cars of light travel up some lanes and down others.
      float gold = smoothstep(0.1, 0.28, s.r - s.b) * smoothstep(0.55, 0.82, s.r);
      float lane = floor(uv.x * 64.0);
      float way = mod(lane, 2.0) < 0.5 ? 1.0 : -1.0;
      float w = fract(uv.y * 2.6 - way * uClock * (0.16 + 0.12 * rnd(lane)) + rnd(lane + 5.0));
      float car = smoothstep(0.0, 0.05, w) * smoothstep(0.2, 0.05, w);
      float w2 = fract(uv.y * 2.6 + way * uClock * 0.11 + rnd(lane + 11.0));
      car += 0.6 * smoothstep(0.0, 0.04, w2) * smoothstep(0.14, 0.04, w2);
      s.rgb = s.rgb * (1.0 - 0.18 * gold) + vec3(1.0, 0.86, 0.55) * car * gold * 0.75;
    } else if (live > 0.5) {
      // Leaves: wherever the paint is green, nudge it to and fro as if in a breeze.
      float leaf = smoothstep(0.02, 0.12, s.g - max(s.r * 0.98, s.b * 1.2));
      if (leaf > 0.0) {
        vec2 sway = vec2(sin(uClock * 1.5 + uv.y * 46.0 + uv.x * 21.0), 0.5 * cos(uClock * 1.2 + uv.x * 38.0));
        vec4 moved = texture(tex, uv + sway * 0.0017 * leaf);
        s.rgb = mix(s.rgb, moved.rgb, leaf * moved.a);
      }
      float lum = dot(s.rgb, vec3(0.3, 0.55, 0.15));
      float sat = max(s.r, max(s.g, s.b)) - min(s.r, min(s.g, s.b));
      // Falling water: pale, colourless paint low on the island gets streaks that run downwards.
      float fall = smoothstep(0.5, 0.72, lum) * (1.0 - smoothstep(0.1, 0.22, sat)) * (1.0 - smoothstep(0.42, 0.5, uv.y));
      float streak = sin(uv.x * 560.0 + sin(uv.y * 31.0) * 1.6) * sin(uv.y * 64.0 + uClock * 7.5 + sin(uv.x * 150.0) * 3.0);
      s.rgb *= 1.0 + 0.2 * streak * fall;
      // Still water: blue-green paint glints as ripples cross it.
      float pool = smoothstep(0.03, 0.12, min(s.b, s.g) - s.r) * smoothstep(0.32, 0.4, uv.y);
      float ripple = sin(uv.x * 240.0 + uClock * 1.7 + sin(uv.y * 200.0 + uClock * 0.9) * 2.0) * sin(uv.y * 310.0 - uClock * 1.3);
      s.rgb += vec3(0.16, 0.15, 0.1) * max(ripple, 0.0) * pool;
    }
    vec4 folk = walkers(uv, seg, info, aspect);
    s.rgb = mix(s.rgb, folk.rgb, folk.a * step(0.5, s.a));
    vec3 rgb = pow(s.rgb, vec3(2.2));
    rgb = mix(rgb, uFog, 1.0 - exp(-0.00032 * t * t));
    float a = s.a * on;
    return vec4(rgb * a, a);
  }

  void main() {
    vec3 rd = viewRay();
    vec3 all = unpack(soft(uAll).rgb);

    vec2 uv0;
    vec2 uv1;
    float t0 = matteHit(uM0Pos, uM0Norm, uM0Size, uM0On, uCamPos, rd, uv0);
    float t1 = matteHit(uM1Pos, uM1Norm, uM1Size, uM1On, uCamPos, rd, uv1);
    vec3 col = all;
    if (t0 > 0.0 || t1 > 0.0) {
      vec4 p0 = paint(uM0Tex, uv0, t0, uM0On, uM0Live, uM0Seg, uM0Info, uM0Size.x / uM0Size.y);
      vec4 p1 = paint(uM1Tex, uv1, t1, uM1On, uM1Live, uM1Seg, uM1Info, uM1Size.x / uM1Size.y);
      // Nearer painting over the farther one.
      bool zeroNear = t0 > 0.0 && (t1 <= 0.0 || t0 < t1);
      vec4 pn = zeroNear ? p0 : p1;
      vec4 pf = zeroNear ? p1 : p0;
      vec4 m = vec4(pn.rgb + pf.rgb * (1.0 - pn.a), pn.a + pf.a * (1.0 - pn.a));
      vec4 f = soft(uFront);
      vec3 frontCol = unpack(f.rgb);
      // Cloud in front, then the painting, and the untouched view wherever the painting is clear.
      col = all * (1.0 - m.a) + frontCol * m.a + m.rgb * (1.0 - f.a);
    }

    // Filmic tone curve and gamma.
    col *= uExposure;
    col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
    // A little noise hides banding in the smooth sky gradient.
    col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
    outColor = vec4(col, 1.0);
  }
`;

export function createClouds(renderer) {
  // One set of uniforms shared by both passes.
  const uniforms = {
    uNoise: { value: makeNoiseTexture() },
    uCamWorld: { value: new THREE.Matrix4() },
    uInvProj: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uSun: { value: new THREE.Vector3(1, 0.1, 0) },
    uSunCol: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uAmbient: { value: new THREE.Color() },
    uFog: { value: new THREE.Color() },
    uDrift: { value: new THREE.Vector3() },
    uNight: { value: 1 },
    uExposure: { value: 1 },
    uSteps: { value: 48 },
    uFrame: { value: 0 },
    uM0Tex: { value: null },
    uM0Pos: { value: new THREE.Vector3() },
    uM0Norm: { value: new THREE.Vector3(0, 0, 1) },
    uM0Size: { value: new THREE.Vector2(1, 1) },
    uM0On: { value: 0 },
    uM0Live: { value: 0 },
    uM0Seg: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
    uM0Info: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
    uM1Seg: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
    uM1Info: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
    uM1Live: { value: 0 },
    uClock: { value: 0 },
    uM1Tex: { value: null },
    uM1Pos: { value: new THREE.Vector3() },
    uM1Norm: { value: new THREE.Vector3(0, 0, 1) },
    uM1Size: { value: new THREE.Vector2(1, 1) },
    uM1On: { value: 0 },
    uAll: { value: null },
    uFront: { value: null },
    uTexel: { value: new THREE.Vector2(1, 1) },
  };

  // Half-float buffers keep the sky gradient smooth; fall back to 8-bit where they are not supported.
  const gl = renderer.getContext();
  const floatOk = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  const target = new THREE.WebGLRenderTarget(4, 4, {
    count: 2,
    depthBuffer: false,
    type: floatOk ? THREE.HalfFloatType : THREE.UnsignedByteType,
  });
  for (const tex of target.textures) tex.minFilter = tex.magFilter = THREE.LinearFilter;
  uniforms.uAll.value = target.textures[0];
  uniforms.uFront.value = target.textures[1];

  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const make = (fragmentShader) => {
    const mesh = new THREE.Mesh(
      quadGeo,
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: vert,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
      })
    );
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    return scene;
  };
  const cloudScene = make(cloudFrag);
  const finishScene = make(finishFrag);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    uniforms,
    setSize(w, h) {
      target.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)));
      uniforms.uTexel.value.set(1 / target.width, 1 / target.height);
    },
    render(camera) {
      uniforms.uCamWorld.value.copy(camera.matrixWorld);
      uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      uniforms.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      uniforms.uFrame.value = (uniforms.uFrame.value + 1) % 64;
      renderer.setRenderTarget(target);
      renderer.render(cloudScene, ortho);
      renderer.setRenderTarget(null);
      renderer.render(finishScene, ortho);
    },
  };
}
