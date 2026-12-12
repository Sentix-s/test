/**
 * Comp-space effect shaders. Single-pass effects get `uTex` (premultiplied
 * layer), `uRes` (px), `uTime` (clip-local s) and one uniform per parameter
 * named `u_<param>`. Multi-pass effects (blur, glow, shadow, tilt-shift) are
 * composed in the compositor from the BLUR / helper shaders below.
 */

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float hash1(float n) { return fract(sin(n) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
vec4 tx(vec2 uv) { return texture(uTex, clamp(uv, 0.0, 1.0)); }
vec4 txb(vec2 uv) { return (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? vec4(0.0) : texture(uTex, uv); }
vec3 hueRgb(float h) { return clamp(abs(mod(h * 6.0 + vec3(0, 4, 2), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
`

const fs = (uniforms: string, body: string) => `${HEAD}\n${uniforms}\nvoid main() {\n${body}\n}`

export const EFFECT_SHADERS: Record<string, string> = {
  motionBlur: fs(
    'uniform float u_strength; uniform float u_angle;',
    `vec2 dir = vec2(cos(radians(u_angle)), sin(radians(u_angle))) * u_strength / uRes * 1.2;
     vec4 acc = vec4(0.0);
     for (int i = -12; i <= 12; i++) acc += tx(vUv + dir * float(i) / 12.0);
     outColor = acc / 25.0;`
  ),
  zoomBlur: fs(
    'uniform float u_strength; uniform float u_cx; uniform float u_cy;',
    `vec2 c = vec2(u_cx, 1.0 - u_cy);
     vec2 d = (vUv - c) * u_strength / 100.0 * 0.5;
     vec4 acc = vec4(0.0);
     for (int i = 0; i < 24; i++) acc += tx(vUv - d * float(i) / 24.0);
     outColor = acc / 24.0;`
  ),
  lightLeak: fs(
    'uniform float u_intensity; uniform float u_hue; uniform float u_speed;',
    `vec4 c = tx(vUv);
     float t = uTime * u_speed;
     vec2 p = vUv * vec2(uRes.x / uRes.y, 1.0);
     float n = vnoise(p * 1.4 + vec2(t * 0.6, t * 0.25)) * 0.6 + vnoise(p * 3.0 - vec2(t * 0.3, 0.0)) * 0.4;
     float edge = smoothstep(0.35, 1.0, 1.0 - vUv.x + 0.4 * sin(t + vUv.y * 2.0));
     float l = smoothstep(0.35, 0.9, n) * edge * u_intensity;
     vec3 col = hueRgb(u_hue / 360.0) * 0.7 + vec3(0.4, 0.3, 0.2);
     vec3 rgb = c.rgb + col * l * c.a;
     outColor = vec4(min(rgb, vec3(c.a)), c.a);`
  ),
  flare: fs(
    'uniform float u_intensity; uniform float u_x; uniform float u_y; uniform float u_hue;',
    `vec4 c = tx(vUv);
     float asp = uRes.x / uRes.y;
     vec2 L = vec2(u_x, 1.0 - u_y);
     vec2 p = (vUv - L) * vec2(asp, 1.0);
     vec3 tint = hueRgb(u_hue / 360.0) * 0.6 + 0.4;
     float core = exp(-length(p) * 9.0);
     float streak = exp(-abs(p.y) * 120.0) * exp(-abs(p.x) * 1.8);
     vec3 f = vec3(1.0, 0.95, 0.85) * core * 1.4 + tint * streak * 0.9;
     vec2 axis = vec2(0.5) - L;
     for (int i = 1; i <= 4; i++) {
       vec2 gp = L + axis * (0.5 + float(i) * 0.38);
       float g = smoothstep(0.06 + float(i) * 0.015, 0.0, length((vUv - gp) * vec2(asp, 1.0)));
       f += tint * g * 0.18;
     }
     vec3 rgb = c.rgb + f * u_intensity * c.a;
     outColor = vec4(min(rgb, vec3(max(c.a, 0.0))), c.a);`
  ),
  lightRays: fs(
    'uniform float u_intensity; uniform float u_x; uniform float u_y; uniform float u_decay;',
    `vec4 c = tx(vUv);
     vec2 L = vec2(u_x, 1.0 - u_y);
     vec2 d = (vUv - L) / 48.0;
     vec2 uv = vUv;
     float illum = 1.0;
     vec3 acc = vec3(0.0);
     for (int i = 0; i < 48; i++) {
       uv -= d;
       vec3 s = tx(uv).rgb;
       float br = max(0.0, dot(s, LUMA) - 0.55);
       acc += s * br * illum;
       illum *= u_decay;
     }
     outColor = vec4(min(c.rgb + acc * u_intensity * 0.12, vec3(c.a)), c.a);`
  ),
  strobe: fs(
    'uniform float u_frequency; uniform float u_intensity;',
    `vec4 c = tx(vUv);
     float ph = fract(uTime * u_frequency);
     float f = exp(-ph * 12.0) * u_intensity;
     outColor = vec4(mix(c.rgb, vec3(c.a), f), c.a);`
  ),
  vhs: fs(
    'uniform float u_intensity; uniform float u_noise; uniform float u_tracking; uniform float u_bleed;',
    `vec2 uv = vUv;
     float t = uTime;
     float line = floor(uv.y * uRes.y / 2.0);
     float wob = (vnoise(vec2(t * 4.0, uv.y * 12.0)) - 0.5) * 0.004 * u_intensity;
     float trk = smoothstep(0.97, 1.0, sin(uv.y * 3.0 - t * 1.3) * 0.5 + 0.5) * u_tracking;
     uv.x += wob + trk * 0.03 * (hash(vec2(line, floor(t * 30.0))) - 0.5);
     float b = u_bleed * 0.006 * u_intensity;
     vec4 cr = tx(uv + vec2(b, 0.0));
     vec4 cg = tx(uv);
     vec4 cb = tx(uv - vec2(b, 0.0));
     vec3 col = vec3(cr.r, cg.g, cb.b);
     float a = cg.a;
     // chroma smear
     vec3 sm = (tx(uv + vec2(0.004, 0.0)).rgb + tx(uv - vec2(0.004, 0.0)).rgb) * 0.5;
     float l = dot(col, LUMA);
     vec3 yiq = vec3(l) + (sm - dot(sm, LUMA)) * 0.9;
     col = mix(col, yiq, 0.5 * u_intensity);
     float n = hash(vec2(uv.y * 400.0, t * 60.0) + uv.x * 3.0);
     col += (n - 0.5) * u_noise * 0.25 * u_intensity;
     col += trk * 0.4 * hash(vec2(uv.x * 300.0, t));
     col *= 0.92 + 0.08 * sin(uv.y * uRes.y * 1.5);
     col = mix(col, col * vec3(1.05, 0.98, 1.08), u_intensity);
     outColor = vec4(clamp(col, 0.0, a), a);`
  ),
  filmGrain: fs(
    'uniform float u_amount; uniform float u_size;',
    `vec4 c = tx(vUv);
     vec2 p = floor(vUv * uRes / u_size);
     float n = hash(p + fract(uTime * 24.0) * 97.0) + hash(p * 1.7 - fract(uTime * 24.0) * 31.0) - 1.0;
     float l = dot(c.rgb, LUMA) / max(c.a, 1e-3);
     float w = 1.0 - pow(abs(l - 0.5) * 2.0, 2.0) * 0.6;
     outColor = vec4(clamp(c.rgb + n * u_amount * 0.22 * w * c.a, 0.0, c.a), c.a);`
  ),
  oldFilm: fs(
    'uniform float u_intensity; uniform float u_scratches; uniform float u_flicker;',
    `vec2 uv = vUv;
     float fr = floor(uTime * 18.0);
     uv.y += (hash1(fr) - 0.5) * 0.004 * u_intensity;
     vec4 c = tx(uv);
     float l = dot(c.rgb, LUMA);
     vec3 sep = vec3(l) * vec3(1.07, 0.92, 0.72);
     vec3 col = mix(c.rgb, sep, u_intensity);
     col *= 1.0 - u_flicker * 0.12 * hash1(fr * 1.3);
     float sx = hash1(fr * 2.1);
     float scr = smoothstep(0.0015, 0.0, abs(uv.x - sx)) * step(0.4, hash1(fr * 3.7)) * u_scratches;
     col = mix(col, vec3(c.a * 0.9), scr * 0.6);
     float dust = step(0.9985, hash(floor(uv * uRes / 3.0) + fr)) * u_scratches;
     col = mix(col, vec3(0.05), dust);
     vec2 d = vUv - 0.5;
     col *= 1.0 - dot(d, d) * 1.2 * u_intensity;
     outColor = vec4(clamp(col, 0.0, c.a), c.a);`
  ),
  crt: fs(
    'uniform float u_intensity; uniform float u_curvature; uniform float u_lines;',
    `vec2 cc = vUv - 0.5;
     float d = dot(cc, cc) * u_curvature;
     vec2 uv = vUv + cc * d * 0.5;
     vec4 c = txb(uv);
     float s = 0.75 + 0.25 * sin(uv.y * u_lines * 3.14159);
     vec3 mask = vec3(1.0);
     float m = mod(floor(uv.x * uRes.x), 3.0);
     mask = m < 1.0 ? vec3(1.0, 0.75, 0.75) : m < 2.0 ? vec3(0.75, 1.0, 0.75) : vec3(0.75, 0.75, 1.0);
     vec3 col = mix(c.rgb, c.rgb * s * mask * 1.25, u_intensity);
     col *= 0.97 + 0.03 * sin(uTime * 60.0);
     outColor = vec4(clamp(col, 0.0, c.a), c.a);`
  ),
  noise: fs(
    'uniform float u_amount; uniform float u_colored;',
    `vec4 c = tx(vUv);
     vec2 p = floor(vUv * uRes);
     float t = fract(uTime * 30.0) * 100.0;
     vec3 n = u_colored > 0.5 ? vec3(hash(p + t), hash(p + t + 7.0), hash(p + t + 13.0)) - 0.5 : vec3(hash(p + t) - 0.5);
     outColor = vec4(clamp(c.rgb + n * u_amount * c.a, 0.0, c.a), c.a);`
  ),
  glitch: fs(
    'uniform float u_intensity; uniform float u_blocks; uniform float u_speed;',
    `float t = floor(uTime * u_speed);
     vec2 blk = floor(vUv * uRes / u_blocks);
     float r = hash(blk + t);
     float on = step(1.0 - u_intensity * 0.35, r);
     vec2 off = vec2((hash(blk * 1.3 + t) - 0.5) * 0.15, 0.0) * on * u_intensity;
     float line = step(0.985 - u_intensity * 0.04, hash(vec2(floor(vUv.y * 60.0), t)));
     off.x += line * (hash1(t + vUv.y) - 0.5) * 0.08;
     float sh = 0.012 * u_intensity * (on + line);
     vec4 c = tx(vUv + off);
     float rr = tx(vUv + off + vec2(sh, 0.0)).r;
     float bb = tx(vUv + off - vec2(sh, 0.0)).b;
     vec3 col = vec3(rr, c.g, bb);
     col = mix(col, col.bgr, on * step(0.85, hash(blk + t + 3.0)));
     outColor = vec4(clamp(col, 0.0, max(c.a, 0.0)), c.a);`
  ),
  rgbSplit: fs(
    'uniform float u_amount; uniform float u_angle;',
    `vec2 d = vec2(cos(radians(u_angle)), sin(radians(u_angle))) * u_amount / uRes;
     vec4 r = tx(vUv + d), g = tx(vUv), b = tx(vUv - d);
     float a = max(g.a, max(r.a, b.a));
     outColor = vec4(r.r, g.g, b.b, a);`
  ),
  chromatic: fs(
    'uniform float u_amount;',
    `vec2 d = (vUv - 0.5) * u_amount * 0.03;
     vec4 r = tx(vUv + d), g = tx(vUv), b = tx(vUv - d);
     outColor = vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));`
  ),
  datamosh: fs(
    'uniform float u_intensity; uniform float u_slices; uniform float u_speed;',
    `float t = floor(uTime * u_speed);
     float sl = floor(vUv.y * u_slices);
     float r = hash(vec2(sl, t));
     float shift = (r - 0.5) * 0.2 * u_intensity * step(0.5, hash(vec2(sl * 3.1, t)));
     outColor = tx(vec2(fract(vUv.x + shift), vUv.y));`
  ),
  lens: fs(
    'uniform float u_amount; uniform float u_zoom;',
    `vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
     float r2 = dot(p, p);
     vec2 q = p * (1.0 + u_amount * r2 * 0.8) / u_zoom;
     vec2 uv = q / vec2(uRes.x / uRes.y, 1.0) + 0.5;
     outColor = txb(uv);`
  ),
  wave: fs(
    'uniform float u_amplitude; uniform float u_frequency; uniform float u_speed;',
    `vec2 uv = vUv;
     uv.x += sin(uv.y * u_frequency + uTime * u_speed) * u_amplitude;
     uv.y += cos(uv.x * u_frequency * 0.7 + uTime * u_speed * 0.8) * u_amplitude * 0.5;
     outColor = txb(uv);`
  ),
  swirl: fs(
    'uniform float u_angle; uniform float u_radius;',
    `float asp = uRes.x / uRes.y;
     vec2 p = (vUv - 0.5) * vec2(asp, 1.0);
     float r = length(p);
     float k = max(0.0, 1.0 - r / u_radius);
     float a = radians(u_angle) * k * k;
     p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
     outColor = txb(p / vec2(asp, 1.0) + 0.5);`
  ),
  shake: fs(
    'uniform float u_intensity; uniform float u_speed;',
    `float t = uTime * u_speed;
     vec2 off = vec2(vnoise(vec2(t, 0.0)) - 0.5, vnoise(vec2(0.0, t + 9.0)) - 0.5) * 0.06 * u_intensity;
     float rot = (vnoise(vec2(t * 0.7, 4.0)) - 0.5) * 0.06 * u_intensity;
     float asp = uRes.x / uRes.y;
     vec2 p = (vUv - 0.5) * vec2(asp, 1.0);
     p = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * p / (1.0 + u_intensity * 0.06);
     outColor = tx(p / vec2(asp, 1.0) + 0.5 + off);`
  ),
  zoomPulse: fs(
    'uniform float u_amount; uniform float u_bpm;',
    `float ph = fract(uTime * u_bpm / 60.0);
     float z = 1.0 + u_amount * exp(-ph * 6.0);
     outColor = tx((vUv - 0.5) / z + 0.5);`
  ),
  mirror: fs(
    'uniform float u_mode;',
    `vec2 uv = vUv;
     int m = int(u_mode + 0.5);
     if (m == 0) uv.x = uv.x > 0.5 ? 1.0 - uv.x : uv.x;
     else if (m == 1) uv.y = uv.y < 0.5 ? 1.0 - uv.y : uv.y;
     else if (m == 2) uv = vec2(vUv.x < 0.5 ? vUv.x * 2.0 : 2.0 - vUv.x * 2.0, vUv.y < 0.5 ? vUv.y * 2.0 : 2.0 - vUv.y * 2.0);
     else uv.x = uv.x < 0.5 ? 1.0 - uv.x : uv.x;
     outColor = tx(uv);`
  ),
  kaleidoscope: fs(
    'uniform float u_segments; uniform float u_rotation;',
    `float asp = uRes.x / uRes.y;
     vec2 p = (vUv - 0.5) * vec2(asp, 1.0);
     float r = length(p);
     float a = atan(p.y, p.x) + radians(u_rotation);
     float seg = 6.28318 / max(2.0, floor(u_segments));
     a = mod(a, seg);
     a = abs(a - seg * 0.5);
     p = vec2(cos(a), sin(a)) * r;
     outColor = tx(p / vec2(asp, 1.0) + 0.5);`
  ),
  pixelate: fs(
    'uniform float u_size;',
    `vec2 cell = max(1.0, u_size) / uRes;
     outColor = tx((floor(vUv / cell) + 0.5) * cell);`
  ),
  posterize: fs(
    'uniform float u_levels;',
    `vec4 c = tx(vUv);
     vec3 s = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
     float n = max(2.0, floor(u_levels));
     s = floor(s * n + 0.5) / n;
     outColor = vec4(s * c.a, c.a);`
  ),
  halftone: fs(
    'uniform float u_size; uniform float u_angle;',
    `float a = radians(u_angle);
     mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
     vec2 px = R * (vUv * uRes);
     vec2 cellC = (floor(px / u_size) + 0.5) * u_size;
     vec2 uvc = (transpose(R) * cellC) / uRes;
     vec4 c = tx(uvc);
     float l = c.a > 0.0 ? dot(c.rgb / c.a, LUMA) : 0.0;
     float rad = sqrt(1.0 - l) * u_size * 0.62;
     float d = length(px - cellC);
     float ink = 1.0 - smoothstep(rad - 1.0, rad + 1.0, d);
     vec3 col = mix(vec3(1.0), (c.a > 0.0 ? c.rgb / c.a : vec3(0.0)) * 0.6, ink);
     outColor = vec4(col * c.a, c.a);`
  ),
  edges: fs(
    'uniform float u_intensity; uniform float u_mix;',
    `vec2 e = 1.0 / uRes;
     float tl = dot(tx(vUv + vec2(-e.x, e.y)).rgb, LUMA), t = dot(tx(vUv + vec2(0, e.y)).rgb, LUMA), tr = dot(tx(vUv + e).rgb, LUMA);
     float l = dot(tx(vUv - vec2(e.x, 0)).rgb, LUMA), r = dot(tx(vUv + vec2(e.x, 0)).rgb, LUMA);
     float bl = dot(tx(vUv - e).rgb, LUMA), b = dot(tx(vUv - vec2(0, e.y)).rgb, LUMA), br = dot(tx(vUv + vec2(e.x, -e.y)).rgb, LUMA);
     float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
     float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
     float g = length(vec2(gx, gy)) * u_intensity;
     vec4 c = tx(vUv);
     vec3 col = hueRgb(fract(vUv.x * 0.5 + vUv.y * 0.3 + uTime * 0.1)) * g;
     outColor = vec4(min(col + c.rgb * u_mix, vec3(c.a)), c.a);`
  ),
  sketch: fs(
    'uniform float u_intensity;',
    `vec2 e = 1.0 / uRes;
     float c0 = dot(tx(vUv).rgb, LUMA);
     float gx = dot(tx(vUv + vec2(e.x, 0)).rgb, LUMA) - dot(tx(vUv - vec2(e.x, 0)).rgb, LUMA);
     float gy = dot(tx(vUv + vec2(0, e.y)).rgb, LUMA) - dot(tx(vUv - vec2(0, e.y)).rgb, LUMA);
     float g = clamp(length(vec2(gx, gy)) * 4.0, 0.0, 1.0);
     float paper = 0.95 + 0.05 * hash(floor(vUv * uRes / 2.0));
     float hatch = step(0.5, fract((vUv.x + vUv.y) * uRes.y / 6.0)) * (1.0 - c0) * 0.25;
     float v = paper - g - hatch;
     vec4 c = tx(vUv);
     outColor = vec4(mix(c.rgb, vec3(v) * c.a, u_intensity), c.a);`
  ),
  duotone: fs(
    'uniform float u_hueA; uniform float u_hueB; uniform float u_mix;',
    `vec4 c = tx(vUv);
     float l = c.a > 0.0 ? dot(c.rgb / c.a, LUMA) : 0.0;
     vec3 a = hueRgb(u_hueA / 360.0) * 0.55, b = hueRgb(u_hueB / 360.0) * 0.5 + 0.5;
     vec3 col = mix(a, b, smoothstep(0.0, 1.0, l));
     outColor = vec4(mix(c.rgb, col * c.a, u_mix), c.a);`
  ),
  invert: fs(
    'uniform float u_mix;',
    `vec4 c = tx(vUv);
     outColor = vec4(mix(c.rgb, vec3(c.a) - c.rgb, u_mix), c.a);`
  ),
  letterbox: fs(
    'uniform float u_size;',
    `vec4 c = tx(vUv);
     float bar = step(vUv.y, u_size) + step(1.0 - u_size, vUv.y);
     outColor = mix(c, vec4(0.0, 0.0, 0.0, 1.0), clamp(bar, 0.0, 1.0));`
  ),
  sharpen: fs(
    'uniform float u_amount;',
    `vec2 e = 1.0 / uRes;
     vec4 c = tx(vUv);
     vec4 b = (tx(vUv + vec2(e.x, 0)) + tx(vUv - vec2(e.x, 0)) + tx(vUv + vec2(0, e.y)) + tx(vUv - vec2(0, e.y))) * 0.25;
     vec4 o = c + (c - b) * u_amount * 1.5;
     outColor = vec4(clamp(o.rgb, 0.0, c.a), c.a);`
  ),
  vignetteFx: fs(
    'uniform float u_amount; uniform float u_size; uniform float u_softness;',
    `vec4 c = tx(vUv);
     vec2 d = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
     float r = length(d) / length(vec2(uRes.x / uRes.y, 1.0) * 0.5);
     float v = smoothstep(u_size - u_softness, u_size + u_softness * 0.5, r) * u_amount;
     vec3 col = v > 0.0 ? c.rgb * (1.0 - v) : mix(c.rgb, vec3(c.a), -v);
     outColor = vec4(col, c.a);`
  ),
  // passthrough used where the multipass path handles everything
  copy: fs('', 'outColor = tx(vUv);')
}

/** Separable gaussian blur (direction set by uDir). */
export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;      // texel step * radius / taps
uniform float uTaps;
uniform sampler2D uMask; // optional per-pixel radius multiplier (r channel)
uniform bool uUseMask;
uniform float uBand, uBandW;
void main() {
  float k = 1.0;
  if (uUseMask) {
    float d = abs(vUv.y - (1.0 - uBand));
    k = smoothstep(uBandW * 0.5, uBandW * 0.5 + 0.2, d);
  }
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  int n = int(uTaps);
  for (int i = -32; i <= 32; i++) {
    if (i < -n || i > n) continue;
    float x = float(i) / max(1.0, float(n));
    float w = exp(-x * x * 2.5);
    acc += texture(uTex, clamp(vUv + uDir * float(i) * k, 0.0, 1.0)) * w;
    wsum += w;
  }
  outColor = acc / wsum;
}`

/** Bright-pass for glow. */
export const THRESHOLD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform float uThreshold;
void main() {
  vec4 c = texture(uTex, vUv);
  vec3 s = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  float l = max(s.r, max(s.g, s.b));
  float k = smoothstep(uThreshold, uThreshold + 0.25, l);
  outColor = vec4(s * k * c.a, c.a * k);
}`

/** Adds (screen) a glow texture onto the base layer. */
export const ADD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform sampler2D uGlow;
uniform float uIntensity;
void main() {
  vec4 c = texture(uTex, vUv);
  vec4 g = texture(uGlow, vUv) * uIntensity;
  vec3 rgb = c.rgb + g.rgb * (1.0 - c.rgb);
  outColor = vec4(rgb, max(c.a, min(1.0, g.a)));
}`

/** Drop shadow: blurred alpha offset, composited under the layer. */
export const SHADOW_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform sampler2D uBlurred;
uniform vec2 uOffset; // uv offset
uniform float uOpacity;
void main() {
  vec4 c = texture(uTex, vUv);
  float a = texture(uBlurred, clamp(vUv - uOffset, 0.0, 1.0)).a * uOpacity;
  outColor = c + vec4(0.0, 0.0, 0.0, a) * (1.0 - c.a);
}`

/** Mix two textures (used by tilt-shift and partial effect strength). */
export const MIX_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uK;
void main() { outColor = mix(texture(uA, vUv), texture(uB, vUv), uK); }`
