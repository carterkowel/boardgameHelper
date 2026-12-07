// Scan the validation photos with the real app in headless Chrome, and compare what it reads (after the rules,
// before any checking) with the labels: the end-to-end numbers in src/rummikub/vision/model/NOTICE.md.
//
// Usage: node scan_in_browser.mjs PROFILE_DIR PHOTOS.json OUT.json [LIMIT] [SOURCE]
//   PROFILE_DIR  an empty folder for Chrome's profile
//   PHOTOS.json  from list_validation.py
//   OUT.json     gets one line of results per photo
//   SOURCE       only photos from 'kaggle' or 'hf'
// Run the app first (npm run dev). BASE is its address (default http://localhost:5173/); CHROME is Chrome's path.
// GPU=1 lets Chrome use the graphics chip (WebGPU); otherwise the models run on the processor, as on most phones.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const [profile, truthFile, outFile, limit = '9999', only = ''] = process.argv.slice(2);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const truth = JSON.parse(readFileSync(truthFile, 'utf8')).filter((t) => !only || t.source === only).slice(0, Number(limit));
const chrome = spawn(CHROME, [
  '--headless=new', '--no-first-run', '--hide-scrollbars', '--remote-debugging-port=9336', `--user-data-dir=${profile}`,
  ...(process.env.GPU ? ['--enable-unsafe-webgpu', '--use-angle=d3d11'] : ['--disable-gpu']), 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const COLOUR = { black: 'K', red: 'R', blue: 'B', orange: 'O' };
const codeOf = (label) => {
  const name = label.replace(/, .*$/, '');
  if (name === 'joker') return 'J';
  const [colour, n] = name.split(' ');
  return `${COLOUR[colour] ?? '?'}${n}`;
};
/** Tiles in both lists, as a multiset; HF labels have no colour, so compare numbers only there. */
function matched(read, want, numbersOnly) {
  const key = (c) => (numbersOnly ? c.replace(/^[KRBO?]/, '') : c);
  const pool = new Map();
  for (const c of want) pool.set(key(c), (pool.get(key(c)) ?? 0) + 1);
  let n = 0;
  for (const c of read) {
    const k = key(c);
    if (pool.get(k) > 0) { pool.set(k, pool.get(k) - 1); n++; }
  }
  return n;
}
const results = [];
try {
  let targets;
  for (let i = 0; i < 150; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9336/json/list')).json(); break; } catch { await sleep(200); }
  }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPTION', JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  });
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 400, height: 900, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: `${process.env.BASE || 'http://localhost:5173/'}#/rummikub/assist` });
  await sleep(3000);
  await evaluate(`document.querySelector('button[aria-label="Scan the table"]').click()`);
  await sleep(500);
  let lastHref = null;
  for (const t of truth) {
    const { root } = (await send('DOM.getDocument', { depth: -1 })).result;
    const { nodeId } = (await send('DOM.querySelector', { nodeId: root.nodeId, selector: '.sheet input[type=file]:not([capture])' })).result;
    const started = Date.now();
    await send('DOM.setFileInputFiles', { nodeId, files: [t.path] });
    let state = null;
    for (let i = 0; i < 1200; i++) {
      await sleep(100);
      state = JSON.parse(await evaluate(`(() => {
        const sheet = document.querySelector('.sheet');
        const busy = !!sheet.querySelector('[role=status]');
        const href = sheet.querySelector('.scan-photo image')?.getAttribute('href') ?? null;
        const tiles = [...sheet.querySelectorAll('.scan-set .rtile')].map((t) => t.getAttribute('aria-label'));
        const sets = [...sheet.querySelectorAll('.scan-set-row')].map((r) => r.textContent.includes('not a valid set') ? 0 : 1);
        const none = [...sheet.querySelectorAll('p')].some((p) => p.textContent.startsWith('No tiles found'));
        const alert = sheet.querySelector('[role=alert]')?.textContent ?? '';
        const note = sheet.querySelector('.tiny.muted')?.textContent ?? '';
        return JSON.stringify({ busy, href, tiles, sets, none, alert, note });
      })()`));
      if (!state.busy && (state.href !== lastHref || state.alert) && (state.tiles.length || state.none || state.alert)) break;
    }
    lastHref = state.href;
    const read = state.tiles.map(codeOf);
    const check = state.tiles.filter((l) => l.includes('check')).length;
    const right = matched(read, t.tiles, t.source === 'hf');
    const ms = /took ([\d.]+) s/.exec(state.note)?.[1];
    const r = { source: t.source, photo: t.path.split(/[\\/]/).pop(), labelled: t.tiles.length, found: read.length, right, check, validSets: state.sets.filter(Boolean).length, sets: state.sets.length, seconds: Number(ms ?? (Date.now() - started) / 1000), alert: state.alert };
    results.push(r);
    console.log(`${r.source} ${r.photo}: ${r.right}/${r.labelled} right, ${r.found} found, ${r.check} to check, ${r.validSets}/${r.sets} sets valid, ${r.seconds}s${r.alert ? ' ALERT ' + r.alert : ''}`);
  }
  ws.close();
} finally {
  chrome.kill();
  writeFileSync(outFile, JSON.stringify(results, null, 1));
  for (const source of ['kaggle', 'hf']) {
    const rs = results.filter((r) => r.source === source);
    if (!rs.length) continue;
    const sum = (f) => rs.reduce((a, r) => a + f(r), 0);
    console.log(`${source}: ${rs.length} photos, ${sum((r) => r.labelled)} tiles. Found and read right ${(sum((r) => r.right) / sum((r) => r.labelled) * 100).toFixed(1)}%; ` +
      `of what it found, right ${(sum((r) => r.right) / Math.max(1, sum((r) => r.found)) * 100).toFixed(1)}%; marked to check ${(sum((r) => r.check) / Math.max(1, sum((r) => r.found)) * 100).toFixed(1)}%; ` +
      `every tile right in ${rs.filter((r) => r.right === r.labelled && r.found === r.labelled).length} photos; median ${rs.map((r) => r.seconds).sort((a, b) => a - b)[Math.floor(rs.length / 2)]}s a photo`);
  }
}
