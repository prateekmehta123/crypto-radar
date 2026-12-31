/* Candle = {t,o,h,l,c}. Every rule only looks at closed candles, so results never repaint. */
const E = (() => {
  const atr = (k, n = 14) => {
    const out = []; let a = 0;
    k.forEach((b, i) => {
      const p = i ? k[i - 1].c : b.o, tr = Math.max(b.h - b.l, Math.abs(b.h - p), Math.abs(b.l - p));
      a = i < n ? (a * i + tr) / (i + 1) : (a * (n - 1) + tr) / n; out.push(a);
    });
    return out;
  };

  /* Strategy video: swings, BOS, CHoCH, demand/supply, fair value gaps, 50-61.8% pocket.
     A swing is confirmed only after n candles on its right side have closed. */
  function structure(k, n = 3) {
    const ev = [], sw = [], zones = [], gaps = [];
    let hi = null, lo = null, trend = 0, leg = null;
    for (let i = 0; i < k.length; i++) {
      const p = i - n;
      if (p >= n) {
        let H = true, L = true;
        for (let j = p - n; j <= i; j++) if (j !== p) { if (k[j].h > k[p].h) H = false; if (k[j].l < k[p].l) L = false; }
        if (H) { hi = { i: p, p: k[p].h, used: false }; sw.push({ i: p, p: k[p].h, s: 1 }); }
        if (L) { lo = { i: p, p: k[p].l, used: false }; sw.push({ i: p, p: k[p].l, s: -1 }); }
      }
      const c = k[i].c;
      const brk = (ref, s) => {
        ref.used = true;
        ev.push({ i, from: ref.i, p: ref.p, s, k: trend === s || trend === 0 ? 'BOS' : 'CHoCH' });
        trend = s;
        let a = ref.i; // origin of the move: the extreme between the broken swing and the break
        for (let j = ref.i; j <= i; j++) if (s > 0 ? k[j].l < k[a].l : k[j].h > k[a].h) a = j;
        let z = a; // last opposite candle at that origin = demand / supply
        for (let j = a; j >= Math.max(0, a - 5); j--) if (s > 0 ? k[j].c < k[j].o : k[j].c > k[j].o) { z = j; break; }
        zones.push({ i: z, made: i, s, lo: Math.min(k[z].l, k[a].l), hi: Math.max(k[z].h, k[a].h), dead: null, tests: 0 });
        leg = { s, a, i };
      };
      if (hi && !hi.used && c > hi.p) brk(hi, 1);
      if (lo && !lo.used && c < lo.p) brk(lo, -1);
      if (i > 1) {
        if (k[i].l > k[i - 2].h) gaps.push({ i: i - 1, s: 1, lo: k[i - 2].h, hi: k[i].l, dead: null });
        if (k[i].h < k[i - 2].l) gaps.push({ i: i - 1, s: -1, lo: k[i].h, hi: k[i - 2].l, dead: null });
      }
      for (const z of zones) if (z.dead === null && z.made < i) {
        if (z.s > 0 ? c < z.lo : c > z.hi) z.dead = i; else if (z.s > 0 ? k[i].l <= z.hi : k[i].h >= z.lo) z.tests++;
      }
      for (const g of gaps) if (g.dead === null && g.i < i - 1 && (g.s > 0 ? k[i].l <= g.lo : k[i].h >= g.hi)) g.dead = i;
    }
    let pocket = null;
    if (leg) {
      let b = leg.a;
      for (let j = leg.a; j < k.length; j++) if (leg.s > 0 ? k[j].h > k[b].h : k[j].l < k[b].l) b = j;
      const A = leg.s > 0 ? k[leg.a].l : k[leg.a].h, B = leg.s > 0 ? k[b].h : k[b].l, r = B - A;
      const x = B - r * .5, y = B - r * .618;
      pocket = { s: leg.s, A, B, lo: Math.min(x, y), hi: Math.max(x, y) };
    }
    return { ev, sw, trend, pocket, zones: zones.filter(z => z.dead === null), gaps: gaps.filter(g => g.dead === null) };
  }

  /* Manage an open trade over candles i.. ; if stop and target sit in one candle, the stop is taken first. */
  function manage(tr, k, i, style, fee, limit) {
    const s = tr.s, R = Math.abs(tr.e - tr.sl0); const i0 = i; let left = 1, r = 0, sl = tr.sl0, got = 0; tr.log = tr.log || [];
    const at = x => (x - tr.e) * s / R;
    const close = (x, part, why, t) => { r += part * at(x); left -= part; tr.log.push({ t, p: x, part, why }); };
    for (; i < k.length && left > 1e-9; i++) {
      const b = k[i], hit = x => s > 0 ? b.h >= x : b.l <= x;
      if (s > 0 ? b.l <= sl : b.h >= sl) { const x = s > 0 ? Math.min(sl, b.o) : Math.max(sl, b.o); close(x, left, got ? 'Stop (moved)' : 'Stop', b.t); break; }
      if (limit && i === i0) continue; // limit fill: the candle's high/low may have come before the fill
      if (style === 'mine') {
        if (got < 1 && hit(tr.e + s * 2 * R)) { close(tr.e + s * 2 * R, 1 / 3, '2R', b.t); got = 1; sl = tr.e; }
        if (got === 1 && hit(tr.e + s * 3 * R)) { got = 2; tr.best = b; }
        if (got === 2) { const ex = s > 0 ? b.h : b.l; tr.ex = tr.ex === undefined ? ex : s > 0 ? Math.max(tr.ex, ex) : Math.min(tr.ex, ex);
          const n = Math.max(1, Math.floor(at(tr.ex)) - 2); sl = s > 0 ? Math.max(sl, tr.e + n * R) : Math.min(sl, tr.e - n * R); }
      } else {
        while (got < tr.tp.length && left > 1e-9 && hit(tr.tp[got])) {
          close(tr.tp[got], got === tr.tp.length - 1 ? left : .5, 'Target ' + (got + 1), b.t); got++; if (left > 1e-9) sl = tr.e;
        }
      }
    }
    const last = k[k.length - 1];
    tr.sl = sl; tr.left = left < 1e-9 ? 0 : left; tr.open = tr.left > 0;
    tr.cost = fee * tr.e * 2 / 100 / R;
    tr.real = r - tr.cost; tr.r = r + (tr.open ? left * at(last.c) : 0) - tr.cost;
    tr.end = tr.open ? null : tr.log[tr.log.length - 1].t; return tr;
  }

  /* Follow one setup from the daily plan. k = closed 15m candles; from/to = plan life. */
  function follow(S, k, from, to, opt) {
    const A = atr(k), s = S.side === 'long' ? 1 : -1, tol = opt.tol, out = { steps: [], state: 'waiting' };
    const step = (n, t) => out.steps.push({ n, t });
    let phase = 0, swept = null, ext = null;
    // a target that pays less than the risk is skipped when a further one exists
    const plan = (e, sl, fixed) => { const tp = S.targets.filter(x => (x - e) * s > 0), rr = x => Math.abs(x - e) / Math.abs(e - sl);
      while (tp.length > 1 && rr(tp[0]) < 1) tp.shift(); return { e, sl, tp, rr: tp.map(rr), fixed }; };
    const enter = (i, stop, limit) => {
      const e = limit ?? k[i].c, d = plan(e, stop, true); out.draft = d;
      if (!d.tp.length || d.rr[0] < 1) { out.state = 'skipped'; out.why = 'When the entry came, the target paid less than the risk, so no trade.'; return; }
      out.trade = { s, e, t: limit ? k[i].t : k[i].t + 9e5, sl0: stop, tp: d.tp, rr: d.rr[0] };
      manage(out.trade, k, limit ? i : i + 1, opt.style, opt.fee, !!limit); out.state = out.trade.open ? 'open' : 'closed';
    };
    for (let i = 0; i < k.length; i++) {
      const b = k[i], a = A[i], end = b.t + 9e5;
      if (end <= from) continue;
      if (phase === 0 || S.type !== 'break-retest') out.draft = S.type === 'break-retest' ? plan((S.entry ?? S.level) + s * tol * a, (S.entry ?? S.level) - s * 1.5 * a, false) :
        S.type === 'sweep-fail' ? plan((S.sweep + S.cap) / 2, S.cap - s * a * .5, false) :
        plan(s < 0 ? S.lo : S.hi, s < 0 ? Math.max(S.hi, ext ?? 0) + a * .5 : Math.min(S.lo, ext ?? Infinity) - a * .5, false);
      if (end > to) { if (out.state === 'waiting') out.state = 'expired'; break; }
      if (S.type === 'break-retest') {
        const past = x => (x - S.level) * s > 0;
        if (phase === 0 && past(b.c)) { phase = 1; out.draft = plan((S.entry ?? S.level) + s * tol * a, (S.entry ?? S.level) - s * 1.5 * a, true); step('15m close beyond ' + S.level, end); continue; }
        if (phase === 1) {
          const d = out.draft;
          if (s > 0 ? b.l <= d.e : b.h >= d.e) { step('Pullback filled the limit order', b.t); enter(i, d.sl, s > 0 ? Math.min(d.e, b.o) : Math.max(d.e, b.o)); break; }
          if (d.tp.length && (s > 0 ? b.h >= d.tp[0] : b.l <= d.tp[0])) { out.state = 'missed'; out.why = 'Price reached the first target without pulling back.'; break; }
        }
      } else if (S.type === 'sweep-fail') {
        if ((b.c - S.cap) * -s > 0) { out.state = 'cancelled'; out.why = 'A 15m close through ' + S.cap.toLocaleString('en-US') + ' cancelled this side.'; break; }
        if (phase === 0 && (s < 0 ? b.l < S.sweep : b.h > S.sweep)) { phase = 1; swept = i; step('Liquidity taken at ' + S.sweep, end); continue; }
        if (phase === 1 && i - swept >= 4) {
          const p = i - 2, q = k[p];
          if (p > swept && [p - 2, p - 1, p + 1, p + 2].every(j => s < 0 ? k[j].h <= q.h : k[j].l >= q.l) && (s < 0 ? q.h > S.sweep : q.l < S.sweep)) { phase = 2; ext = p; step(s < 0 ? 'Lower high formed' : 'Higher low formed', end); }
        }
        if (phase === 2) {
          const q = k[ext];
          if (s < 0 ? b.h > q.h : b.l < q.l) { phase = 1; out.steps.pop(); continue; }
          if (s < 0 ? b.c < q.l : b.c > q.h) { step('Close beyond the turn candle', end); enter(i, (s < 0 ? q.h : q.l) - s * a * .5); break; }
        }
      } else if (S.type === 'zone-reject') {
        const lim = S.cancel ?? (s < 0 ? S.hi + a : S.lo - a);
        if (s < 0 ? b.c > lim : b.c < lim) { out.state = 'cancelled'; out.why = 'A 15m close through ' + (Math.round(lim * 10) / 10).toLocaleString('en-US') + ' cancelled it.'; break; }
        if (phase === 0 && (s < 0 ? b.h >= S.lo : b.l <= S.hi)) { phase = 1; step('Price reached the zone', end); }
        if (phase === 1) ext = ext === null ? (s < 0 ? b.h : b.l) : s < 0 ? Math.max(ext, b.h) : Math.min(ext, b.l);
        if (phase === 1 && (s < 0 ? b.c < S.lo && b.c < b.o : b.c > S.hi && b.c > b.o)) { step('Rejection candle closed', end); enter(i, s < 0 ? Math.max(S.hi, ext) + a * .5 : Math.min(S.lo, ext) - a * .5); break; }
      }
    }
    return out;
  }

  /* The strategy video on its own, no plan: after a break of structure wait for the 50% pullback,
     stop beyond the swing that must not break, target the leg's extreme, then its 1x extension. */
  function backtest(k, n, opt) {
    const res = []; let busy = -1;
    let hi = null, lo = null, trend = 0, leg = null;
    for (let i = 0; i < k.length; i++) {
      const p = i - n;
      if (p >= n) {
        let H = true, L = true;
        for (let j = p - n; j <= i; j++) if (j !== p) { if (k[j].h > k[p].h) H = false; if (k[j].l < k[p].l) L = false; }
        if (H) hi = { i: p, p: k[p].h }; if (L) lo = { i: p, p: k[p].l };
      }
      // fill check uses the level fixed on the previous candle
      if (leg && i > leg.made && i > busy) {
        const s = leg.s, mid = (leg.A + leg.B) / 2, b = k[i];
        if (s > 0 ? b.l <= mid : b.h >= mid) {
          const e = s > 0 ? Math.min(mid, b.o) : Math.max(mid, b.o), R = Math.abs(e - leg.sl);
          if ((e - leg.sl) * s > 0 && R / e > .0005) {
            const tr = { s, e, t: b.t, sl0: leg.sl, tp: [leg.B, leg.B + (leg.B - leg.A) * .5] };
            manage(tr, k, i, opt.style, opt.fee, true);
            const ends = tr.end; let j = i; while (j < k.length && k[j].t < (ends ?? Infinity)) j++; busy = j; if (!tr.open) res.push(tr);
          }
          leg = null;
        } else leg.B = s > 0 ? Math.max(leg.B, b.h) : Math.min(leg.B, b.l);
      }
      const c = k[i].c;
      const brk = (ref, s) => {
        let a = ref.i; for (let j = ref.i; j <= i; j++) if (s > 0 ? k[j].l < k[a].l : k[j].h > k[a].h) a = j;
        trend = s; const A = s > 0 ? k[a].l : k[a].h, r = Math.abs(k[i].c - A);
        leg = { s, A, B: s > 0 ? k[i].h : k[i].l, made: i, sl: A - s * r * .05 };
      };
      if (hi && c > hi.p) { brk(hi, 1); hi = null; }
      if (lo && c < lo.p) { brk(lo, -1); lo = null; }
    }
    return res;
  }

  const stats = a => {
    const n = a.length, w = a.filter(x => x.r > 0), l = a.filter(x => x.r <= 0), sum = v => v.reduce((q, x) => q + x.r, 0);
    let eq = 0, pk = 0, dd = 0; const curve = a.map(x => { eq += x.r; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); return { t: x.end ?? x.t, r: eq }; });
    return { n, win: n ? w.length / n : 0, total: eq, avg: n ? eq / n : 0, pf: l.length && sum(l) ? sum(w) / -sum(l) : null, dd, curve };
  };
  return { atr, structure, follow, manage, backtest, stats };
})();
if (typeof module !== 'undefined') module.exports = E;
