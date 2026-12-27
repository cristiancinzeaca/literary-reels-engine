import { rng } from '../../core/math.ts';
import { BLUR, BRIGHT, COPY, FILM, HEADER, MIX, SCENE_MAIN, SPRITE_F, SPRITE_V, VERT } from './glsl.ts';

export type UniformValue = number | readonly number[] | Float32Array;
export type Uniforms = Record<string, UniformValue>;

/** Look of the print. Every set tunes its own stock. */
export type FilmStock = {
  exposure: number;
  bloom: number;
  threshold: number;
  halation: number;
  vignette: number;
  grain: number;
  aberration: number;
  saturation: number;
  weave: number;
  flicker: number;
  scratches: number;
  lift: readonly [number, number, number];
  gain: readonly [number, number, number];
};

export const STOCK: FilmStock = {
  exposure: 1,
  bloom: 0.55,
  threshold: 0.9,
  halation: 0.22,
  vignette: 0.75,
  grain: 0.085,
  aberration: 2.2,
  saturation: 1,
  weave: 0.7,
  flicker: 0.012,
  scratches: 0,
  lift: [0, 0, 0],
  gain: [1, 1, 1],
};

/** A photograph or illustration, with its distance map when there is one (white = near). */
export type PictureSource = { color: TexImageSource; depth: TexImageSource | null; w: number; h: number; use?: { blend?: string; motion?: string; amount?: number } };

/** A picture of the library laid over the print. */
export type Veil = { ref: string; a: readonly [number, number, number, number]; b: readonly [number, number, number, number] };

export type SceneState = {
  uniforms?: Uniforms;
  /** Pictures on the two slots the shaders know as uPicA/uDepA and uPicB/uDepB. */
  pictures?: { a?: string; b?: string };
  /** x, y, radius, softness (−1 = spark) and r, g, b, _ per sprite, in design pixels. */
  sprites?: Float32Array;
};

type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
type Program = { p: WebGLProgram; loc: Map<string, WebGLUniformLocation | null> };

export class Pipeline {
  private gl: WebGL2RenderingContext;
  private programs = new Map<string, Program>();
  private W: number;
  private H: number;
  private main: Target;
  private alt: Target;
  private pre: Target | null = null;
  private softA: [Target, Target];
  private softB: [Target, Target];
  private bloom: [Target, Target][];
  private textTex: WebGLTexture;
  private auxTex: WebGLTexture;
  private overTex: WebGLTexture;
  private noiseTex: WebGLTexture;
  private grainTex: WebGLTexture;
  private quad: WebGLVertexArrayObject;
  private spriteVao: WebGLVertexArrayObject;
  private spriteBuf: WebGLBuffer;
  private sceneSrc: string;
  private preSrc: string | null;
  private pictures = new Map<string, { color: WebGLTexture; depth: WebGLTexture }>();
  private ramp: WebGLTexture | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private opts: { scale: number; scene: string; pre?: { source: string; scale: number }; seed: number; pictures?: Map<string, PictureSource>; veils?: Veil[] },
  ) {
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available. Run `reels doctor` and check the --gl option.');
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      throw new Error('This browser cannot render to HDR textures (EXT_color_buffer_float).');
    }
    gl.getExtension('OES_texture_float_linear');
    this.W = canvas.width;
    this.H = canvas.height;
    const W = this.W;
    const H = this.H;
    this.sceneSrc = HEADER + opts.scene + SCENE_MAIN;
    this.preSrc = opts.pre ? HEADER + opts.pre.source + SCENE_MAIN : null;

    this.main = this.target(W, H);
    this.alt = this.target(W, H);
    if (opts.pre) this.pre = this.target(Math.round(1080 * opts.pre.scale * opts.scale), Math.round(1920 * opts.pre.scale * opts.scale));
    const pair = (d: number): [Target, Target] => {
      const w = Math.max(8, Math.round(1080 / d));
      const h = Math.max(8, Math.round(1920 / d));
      return [this.target(w, h), this.target(w, h)];
    };
    this.softA = pair(4);
    this.softB = pair(8);
    this.bloom = [pair(4), pair(8), pair(16)];
    this.textTex = this.texture(gl.LINEAR_MIPMAP_LINEAR);
    this.auxTex = this.texture(gl.LINEAR);
    this.overTex = this.texture(gl.LINEAR);
    this.noiseTex = this.makeNoise(opts.seed);
    this.grainTex = this.makeGrain(opts.seed);
    for (const t of [this.textTex, this.auxTex, this.overTex]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }

    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.spriteVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.spriteVao);
    const q = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, q);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.spriteBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
    for (const [loc, off] of [[1, 0], [2, 16]] as const) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
  }

  private texture(min: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.texture(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, w, h };
  }

  private makeNoise(seed: number): WebGLTexture {
    const gl = this.gl;
    const n = 256;
    const r = rng(seed ^ 0x5bd1e995);
    const data = new Uint8Array(n * n * 4);
    for (let i = 0; i < data.length; i++) data[i] = Math.floor(r() * 256);
    const t = this.texture(gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return t;
  }

  /** Emulsion grain: gaussian noise softened to about one and a half pixels, sampled 1:1 so it never shows a lattice. */
  private makeGrain(seed: number): WebGLTexture {
    const gl = this.gl;
    const n = 512;
    const r = rng(seed ^ 0x9e3779b9);
    const data = new Uint8Array(n * n * 4);
    for (let c = 0; c < 4; c++) {
      const src = new Float32Array(n * n);
      for (let i = 0; i < src.length; i++) src[i] = r.gauss();
      const tmp = new Float32Array(n * n);
      const k = [0.24, 0.52, 0.24];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) tmp[y * n + x] = k[0]! * src[y * n + ((x + n - 1) % n)]! + k[1]! * src[y * n + x]! + k[2]! * src[y * n + ((x + 1) % n)]!;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const v = k[0]! * tmp[((y + n - 1) % n) * n + x]! + k[1]! * tmp[y * n + x]! + k[2]! * tmp[((y + 1) % n) * n + x]!;
        data[(y * n + x) * 4 + c] = Math.max(0, Math.min(255, Math.round(127.5 + v * 2.6 * 42)));
      }
    }
    const t = this.texture(gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return t;
  }

  private program(key: string, vert: string, frag: string, attribs: string[]): Program {
    const cached = this.programs.get(key);
    if (cached) return cached;
    const gl = this.gl;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s) ?? '';
        const line = Number(/ERROR: \d+:(\d+)/.exec(log)?.[1] ?? 0);
        const ctx = src.split('\n').slice(Math.max(0, line - 3), line + 2).map((l, i) => `${Math.max(1, line - 2) + i}: ${l}`).join('\n');
        throw new Error(`Shader "${key}": ${log}\n${ctx}`);
      }
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
    attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Program "${key}": ${gl.getProgramInfoLog(p)}`);
    const prog = { p, loc: new Map() };
    this.programs.set(key, prog);
    return prog;
  }

  private pass(
    key: string,
    frag: string,
    out: Target | null,
    uniforms: Uniforms,
    textures: Record<string, WebGLTexture>,
  ): void {
    const gl = this.gl;
    const prog = this.program(key, VERT, frag, ['a']);
    gl.useProgram(prog.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out?.fbo ?? null);
    gl.viewport(0, 0, out?.w ?? this.W, out?.h ?? this.H);
    gl.disable(gl.BLEND);
    let unit = 0;
    for (const [name, tex] of Object.entries(textures)) {
      const l = this.location(prog, name);
      if (!l) continue;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(l, unit++);
    }
    this.set(prog, uniforms);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private location(prog: Program, name: string): WebGLUniformLocation | null {
    if (!prog.loc.has(name)) prog.loc.set(name, this.gl.getUniformLocation(prog.p, name));
    return prog.loc.get(name)!;
  }

  private set(prog: Program, uniforms: Uniforms): void {
    const gl = this.gl;
    for (const [name, v] of Object.entries(uniforms)) {
      if (typeof v === 'number') {
        const l = this.location(prog, name);
        if (l) gl.uniform1f(l, v);
      } else if (v instanceof Float32Array) {
        // arrays are declared as vec4 name[N]
        const l = this.location(prog, `${name}[0]`);
        if (l) gl.uniform4fv(l, v);
      } else {
        const l = this.location(prog, name);
        if (!l) continue;
        if (v.length === 2) gl.uniform2f(l, v[0]!, v[1]!);
        else if (v.length === 3) gl.uniform3f(l, v[0]!, v[1]!, v[2]!);
        else gl.uniform4f(l, v[0]!, v[1]!, v[2]!, v[3]!);
      }
    }
  }

  private upload(tex: WebGLTexture, source: TexImageSource, mips: boolean, premultiply = false): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** The words, as a texture the set can light, shadow, burn or refract. */
  uploadText(source: TexImageSource): void {
    this.upload(this.textTex, source, true);
    const [a, b] = this.softA;
    this.pass('copy', COPY, a, { uRes: [a.w, a.h], uLod: 2, uText01: 1 }, { uTex: this.textTex });
    this.blur(a, b, 1.25);
    const [c, d] = this.softB;
    this.pass('copy', COPY, c, { uRes: [c.w, c.h], uLod: 0, uText01: 0 }, { uTex: a.tex });
    this.blur(c, d, 1.6);
    this.blur(c, d, 2.4);
  }

  /** Uploaded once, with mipmaps: blurred levels are what the focus shader reads. */
  private picture(ref: string, endless = false): { color: WebGLTexture; depth: WebGLTexture } {
    const got = this.pictures.get(ref);
    if (got) return got;
    const src = this.opts.pictures?.get(ref);
    if (!src) throw new Error(`picture "${ref}" was not loaded`);
    const gl = this.gl;
    const color = this.texture(gl.LINEAR_MIPMAP_LINEAR);
    if (endless) for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.REPEAT);
    this.upload(color, src.color, true);
    let depth: WebGLTexture;
    if (src.depth) {
      depth = this.texture(gl.LINEAR_MIPMAP_LINEAR);
      this.upload(depth, src.depth, true);
    } else depth = this.ramp ??= this.makeRamp();
    const t = { color, depth };
    this.pictures.set(ref, t);
    return t;
  }

  /** Without a distance map: the foot of the picture is near and the top is far, as in most photographs. */
  private makeRamp(): WebGLTexture {
    const gl = this.gl;
    const t = this.texture(gl.LINEAR);
    const d = new Uint8Array(64 * 4);
    for (let i = 0; i < 64; i++) d.fill(Math.round(40 + 120 * Math.pow(i / 63, 1.5)), i * 4, i * 4 + 4);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 64, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    return t;
  }

  uploadAux(source: TexImageSource): void {
    this.upload(this.auxTex, source, false);
  }

  uploadOverlay(source: TexImageSource): void {
    this.upload(this.overTex, source, false, true);
  }

  private blur(a: Target, b: Target, spread: number): void {
    this.pass('blur', BLUR, b, { uRes: [b.w, b.h], uDir: [spread, 0] }, { uTex: a.tex });
    this.pass('blur', BLUR, a, { uRes: [a.w, a.h], uDir: [0, spread] }, { uTex: b.tex });
  }

  private scene(out: Target, base: Uniforms, state: SceneState): void {
    const gl = this.gl;
    const textures: Record<string, WebGLTexture> = {
      uText: this.textTex,
      uSoft: this.softA[0].tex,
      uWide: this.softB[0].tex,
      uAux: this.auxTex,
      uNoise: this.noiseTex,
    };
    if (state.pictures?.a) {
      const a = this.picture(state.pictures.a);
      const b = state.pictures.b ? this.picture(state.pictures.b) : a;
      Object.assign(textures, { uPicA: a.color, uDepA: a.depth, uPicB: b.color, uDepB: b.depth });
    }
    if (this.pre && this.preSrc) {
      this.pass('pre', this.preSrc, this.pre, { ...base, ...state.uniforms, uRes: [this.pre.w, this.pre.h] }, textures);
      Object.assign(textures, { uPre: this.pre.tex });
    }
    this.pass('scene', this.sceneSrc, out, { ...base, ...state.uniforms, uRes: [out.w, out.h] }, textures);
    if (state.sprites?.length && base.uMask === 0) {
      const prog = this.program('sprites', SPRITE_V, SPRITE_F, ['a', 's', 'c']);
      gl.useProgram(prog.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
      gl.viewport(0, 0, out.w, out.h);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(this.spriteVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
      gl.bufferData(gl.ARRAY_BUFFER, state.sprites, gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, state.sprites.length / 8);
      gl.disable(gl.BLEND);
    }
  }

  /**
   * Draws one frame. `second` is the same scene one reel-length earlier: near the end of a loop
   * both are cross-dissolved in linear light, so the last frame flows into the first.
   */
  render(opts: {
    base: Uniforms;
    first: SceneState;
    second?: { base: Uniforms; state: SceneState; mix: number; prepare: () => void };
    stock: FilmStock;
    frame: number;
    weave: readonly [number, number];
    fade: number;
    overlay: number;
    raw: boolean;
    clock: readonly [number, number];
  }): void {
    const { stock } = opts;
    const veils = opts.raw ? [] : (this.opts.veils ?? []);
    const veilTex: Record<string, WebGLTexture> = {};
    const veilSet: Uniforms = { uClock: opts.clock };
    veils.forEach((v, i) => {
      veilTex[`uV${i}`] = this.picture(v.ref, v.a[2] > 2.5).color;
      veilSet[`uVa${i}`] = v.a;
      veilSet[`uVb${i}`] = v.b;
    });
    this.scene(this.main, opts.base, opts.first);
    let src = this.main;
    if (opts.second && opts.second.mix > 0) {
      opts.second.prepare();
      this.scene(this.alt, opts.second.base, opts.second.state);
      const out = this.mixTarget ?? (this.mixTarget = this.target(this.W, this.H));
      this.pass('mix', MIX, out, { uRes: [out.w, out.h], uK: opts.second.mix }, { uA: this.main.tex, uB: this.alt.tex });
      src = out;
    }
    if (!opts.raw) {
      let prev: Target = src;
      this.bloom.forEach(([a, b], i) => {
        if (i === 0) this.pass('bright', BRIGHT, a, { uRes: [a.w, a.h], uSrc: [prev.w, prev.h], uThr: stock.threshold }, { uTex: prev.tex });
        else this.pass('copy', COPY, a, { uRes: [a.w, a.h], uLod: 0, uText01: 0 }, { uTex: prev.tex });
        this.blur(a, b, 1.3);
        this.blur(a, b, 2.1);
        prev = a;
      });
    }
    this.pass(
      `film${veils.length}`,
      FILM(veils.length),
      null,
      {
        uRes: [this.W, this.H],
        uFrame: opts.frame,
        uWeave: opts.weave,
        uRawMode: opts.raw ? 1 : 0,
        uExposure: stock.exposure,
        uBloom: stock.bloom,
        uHal: stock.halation,
        uVig: stock.vignette,
        uGrain: stock.grain,
        uCA: stock.aberration * 4,
        uSat: stock.saturation,
        uLift: stock.lift,
        uGain: stock.gain,
        uScratch: stock.scratches,
        uFade: opts.fade,
        uOverA: opts.overlay,
        ...veilSet,
      },
      { uTex: src.tex, uB1: this.bloom[0]![0].tex, uB2: this.bloom[1]![0].tex, uB3: this.bloom[2]![0].tex, uOver: this.overTex, uNoise: this.noiseTex, uGrainTex: this.grainTex, ...veilTex },
    );
    this.gl.finish();
  }
  private mixTarget: Target | null = null;
}
