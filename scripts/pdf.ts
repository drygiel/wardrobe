import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { orderHtml } from './orderSheet';

// Prints the frame's cutting order (scripts/orderSheet.ts) to public/docs/rama-zlecenie-ciecia.pdf with a headless
// Chromium browser: `yarn pdf`. The order is drawn from app/components/cutlist.json, so after a change in Blender
// save the file and run `yarn order`, which exports the list first.
// It prints twice: the first print shows which page every section starts on, the second has those numbers in its
// table of contents.
// The browser is Edge or Chrome where they usually are; PDF_BROWSER in .env names another one.
const OUT = resolve('public/docs/rama-zlecenie-ciecia.pdf');

try {
  process.loadEnvFile();
} catch {
  // no .env: the usual places below
}
const browser = [
  process.env.PDF_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].find(path => path && existsSync(path));
if (!browser) throw new Error('No Edge or Chrome found: set PDF_BROWSER in .env to a Chromium browser');

const work = mkdtempSync(join(tmpdir(), 'rama-pdf-'));
const page = join(work, 'zlecenie.html');
const fonts = pathToFileURL(resolve('public/fonts')).href;
mkdirSync(resolve('public/docs'), { recursive: true });

function print(pages?: Record<string, number>) {
  writeFileSync(page, orderHtml(undefined, undefined, fonts, pages));
  // Its own profile folder: a browser that is already open would otherwise take the call and print nothing
  const { status, error } = spawnSync(browser!, ['--headless=new', '--disable-gpu', `--user-data-dir=${join(work, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${OUT}`, pathToFileURL(page).href], { stdio: 'ignore' });
  if (error) throw error;
  if (status !== 0 || !existsSync(OUT)) throw new Error(`The browser did not print the PDF (exit ${status})`);
}

// The page each link target of a printed PDF lies on, by its id, and `total`: Chromium lists the targets in the
// catalog's /Dests dictionary, each with the page object it is on, and the page tree gives the pages in order
function pagesOf(pdf: string) {
  const object = (id: string) => new RegExp(`(?:^|\\n)${id} 0 obj\\n([\\s\\S]*?)\\nendobj`).exec(pdf)?.[1] ?? '';
  const catalog = /<<\/Type \/Catalog[\s\S]*?endobj/.exec(pdf)?.[0] ?? '';
  const leaves = (id: string): string[] => {
    const kids = /\/Type \/Pages\b/.test(object(id)) && /\/Kids \[([^\]]*)\]/.exec(object(id));
    return kids ? [...kids[1].matchAll(/(\d+) 0 R/g)].flatMap(kid => leaves(kid[1])) : [id];
  };
  const order = leaves(/\/Pages (\d+) 0 R/.exec(catalog)?.[1] ?? '');
  const pages: Record<string, number> = { total: order.length };
  for (const [, name, id] of object(/\/Dests (\d+) 0 R/.exec(catalog)?.[1] ?? '').matchAll(/\/([^\s/[]+) \[(\d+) 0 R/g)) pages[name] = order.indexOf(id) + 1;
  return pages;
}

print();
const pages = pagesOf(readFileSync(OUT, 'latin1'));
if (Object.keys(pages).length < 2 || Object.values(pages).some(n => n < 1)) throw new Error('The printed PDF does not say where its sections start: no page numbers for the table of contents');
print(pages);
if (pagesOf(readFileSync(OUT, 'latin1')).total !== pages.total) throw new Error('The page numbers moved the pages: the table of contents is off');

if (process.argv.includes('--keep')) console.log('HTML kept at', page);
else rmSync(work, { recursive: true, force: true });
console.log(`${OUT} ${pages.total} pages, ${Math.round(statSync(OUT).size / 1024)} KB`);
