/**
 * Clip processing in source space: decode (RGBA / YUV), chroma key,
 * sharpen, full colour grade, mask; output premultiplied RGBA.
 */
export const PROCESS_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform int uSrcMode;        // 0 rgba (straight alpha), 1 yuv420p, 2 yuva420p, 3 rgba premultiplied
uniform sampler2D uTex;      // rgba or Y
uniform sampler2D uTexU;
uniform sampler2D uTexV;
uniform sampler2D uTexA;
uniform vec2 uTexel;         // 1/size of the source
uniform vec2 uSize;          // source size in px
uniform float uTime;
uniform bool uFlipY;

// colour
uniform bool uGrade;
uniform float uExposure, uBrightness, uContrast, uSaturation, uVibrance, uTemp, uTint;
uniform float uHighlights, uShadows, uWhites, uBlacks, uSharp, uVignette, uGrain, uFade;
uniform vec3 uHsl[8];        // hue shift (deg), sat, lum  (-100..100)
uniform vec3 uLift, uGamma, uGain; // wheel colour offsets
uniform sampler2D uLut;      // 256x1 curves (r,g,b)
uniform bool uUseLut;

// chroma key
uniform bool uKey;
uniform vec3 uKeyColor;
uniform float uKeySim, uKeySmooth, uKeySpill;

// mask
uniform int uMaskShape;      // 0 none, 1 rect, 2 ellipse, 3 linear, 4 mirror, 5 heart, 6 star
uniform vec2 uMaskC;
uniform vec2 uMaskSize;
uniform float uMaskRot, uMaskFeather, uMaskRound;
uniform bool uMaskInvert;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec4 fetchSrc(vec2 uv) {
  if (uFlipY) uv.y = 1.0 - uv.y;
  if (uSrcMode == 1 || uSrcMode == 2) {
    float y = texture(uTex, uv).r;
    float u = texture(uTexU, uv).r - 0.5;
    float v = texture(uTexV, uv).r - 0.5;
    y = (y - 16.0/255.0) * (255.0/219.0);
    u *= 255.0/224.0; v *= 255.0/224.0;
    vec3 rgb = vec3(y + 1.5748 * v, y - 0.1873 * u - 0.4681 * v, y + 1.8556 * u);
    float a = uSrcMode == 2 ? texture(uTexA, uv).r : 1.0;
    return vec4(clamp(rgb, 0.0, 1.0), a);
  }
  vec4 c = texture(uTex, uv);
  if (uSrcMode == 3 && c.a > 0.0) c.rgb /= c.a;
  return c;
}

vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 toGam(vec3 c) { return pow(max(c, 0.0), vec3(1.0/2.2)); }

vec3 rgb2hsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5;
  float h = 0.0, s = 0.0;
  float d = mx - mn;
  if (d > 1e-5) {
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}
float hue2rgb(float p, float q, float t) {
  t = fract(t);
  if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
  return p;
}
vec3 hsl2rgb(vec3 h) {
  if (h.y <= 0.0) return vec3(h.z);
  float q = h.z < 0.5 ? h.z * (1.0 + h.y) : h.z + h.y - h.z * h.y;
  float p = 2.0 * h.z - q;
  return vec3(hue2rgb(p, q, h.x + 1.0/3.0), hue2rgb(p, q, h.x), hue2rgb(p, q, h.x - 1.0/3.0));
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

const float BAND_HUES[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 225.0, 270.0, 315.0);

vec3 grade(vec3 c, vec2 uv) {
  // white balance (in linear light)
  vec3 lin = toLin(c);
  float t = uTemp / 100.0, ti = uTint / 100.0;
  lin *= vec3(1.0 + t * 0.25, 1.0 - ti * 0.18, 1.0 - t * 0.25);
  // exposure (±2 stops)
  lin *= exp2(uExposure / 50.0);
  c = toGam(lin);
  // levels: blacks / whites
  float bp = -uBlacks / 100.0 * 0.12;
  float wp = 1.0 - uWhites / 100.0 * 0.18;
  c = (c - bp) / max(1e-3, wp - bp);
  // contrast (S-curve around mid grey)
  float k = uContrast / 100.0;
  if (k != 0.0) {
    vec3 x = clamp(c, 0.0, 1.0);
    vec3 s = x * x * (3.0 - 2.0 * x);
    c = k > 0.0 ? mix(c, s + (c - x), k * 0.9) : mix(c, vec3(0.5), -k * 0.5);
  }
  // highlights / shadows (luma-weighted)
  float L = dot(clamp(c, 0.0, 1.0), LUMA);
  float ws = pow(1.0 - smoothstep(0.0, 0.55, L), 2.0);
  float wh = pow(smoothstep(0.45, 1.0, L), 2.0);
  float nL = L + uShadows / 100.0 * 0.35 * ws + uHighlights / 100.0 * 0.35 * wh;
  c *= L > 1e-4 ? nL / L : 1.0;
  if (L <= 1e-4) c += nL;
  // brightness (midtone gamma)
  c = pow(max(c, 0.0), vec3(exp2(-uBrightness / 100.0)));
  // colour wheels: lift / gamma / gain
  c = c + uLift * (1.0 - clamp(c, 0.0, 1.0));
  c = c * (1.0 + uGain);
  c = pow(max(c, 0.0), 1.0 / max(vec3(0.2), 1.0 + uGamma));
  // curves
  if (uUseLut) {
    vec3 x = clamp(c, 0.0, 1.0);
    c = vec3(texture(uLut, vec2(x.r * 255.0/256.0 + 0.5/256.0, 0.5)).r,
             texture(uLut, vec2(x.g * 255.0/256.0 + 0.5/256.0, 0.5)).g,
             texture(uLut, vec2(x.b * 255.0/256.0 + 0.5/256.0, 0.5)).b);
  }
  // HSL per band
  vec3 h = rgb2hsl(clamp(c, 0.0, 1.0));
  float hueDeg = h.x * 360.0;
  float dh = 0.0, ds = 0.0, dl = 0.0, wsum = 0.0;
  for (int i = 0; i < 8; i++) {
    float d = abs(hueDeg - BAND_HUES[i]);
    d = min(d, 360.0 - d);
    float w = 1.0 - smoothstep(0.0, 40.0, d);
    dh += uHsl[i].x * w; ds += uHsl[i].y * w; dl += uHsl[i].z * w; wsum += w;
  }
  if (abs(dh) + abs(ds) + abs(dl) > 0.0) {
    float satW = smoothstep(0.02, 0.15, h.y);
    h.x = fract(h.x + dh / 360.0 * satW);
    h.y = clamp(h.y * (1.0 + ds / 100.0 * satW), 0.0, 1.0);
    h.z = clamp(h.z + dl / 100.0 * 0.4 * satW * (1.0 - abs(2.0 * h.z - 1.0)), 0.0, 1.0);
    c = hsl2rgb(h);
  }
  // saturation & vibrance
  float lum = dot(c, LUMA);
  float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  float vib = uVibrance / 100.0 * (1.0 - sat);
  c = mix(vec3(lum), c, max(0.0, 1.0 + uSaturation / 100.0 + vib));
  // fade (lifted, flattened blacks)
  float f = uFade / 100.0;
  c = mix(c, c * 0.82 + 0.13, f);
  // vignette
  if (uVignette != 0.0) {
    vec2 d = (uv - 0.5) * vec2(uSize.x / uSize.y, 1.0);
    float r = length(d) / length(vec2(uSize.x / uSize.y, 1.0) * 0.5);
    float v = smoothstep(0.35, 1.05, r) * uVignette / 100.0;
    c = v > 0.0 ? c * (1.0 - v) : mix(c, vec3(1.0), -v);
  }
  // grain
  if (uGrain > 0.0) {
    float n = hash(floor(uv * uSize / 1.5) + fract(uTime * 23.17) * 100.0) - 0.5;
    float lw = 1.0 - abs(dot(c, LUMA) - 0.5) * 1.2;
    c += n * uGrain / 100.0 * 0.28 * lw;
  }
  return clamp(c, 0.0, 1.0);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float sdHeart(vec2 p) {
  p.y = -p.y + 0.15;
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
  return sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)), dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
float sdStar(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

float maskAlpha(vec2 uv) {
  if (uMaskShape == 0) return 1.0;
  float aspect = uSize.x / uSize.y;
  vec2 p = (uv - uMaskC) * vec2(aspect, 1.0);
  float a = radians(uMaskRot);
  p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
  vec2 hs = uMaskSize * 0.5 * vec2(aspect, 1.0);
  float feather = max(1e-4, uMaskFeather * 0.5);
  float d;
  if (uMaskShape == 1) d = sdRoundBox(p, hs, uMaskRound * min(hs.x, hs.y));
  else if (uMaskShape == 2) d = (length(p / max(hs, vec2(1e-4))) - 1.0) * min(hs.x, hs.y);
  else if (uMaskShape == 3) d = p.y;
  else if (uMaskShape == 4) d = abs(p.y) - hs.y;
  else if (uMaskShape == 5) d = sdHeart(p / max(hs.x, 1e-4) * 0.9) * hs.x;
  else d = sdStar(p / max(hs.x, 1e-4), 0.9, 0.45) * hs.x;
  float m = 1.0 - smoothstep(-feather, feather, d);
  return uMaskInvert ? 1.0 - m : m;
}

void main() {
  vec4 src = fetchSrc(vUv);
  vec3 c = src.rgb;
  float alpha = src.a;
  if (uKey) {
    // distance in CbCr plane
    float kcb = dot(uKeyColor, vec3(-0.1146, -0.3854, 0.5));
    float kcr = dot(uKeyColor, vec3(0.5, -0.4542, -0.0458));
    float cb = dot(c, vec3(-0.1146, -0.3854, 0.5));
    float cr = dot(c, vec3(0.5, -0.4542, -0.0458));
    float d = distance(vec2(cb, cr), vec2(kcb, kcr)) * 2.0;
    float k = smoothstep(uKeySim * 0.5, uKeySim * 0.5 + max(0.001, uKeySmooth * 0.5), d);
    alpha *= k;
    // spill suppression: desaturate pixels close to the key colour
    float spill = pow(clamp(d / max(0.001, uKeySim + uKeySmooth), 0.0, 1.0), 1.5);
    float lum = dot(c, LUMA);
    c = mix(mix(vec3(lum), c, spill), c, 1.0 - uKeySpill);
  }
  if (uSharp != 0.0) {
    vec3 blur = (fetchSrc(vUv + vec2(uTexel.x, 0.0)).rgb + fetchSrc(vUv - vec2(uTexel.x, 0.0)).rgb +
                 fetchSrc(vUv + vec2(0.0, uTexel.y)).rgb + fetchSrc(vUv - vec2(0.0, uTexel.y)).rgb) * 0.25;
    c = uSharp > 0.0 ? c + (c - blur) * uSharp / 100.0 * 2.5 : mix(c, blur, -uSharp / 100.0);
  }
  if (uGrade) c = grade(c, vUv);
  alpha *= maskAlpha(vUv);
  outColor = vec4(clamp(c, 0.0, 1.0) * alpha, alpha);
}`

/** Places a processed texture into comp space with a transform. */
export const PLACE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform float uOpacity;
uniform float uReveal;     // wipe reveal 0..1 (left → right)
void main() {
  if (vUv.x < 0.0 || vUv.y < 0.0 || vUv.x > 1.0 || vUv.y > 1.0) discard;
  vec4 c = texture(uTex, vUv);
  if (uReveal < 1.0) c *= 1.0 - smoothstep(uReveal - 0.02, uReveal, vUv.x);
  outColor = c * uOpacity;
}`

export const COPY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
void main() { outColor = texture(uTex, vUv); }`

export const BLEND_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uBase;
uniform sampler2D uLayer;
uniform int uMode;
uniform float uOpacity;

vec3 blendFn(vec3 b, vec3 s) {
  if (uMode == 1) return b * s;
  if (uMode == 2) return b + s - b * s;
  if (uMode == 3) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
  if (uMode == 4) return min(b, s);
  if (uMode == 5) return max(b, s);
  if (uMode == 6) return min(b + s, 1.0);
  if (uMode == 7) return mix(2.0 * b * s + b * b * (1.0 - 2.0 * s), sqrt(b) * (2.0 * s - 1.0) + 2.0 * b * (1.0 - s), step(0.5, s));
  if (uMode == 8) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, s));
  if (uMode == 9) return abs(b - s);
  if (uMode == 10) return min(vec3(1.0), b / max(1.0 - s, 1e-3));
  if (uMode == 11) return 1.0 - min(vec3(1.0), (1.0 - b) / max(s, 1e-3));
  return s;
}

void main() {
  vec4 B = texture(uBase, vUv);
  vec4 S = texture(uLayer, vUv) * uOpacity;
  vec3 b = B.a > 0.0 ? B.rgb / B.a : vec3(0.0);
  vec3 s = S.a > 0.0 ? S.rgb / S.a : vec3(0.0);
  vec3 mixed = mix(s, blendFn(b, s), B.a);
  vec3 rgb = S.a * mixed + (1.0 - S.a) * B.rgb;
  outColor = vec4(rgb, S.a + B.a * (1.0 - S.a));
}`

/** RGBA → planar YUV 4:2:0 (BT.709, limited range), 4 samples packed per texel. */
export const YUV_PACK_FS = `#version 300 es
precision highp float;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uSize;      // source size
uniform int uPlane;      // 0 = Y, 1 = U, 2 = V
uniform vec3 uBg;
vec3 at(vec2 px) {
  vec4 c = texture(uTex, (px + 0.5) / uSize);
  return c.rgb + uBg * (1.0 - c.a);
}
float Y(vec3 c) { return 16.0/255.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * 219.0/255.0; }
float U(vec3 c) { return 128.0/255.0 + dot(c, vec3(-0.1146, -0.3854, 0.5)) * 224.0/255.0; }
float V(vec3 c) { return 128.0/255.0 + dot(c, vec3(0.5, -0.4542, -0.0458)) * 224.0/255.0; }
void main() {
  ivec2 o = ivec2(gl_FragCoord.xy);
  vec4 r;
  // The output is read top-down by FFmpeg: flip rows.
  if (uPlane == 0) {
    float y = uSize.y - 1.0 - float(o.y);
    for (int i = 0; i < 4; i++) r[i] = Y(at(vec2(float(o.x * 4 + i), y)));
  } else {
    float ch = uSize.y / 2.0;
    float y = (ch - 1.0 - float(o.y)) * 2.0;
    for (int i = 0; i < 4; i++) {
      float x = float(o.x * 4 + i) * 2.0;
      vec3 c = (at(vec2(x, y)) + at(vec2(x + 1.0, y)) + at(vec2(x, y + 1.0)) + at(vec2(x + 1.0, y + 1.0))) * 0.25;
      r[i] = uPlane == 1 ? U(c) : V(c);
    }
  }
  outColor = r;
}`
