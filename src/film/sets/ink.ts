import { noise1, rng, type Rng } from '../../core/math.ts';

export type P = readonly [number, number];

/**
 * A brush and a bottle of ink. Lines swell, tremble and are redrawn a few times per second, which is
 * what makes a still drawing look alive.
 */
export class Ink {
  private n = 0;
  readonly r: Rng;
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    private seed: number,
    /** Which redraw this is. Same number, same tremble. */
    private boil: number,
    public color = '#1b1715',
  ) {
    this.r = rng(seed * 7 + 3);
  }

  /** Catmull-Rom through the points, resampled at an even pace. */
  curve(pts: readonly P[], closed = false, step = 7): P[] {
    if (pts.length < 3) {
      const [a, b] = [pts[0]!, pts[pts.length - 1]!];
      const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      return Array.from({ length: n + 1 }, (_, i): P => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    }
    const out: P[] = [];
    const m = pts.length;
    const at = (i: number): P => (closed ? pts[((i % m) + m) % m]! : pts[Math.max(0, Math.min(m - 1, i))]!);
    for (let i = 0; i < (closed ? m : m - 1); i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
        out.push([f(0), f(1)]);
      }
    }
    out.push(closed ? out[0]! : pts[m - 1]!);
    return out;
  }

  private shake(p: P, i: number, amp: number, id: number): P {
    const s = this.seed + id * 13;
    const u = i * 0.13;
    return [p[0] + amp * (noise1(u, s) + 0.55 * noise1(u * 1.9 + this.boil * 7.7, s + 1)), p[1] + amp * (noise1(u + 40, s + 2) + 0.55 * noise1(u * 1.9 + this.boil * 5.3 + 40, s + 3))];
  }

  /** One stroke of the brush. `press` shapes it: 'both' ends thin, 'in' starts thin, 'even' like a pen. */
  line(pts: readonly P[], w = 6, o: { closed?: boolean; press?: 'both' | 'in' | 'out' | 'even'; wobble?: number; color?: string; straight?: boolean } = {}): void {
    const id = this.n++;
    const c = (o.straight ? this.poly(pts, o.closed) : this.curve(pts, o.closed)).map((p, i) => this.shake(p, i, o.wobble ?? 1.5, id));
    const n = c.length;
    if (n < 2) return;
    const left: P[] = [];
    const right: P[] = [];
    for (let i = 0; i < n; i++) {
      const a = c[Math.max(0, i - 1)]!, b = c[Math.min(n - 1, i + 1)]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
      const u = i / (n - 1);
      const press = o.closed || o.press === 'even' ? 1 : o.press === 'in' ? Math.min(1, u * 3 + 0.25) : o.press === 'out' ? Math.min(1, (1 - u) * 3 + 0.2) : 0.35 + 0.65 * Math.pow(Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, u))), 0.55);
      const h = (w / 2) * press * (0.86 + 0.26 * noise1(i * 0.09 + id * 3.1, this.seed + 9) + 0.10 * noise1(i * 0.4, this.seed + id));
      left.push([c[i]![0] + nx * h, c[i]![1] + ny * h]);
      right.push([c[i]![0] - nx * h, c[i]![1] - ny * h]);
    }
    const { ctx } = this;
    ctx.fillStyle = o.color ?? this.color;
    ctx.beginPath();
    left.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i]![0], right[i]![1]);
    ctx.closePath();
    ctx.fill();
  }

  private poly(pts: readonly P[], closed = false): P[] {
    const out: P[] = [];
    const m = pts.length;
    for (let i = 0; i < (closed ? m : m - 1); i++) out.push(...this.curve([pts[i]!, pts[(i + 1) % m]!]).slice(0, -1));
    out.push(closed ? out[0]! : pts[m - 1]!);
    return out;
  }

  private path(pts: readonly P[], straight: boolean, dx = 0, dy = 0): void {
    const id = this.n++;
    const c = (straight ? this.poly(pts, true) : this.curve(pts, true)).map((p, i) => this.shake(p, i, 1.2, id));
    this.ctx.beginPath();
    c.forEach((p, i) => (i ? this.ctx.lineTo(p[0] + dx, p[1] + dy) : this.ctx.moveTo(p[0] + dx, p[1] + dy)));
    this.ctx.closePath();
  }

  /** A closed form: a wash that does not quite match its outline, as printed cartoons had it. */
  shape(pts: readonly P[], o: { fill?: string; line?: number; straight?: boolean; shift?: P; wobble?: number } = {}): void {
    if (o.fill) {
      this.path(pts, !!o.straight, o.shift?.[0] ?? 0, o.shift?.[1] ?? 0);
      this.ctx.fillStyle = o.fill;
      this.ctx.fill();
    }
    if (o.line !== 0) this.line(pts, o.line ?? 6, { closed: true, straight: o.straight, wobble: o.wobble });
  }

  oval(x: number, y: number, rx: number, ry: number, o: { fill?: string; line?: number; tilt?: number } = {}): void {
    const c = Math.cos(o.tilt ?? 0), s = Math.sin(o.tilt ?? 0);
    const pts = Array.from({ length: 12 }, (_, i): P => {
      const a = (i / 12) * Math.PI * 2, u = Math.cos(a) * rx, v = Math.sin(a) * ry;
      return [x + u * c - v * s, y + u * s + v * c];
    });
    this.shape(pts, { fill: o.fill, line: o.line });
  }

  dot(x: number, y: number, r: number, color = this.color): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.ellipse(x, y, r, r * 1.12, 0, 0, Math.PI * 2);
    this.ctx.fill();
  }

  /** Parallel strokes inside a form. */
  hatch(pts: readonly P[], o: { angle?: number; gap?: number; w?: number; color?: string; straight?: boolean } = {}): void {
    const { ctx } = this;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const R = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + 6;
    const a = o.angle ?? 0.9, gap = o.gap ?? 13;
    ctx.save();
    this.path(pts, !!o.straight);
    ctx.clip();
    const c = Math.cos(a), s = Math.sin(a);
    for (let d = -R; d <= R; d += gap) {
      const k = d + 2.4 * noise1(d * 0.21, this.seed + 71);
      const l = R * (0.9 + 0.1 * noise1(d * 0.5, this.seed + 5));
      this.line([[cx + c * -l - s * k, cy + s * -l + c * k], [cx + s * -k + c * 0, cy + c * k], [cx + c * l - s * k, cy + s * l + c * k]], o.w ?? 2.6, { wobble: 1.1, color: o.color, press: 'even' });
    }
    ctx.restore();
  }

  text(s: string, x: number, y: number, px: number, o: { font?: string; align?: CanvasTextAlign; color?: string; max?: number } = {}): void {
    const { ctx } = this;
    ctx.save();
    ctx.font = `600 ${px}px "${o.font ?? 'Ibarra Real Nova'}"`;
    ctx.letterSpacing = '0px';
    ctx.textAlign = o.align ?? 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = o.color ?? this.color;
    ctx.fillText(s, x, y, o.max);
    ctx.restore();
  }
}

/** Paper and wash. The drawing arrives in the aux texture; the words, separately, as always. */
export const INK_SCENE = /* glsl */ `
uniform vec4 uView;   // x, y, zoom, _
uniform vec4 uTone;   // paper r,g,b, amount of shade
vec3 inkPage(vec2 px,inout float mask){
  vec2 p=(px-vec2(540.,1060.))/uView.z+vec2(540.,1060.)+uView.xy;
  float fib=fbm(px*.016)*.5+vn(px*vec2(.42,.42))*.25+vn(px*1.1)*.25;
  vec3 paper=lin(uTone.rgb)*(.88+.20*fib);
  vec2 vg=(px-vec2(540.,960.))/vec2(540.,960.);paper*=1.-uTone.w*dot(vg,vg)*.32;
  vec4 a=texture(uAux,p/vec2(1080.,1920.));
  /* wash pools at its edges and lets the grain of the paper through */
  float g=vn(p*.55)*.6+vn(p*1.7)*.4;vec3 ink=lin(a.rgb);float full=1.-smoothstep(.01,.10,lum(ink));
  float pool=a.a*(mix(.88,.96,full)+.24*smoothstep(.35,.8,fbm(p*.011+5.)));float dry=smoothstep(.55,.93,g)*.07*full;
  vec3 col=mix(paper,mix(paper*ink*1.25,ink,.62),clamp(pool*(1.-dry),0.,1.));
  vec3 w=words(px);float worn=smoothstep(.70,.9,vn(px*.31)*.5+fbm(px*.045)*.5);mask=w.x;
  return mix(col,vec3(.018,.015,.014),w.x*(1.-.16*worn));}
`;
