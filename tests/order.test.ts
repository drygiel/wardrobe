// Run with: npx tsx tests/order.test.ts
import assert from 'node:assert/strict';
import { code, PIECES, totals } from '../app/sections/orderList';
import { orderHtml } from '../scripts/orderSheet';

const html = orderHtml(PIECES, '1.01.2026');
const t = totals();

// One card a piece, each with its code, and nothing the generator could not work out
PIECES.forEach(p => assert.ok(html.includes(`<section class="piece" id="${code(p)}">`), `${code(p)} has a card`));
assert.ok(!/NaN|undefined|Infinity/.test(html), 'every number and name is there');

// Every hole of the list is a numbered row of a hole table and a numbered circle on a drawing
const tables = html.split('<table class="holes">').slice(1).map(part => part.split('</table>')[0]);
assert.equal(tables.reduce((sum, table) => sum + table.split('<tbody>')[1].split('<tr>').length - 1, 0), t.holes);
assert.equal(html.split('<text class="nr"').length - 1, t.holes);

// Every piece lies on a board of the cutting plan, and a hole in a 45° cut says which way it runs
assert.equal(html.split('<rect class="cut"').length - 1, PIECES.length);
assert.equal(html.split('nie prostopadle do ścięcia</td>').length - 1, PIECES.flatMap(p => p.holes).filter(h => h.dir).length);

// P14's cut stops 200 mm from edge K1, and its groove ends in the wood at both ends
const p14 = html.split('id="P14"')[1].split('</section>')[0];
assert.ok(p14.includes('tylko na odcinku Y 0–200 z 530'));
assert.ok(p14.includes('Koniec ślepy przy czole A i czole B'));

// The boards are drawn at a whole scale; the table of contents takes its page numbers from the first print
assert.ok(html.includes('Skala 1 : 13.'));
assert.ok(html.includes('<span>–</span>'), 'no page numbers before the first print');
const second = orderHtml(PIECES, '1.01.2026', undefined, { zestawienie: 1, zasady: 2, rozkroj: 3, P01: 5, P14: 26, total: 30 });
assert.ok(second.includes('<span>5–30</span>') && second.includes('<a href="#P14">26</a>'));

console.log('order ok');
