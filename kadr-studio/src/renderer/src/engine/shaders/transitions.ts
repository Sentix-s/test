/**
 * All transitions in one shader, selected by uKind (see shared registry).
 * uA = outgoing layer, uB = incoming layer (both premultiplied, comp space).
 * Params are passed in declaration order as uP[0..3].
 */
export const TRANSITION_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uP0, uP1, uP2, uP3;
uniform float uProgress;
uniform int uKind;
uniform vec2 uRes;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
vec3 hueRgb(float h) { return clamp(abs(mod(h * 6.0 + vec3(0, 4, 2), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
bool inside(vec2 uv) { return uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0; }
vec4 A(vec2 uv) { return inside(uv) ? texture(uA, uv) : vec4(0.0); }
vec4 B(vec2 uv) { return inside(uv) ? texture(uB, uv) : vec4(0.0); }
vec2 dirVec(float d) {
  int i = int(d + 0.5);
  if (i == 0) return vec2(-1.0, 0.0);
  if (i == 1) return vec2(1.0, 0.0);
  if (i == 2) return vec2(0.0, 1.0);
  return vec2(0.0, -1.0);
}
vec4 blurA(vec2 uv, float r) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 2.399963;
    float rr = sqrt(float(i) / 16.0) * r;
    acc += A(uv + vec2(cos(a), sin(a)) * rr);
  }
  return acc / 16.0;
}
vec4 blurB(vec2 uv, float r) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 2.399963;
    float rr = sqrt(float(i) / 16.0) * r;
    acc += B(uv + vec2(cos(a), sin(a)) * rr);
  }
  return acc / 16.0;
}
vec2 rot(vec2 p, float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)) * p; }
float sdHeart(vec2 p) {
  p.y = -p.y + 0.5; p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
  return sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)), dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
float sdStar(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  float asp = uRes.x / uRes.y;
  vec2 uv = vUv;
  vec4 a = A(uv), b = B(uv);
  vec4 o;
  float ep = p * p * (3.0 - 2.0 * p); // smoothstep easing
  if (uKind == 0) o = mix(a, b, ep);
  else if (uKind == 1 || uKind == 2) {
    vec4 mid = uKind == 1 ? vec4(0, 0, 0, 1) : vec4(1);
    o = p < 0.5 ? mix(a, mid, smoothstep(0.0, 0.5, p)) : mix(mid, b, smoothstep(0.5, 1.0, p));
  } else if (uKind == 3) {
    float r = sin(p * 3.14159) * 0.03 * uP0;
    o = mix(blurA(uv, r), blurB(uv, r), ep);
  } else if (uKind == 4) { // slide: B slides over A
    vec2 d = dirVec(uP0);
    vec2 off = -d * (1.0 - ep);
    vec4 bb = B(uv - off);
    o = bb + a * (1.0 - bb.a);
  } else if (uKind == 5) { // push
    vec2 d = dirVec(uP0);
    vec4 aa = A(uv - d * ep);
    vec4 bb = B(uv - d * ep + d);
    o = bb + aa * (1.0 - bb.a);
  } else if (uKind == 6) { // whip pan
    vec2 d = dirVec(uP0);
    float sp = smoothstep(0.0, 1.0, p);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 12; i++) {
      float s = sp + (float(i) / 12.0 - 0.5) * 0.25 * sin(p * 3.14159);
      vec4 aa = A(uv - d * s);
      vec4 bb = B(uv - d * s + d);
      acc += bb + aa * (1.0 - bb.a);
    }
    o = acc / 12.0;
  } else if (uKind == 7) { // wipe
    vec2 d = dirVec(uP0);
    float x = d.x != 0.0 ? (d.x < 0.0 ? 1.0 - uv.x : uv.x) : (d.y > 0.0 ? uv.y : 1.0 - uv.y);
    float s = uP1 + 1e-3;
    float m = smoothstep(p * (1.0 + s) - s, p * (1.0 + s), 1.0 - x);
    o = mix(a, b, 1.0 - m);
  } else if (uKind == 8) {
    float x = (uv.x + (1.0 - uv.y)) * 0.5;
    float s = uP0 + 1e-3;
    o = mix(a, b, smoothstep(x - s, x, p * (1.0 + s)));
  } else if (uKind == 9) { // iris
    float r = length((uv - 0.5) * vec2(asp, 1.0));
    float R = ep * length(vec2(asp, 1.0)) * 0.5 * 1.05;
    o = mix(a, b, 1.0 - smoothstep(R - uP0, R, r));
  } else if (uKind == 10) { // clock
    vec2 q = (uv - 0.5) * vec2(asp, 1.0);
    float ang = fract(atan(q.x, q.y) / 6.28318 + 0.5);
    o = mix(a, b, smoothstep(ang - uP0, ang, p * (1.0 + uP0)));
  } else if (uKind == 11) { // blinds
    float f = fract(uv.x * max(2.0, uP0));
    o = mix(a, b, step(f, ep));
  } else if (uKind == 12 || uKind == 13) { // zoom in / out
    float s = uP0;
    if (uKind == 12) {
      vec4 aa = A((uv - 0.5) / (1.0 + ep * 2.0 * s) + 0.5);
      vec4 bb = B((uv - 0.5) * (1.0 + (1.0 - ep) * s) + 0.5);
      o = mix(aa, bb, smoothstep(0.35, 0.65, p));
    } else {
      vec4 aa = A((uv - 0.5) * (1.0 + ep * s) + 0.5);
      vec4 bb = B((uv - 0.5) / (1.0 + (1.0 - ep) * 2.0 * s) + 0.5);
      o = mix(aa, bb, smoothstep(0.35, 0.65, p));
    }
  } else if (uKind == 14) { // spin
    float ang = uP0 * 6.28318 * ep;
    float z = 1.0 + sin(p * 3.14159) * 0.6;
    vec2 q = rot((uv - 0.5) * vec2(asp, 1.0) * z, ang) / vec2(asp, 1.0) + 0.5;
    o = mix(A(q), B(q), smoothstep(0.4, 0.6, p));
  } else if (uKind == 15) { // glitch
    float k = sin(p * 3.14159) * uP0;
    float t = floor(p * 24.0);
    vec2 blk = floor(uv * vec2(16.0, 24.0));
    float r = hash(blk + t);
    vec2 off = vec2((hash(blk + t + 1.0) - 0.5) * 0.2 * k * step(0.7, r), 0.0);
    vec4 src = p < 0.5 ? A(uv + off) : B(uv + off);
    float sh = 0.02 * k;
    vec4 rr = p < 0.5 ? A(uv + off + vec2(sh, 0)) : B(uv + off + vec2(sh, 0));
    vec4 bb = p < 0.5 ? A(uv + off - vec2(sh, 0)) : B(uv + off - vec2(sh, 0));
    o = vec4(rr.r, src.g, bb.b, src.a);
  } else if (uKind == 16) { // flash
    float f = exp(-pow((p - 0.5) * 7.0, 2.0)) * uP0;
    o = mix(a, b, step(0.5, p));
    o = vec4(mix(o.rgb, vec3(1.0), clamp(f, 0.0, 1.0)), max(o.a, clamp(f, 0.0, 1.0)));
  } else if (uKind == 17) { // ripple distortion
    float k = sin(p * 3.14159);
    vec2 q = (uv - 0.5) * vec2(asp, 1.0);
    float r = length(q);
    vec2 dd = normalize(q + 1e-5) * sin(r * uP1 - p * 20.0) * uP0 * k;
    o = mix(A(uv + dd), B(uv + dd), ep);
  } else if (uKind == 18 || uKind == 22) { // light leak / film burn
    float k = sin(p * 3.14159);
    vec2 q = uv * vec2(asp, 1.0);
    float n = vnoise(q * 2.5 + vec2(p * 3.0, 0.0)) * 0.6 + vnoise(q * 6.0 - p * 2.0) * 0.4;
    vec3 col = hueRgb(uP0 / 360.0) * 0.6 + vec3(0.5, 0.35, 0.2);
    o = mix(a, b, smoothstep(0.3, 0.7, p));
    float burn = uKind == 22 ? smoothstep(1.0 - k * 1.2, 1.0 - k * 0.6, n) : smoothstep(0.4, 1.0, n) * k * 1.5;
    o.rgb = mix(o.rgb, min(vec3(1.0), o.rgb + col * 1.5), clamp(burn, 0.0, 1.0));
    o.a = max(o.a, clamp(burn, 0.0, 1.0));
  } else if (uKind == 19) { // pixelate
    float k = sin(p * 3.14159);
    float cells = max(1.0, uP0 * k);
    vec2 c = cells / uRes;
    vec2 q = (floor(uv / c) + 0.5) * c;
    o = mix(A(q), B(q), step(0.5, p));
  } else if (uKind == 20) { // rgb split
    float k = sin(p * 3.14159) * uP0;
    vec4 x = mix(A(uv + vec2(k, 0)), B(uv + vec2(k, 0)), ep);
    vec4 y = mix(a, b, ep);
    vec4 z = mix(A(uv - vec2(k, 0)), B(uv - vec2(k, 0)), ep);
    o = vec4(x.r, y.g, z.b, y.a);
  } else if (uKind == 21) { // swirl
    float k = sin(p * 3.14159);
    vec2 q = (uv - 0.5) * vec2(asp, 1.0);
    float r = length(q);
    float ang = radians(uP0) * k * max(0.0, 1.0 - r * 1.4);
    q = rot(q, ang) / vec2(asp, 1.0) + 0.5;
    o = mix(A(q), B(q), ep);
  } else if (uKind == 23 || uKind == 24) { // heart / star reveal
    vec2 q = (uv - 0.5) * vec2(asp, 1.0) / max(1e-3, ep * 1.6);
    float d = uKind == 23 ? sdHeart(vec2(q.x, -q.y) * 1.2) : sdStar(vec2(q.x, -q.y), 0.9, 0.45);
    o = mix(a, b, 1.0 - smoothstep(-0.02, 0.02, d));
    if (p >= 0.999) o = b;
  } else if (uKind == 25) { // stretch
    vec2 d = dirVec(uP0);
    float s = ep;
    vec2 q = uv;
    if (d.x != 0.0) q.x = d.x < 0.0 ? uv.x / max(1e-3, 1.0 - s) : (uv.x - s) / max(1e-3, 1.0 - s);
    else q.y = d.y > 0.0 ? uv.y / max(1e-3, 1.0 - s) : (uv.y - s) / max(1e-3, 1.0 - s);
    vec2 r = uv;
    if (d.x != 0.0) r.x = d.x < 0.0 ? (uv.x - (1.0 - s)) / max(1e-3, s) : uv.x / max(1e-3, s);
    else r.y = d.y > 0.0 ? (uv.y - (1.0 - s)) / max(1e-3, s) : uv.y / max(1e-3, s);
    vec4 aa = A(q), bb = B(r);
    o = bb + aa * (1.0 - bb.a);
  } else if (uKind == 26) { // shake
    float k = sin(p * 3.14159) * uP0;
    vec2 off = vec2(vnoise(vec2(p * 40.0, 0.0)) - 0.5, vnoise(vec2(0.0, p * 40.0)) - 0.5) * 0.12 * k;
    o = mix(A(uv + off), B(uv + off), smoothstep(0.4, 0.6, p));
  } else if (uKind == 27) { // cube rotate (2.5D)
    vec2 d = dirVec(uP0);
    float ang = ep * 1.5708;
    vec4 res = vec4(0.0);
    if (d.y == 0.0) {
      float dirs = -d.x;
      float wa = cos(ang), wb = sin(ang);
      float xa = dirs > 0.0 ? uv.x / max(wa, 1e-3) : (uv.x - (1.0 - wa)) / max(wa, 1e-3);
      float xb = dirs > 0.0 ? (uv.x - wa) / max(wb, 1e-3) : uv.x / max(wb, 1e-3);
      float persp = 1.0 + 0.15 * sin(ang * 2.0);
      vec2 qa = vec2(xa, (uv.y - 0.5) * persp + 0.5);
      vec2 qb = vec2(xb, (uv.y - 0.5) * persp + 0.5);
      bool inA = dirs > 0.0 ? uv.x < wa : uv.x > 1.0 - wa;
      res = inA ? A(qa) * (0.6 + 0.4 * wa) : B(qb) * (0.6 + 0.4 * wb);
    } else {
      float dirs = d.y;
      float wa = cos(ang), wb = sin(ang);
      float ya = dirs > 0.0 ? (uv.y - (1.0 - wa)) / max(wa, 1e-3) : uv.y / max(wa, 1e-3);
      float yb = dirs > 0.0 ? uv.y / max(wb, 1e-3) : (uv.y - wa) / max(wb, 1e-3);
      bool inA = dirs > 0.0 ? uv.y > 1.0 - wa : uv.y < wa;
      res = inA ? A(vec2(uv.x, ya)) * (0.6 + 0.4 * wa) : B(vec2(uv.x, yb)) * (0.6 + 0.4 * wb);
    }
    o = res;
  } else if (uKind == 28) { // luma burn
    float l = a.a > 0.0 ? dot(a.rgb / a.a, LUMA) : 0.0;
    o = mix(a, b, smoothstep(l - uP0, l + uP0, p * (1.0 + 2.0 * uP0) - uP0));
  } else if (uKind == 29) { // split open
    float c = uP0 > 0.5 ? abs(uv.x - 0.5) : abs(uv.y - 0.5);
    float open = ep * 0.5;
    if (c < open) o = b;
    else {
      vec2 q = uv;
      if (uP0 > 0.5) q.x = uv.x < 0.5 ? uv.x + open : uv.x - open;
      else q.y = uv.y < 0.5 ? uv.y + open : uv.y - open;
      o = A(q);
      o = o + b * (1.0 - o.a);
    }
  } else o = mix(a, b, p);
  outColor = o;
}`
