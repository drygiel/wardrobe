// Run with: npx tsx tests/cutlist.test.ts
import assert from 'node:assert/strict';
import { finishText, grooveText, holeText, laterText, mitreText, PIECES, plural, toCsv, totals } from '../app/sections/orderList';

assert.equal(plural(1, 'otwór', 'otwory', 'otworów'), 'otwór');
assert.equal(plural(72, 'otwór', 'otwory', 'otworów'), 'otwory');
assert.equal(plural(12, 'otwór', 'otwory', 'otworów'), 'otworów');
assert.equal(plural(15, 'formatka', 'formatki', 'formatek'), 'formatek');

// Every frame dowel (8 x 40) is drilled into two pieces, 20 mm into each plus 1 mm for the glue
const t = totals();
const holes = PIECES.flatMap(p => p.holes);
const frame = holes.filter(h => /^J\d\d$/.test(h.label));
assert.equal(t.pieces, 15);
assert.equal(frame.length, 64);
assert.ok(frame.every(h => h.depth === 21 && h.d === 8));
assert.ok(PIECES.every(p => p.board && /^BG\d$/.test(p.board)), 'every piece lies on a board');
assert.ok(PIECES.every(p => p.grain && [p.length, p.width].includes(p.grain)), 'the grain runs along a side of the piece');
assert.ok(PIECES.every(p => p.holes.every(h => h.entry.every((v, i) => v >= -0.1 && v <= p.box[i] + 0.1))), 'holes start on the piece');

// The cutters of the Boolean modifiers: 6 shelf pins in P05 (D-06..08; the blind board D-09 is dowelled) and 5 cable
// holes drilled right through: three in P14 (the commode's contact K8, its strip L9 and the shelf unit's strip L8) and
// two in P04, drilled only once the C box is glued: those are off the joiner's list.
// Cabinet D's dowels and right-hand pins are in its side board IN_D_Side-R, not in the posts P09 and P01
const count = (label: string) => holes.filter(h => h.label === label).length;
assert.deepEqual([count('kołek półki'), count('podpórka'), count('kabel')], [0, 6, 3]);
assert.equal(t.holes, 64 + 9);
assert.deepEqual(PIECES.flatMap(p => p.later.map(() => p.name.slice(0, 3))), ['P04', 'P04']);
assert.equal(laterText(PIECES[3].later[0]), 'po sklejeniu skrzynki C, nie w stolarni: kabel: spód, 99 od frontu, 35,5 od prawej, Ø8 na wylot');
assert.ok(holes.every(h => !!h.through === (h.label === 'kabel')));
assert.ok(holes.every(h => !!h.dir === (h.face === 'ścięcie 45°')), 'a hole in a mitre says which side it runs along');

// P14's mitres stop 200 mm from the front: the rear 330 mm of both ends stay square
assert.ok(PIECES.every(p => p.mitreEnds.length === p.mitres));
assert.equal(mitreText(PIECES[6]), 'lewy koniec; prawy koniec');
assert.equal(mitreText(PIECES[13]), 'dolny koniec tylko od 0 do 200 od frontu, dalej prosty; górny koniec tylko od 0 do 200 od frontu, dalej prosty');

const csv = toCsv();
assert.ok(csv.startsWith('﻿"Kod";"Formatka"'));
assert.equal(csv.split('\r\n').length, PIECES.length + 1);
assert.match(holeText(PIECES[0].holes[0]), /^J\d\d: .+, Ø8 × 21$/);
assert.equal(holeText(holes.find(h => h.through)!), 'kabel: prawy bok, 209 od frontu, 945 od dołu, Ø8 na wylot');

// Four groove ends stop in the wood (P03, P05, both of P14); P09 has no groove, cabinet D's strip is on its side board
assert.deepEqual(PIECES.flatMap(p => p.grooves.flatMap(g => g.blind.map(end => `${p.name.slice(0, 3)} ${end}`))), ['P03 dolny', 'P05 dolny', 'P14 dolny', 'P14 górny']);
assert.ok(grooveText(PIECES[13].grooves[0]).endsWith('; ślepe końce (dolny, górny) wyrównać dłutem na prosto'));
assert.deepEqual([PIECES[8].name.slice(0, 3), PIECES[8].grooves.length, t.grooves], ['P09', 0, 3]);

// The finish: P14 shows its front edge and the side towards shelf unit A, every edge is chamfered
assert.equal(finishText(PIECES[13]), 'strony licowe: front, lewy bok; faza 0,5 na wszystkich krawędziach; oznaczyć kodem P14');
assert.ok(PIECES.every(p => p.visible.length > 0 && p.bevel === 0.5));
assert.match(holeText(holes.find(h => h.dir)!), /^J05: ścięcie 45°, wiercić wzdłuż grubości formatki, /);

console.log('cutlist ok');
