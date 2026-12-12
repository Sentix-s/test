/** Thin WebGL2 helpers: programs, textures, render targets and a pool. */

export type GL = WebGL2RenderingContext

export const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

/** Vertex shader for a transformed quad: uMat maps unit quad (-1..1) to clip space. */
export const VERT_QUAD = `#version 300 es
in vec2 aPos;
uniform mat3 uMat;
uniform vec4 uUvRect; // x0, y0, x1, y1 in source uv
out vec2 vUv;
void main() {
  vec2 t = aPos * 0.5 + 0.5;
  vUv = mix(uUvRect.xy, uUvRect.zw, t);
  vec3 p = uMat * vec3(aPos, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
}`

export class Program {
  readonly prog: WebGLProgram
  private uniforms = new Map<string, WebGLUniformLocation | null>()
  constructor(
    private gl: GL,
    vs: string,
    fs: string,
    readonly name = 'program'
  ) {
    const v = compile(gl, gl.VERTEX_SHADER, vs, name)
    const f = compile(gl, gl.FRAGMENT_SHADER, fs, name)
    const p = gl.createProgram()!
    gl.attachShader(p, v)
    gl.attachShader(p, f)
    gl.bindAttribLocation(p, 0, 'aPos')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Link error (${name}): ${gl.getProgramInfoLog(p)}`)
    gl.deleteShader(v)
    gl.deleteShader(f)
    this.prog = p
  }
  use() {
    this.gl.useProgram(this.prog)
    return this
  }
  loc(name: string) {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.prog, name))
    return this.uniforms.get(name)!
  }
  f(name: string, ...v: number[]) {
    const l = this.loc(name)
    if (!l) return this
    const gl = this.gl
    if (v.length === 1) gl.uniform1f(l, v[0])
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1])
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2])
    else gl.uniform4f(l, v[0], v[1], v[2], v[3])
    return this
  }
  fv(name: string, arr: Float32Array | number[], size: 1 | 2 | 3 | 4) {
    const l = this.loc(name)
    if (!l) return this
    const a = arr instanceof Float32Array ? arr : new Float32Array(arr)
    const gl = this.gl
    if (size === 1) gl.uniform1fv(l, a)
    else if (size === 2) gl.uniform2fv(l, a)
    else if (size === 3) gl.uniform3fv(l, a)
    else gl.uniform4fv(l, a)
    return this
  }
  i(name: string, v: number) {
    const l = this.loc(name)
    if (l) this.gl.uniform1i(l, v)
    return this
  }
  mat3(name: string, m: Float32Array) {
    const l = this.loc(name)
    if (l) this.gl.uniformMatrix3fv(l, false, m)
    return this
  }
  tex(name: string, unit: number, tex: WebGLTexture) {
    bindUnit(this.gl, unit, tex)
    return this.i(name, unit)
  }
  dispose() {
    this.gl.deleteProgram(this.prog)
  }
}

/**
 * Texture-unit bookkeeping. A sampler that a draw does not use keeps whatever
 * texture its unit last held; if that texture is the current render target the
 * draw is a feedback loop (dropped by the driver). Render targets therefore
 * detach their texture from every unit before they are bound for drawing.
 */
/** Unit used only for uploads/creation, never sampled by a pass. */
export const SCRATCH_UNIT = 15
const unitState = new WeakMap<GL, (WebGLTexture | null)[]>()
function units(gl: GL) {
  let u = unitState.get(gl)
  if (!u) unitState.set(gl, (u = []))
  return u
}
export function bindUnit(gl: GL, unit: number, tex: WebGLTexture | null) {
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, tex)
  units(gl)[unit] = tex
}
function detach(gl: GL, tex: WebGLTexture) {
  const u = units(gl)
  for (let i = 0; i < u.length; i++) if (u[i] === tex) bindUnit(gl, i, null)
}

function compile(gl: GL, type: number, src: string, name: string) {
  const s = gl.createShader(type)!
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s)
    gl.deleteShader(s)
    throw new Error(`Shader compile error (${name}): ${log}`)
  }
  return s
}

export function createTexture(gl: GL, w = 1, h = 1, filter: number = gl.LINEAR, internal: number = gl.RGBA8): WebGLTexture {
  const t = gl.createTexture()!
  bindUnit(gl, SCRATCH_UNIT, t)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  if (internal === gl.R8) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null)
  else gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  return t
}

export class RenderTarget {
  readonly tex: WebGLTexture
  readonly fbo: WebGLFramebuffer
  constructor(
    private gl: GL,
    readonly width: number,
    readonly height: number
  ) {
    this.tex = createTexture(gl, width, height)
    this.fbo = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  bind() {
    const gl = this.gl
    detach(gl, this.tex)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.viewport(0, 0, this.width, this.height)
  }
  clear(r = 0, g = 0, b = 0, a = 0) {
    this.bind()
    this.gl.clearColor(r, g, b, a)
    this.gl.clear(this.gl.COLOR_BUFFER_BIT)
  }
  dispose() {
    this.gl.deleteFramebuffer(this.fbo)
    this.gl.deleteTexture(this.tex)
  }
}

/** Reuses render targets by size; acquire()/release() within a frame. */
export class TargetPool {
  private free = new Map<string, RenderTarget[]>()
  private all = new Set<RenderTarget>()
  constructor(private gl: GL) {}
  acquire(w: number, h: number): RenderTarget {
    w = Math.max(1, Math.round(w))
    h = Math.max(1, Math.round(h))
    const key = `${w}x${h}`
    const list = this.free.get(key)
    if (list?.length) return list.pop()!
    const rt = new RenderTarget(this.gl, w, h)
    this.all.add(rt)
    return rt
  }
  release(rt: RenderTarget | null | undefined) {
    if (!rt) return
    const key = `${rt.width}x${rt.height}`
    let list = this.free.get(key)
    if (!list) this.free.set(key, (list = []))
    if (!list.includes(rt)) list.push(rt)
  }
  /** Free targets not of the current comp size (call when the size changes). */
  trim(keep: number) {
    for (const [key, list] of this.free) {
      while (list.length > keep) {
        const rt = list.pop()!
        rt.dispose()
        this.all.delete(rt)
      }
      if (!list.length) this.free.delete(key)
    }
  }
  dispose() {
    for (const rt of this.all) rt.dispose()
    this.all.clear()
    this.free.clear()
  }
}

/** 3x3 matrix helpers (column-major for uniformMatrix3fv). */
export function mat3(a: number, b: number, c: number, d: number, tx: number, ty: number): Float32Array {
  // [a c tx; b d ty; 0 0 1]
  return new Float32Array([a, b, 0, c, d, 0, tx, ty, 1])
}
