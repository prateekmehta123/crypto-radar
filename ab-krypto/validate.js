// node validate.js : checks plans.json and prints the setups the page will show. Exit code 1 = do not publish.
const fs = require('fs'), path = require('path'), E = require('./engine.js');
const plans = JSON.parse(fs.readFileSync(path.join(__dirname, 'plans.json'), 'utf8'));
const COIN = { BTC: 'BTC', ETH: 'ETH', GOLD: 'xyz:GOLD' }, errs = [], bad = m => errs.push(m), num = x => typeof x === 'number' && x > 0;
const clean = (o, w) => { if (typeof o === 'string') { if (/[<>]/.test(o)) bad(w + ': no < or > in text'); } else if (o && typeof o === 'object') for (const k in o) clean(o[k], w + '.' + k); };
(async () => {
  if (!Array.isArray(plans) || !plans.length) throw Error('plans.json must be a non-empty list');
  const K = {};
  for (const a in COIN) {
    const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'candleSnapshot', req: { coin: COIN[a], interval: '15m', startTime: Date.now() - 6 * 864e5, endTime: Date.now() } }) });
    if (!r.ok) throw Error('price feed HTTP ' + r.status);
    K[a] = (await r.json()).map(b => ({ t: b.t, o: +b.o, h: +b.h, l: +b.l, c: +b.c })).filter(b => b.t + 9e5 <= Date.now());
  }
  clean(plans, 'plans');
  plans.forEach((p, n) => {
    const t = Date.parse(p.from), w = p.id;
    if (!/^\d{4}-\d\d-\d\d(-\d)?$/.test(p.id)) bad(w + ': id must be YYYY-MM-DD, or YYYY-MM-DD-2 for a second video that day');
    if (!/^[\w-]{11}$/.test(p.video || '')) bad(w + ': video id'); if (!t || t > Date.now()) bad(w + ': from must be a past time with +05:30');
    if (!p.title) bad(w + ': title'); if (n && t >= Date.parse(plans[n - 1].from)) bad(w + ': newest plan must be first');
    if (plans.findIndex(q => q.id === p.id) !== n || plans.findIndex(q => q.video === p.video) !== n) bad(w + ': duplicate');
    if (!Object.keys(p.assets || {}).length) bad(w + ': no markets');
    for (const a in p.assets) {
      if (!COIN[a]) { bad(w + ': unknown market ' + a); continue; }
      const A = p.assets[a], px = K[a][K[a].length - 1].c, near = (x, m) => { if (!num(x)) bad(m + ' is not a price'); else if (!n && Math.abs(x / px - 1) > .15) bad(m + ' ' + x + ' is over 15% from the live price ' + px + '; re-read it'); };
      if (!A.bias || !A.note || !Array.isArray(A.zones) || !Array.isArray(A.setups)) { bad(w + ' ' + a + ': needs bias, note, zones, setups'); continue; }
      A.zones.forEach(z => { near(z.lo, a + ' zone ' + z.n); near(z.hi, a + ' zone ' + z.n); if (z.lo >= z.hi || !z.n || !z.tf) bad(a + ' zone ' + z.n + ': needs n, tf, lo below hi'); });
      A.setups.forEach((S, i) => {
        const m = w + ' ' + a + ' ' + S.id, s = S.side === 'long' ? 1 : -1;
        if (A.setups.findIndex(x => x.id === S.id) !== i || !S.id) bad(m + ': id missing or repeated');
        if (!['long', 'short'].includes(S.side)) bad(m + ': side'); if (!S.name || !S.src || !S.src.level || !S.src.targets) bad(m + ': needs name and src.level, src.targets');
        let ref;
        if (S.type === 'break-retest') { near(S.level, m + ' level'); ref = S.level; if (S.entry !== undefined) { near(S.entry, m + ' entry'); if ((S.level - S.entry) * s <= 0) bad(m + ': entry must be on the pullback side of level'); } }
        else if (S.type === 'zone-reject') { near(S.lo, m + ' lo'); near(S.hi, m + ' hi'); if (S.lo >= S.hi) bad(m + ': lo must be below hi'); ref = s < 0 ? S.lo : S.hi; if (S.cancel !== undefined && (S.cancel - (s < 0 ? S.hi : S.lo)) * -s <= 0) bad(m + ': cancel is on the wrong side'); }
        else if (S.type === 'sweep-fail') { near(S.sweep, m + ' sweep'); near(S.cap, m + ' cap'); if ((S.cap - S.sweep) * -s <= 0) bad(m + ': cap must be beyond the failed breakout'); ref = S.sweep; }
        else return bad(m + ': unknown type ' + S.type);
        if (!Array.isArray(S.targets) || !S.targets.length || S.targets.length > 2) return bad(m + ': one or two targets');
        S.targets.forEach((x, j) => { near(x, m + ' target'); if ((x - ref) * s <= 0) bad(m + ': target ' + x + ' is on the wrong side'); if (j && (x - S.targets[0]) * s <= 0) bad(m + ': target 2 must be further than target 1'); });
        if (!n && !errs.length) { const r = E.follow(S, K[a], t, t + 864e5, { tol: .25, style: 'video', fee: .045 }), d = r.draft;
          console.log([a, S.side, S.name, '|', r.state, d ? '| entry ' + d.e.toFixed(1) + ' stop ' + d.sl.toFixed(1) + ' targets ' + d.tp.join(', ') + ' reward ' + d.rr.map(x => x.toFixed(1)).join(' / ') : ''].join(' ')); }
      });
    }
  });
  if (errs.length) { console.error('PROBLEMS\n' + errs.join('\n')); process.exit(1); }
  console.log('OK ' + plans.length + ' plan(s), newest ' + plans[0].id);
})().catch(e => { console.error('PROBLEMS\n' + e.message); process.exit(1); });
