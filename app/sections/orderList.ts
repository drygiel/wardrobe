import data from '../components/cutlist.json';
import { mm, partLabel } from '../editor/labels';

// Written by scripts/export.py from Szafa4.blend, millimetres. Directions are seen from the front: positions run
// from the piece's front, right and bottom edges; `box`, `entry`, `min` and `max` are in Blender axes (x to the back,
// y to the left, z up) from the piece's own corner. A hole's `label` is its joint J01-J16 for a frame dowel (8 x 40),
// else what it is for; `dir` is set in a mitre, where the hole runs along a side of the piece. `grain` is the side the
// grain runs along. A hole with `later` is not drilled at the joiner's: `later` says when. A groove's `blind` ends stop
// in the wood. `visible` are the faces left in sight in the wardrobe, `bevel` the chamfer of every edge.
export type Hole = { entry: number[]; axis: number; into: number; label: string; face: string; d: number; depth: number; through?: boolean; dir?: string; later?: string; at: [number, string][] };
export type Groove = { blind: string[]; min: number[]; max: number[]; face: string; width: number; depth: number; from: number; to: number; along: string; offset: number; offsetAlong: string };
// A 45° cut: the end it is on and how far it runs along that end, `of` being the whole end
export type Mitre = { end: string; from: number; to: number; along: string; of: number };
export type Piece = {
  name: string;
  box: number[];
  length: number;
  width: number;
  thickness: number;
  board: string | null;
  grain: number | null;
  visible: string[];
  bevel: number | null;
  mitres: number;
  mitreEnds: Mitre[];
  grooves: Groove[];
  holes: Hole[];
  later: Hole[];
  plan: number[] | null; // on its board: from the board's end, from its edge, then length and width as laid
  mesh: { v: number[][]; f: number[][] }; // the piece's corners from its own corner and its faces, holes not cut
};

export const PIECES = data as unknown as Piece[];
export const SHEET = '3000 × 620 × 40';

export const code = (piece: Piece) => piece.name.slice(0, 3);
export const size = (piece: Piece) => `${mm(piece.length)} × ${mm(piece.width)} × ${mm(piece.thickness)}`;

const ON_FACE: Record<string, string> = { 'prawy bok': 'prawym boku', 'lewy bok': 'lewym boku', front: 'froncie', tył: 'tyle', spód: 'spodzie', góra: 'górze' };
export const onFace = (face: string) => ON_FACE[face] ?? face;

// `length` writes millimetres in the unit on show; the order list itself is in millimetres
export const grooveText = (g: Groove, length = mm) =>
  `Frez LED ${length(g.width)} × ${length(g.depth)} na ${onFace(g.face)}, ${length(g.offset)} ${g.offsetAlong}, od ${length(g.from)} do ${length(g.to)} ${g.along}` +
  // A round cutter leaves a half circle where the groove stops, the LED profile is square
  (g.blind.length ? `; ${g.blind.length > 1 ? 'ślepe końce' : 'ślepy koniec'} (${g.blind.join(', ')}) wyrównać dłutem na prosto` : '');
// A cut that stops short (P14) leaves the rest of that end square
export const mitreText = (p: Piece, length = mm) =>
  p.mitreEnds.map(m => `${m.end} koniec` + (m.to - m.from < m.of ? ` tylko od ${length(m.from)} do ${length(m.to)} ${m.along}, dalej prosty` : '')).join('; ');
export const position = (h: Hole, length = mm) => h.at.map(([value, from]) => `${length(value)} ${from}`).join(', ');
export const faceText = (h: Hole) => (h.dir ? `${h.face}, wiercić ${h.dir} formatki` : h.face);
export const boreText = (h: Hole, length = mm) => (h.through ? `${length(h.d)} na wylot` : `${length(h.d)} × ${length(h.depth)}`);
export const holeText = (h: Hole, length = mm) => `${h.label}: ${faceText(h)}, ${position(h, length)}, Ø${boreText(h, length)}`;
export const laterText = (h: Hole, length = mm) => `${h.later}, nie w stolarni: ${holeText(h, length)}`;
export const finishText = (p: Piece, length = mm) =>
  [p.visible.length ? `strony licowe: ${p.visible.join(', ')}` : '', p.bevel ? `faza ${length(p.bevel)} na wszystkich krawędziach` : '', `oznaczyć kodem ${code(p)}`].filter(Boolean).join('; ');

// Polish plural after a number: one, few (2-4 but not 12-14), many
export function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return one;
  const tens = n % 100;
  return n % 10 >= 2 && n % 10 <= 4 && (tens < 12 || tens > 14) ? few : many;
}

export function totals(pieces = PIECES) {
  return {
    pieces: pieces.length,
    boards: new Set(pieces.map(p => p.board).filter(Boolean)).size,
    holes: pieces.reduce((sum, p) => sum + p.holes.length, 0),
    grooves: pieces.reduce((sum, p) => sum + p.grooves.length, 0),
    mitres: pieces.reduce((sum, p) => sum + p.mitres, 0),
  };
}

// Semicolons and a BOM: Polish Excel opens it as columns with the diacritics intact
export function toCsv(pieces = PIECES) {
  const cell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const head = ['Kod', 'Formatka', 'Długość', 'Szerokość', 'Grubość', 'Szt.', 'Płyta', 'Słoje wzdłuż boku', 'Ścięcia 45°', 'Frez LED', 'Otwory', 'Później, nie w stolarni', 'Wykończenie'];
  const rows = pieces.map(p => [code(p), partLabel(p.name), mm(p.length), mm(p.width), mm(p.thickness), 1, p.board ?? '', p.grain ? mm(p.grain) : '', mitreText(p), p.grooves.map(g => grooveText(g)).join('; '), p.holes.map(h => holeText(h)).join('; '), p.later.map(h => laterText(h)).join('; '), finishText(p)]);
  return '﻿' + [head, ...rows].map(row => row.map(cell).join(';')).join('\r\n');
}
