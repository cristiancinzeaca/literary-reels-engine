import { strip } from '../core/schema.ts';
import { METRIC_KEYS, type FilmRecord, type Ledger, type Metrics } from './ledger.ts';

/** Splits CSV or TSV as spreadsheets and Meta write it: quotes, doubled quotes, line breaks inside a field, a BOM. */
export const parseTable = (text: string): Record<string, string>[] => {
  const src = text.replace(/^\uFEFF/, '');
  const head = src.slice(0, src.indexOf('\n') < 0 ? undefined : src.indexOf('\n'));
  const sep = [',', ';', '\t'].map((c) => ({ c, n: head.split(c).length })).sort((a, b) => b.n - a.n)[0]!.c;
  const rows: string[][] = [[]];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === sep) {
      rows.at(-1)!.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      rows.at(-1)!.push(field);
      field = '';
      rows.push([]);
    } else field += c;
  }
  rows.at(-1)!.push(field);
  const [names, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return names ? body.map((r) => Object.fromEntries(names.map((n, i) => [n.trim(), (r[i] ?? '').trim()]))) : [];
};

/** 1.234 · 1,234 · 1.234,5 · 12,3 % · 1:05 · 1,2 mil · 3.4K. Anything else is unknown, not zero. */
export const parseNumber = (raw: string): number | undefined => {
  let s = raw.trim().toLowerCase().replace(/\s| /g, '');
  if (!s || /^(-|–|—|n\/?a|null|--)$/.test(s)) return undefined;
  const clock = /^(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/.exec(s);
  if (clock) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  let k = 1;
  const unit = /(mill?|mil|mm|k|m|%|s|seg|sec)\.?$/.exec(s);
  if (unit) {
    s = s.slice(0, -unit[0].length);
    k = /^mil$|^k$/.test(unit[1]!) ? 1e3 : /^(mill?|mm|m)$/.test(unit[1]!) ? 1e6 : unit[1] === '%' ? 0.01 : 1;
  }
  if (!/^[+-]?[\d.,]+$/.test(s)) return undefined;
  const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) s = dot > comma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  else {
    const at = Math.max(dot, comma);
    // one separator followed by exactly three digits groups thousands, unless a unit follows (1.234 K)
    if (at >= 0) s = (s.match(/[.,]/g)!.length > 1 || (s.length - at === 4 && k === 1 && !/^0/.test(s))) ? s.replace(/[.,]/g, '') : s.replace(',', '.');
  }
  const v = Number(s) * k;
  return Number.isFinite(v) ? v : undefined;
};

type Field = (typeof METRIC_KEYS)[number] | 'id' | 'postId' | 'url' | 'title' | 'description' | 'date' | 'followers' | 'duration' | 'interactions';

/** Column names in English and Spanish, by pattern: Meta changes them often. Earlier patterns win. */
const COLUMNS: [Field, RegExp][] = [
  ['id', /^(id|story-id|reel-id|film|historia)$/],
  ['postId', /^(post-id|facebook-post-id|asset-id|video-id|video-asset-id|identificador-de-la-publicacion|id-de-la-publicacion|identificador-del-video)$/],
  ['url', /^(permalink|url|link|enlace-permanente|enlace|enlace-a-la-publicacion)$/],
  ['title', /^(title|titulo|post-title)$/],
  ['description', /^(description|descripcion|caption|post-message|texto|mensaje)$/],
  ['duration', /^(duration|duracion)(-\(?(sec|seconds|seg|segundos)\)?)?$/],
  ['averageWatchSeconds', /^(average|avg|promedio|media|tiempo-medio|tiempo-promedio).*(second|watch|time|segundo|reproduc|visualiz|visto)|^(average|avg)-?watch/],
  ['retention', /retention|retencion|(average|avg|promedio|porcentaje).*(percent|%|percentage|porcentaje|del-video)/],
  ['watchSeconds', /^(seconds-viewed|watch-time|watch-?seconds|total-watch-time|segundos-(visualizados|reproducidos|vistos)|tiempo-de-(visualizacion|reproduccion))/],
  ['follows', /^(follows|new-follows|net-follows|seguimientos|nuevos-seguidores|seguidores-ganados)$/],
  ['followers', /^(followers|total-followers|seguidores|seguidores-totales)$/],
  ['views', /^(views|visualizaciones|plays|reproducciones|video-views|reels-plays|vistas)$/],
  ['reach', /^(reach|alcance|viewers|espectadores|people-reached|personas-alcanzadas)$/],
  ['interactions', /reactions.*comments.*shares|reacciones.*comentarios.*compart/],
  ['shares', /^(shares|compartidos|veces-que-se-compartio|veces-compartido)/],
  ['comments', /^(comments|comentarios)$/],
  ['reactions', /^(reactions|reacciones|likes|me-gusta|likes-and-reactions|me-gusta-y-reacciones)$/],
  ['saves', /^(saves|saved|guardados|veces-guardado|veces-que-se-guardo)$/],
  ['date', /^(date|fecha|publish-time|published|hora-de-publicacion|fecha-de-publicacion|publish-date)$/],
];

export const mapColumns = (names: readonly string[], custom: Record<string, string> = {}): { map: Map<string, Field>; ignored: string[] } => {
  const map = new Map<string, Field>();
  const ignored: string[] = [];
  for (const n of names) {
    const wanted = custom[n] as Field | undefined;
    const key = strip(n).replace(/[^a-z0-9%()-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    const hit = wanted ?? COLUMNS.find(([, re]) => re.test(key))?.[0];
    if (hit && hit !== 'interactions' && ![...map.values()].includes(hit)) map.set(n, hit);
    else ignored.push(n);
  }
  return { map, ignored };
};

const firstLine = (s: string): string => strip((s.split('\n')[0] ?? '').replace(/[^\p{L}\p{N}\s]/gu, ' ')).slice(0, 70);

/** Finds the film a row talks about: our id, the post id, the link, then the text of the post. */
const match = (row: Partial<Record<Field, string>>, films: FilmRecord[]): FilmRecord | null => {
  const byId = row.id && films.find((f) => f.id === row.id);
  if (byId) return byId;
  const posts = films.flatMap((f) => f.publications.map((p) => ({ f, p })));
  const hit = posts.find(({ p }) => (row.postId && p.postId === row.postId) || (row.url && p.url && p.url.replace(/\/+$/, '') === row.url.replace(/\/+$/, '')) || (row.url && p.postId && row.url.includes(p.postId)));
  if (hit) return hit.f;
  const text = firstLine(row.description || row.title || '');
  if (text.length < 8) return null;
  const same = films.filter((f) => firstLine(f.description) === text || strip(f.title) === text);
  return same.length === 1 ? same[0]! : null;
};

export type ImportReport = { rows: number; matched: { id: string; fields: string[] }[]; unmatched: string[]; columns: Record<string, string>; ignoredColumns: string[]; notes: string[] };

/** Adds one snapshot per film. Numbers are stored as they come: nothing is estimated or completed. */
export const importMetrics = (l: Ledger, raw: string, o: { source: string; capturedAt: string; json: boolean; map?: Record<string, string>; platform?: 'facebook' | 'instagram' }): ImportReport => {
  let rows: Record<string, string>[];
  if (o.json) {
    const d = JSON.parse(raw) as unknown;
    const list = Array.isArray(d) ? d : ((d as { films?: unknown[]; rows?: unknown[]; data?: unknown[] }).films ?? (d as { rows?: unknown[] }).rows ?? (d as { data?: unknown[] }).data ?? [d]);
    rows = (list as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => [k, String(v)])));
  } else rows = parseTable(raw);
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  // our own field names are always understood
  const own = Object.fromEntries(names.filter((n) => (METRIC_KEYS as readonly string[]).includes(n) || ['id', 'postId', 'url', 'date', 'followers', 'duration'].includes(n)).map((n) => [n, n]));
  const { map, ignored } = mapColumns(names, { ...own, ...(o.map ?? {}) });
  const report: ImportReport = { rows: rows.length, matched: [], unmatched: [], columns: Object.fromEntries(map), ignoredColumns: ignored, notes: [] };
  for (const [i, r] of rows.entries()) {
    const row: Partial<Record<Field, string>> = {};
    for (const [n, f] of map) if (r[n]) row[f] = r[n];
    if (row.followers && !row.id && !row.postId && !row.url && !row.title && !row.description) {
      const count = parseNumber(row.followers);
      if (count !== undefined) l.followers = [...l.followers.filter((x) => x.date !== (row.date ?? o.capturedAt).slice(0, 10)), { date: (row.date ?? o.capturedAt).slice(0, 10), count }].sort((a, b) => a.date.localeCompare(b.date));
      continue;
    }
    const film = match(row, l.films);
    if (!film) {
      report.unmatched.push(row.id ?? row.postId ?? row.url ?? (row.title || row.description || `row ${i + 2}`).slice(0, 60));
      continue;
    }
    const m: Metrics = { capturedAt: o.capturedAt, source: o.source };
    for (const k of METRIC_KEYS) {
      const v = row[k] === undefined ? undefined : parseNumber(row[k]!);
      if (v !== undefined && v >= 0) m[k] = v;
    }
    // Facebook sometimes gives milliseconds; a film of 25 s cannot be watched for 4000 s on average
    if (m.averageWatchSeconds !== undefined && m.averageWatchSeconds > film.seconds * 60) m.averageWatchSeconds /= 1000;
    if (m.retention !== undefined && m.retention > 3) m.retention /= 100;
    if (m.retention === undefined && m.averageWatchSeconds !== undefined) m.retention = m.averageWatchSeconds / film.seconds;
    const fields = METRIC_KEYS.filter((k) => m[k] !== undefined);
    if (!fields.length) {
      report.notes.push(`${film.id}: the row has no numbers`);
      continue;
    }
    film.metrics = [...film.metrics.filter((x) => !(x.capturedAt.slice(0, 10) === m.capturedAt.slice(0, 10) && x.source === m.source)), m].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
    if (row.postId || row.url) {
      const known = film.publications.some((p) => (row.postId && p.postId === row.postId) || (row.url && p.url === row.url));
      if (!known) film.publications.push({ platform: o.platform ?? (/instagram/.test(row.url ?? '') ? 'instagram' : 'facebook'), date: day(row.date) ?? o.capturedAt.slice(0, 10), postId: row.postId, url: row.url });
    }
    report.matched.push({ id: film.id, fields });
  }
  return report;
};

/** 2027-01-31, 31/01/2027 or Meta's 01/31/2027 14:05. */
export const day = (s: string | undefined): string | undefined => {
  if (!s) return undefined;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (iso) return iso[1];
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s);
  if (!m) return undefined;
  const [a, b] = [Number(m[1]), Number(m[2])];
  const [d, mo] = b > 12 ? [b, a] : a > 12 ? [a, b] : /\d:\d/.test(s) ? [b, a] : [a, b];
  return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
