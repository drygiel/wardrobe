// The frame's cutting order for the joiner as one HTML document, A4 landscape, drawn from app/components/cutlist.json:
// a cover with the rules, the three boards, then every piece with a view of each face that is worked on and a hole table.
// scripts/pdf.ts prints it to public/docs/rama-zlecenie-ciecia.pdf (`yarn pdf`; `yarn order` exports the list first).
//
// A piece is described in its own axes, because the joiner has a loose board and no wardrobe: X along its length from
// end A, Y across its width from edge K1, Z through its thickness from face P2. Every view names the edges it shows.
import { mm, partLabel } from '../app/editor/labels';
import { code, type Groove, type Hole, type Piece, PIECES, plural, SHEET, size, totals } from '../app/sections/orderList';

const WARDROBE = ['front', 'tył', 'prawy bok', 'lewy bok', 'spód', 'góra']; // the face (axis, side) as it stands in the wardrobe
const ENDS: Record<string, [number, number]> = { przedni: [0, 0], tylny: [0, 1], prawy: [1, 0], lewy: [1, 1], dolny: [2, 0], górny: [2, 1] };
const ALONG: Record<string, number> = { 'od frontu': 0, 'od prawej': 1, 'od dołu': 2 };
const [BOARD_LENGTH, BOARD_WIDTH] = SHEET.split(' × ').map(Number);

// Drawing area of one view in millimetres of paper, and the width a break in a long part takes
const AREA = { width: 232, height: 80, plain: 50 }; // `plain`: the height of a view with nothing to drill or rout on it
const BREAK = 7;
const BOARD_SCALE = Math.ceil(BOARD_LENGTH / AREA.width); // the boards at a whole scale that fits the page: 1 : 13
const SCALES = [1 / 2, 1 / 2.5, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7.5, 1 / 10, 1 / 12.5, 1 / 15, 1 / 20];

type Frame = { L: number; W: number; T: number };
// Screen right and up of a view onto face (a, s): h and v are the piece's axes, the signs keep the image unmirrored
type View = { a: number; s: number; h: number; v: number; hSign: number; vSign: number };
type Mark = { value: number; at: number; kind: 'hole' | 'groove' | 'shape'; from?: number };

const frameOf = (p: Piece): Frame => {
  const [L, W, T] = [0, 1, 2].sort((i, j) => p.box[j] - p.box[i] || i - j);
  return { L, W, T };
};
const tag = (f: Frame, a: number, s: number) => (a === f.T ? `P${s ? 1 : 2}` : a === f.W ? `K${s ? 2 : 1}` : s ? 'B' : 'A');
const faceName = (f: Frame, a: number, s: number) => `${a === f.T ? 'płaszczyzna' : a === f.W ? 'krawędź' : 'czoło'} ${tag(f, a, s)}`;
const letter = (f: Frame, axis: number) => (axis === f.L ? 'X' : axis === f.W ? 'Y' : 'Z');
const datum = (f: Frame, axis: number) => (axis === f.L ? 'czoła A' : axis === f.W ? 'krawędzi K1' : 'płaszczyzny P2');
const levi = (i: number, j: number, k: number) => ((j - i + 3) % 3 === 1 ? 1 : -1) * (i === j || j === k || i === k ? 0 : 1);

function viewOf(f: Frame, a: number, s: number): View {
  const n = s ? 1 : -1;
  if (a === f.L) return { a, s, h: f.W, v: f.T, hSign: levi(f.W, f.T, a) * n, vSign: 1 };
  const v = a === f.T ? f.W : f.T;
  return { a, s, h: f.L, v, hSign: 1, vSign: levi(f.L, v, a) * n };
}

const holeFace = (h: Hole): [number, number] => [h.axis, h.into > 0 ? 0 : 1];
const grooveFace = (g: Groove): [number, number] => {
  const t = [0, 1, 2].reduce((best, i) => (g.max[i] - g.min[i] < g.max[best] - g.min[best] ? i : best), 0);
  return [t, g.min[t] < 1e-6 ? 0 : 1];
};
const same = (a: [number, number], v: View) => a[0] === v.a && a[1] === v.s;

// The faces to draw: the wide face with the most work on it first, then every other face with a hole or a groove,
// and a view along each 45° cut, where its slope shows
function viewsOf(p: Piece, f: Frame) {
  const work = new Map<string, number>();
  const add = ([a, s]: [number, number], n = 1) => work.set(`${a}${s}`, (work.get(`${a}${s}`) ?? 0) + n);
  p.holes.forEach(h => add(holeFace(h)));
  p.grooves.forEach(g => add(grooveFace(g)));
  const main = (work.get(`${f.T}0`) ?? 0) > (work.get(`${f.T}1`) ?? 0) ? 0 : 1;
  add([f.T, main], 0);
  p.mitreEnds.forEach(m => {
    const run = ALONG[m.along];
    if (!work.has(`${run}0`) && !work.has(`${run}1`)) add([run, 0], 0);
  });
  const order: [number, number][] = [[f.T, main], [f.T, 1 - main], [f.W, 0], [f.W, 1], [f.L, 0], [f.L, 1]];
  return order.filter(([a, s]) => work.has(`${a}${s}`)).map(([a, s]) => viewOf(f, a, s));
}

// Holes in the order they are numbered: view by view, then along the piece
function numbered(p: Piece, views: View[]) {
  const index = (h: Hole) => views.findIndex(v => same(holeFace(h), v));
  return [...p.holes].sort((a, b) => index(a) - index(b) || a.entry[views[index(a)].h] - b.entry[views[index(b)].h] || a.entry[views[index(a)].v] - b.entry[views[index(b)].v]);
}

const r1 = (v: number) => Math.round(v * 100) / 100;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Where the kept stretches of a long part start and end, so that every feature stays and the plain wood between goes
function stretches(length: number, features: number[], margin: number) {
  if (!Number.isFinite(margin)) return [[0, length]];
  const spans: number[][] = [];
  [...features, 0, length].sort((a, b) => a - b).forEach(x => {
    const span = [Math.max(0, x - margin), Math.min(length, x + margin)];
    const last = spans[spans.length - 1];
    if (last && span[0] - last[1] < 60) last[1] = Math.max(last[1], span[1]);
    else spans.push(span);
  });
  return spans;
}

function fitted(length: number, across: number, features: number[], high: number, whole = false) {
  const scaleOf = (spans: number[][]) => {
    const kept = spans.reduce((sum, [a, b]) => sum + b - a, 0);
    const room = Math.min((AREA.width - (spans.length - 1) * BREAK) / kept, high / across, 1);
    return SCALES.find(s => s <= room + 1e-9) ?? SCALES[SCALES.length - 1];
  };
  const best = scaleOf(stretches(length, features, whole ? Infinity : 45));
  // the widest stretches that still allow the scale the tightest ones gave
  const margin = whole ? Infinity : [Infinity, 600, 400, 250, 150, 100, 70, 45].find(m => scaleOf(stretches(length, features, m)) >= best - 1e-9)!;
  const spans = stretches(length, features, margin);
  const starts: number[] = [];
  let at = 0;
  spans.forEach(([a, b]) => {
    starts.push(at);
    at += (b - a) * best + BREAK;
  });
  const U = (x: number) => {
    const i = Math.max(0, spans.findIndex(([, b], n) => x <= b + 1e-9 || n === spans.length - 1));
    return starts[i] + (Math.min(Math.max(x, spans[i][0]), spans[i][1]) - spans[i][0]) * best;
  };
  return { scale: best, spans, starts, U, width: at - BREAK };
}

// Labels of ordinate dimensions along one side, in as many rows as it takes to keep them apart
function rows(marks: Mark[], gap: number, far: (a: number, b: number) => number = Math.min) {
  const merged = new Map<string, Mark>();
  marks.forEach(m => {
    const key = m.value.toFixed(2);
    const old = merged.get(key);
    // one label a value; a hole's dashed line starts at the hole farthest from the scale
    if (!old || (m.kind === 'hole' && old.kind !== 'hole')) merged.set(key, { ...m });
    else if (m.kind === 'hole' && m.from !== undefined) old.from = far(old.from ?? m.from, m.from);
  });
  const last: number[] = [];
  return [...merged.values()].sort((a, b) => a.at - b.at).map(m => {
    let row = last.findIndex(end => m.at - end >= gap);
    if (row < 0) row = last.length;
    last[row] = m.at;
    return { ...m, row };
  });
}

const normalsOf = ({ v, f }: Piece['mesh']) => f.map(face => {
  const n = [0, 0, 0];
  face.forEach((i, k) => {
    const a = v[i];
    const b = v[face[(k + 1) % face.length]];
    [0, 1, 2].forEach(c => (n[c] += (a[(c + 1) % 3] - b[(c + 1) % 3]) * (a[(c + 2) % 3] + b[(c + 2) % 3])));
  });
  const size = Math.hypot(...n);
  return n.map(c => c / size);
});

type Drawn = { svg: string; scale: number; holes: number; width: number };

function drawView(p: Piece, f: Frame, view: View, holes: Hole[]): Drawn {
  const { h, v, hSign, vSign } = view;
  const [length, across] = [p.box[h], p.box[v]];
  const mine = holes.map((hole, i) => ({ hole, n: i + 1 })).filter(({ hole }) => same(holeFace(hole), view));
  const grooves = p.grooves.filter(g => same(grooveFace(g), view));
  const { v: corners, f: faces } = p.mesh;

  const normals = normalsOf(p.mesh);
  const towards = view.s ? 1 : -1;
  // A face looks at the viewer and nothing of the piece stands before its middle: a groove's wall seen from the edge
  // of the board looks that way too, but lies behind the wood in front of it
  const facing = normals.map((n, i) => {
    if (n[view.a] * towards <= 1e-6) return false;
    const middle = [0, 1, 2].map(c => faces[i].reduce((sum, k) => sum + corners[k][c], 0) / faces[i].length);
    return !faces.some((other, j) => {
      const m = normals[j];
      if (j === i || Math.abs(m[view.a]) < 1e-6) return false;
      const inside = other.reduce((odd, k, e) => {
        const [a, b] = [corners[k], corners[other[(e + 1) % other.length]]];
        return a[v] > middle[v] !== b[v] > middle[v] && middle[h] < a[h] + ((middle[v] - a[v]) / (b[v] - a[v])) * (b[h] - a[h]) ? !odd : odd;
      }, false);
      const depth = corners[other[0]][view.a] - (m[h] * (middle[h] - corners[other[0]][h]) + m[v] * (middle[v] - corners[other[0]][v])) / m[view.a];
      return inside && (depth - middle[view.a]) * towards > 1e-6;
    });
  });
  // The piece's real edges, where two faces meet at an angle: a face the model keeps in two halves has none between them
  const edges = new Map<string, { on: boolean; flat: boolean; first: number }>();
  faces.forEach((face, i) => face.forEach((a, n) => {
    const b = face[(n + 1) % face.length];
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    const old = edges.get(key);
    edges.set(key, old ? { on: old.on || facing[i], flat: normals[old.first].every((c, x) => Math.abs(c - normals[i][x]) < 1e-3), first: old.first } : { on: facing[i], flat: false, first: i });
  }));
  const real = [...edges].filter(([, e]) => !e.flat).map(([key, e]) => ({ on: e.on, ends: key.split(' ').map(i => corners[+i]) }));
  const meeting = new Map<number[], number[][]>();
  real.forEach(({ ends: [a, b] }) => [[a, b], [b, a]].forEach(([from, to]) => {
    const d = to.map((c, i) => c - from[i]);
    meeting.set(from, [...(meeting.get(from) ?? []), d.map(c => c / Math.hypot(...d))]);
  }));
  const straight = (c: number[]) => meeting.get(c)!.length === 2 && meeting.get(c)![0].reduce((sum, x, i) => sum + x * meeting.get(c)![1][i], 0) < -0.999;
  const seen = new Set(real.filter(e => e.on).flatMap(e => e.ends).filter(c => !straight(c)));

  const features = [...mine.map(m => m.hole.entry[h]), ...real.flatMap(e => e.ends.map(c => c[h])), ...grooves.flatMap(g => [g.min[h], g.max[h]])];
  const fit = fitted(length, across, features, mine.length || grooves.length ? AREA.height : AREA.plain, view.a === f.L);
  const k = fit.scale;
  const X = (c: number[]) => (hSign > 0 ? fit.U(c[h]) : fit.U(length - c[h]));
  const Y = (c: number[]) => (vSign > 0 ? (across - c[v]) * k : c[v] * k);
  const [width, height] = [fit.width, across * k];
  const point = (c: number[]) => `${r1(X(c))},${r1(Y(c))}`;

  // Ordinate dimensions: holes on dashed lines, the piece's own corners and the groove as plain ticks
  const along: Mark[] = [];
  const up: Mark[] = [];
  const mark = (c: number[], kind: Mark['kind']) => {
    if (c[h] > 1e-6 && c[h] < length - 1e-6) along.push({ value: c[h], at: X(c), kind, from: Y(c) });
    if (c[v] > 1e-6 && c[v] < across - 1e-6) up.push({ value: c[v], at: Y(c), kind, from: X(c) });
  };
  seen.forEach(c => mark(c, 'shape'));
  grooves.forEach(g => [g.min, g.max].forEach(c => mark(c, 'groove')));
  mine.forEach(({ hole }) => mark(hole.entry, 'hole'));
  const below = rows(along, 3.4);
  const beside = rows(up, 3.3, Math.max);
  const pad = { left: 6 + (Math.max(-1, ...beside.map(m => m.row)) + 1) * 10, top: 11, right: 15, bottom: 5 + (Math.max(-1, ...below.map(m => m.row)) + 1) * 9 };

  const out: string[] = [];
  faces.forEach((face, i) => facing[i] && out.push(`<polygon class="${Math.max(...normals[i].map(Math.abs)) < 0.99 ? 'slope' : 'face'}" points="${face.map(n => point(corners[n])).join(' ')}"/>`));
  grooves.forEach(g => {
    const [a, b] = [g.min, g.max];
    out.push(`<rect class="groove" x="${r1(Math.min(X(a), X(b)))}" y="${r1(Math.min(Y(a), Y(b)))}" width="${r1(Math.abs(X(b) - X(a)))}" height="${r1(Math.abs(Y(b) - Y(a)))}"/>`);
  });
  const lines = (visible: boolean) => real.filter(e => e.on === visible).map(({ ends: [a, b] }) => (Math.hypot(X(a) - X(b), Y(a) - Y(b)) < 0.05 ? '' : `M${point(a)}L${point(b)}`)).join('');
  out.push(`<path class="hidden" d="${lines(false)}"/><path class="edge" d="${lines(true)}"/>`);
  fit.spans.slice(0, -1).forEach((span, i) => {
    const x = r1(fit.starts[i] + (span[1] - span[0]) * k);
    const zig = (at: number) => `M${at} -1.5L${at} ${r1(height * 0.35)}L${at - 1.2} ${r1(height * 0.45)}L${at + 1.2} ${r1(height * 0.55)}L${at} ${r1(height * 0.65)}L${at} ${r1(height + 1.5)}`;
    out.push(`<rect class="gap" x="${x}" y="-1.5" width="${BREAK}" height="${r1(height + 3)}"/><path class="break" d="${zig(x)}${zig(x + BREAK)}"/>`);
  });

  below.forEach(m => {
    const y = height + 4 + m.row * 9;
    out.push(m.kind === 'hole' ? `<path class="guide" d="M${r1(m.at)} ${r1(m.from!)}V${r1(y - 0.6)}"/>` : `<path class="tick ${m.kind}" d="M${r1(m.at)} ${r1(height + 0.6)}V${r1(y - 0.6)}"/>`);
    out.push(`<text class="ord ${m.kind}" transform="translate(${r1(m.at + 0.95)} ${r1(y)}) rotate(-90)" text-anchor="end">${mm(m.value)}</text>`);
  });
  beside.forEach(m => {
    const x = -4 - m.row * 10;
    out.push(m.kind === 'hole' ? `<path class="guide" d="M${r1(m.from!)} ${r1(m.at)}H${r1(x + 0.6)}"/>` : `<path class="tick ${m.kind}" d="M-0.6 ${r1(m.at)}H${r1(x + 0.6)}"/>`);
    out.push(`<text class="ord ${m.kind}" x="${r1(x)}" y="${r1(m.at + 0.95)}" text-anchor="end">${mm(m.value)}</text>`);
  });

  mine.forEach(({ hole, n }) => {
    const [x, y, r] = [X(hole.entry), Y(hole.entry), Math.max((hole.d / 2) * k, 0.9)];
    out.push(`<circle class="${hole.through ? 'hole through' : 'hole'}" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/><path class="cross" d="M${r1(x - r - 0.9)} ${r1(y)}h${r1(2 * r + 1.8)}M${r1(x)} ${r1(y - r - 0.9)}v${r1(2 * r + 1.8)}"/>`);
    out.push(`<text class="nr" x="${r1(x + r + 0.7)}" y="${r1(y - r - 0.5)}">${n}</text>`);
  });

  // Overall sizes and the names of the edges; A, K1 and P2 are the datums and print bold
  const ends = view.a === f.L ? [tag(f, f.W, hSign > 0 ? 0 : 1), tag(f, f.W, hSign > 0 ? 1 : 0)] : ['A', 'B'];
  const sides = [tag(f, v, vSign > 0 ? 1 : 0), tag(f, v, vSign > 0 ? 0 : 1)]; // top, bottom
  const edge = (name: string, x: number, y: number, anchor: string) => `<text class="${/^(A|K1|P2)$/.test(name) ? 'name datum' : 'name'}" x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}">${name}</text>`;
  out.push(`<path class="dim" d="M0 -6.5H${r1(width)}M0 -8v3M${r1(width)} -8v3"/><text class="size" x="${r1(width / 2)}" y="-7.6" text-anchor="middle">${mm(length)}</text>`);
  out.push(`<path class="dim" d="M${r1(width + 9)} 0V${r1(height)}M${r1(width + 7.5)} 0h3M${r1(width + 7.5)} ${r1(height)}h3"/><text class="size" transform="translate(${r1(width + 8)} ${r1(height / 2)}) rotate(-90)" text-anchor="middle">${mm(across)}</text>`);
  out.push(edge(ends[0], 0, -1.6, 'start'), edge(ends[1], width, -1.6, 'end'), edge(sides[0], width + 1.5, 2.6, 'start'), edge(sides[1], width + 1.5, height, 'start'));

  const [w, hgt] = [pad.left + width + pad.right, pad.top + height + pad.bottom];
  return {
    svg: `<svg width="${r1(w)}mm" height="${r1(hgt)}mm" viewBox="${r1(-pad.left)} ${-pad.top} ${r1(w)} ${r1(hgt)}">${out.join('')}</svg>`,
    scale: k,
    holes: mine.length,
    width: w,
  };
}

const scaleText = (k: number) => (k === 1 ? '1 : 1' : `1 : ${mm(Math.round((1 / k) * 10) / 10)}`);
const kind = (h: Hole) => (/^J\d\d$/.test(h.label) ? `kołek ramy ${h.label}` : h.label === 'podpórka' ? 'podpórka półki' : h.label === 'kabel' ? 'przepust kabla' : h.label);

function mitreNotes(p: Piece, f: Frame) {
  const normals = normalsOf(p.mesh);
  return p.mitreEnds.map(m => {
    const [a, s] = ENDS[m.end];
    const run = ALONG[m.along];
    const other = 3 - a - run;
    // the slope looks towards the face it shortens: the face on the other side of the board keeps its full length
    const slope = normals.find(n => Math.max(...n.map(Math.abs)) < 0.99 && n[a] * (s ? 1 : -1) > 0.1);
    const part = m.to - m.from < m.of ? ` tylko na odcinku ${letter(f, run)} ${mm(m.from)}–${mm(m.to)} z ${mm(m.of)}, dalej czoło proste` : ' na całej szerokości';
    return `${faceName(f, a, s)}${part}; pełną długość zachowuje ${faceName(f, other, slope && slope[other] > 0 ? 0 : 1)}`;
  });
}

function pieceSection(p: Piece) {
  const f = frameOf(p);
  const views = viewsOf(p, f);
  const holes = numbered(p, views);
  const [L, W, T] = [f.L, f.W, f.T];
  const inWardrobe = ([[T, 1], [T, 0], [W, 0], [W, 1], [L, 0], [L, 1]] as const).map(([a, s]) => `<b>${tag(f, a, s)}</b> ${WARDROBE[a * 2 + s]}`).join(' · ');
  const visible = p.visible.map(name => { const i = WARDROBE.indexOf(name); return tag(f, i >> 1, i & 1); });
  const grain = p.grain === p.box[L] ? 'X (długość)' : 'Y (szerokość)';
  const facts = [
    ['Wymiar gotowy', `${size(p)} mm`],
    ['Płyta', p.board ?? '–'],
    ['Słoje', `wzdłuż ${grain}`],
    ['Strony widoczne', visible.join(', ') || '–'],
    ['Krawędzie', p.bevel ? `faza ${mm(p.bevel)} mm na wszystkich` : '–'],
  ];
  const ops = [
    ...mitreNotes(p, f).map(text => `<li><b>Ścięcie 45°:</b> ${text}.</li>`),
    ...p.grooves.map(g => {
      const [a, s] = grooveFace(g);
      const run = [0, 1, 2].reduce((best, i) => (g.max[i] - g.min[i] > g.max[best] - g.min[best] ? i : best), 0);
      const side = 3 - a - run;
      const blind = g.blind.map(end => tag(f, ...ENDS[end]));
      return `<li><b>Frez ${mm(g.width)} × ${mm(g.depth)} mm</b> (szerokość × głębokość) na ${faceName(f, a, s).replace('płaszczyzna', 'płaszczyźnie').replace('krawędź', 'krawędzi')}: ${letter(f, side)} ${mm(g.min[side])}–${mm(g.max[side])}, ${letter(f, run)} ${mm(g.min[run])}–${mm(g.max[run])}.${blind.length ? ` Koniec ślepy przy ${blind.map(b => `czole ${b}`).join(' i ')}: narożniki wyrównać na prosto.` : ''}</li>`;
    }),
    ...(p.later.length ? [`<li><b>Nie wiercić:</b> ${p.later.length} ${plural(p.later.length, 'otwór', 'otwory', 'otworów')} Ø${mm(p.later[0].d)} na kabel wykona zamawiający po sklejeniu.</li>`] : []),
  ];
  const figures = views.map(view => {
    const d = drawView(p, f, view, holes);
    const axes = `${letter(f, view.h)} od ${datum(f, view.h)}, ${letter(f, view.v)} od ${datum(f, view.v)}`;
    return `<figure style="width:${r1(d.width)}mm"><figcaption><b>${code(p)} · widok na ${faceName(f, view.a, view.s).replace('płaszczyzna', 'płaszczyznę')}</b> <span>skala ${scaleText(d.scale)}${d.holes ? ` · ${d.holes} ${plural(d.holes, 'otwór', 'otwory', 'otworów')}` : ''} · w szafie: ${WARDROBE[view.a * 2 + view.s]}</span><span class="axes">${axes}</span></figcaption>${d.svg}</figure>`;
  });
  const cell = (h: Hole, axis: number) => (axis === h.axis && !h.dir ? '<td class="n dash">–</td>' : `<td class="n">${mm(h.entry[axis])}</td>`);
  const table = holes.length
    ? `<table class="holes"><thead><tr><th>Nr</th><th>Wiercić w</th><th>X</th><th>Y</th><th>Z</th><th>Ø</th><th>Głębokość</th><th>Przeznaczenie</th><th>Uwagi</th></tr></thead><tbody>${holes.map((h, i) => {
      const [a, s] = holeFace(h);
      const note = h.dir ? `w ścięciu 45°: oś równoległa do ${letter(f, h.axis)}, nie prostopadle do ścięcia` : '';
      return `<tr><td class="n">${i + 1}</td><td>${h.dir ? `ścięcie, od strony ${tag(f, a, s)}` : tag(f, a, s)}</td>${cell(h, L)}${cell(h, W)}${cell(h, T)}<td class="n">${mm(h.d)}</td><td class="n">${h.through ? 'na wylot' : mm(h.depth)}</td><td>${kind(h)}</td><td>${note}</td></tr>`;
    }).join('')}</tbody></table>`
    : '<p class="none">Bez otworów.</p>';

  return `<section class="piece" id="${code(p)}">
  <header><span class="code">${code(p)}</span><div><h2>${esc(partLabel(p.name))}</h2><p class="dims">${size(p)} mm · 1 szt.</p></div>
    <dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></header>
  <p class="where">Położenie w szafie: ${inWardrobe}.</p>
  ${ops.length ? `<ul class="ops">${ops.join('')}</ul>` : ''}
  <div class="views">${figures.join('')}</div>
  ${table}
</section>`;
}

// The three boards with the pieces as laid for cutting, and how much spare wood each board keeps at its ends and edges
function boards(pieces: Piece[]) {
  const k = 1 / BOARD_SCALE;
  const names = [...new Set(pieces.map(p => p.board).filter(Boolean))].sort() as string[];
  const spare: string[] = [];
  const drawn = names.map(name => {
    const on = pieces.filter(p => p.board === name && p.plan);
    const along = rows(on.flatMap(p => [p.plan![0], p.plan![0] + p.plan![2]]).map(x => ({ value: x, at: x * k, kind: 'shape' as const })), 3.4);
    const up = rows(on.flatMap(p => [p.plan![1], p.plan![1] + p.plan![3]]).map(y => ({ value: y, at: (BOARD_WIDTH - y) * k, kind: 'shape' as const })), 3.3);
    const free = [Math.min(...on.map(p => p.plan![0])), BOARD_LENGTH - Math.max(...on.map(p => p.plan![0] + p.plan![2])), Math.min(...on.map(p => p.plan![1])), BOARD_WIDTH - Math.max(...on.map(p => p.plan![1] + p.plan![3]))];
    spare.push(`<tr><th>${name}</th><td class="n">${mm(free[0])} / ${mm(free[1])}</td><td class="n${Math.min(free[2], free[3]) < 1 ? ' warn' : ''}">${mm(free[2])} / ${mm(free[3])}</td><td>${on.map(code).join(', ')}</td></tr>`);
    const pad = { left: 6 + (Math.max(...up.map(m => m.row)) + 1) * 10, bottom: 5 + (Math.max(...along.map(m => m.row)) + 1) * 9 };
    const out = [`<rect class="board" width="${r1(BOARD_LENGTH * k)}" height="${r1(BOARD_WIDTH * k)}"/>`];
    on.forEach(p => {
      const [x, y, w, h] = p.plan!.map(v => v * k);
      const top = BOARD_WIDTH * k - y - h;
      const small = h < 5 || w < 9;
      out.push(`<rect class="cut" x="${r1(x)}" y="${r1(top)}" width="${r1(w)}" height="${r1(h)}"/><text class="${small ? 'cutcode small' : 'cutcode'}" x="${r1(x + w / 2)}" y="${r1(top + h / 2 + (small ? 0.8 : 1.3))}" text-anchor="middle">${code(p)}${small ? '' : ` · ${mm(p.plan![2])} × ${mm(p.plan![3])}`}</text>`);
    });
    along.forEach(m => out.push(`<path class="tick shape" d="M${r1(m.at)} ${r1(BOARD_WIDTH * k + 0.6)}V${r1(BOARD_WIDTH * k + 3.4 + m.row * 9)}"/><text class="ord shape" transform="translate(${r1(m.at + 0.95)} ${r1(BOARD_WIDTH * k + 4 + m.row * 9)}) rotate(-90)" text-anchor="end">${mm(m.value)}</text>`));
    up.forEach(m => out.push(`<path class="tick shape" d="M-0.6 ${r1(m.at)}H${r1(-3.4 - m.row * 10)}"/><text class="ord shape" x="${r1(-4 - m.row * 10)}" y="${r1(m.at + 0.95)}" text-anchor="end">${mm(m.value)}</text>`));
    out.push(`<path class="grain" d="M${r1(BOARD_LENGTH * k * 0.42)} -3H${r1(BOARD_LENGTH * k * 0.58)}m-3 -1.2l3 1.2l-3 1.2"/><text class="name" x="${r1(BOARD_LENGTH * k * 0.6)}" y="-2.1">słoje</text><text class="size" x="0" y="-2.1">${name} · ${SHEET} mm</text>`);
    const [w, h] = [pad.left + BOARD_LENGTH * k + 3, 7 + BOARD_WIDTH * k + pad.bottom];
    return `<figure><svg width="${r1(w)}mm" height="${r1(h)}mm" viewBox="${r1(-pad.left)} -7 ${r1(w)} ${r1(h)}">${out.join('')}</svg></figure>`;
  });
  return { drawn, spare };
}

const KEY = `<svg class="key" width="74mm" height="38mm" viewBox="0 0 74 38">
<polygon class="face" points="6,22 50,22 62,10 18,10"/><polygon class="face" points="6,22 50,22 50,30 6,30"/><polygon class="face" points="50,22 62,10 62,18 50,30"/>
<path class="edge" d="M6 22H50L62 10H18ZM6 22V30H50V22M50 30L62 18V10"/>
<text class="name datum" x="1" y="27.5">A</text><text class="name" x="64" y="15">B</text><text class="name datum" x="24" y="27.5">K1</text><text class="name" x="38" y="8.5">K2</text><text class="name" x="32" y="17.5">P1</text><text class="name datum" x="28" y="34.6">P2 (spód)</text>
<path class="dim" d="M6 33.5H20m-2.5 -1l2.5 1l-2.5 1M4 30L10 24m-2.6 0.8l2.6 -0.8l-0.8 2.6M3 30V20m-1 2.5l1 -2.5l1 2.5"/><text class="ord hole" x="21" y="34.5">X</text><text class="ord hole" x="10.5" y="23.5">Y</text><text class="ord hole" x="0.5" y="19">Z</text></svg>`;

const STYLE = `
@page { size: A4 landscape; margin: 11mm 12mm 12mm; @bottom-left { content: "Rama szafy · zlecenie cięcia i obróbki"; font: 7pt Switzer, "Segoe UI", Arial, sans-serif; color: #666; } @bottom-right { content: counter(page) " / " counter(pages); font: 7pt Switzer, "Segoe UI", Arial, sans-serif; color: #666; } }
@font-face { font-family: Switzer; font-weight: 400; src: url("FONTS/switzer-400.woff2"); }
@font-face { font-family: Switzer; font-weight: 500; src: url("FONTS/switzer-500.woff2"); }
@font-face { font-family: Switzer; font-weight: 600; src: url("FONTS/switzer-600.woff2"); }
* { box-sizing: border-box; }
html { font: 9pt/1.4 Switzer, "Segoe UI", Arial, sans-serif; color: #111; font-variant-numeric: tabular-nums; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; }
h1 { font-size: 22pt; font-weight: 600; margin: 0 0 1mm; line-height: 1.1; }
h2 { font-size: 13pt; font-weight: 600; margin: 0; line-height: 1.15; }
h3 { font-size: 9.5pt; font-weight: 600; margin: 4mm 0 1.2mm; text-transform: uppercase; letter-spacing: 0.06em; }
p { margin: 0 0 1.5mm; }
section { break-before: page; }
section:first-of-type { break-before: auto; }
.lead { font-size: 10.5pt; max-width: 190mm; }
.meta { color: #555; margin-bottom: 4mm; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 0 9mm; }
.cols.key { grid-template-columns: 1fr 76mm; align-items: start; }
a { color: inherit; text-decoration: none; }
ol.toc { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, auto); gap: 0 8mm; justify-content: start; }
ol.toc li { display: flex; gap: 2.5mm; align-items: baseline; } ol.toc span { font-weight: 600; }
ol.rules { margin: 0; padding-left: 4.5mm; } ol.rules li { margin-bottom: 1mm; }
table { border-collapse: collapse; width: 100%; font-size: 8pt; }
th, td { text-align: left; padding: 0.75mm 2.2mm 0.75mm 0; border-bottom: 0.2mm solid #cfcfcf; vertical-align: top; }
thead th { font-weight: 600; border-bottom: 0.35mm solid #111; font-size: 7.2pt; text-transform: uppercase; letter-spacing: 0.04em; }
tbody th { font-weight: 600; }
td.n { white-space: nowrap; } td.dash { color: #999; } td.warn { color: #a8281f; font-weight: 600; }
tr { break-inside: avoid; }
.piece header { display: grid; grid-template-columns: auto 1fr auto; gap: 5mm; align-items: center; border-bottom: 0.5mm solid #111; padding-bottom: 2mm; margin-bottom: 2mm; }
.code { font-size: 30pt; font-weight: 600; line-height: 1; }
.dims { font-size: 12pt; margin: 0; }
dl { display: flex; gap: 6mm; margin: 0; } dt { font-size: 6.6pt; text-transform: uppercase; letter-spacing: 0.05em; color: #555; } dd { margin: 0; font-weight: 500; }
.where { color: #444; font-size: 8pt; }
ul.ops { margin: 0 0 2mm; padding-left: 4.5mm; }
.views { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 2mm 7mm; margin-bottom: 2mm; }
figure { margin: 0; break-inside: avoid; }
figcaption { font-size: 8pt; margin-bottom: 0.5mm; } figcaption span { color: #555; } figcaption .axes { display: block; font-size: 7pt; }
table.holes { break-inside: auto; margin-top: 1mm; } .none { color: #555; }
svg { display: block; overflow: visible; font-family: Switzer, "Segoe UI", Arial, sans-serif; }
.face { fill: #f6efe1; stroke: none; } .slope { fill: #e3d8f4; stroke: none; } .groove { fill: #fbd9a0; stroke: #b26a00; stroke-width: 0.15; }
.edge { fill: none; stroke: #111; stroke-width: 0.3; stroke-linejoin: round; } .hidden { fill: none; stroke: #8a8a8a; stroke-width: 0.15; stroke-dasharray: 1 0.8; }
.gap { fill: #fff; } .break { fill: none; stroke: #111; stroke-width: 0.2; }
.guide { stroke: #1d5a85; stroke-width: 0.15; stroke-dasharray: 0.9 0.7; fill: none; }
.tick { stroke-width: 0.15; fill: none; } .tick.shape { stroke: #777; } .tick.groove { stroke: #b26a00; }
.ord { font-size: 2.5px; fill: #1d5a85; font-weight: 500; } .ord.shape { fill: #555; font-weight: 400; } .ord.groove { fill: #b26a00; }
.hole { fill: #fff; stroke: #1d5a85; stroke-width: 0.3; } .hole.through { fill: #1d5a85; } .cross { stroke: #1d5a85; stroke-width: 0.15; fill: none; }
.nr { font-size: 2.7px; font-weight: 600; fill: #1d5a85; }
.dim { stroke: #111; stroke-width: 0.15; fill: none; } .size { font-size: 3px; font-weight: 600; fill: #111; }
.name { font-size: 2.6px; fill: #555; } .name.datum { fill: #111; font-weight: 600; }
.board { fill: #fff; stroke: #111; stroke-width: 0.3; } .cut { fill: #f6efe1; stroke: #111; stroke-width: 0.2; }
.cutcode { font-size: 2.9px; font-weight: 600; } .cutcode.small { font-size: 2.1px; }
.grain { fill: none; stroke: #555; stroke-width: 0.2; }
.legend { display: flex; flex-wrap: wrap; gap: 1.5mm 6mm; font-size: 8pt; margin: 1mm 0 0; padding: 0; list-style: none; } .legend i { display: inline-block; width: 5mm; height: 2.4mm; vertical-align: -0.3mm; margin-right: 1.2mm; border: 0.2mm solid #111; }
`;

// `pages`: the page each section starts on, by its id, and `total`. They are known only once the document is printed,
// so scripts/pdf.ts prints it twice; without them the table of contents shows dashes
export function orderHtml(pieces: Piece[] = PIECES, date = new Date().toLocaleDateString('pl-PL'), fonts = '../public/fonts', pages: Record<string, number> = {}) {
  const page = (id: string) => pages[id] ?? '–';
  const t = totals(pieces);
  const { drawn, spare } = boards(pieces);
  const stopped = pieces.filter(p => p.mitreEnds.some(m => m.to - m.from < m.of)).map(code);
  const blind = pieces.filter(p => p.grooves.some(g => g.blind.length)).map(code);
  const rowsOf = pieces.map(p => {
    const f = frameOf(p);
    return `<tr><th>${code(p)}</th><td>${esc(partLabel(p.name))}</td><td class="n">${size(p)}</td><td>${p.board ?? '–'}</td><td>${p.grain === p.box[f.L] ? 'długości' : 'szerokości'}</td><td class="n">${p.mitres || '–'}</td><td class="n">${p.grooves.length || '–'}</td><td class="n">${p.holes.length || '–'}</td><td class="n"><a href="#${code(p)}">${page(code(p))}</a></td></tr>`;
  });
  const questions = [
    ...(stopped.length ? [`<li><b>${stopped.join(', ')}:</b> ścięcie 45° obejmuje tylko część szerokości czoła, reszta czoła zostaje prosta (szczegóły na karcie formatki). Prosimy o potwierdzenie, że takie ścięcie jest wykonalne, i o podanie promienia, jaki zostanie w narożniku wewnętrznym.</li>`] : []),
    ...(blind.length ? [`<li><b>${blind.join(', ')}:</b> frez pod profil LED kończy się w materiale. Profil jest prostokątny, dlatego prosimy o wyrównanie półokrągłych końców frezu na prosto.</li>`] : []),
    `<li><b>Płyty:</b> rozkrój zostawia przy krawędziach zapas podany w tabeli pod rozkrojem płyt. Prosimy o potwierdzenie rzeczywistych wymiarów płyt przed cięciem; rozkrój można zmienić, o ile słoje zostaną wzdłuż wskazanego boku formatki.</li>`,
  ];

  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Rama szafy – zlecenie cięcia i obróbki</title><style>${STYLE.replaceAll('FONTS', fonts)}</style></head><body>
<section class="cover" id="zestawienie">
  <h1>Rama szafy: zlecenie cięcia i obróbki</h1>
  <p class="meta">Dokument wygenerowany ${date} z modelu 3D · wymiary w milimetrach · ${t.pieces} formatek z ${t.boards} płyt dębowych ${SHEET} mm</p>
  <p class="lead">Prosimy o wycięcie ${t.pieces} formatek z litego dębu (klejonka) grubości ${SHEET.split(' × ')[2]} mm oraz wykonanie ${t.mitres} ${plural(t.mitres, 'ścięcia', 'ścięć', 'ścięć')} 45°, ${t.grooves} ${plural(t.grooves, 'frezu', 'frezów', 'frezów')} pod profil LED i ${t.holes} ${plural(t.holes, 'otworu', 'otworów', 'otworów')}. Każda formatka ma dalej własną kartę z rysunkami i tabelą otworów.</p>
  <h3>Spis treści</h3>
  <ol class="toc">
    <li><a href="#zestawienie">Zestawienie formatek, sprawy do potwierdzenia</a><span>${page('zestawienie')}</span></li>
    <li><a href="#zasady">Jak czytać karty formatek</a><span>${page('zasady')}</span></li>
    <li><a href="#rozkroj">Rozkrój płyt</a><span>${page('rozkroj')}</span></li>
    <li><a href="#${code(pieces[0])}">Karty formatek ${code(pieces[0])}–${code(pieces[pieces.length - 1])}, strony w zestawieniu</a><span>${page(code(pieces[0]))}–${page('total')}</span></li>
  </ol>
  <h3>Zestawienie formatek</h3>
  <table><thead><tr><th>Kod</th><th>Formatka</th><th>Długość × szerokość × grubość</th><th>Płyta</th><th>Słoje wzdłuż</th><th>Ścięcia 45°</th><th>Frezy</th><th>Otwory</th><th>Strona</th></tr></thead><tbody>${rowsOf.join('')}</tbody>
  <tfoot><tr><th colspan="5">Razem</th><td class="n">${t.mitres}</td><td class="n">${t.grooves}</td><td class="n">${t.holes}</td><td></td></tr></tfoot></table>
  <h3>Do potwierdzenia przed cięciem</h3>
  <ol class="rules">${questions.join('')}</ol>
</section>

<section id="zasady">
  <h2>Jak czytać karty formatek</h2>
  <div class="cols key">
    <div>
      <h3>Układ odniesienia</h3>
      <ol class="rules">
        <li>Każda formatka jest opisana we własnym układzie: <b>X</b> wzdłuż długości od czoła <b>A</b>, <b>Y</b> w poprzek szerokości od krawędzi <b>K1</b>, <b>Z</b> przez grubość od płaszczyzny <b>P2</b>. Nazwy ścian: płaszczyzny P1 i P2, krawędzie K1 i K2, czoła A i B.</li>
        <li>Każdy rysunek to widok prosto na jedną ścianę. Nazwy ścian sąsiednich stoją przy krawędziach rysunku; bazy A, K1 i P2 są pogrubione.</li>
        <li>Wymiary przy rysunku są współrzędnymi od bazy, nie odległościami między elementami. Linia przerywana prowadzi od otworu do jego dwóch współrzędnych.</li>
        <li>Długie formatki są narysowane z przerwaniem: gładki środek jest pominięty, a wymiary pozostają rzeczywiste. Z rysunku nie należy mierzyć.</li>
      </ol>
      <h3>Otwory</h3>
      <ol class="rules">
        <li>Otwory są ponumerowane osobno na każdej formatce; numer na rysunku odpowiada wierszowi tabeli. Na rysunku danej ściany są tylko otwory wiercone od tej ściany.</li>
        <li>Głębokość liczy się wzdłuż osi otworu od punktu, w którym oś wchodzi w materiał. Otwory Ø8 × 21 są pod kołki 8 × 40 mm.</li>
        <li><b>Otwór w ścięciu 45° biegnie równolegle do wskazanej osi formatki, nie prostopadle do ścięcia.</b> Jego współrzędne podają położenie osi.</li>
        <li>Położenie otworów: ±0,5 mm. Wymiary formatek: ±0,5 mm. Jeśli to niewykonalne, prosimy o informację przed cięciem.</li>
      </ol>
      <h3>Materiał i wykończenie</h3>
      <ol class="rules">
        <li>Słoje biegną wzdłuż boku podanego na karcie i w zestawieniu. Na płycie słoje biegną wzdłuż jej długości.</li>
        <li>Wszystkie krawędzie z fazą podaną na karcie. Strony widoczne po montażu są wymienione na karcie jako „strony widoczne”.</li>
        <li>Każdą formatkę prosimy oznaczyć jej kodem (P01–P15) na stronie niewidocznej albo naklejką.</li>
      </ol>
    </div>
    <div>${KEY}
      <ul class="legend"><li><i style="background:#f6efe1"></i>ściana widziana na wprost</li><li><i style="background:#e3d8f4"></i>ścięcie 45°</li><li><i style="background:#fbd9a0;border-color:#b26a00"></i>frez pod LED</li><li><i style="border-radius:50%;width:2.6mm;height:2.6mm;border-color:#1d5a85"></i>otwór nieprzelotowy</li><li><i style="border-radius:50%;width:2.6mm;height:2.6mm;background:#1d5a85;border-color:#1d5a85"></i>otwór na wylot</li><li><i style="height:0;border:0;border-top:0.3mm dashed #8a8a8a"></i>krawędź niewidoczna</li></ul>
    </div>
  </div>
</section>

<section id="rozkroj">
  <h2>Rozkrój płyt</h2>
  <p class="where">Skala 1 : ${BOARD_SCALE}. Współrzędne cięć od lewego końca i od dolnej krawędzi płyty. Na formatce jej kod oraz wymiar wzdłuż i w poprzek płyty.</p>
  ${drawn.join('\n  ')}
  <h3>Zapas przy krawędziach płyty</h3>
  <table style="width:auto"><thead><tr><th>Płyta</th><th>Na długości, mm (lewy / prawy koniec)</th><th>Na szerokości, mm (dół / góra)</th><th>Formatki</th></tr></thead><tbody>${spare.join('')}</tbody></table>
</section>

${pieces.map(pieceSection).join('\n\n')}
</body></html>`;
}
