/* LAST BAR backup map source: OpenFreeMap vector tiles (OpenStreetMap data, OpenMapTiles schema).
   Tiles are pictures-as-lines with no road connections, so this joins them back into a street network. */
(function () {
'use strict';
var ROOT = 'https://tiles.openfreemap.org/planet', Z = 14, E = 4096, TOL = 2.6;
/* ---- minimal vector tile reader ---- */
function rd(b, p, e) { return { b: b, p: p || 0, e: e === undefined ? b.length : e }; }
function vi(r) { var n = 0, m = 1, c; do { c = r.b[r.p++]; n += (c & 127) * m; m *= 128; } while (c > 127); return n; }
function sub(r) { var n = vi(r), s = rd(r.b, r.p, r.p + n); r.p += n; return s; }
function skip(r, w) { if (w === 0) vi(r); else if (w === 1) r.p += 8; else if (w === 2) { var n = vi(r); r.p += n; } else if (w === 5) r.p += 4; else throw new Error('Bad tile'); }
var td = new TextDecoder();
function str(r) { var s = sub(r); return td.decode(r.b.subarray(s.p, s.e)); }
function val(r) { var o = null; while (r.p < r.e) { var t = vi(r); if (t >> 3 === 1) o = str(r); else if ((t & 7) === 0) { o = vi(r); } else skip(r, t & 7); } return o; }
function geom(r) { var parts = [], cur = null, x = 0, y = 0; while (r.p < r.e) { var c = vi(r), op = c & 7, n = c >> 3; if (op === 7) { if (cur) cur.closed = true; continue; } while (n--) { var a = vi(r), b = vi(r); x += a % 2 ? -(a + 1) / 2 : a / 2; y += b % 2 ? -(b + 1) / 2 : b / 2; if (op === 1) { cur = []; parts.push(cur); } cur.push([x, y]); } } return parts; }
function decode(buf, want) {
  var r = rd(new Uint8Array(buf)), out = {};
  while (r.p < r.e) { var t = vi(r); if (t >> 3 !== 3) { skip(r, t & 7); continue; } var l = sub(r), name = '', keys = [], vals = [], fs = [], ext = 4096;
    while (l.p < l.e) { t = vi(l); var f = t >> 3; if (f === 1) name = str(l); else if (f === 2) fs.push(sub(l)); else if (f === 3) keys.push(str(l)); else if (f === 4) vals.push(val(sub(l))); else if (f === 5) ext = vi(l); else skip(l, t & 7); }
    if (!want[name]) continue;
    out[name] = fs.map(function (q) { var o = { p: {}, t: 0, g: [] }; while (q.p < q.e) { var u = vi(q), k = u >> 3; if (k === 2) { var s = sub(q); while (s.p < s.e) { var a = vi(s), b = vi(s); o.p[keys[a]] = vals[b]; } } else if (k === 3) o.t = vi(q); else if (k === 4) o.g = geom(sub(q)); else skip(q, u & 7); } if (ext !== E) o.g.forEach(function (z) { z.forEach(function (pt) { pt[0] *= E / ext; pt[1] *= E / ext; }); }); return o; }); }
  return out;
}
/* cut a line at the tile edge, so neighbors meet at the same point */
function clip(line) { var out = [], cur = null; for (var i = 1; i < line.length; i++) { var a = line[i - 1], b = line[i], t0 = 0, t1 = 1, d = [b[0] - a[0], b[1] - a[1]], ok = true;
    [[-d[0], a[0]], [d[0], E - a[0]], [-d[1], a[1]], [d[1], E - a[1]]].forEach(function (q) { if (!q[0]) { if (q[1] < 0) ok = false; } else { var r = q[1] / q[0]; if (q[0] < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } });
    if (!ok || t0 >= t1) { cur = null; continue; } var p = [a[0] + d[0] * t0, a[1] + d[1] * t0], q = [a[0] + d[0] * t1, a[1] + d[1] * t1]; if (!cur || t0 > 0) { cur = [p]; out.push(cur); } cur.push(q); if (t1 < 1) cur = null; } return out; }
var CL = { motorway: 0, trunk: 0, primary: 1, secondary: 2, tertiary: 2, minor: 3, busway: 3, service: 4, track: 5, path: 5 };
function kind(p) { var s = p.subclass, c = p.class; if (s === 'hospital' || (c === 'hospital' && !s)) return 'hospital'; if (s === 'clinic') return 'clinic'; if (s === 'pharmacy') return 'pharmacy'; if (s === 'drinking_water' || s === 'water_tap' || s === 'water_well' || s === 'spring') return 'water'; if (s === 'defibrillator') return 'aed'; if (s === 'police' || s === 'fire_station') return 'responder'; if (s === 'supermarket' || s === 'convenience') return 'food'; if (s === 'fuel') return 'fuel'; return null; }
var WANT = { transportation: 1, transportation_name: 1, water: 1, waterway: 1, landcover: 1, poi: 1 };
function assemble(list, meta) {
  var L = [], names = [], areas = [], pois = [], seen = {}, W = E * (1 << Z);
  function ll(x, y) { var n = Math.PI - 2 * Math.PI * y / W; return [180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), x / W * 360 - 180]; }
  function arr(pts) { var g = new Float64Array(pts.length * 2); pts.forEach(function (p, i) { var q = ll(p[0], p[1]); g[i * 2] = q[0]; g[i * 2 + 1] = q[1]; }); return g; }
  list.forEach(function (t) { var ox = t.x * E, oy = t.y * E, d = t.d, mv = function (z) { return z.map(function (p) { return [p[0] + ox, p[1] + oy]; }); };
    (d.transportation || []).forEach(function (f) { var c = CL[f.p.class]; if (c === undefined || f.t !== 2 || f.p.access === 'no' || /^(platform|corridor)$/.test(f.p.subclass || '')) return; if (meta.r > 2 && c === 4) return; if (meta.r > 4 && c === 5) return; f.g.forEach(function (z) { clip(z).forEach(function (q) { L.push({ c: c, k: f.p.subclass || f.p.class, b: f.p.brunnel === 'bridge' || f.p.brunnel === 'tunnel' ? 1 : 0, p: mv(q), s: [] }); }); }); });
    (d.transportation_name || []).forEach(function (f) { var n = f.p.name || f.p['name:latin'] || f.p.ref; if (n && f.t === 2) f.g.forEach(function (z) { names.push({ n: n, p: mv(z) }); }); });
    (d.water || []).forEach(function (f) { if (f.t === 3) f.g.forEach(function (z) { areas.push({ k: 'water', g: arr(mv(z)) }); }); });
    (d.waterway || []).forEach(function (f) { if (f.t === 2) f.g.forEach(function (z) { clip(z).forEach(function (q) { areas.push({ k: 'line', g: arr(mv(q)) }); }); }); });
    (d.landcover || []).forEach(function (f) { if (f.t === 3 && /^(wood|grass)$/.test(f.p.class)) f.g.forEach(function (z) { areas.push({ k: 'park', g: arr(mv(z)) }); }); });
    (d.poi || []).forEach(function (f) { var k = kind(f.p); if (!k || !f.g[0]) return; var q = ll(f.g[0][0][0] + ox, f.g[0][0][1] + oy), n = f.p.name || f.p['name:latin'] || { water: 'Drinking water', aed: 'Defibrillator', responder: f.p.subclass === 'police' ? 'Police' : 'Fire station' }[k] || k.charAt(0).toUpperCase() + k.slice(1), id = k + n + q[0].toFixed(3) + q[1].toFixed(3); if (!seen[id]) { seen[id] = 1; pois.push({ k: k, n: n, la: q[0], lo: q[1], d: '', p: '' }); } }); });
  /* join: find every place two lines touch or cross */
  var C = 256, grid = new Map(), segs = [];
  function cells(a, b, cb) { var x0 = Math.floor((Math.min(a[0], b[0]) - TOL) / C), x1 = Math.floor((Math.max(a[0], b[0]) + TOL) / C), y0 = Math.floor((Math.min(a[1], b[1]) - TOL) / C), y1 = Math.floor((Math.max(a[1], b[1]) + TOL) / C); for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) cb(x * 1e7 + y); }
  L.forEach(function (w, wi) { for (var i = 1; i < w.p.length; i++) { var id = segs.length; segs.push([wi, i - 1]); cells(w.p[i - 1], w.p[i], function (k) { var g = grid.get(k); if (g) g.push(id); else grid.set(k, [id]); }); } });
  var par = new Map(); function key(p) { return Math.round(p[0]) + ',' + Math.round(p[1]); } function root(k) { while (par.has(k)) k = par.get(k); return k; } function join(a, b) { a = root(key(a)); b = root(key(b)); if (a !== b) par.set(a, b); }
  function proj(p, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return [t, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)]; }
  function touch(w, end, o, oi) { var p = w.p[end], a = o.p[oi], b = o.p[oi + 1], q = proj(p, a, b); if (q[1] > TOL) return; var len = Math.hypot(b[0] - a[0], b[1] - a[1]), da = q[0] * len, db = len - da; if (da < TOL) { if (!o.b || oi === 0 || w.b) join(p, a); } else if (db < TOL) { if (!o.b || oi + 1 === o.p.length - 1 || w.b) join(p, b); } else if (w.b === o.b) { o.s.push([oi, q[0], p]); } }
  grid.forEach(function (g) { for (var i = 0; i < g.length; i++) for (var j = i + 1; j < g.length; j++) { var A = segs[g[i]], B = segs[g[j]]; if (A[0] === B[0]) continue; var w = L[A[0]], o = L[B[0]], ai = A[1], bi = B[1];
      if (ai === 0) touch(w, 0, o, bi); if (ai === w.p.length - 2) touch(w, ai + 1, o, bi); if (bi === 0) touch(o, 0, w, ai); if (bi === o.p.length - 2) touch(o, bi + 1, w, ai);
      if (w.b || o.b) continue; var a = w.p[ai], b = w.p[ai + 1], c = o.p[bi], d = o.p[bi + 1], r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1], den = r0 * s1 - r1 * s0; if (!den) continue; var t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den, u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue; var P = [a[0] + r0 * t, a[1] + r1 * t]; w.s.push([ai, t, P]); o.s.push([bi, u, P]); } });
  /* street names come on separate lines: match by position */
  var ng = new Map(); names.forEach(function (n) { for (var i = 1; i < n.p.length; i++) { var s = [n.n, n.p[i - 1], n.p[i]]; cells(s[1], s[2], function (k) { var g = ng.get(k); if (g) g.push(s); else ng.set(k, [s]); }); } });
  function nameOf(w) { var m = Math.max(1, Math.floor(w.p.length / 2)), a = w.p[m - 1], b = w.p[m], p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], g = ng.get(Math.floor(p[0] / C) * 1e7 + Math.floor(p[1] / C)) || [], best = '', bd = 5; g.forEach(function (s) { var d = proj(p, s[1], s[2])[1]; if (d < bd) { bd = d; best = s[0]; } }); return best; }
  var ids = new Map(), next = 0, ways = [];
  L.forEach(function (w) { w.s.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); var pts = [], si = 0; for (var i = 0; i < w.p.length; i++) { pts.push(w.p[i]); while (si < w.s.length && w.s[si][0] === i) pts.push(w.s[si++][2]); }
    var nd = [], keep = []; pts.forEach(function (p) { var k = root(key(p)); if (!ids.has(k)) ids.set(k, next++); var n = ids.get(k); if (nd.length && nd[nd.length - 1] === n) return; nd.push(n); keep.push(p); }); if (nd.length < 2) return;
    ways.push({ c: w.c, n: nameOf(w), w: w.c === 0 ? 0 : 1, k: w.k, g: arr(keep), i: Uint32Array.from(nd) }); });
  return Object.assign({ ways: ways, pois: pois, areas: areas, nodes: next, date: Date.now(), src: 'tiles' }, meta);
}
async function pack(meta, onBytes, signal) {
  var js = await (await fetch(ROOT, { signal: signal })).json(), url = js.tiles[0], n = 1 << Z, a = meta.r / 110.574, b = meta.r / (111.32 * Math.cos(meta.lat * Math.PI / 180));
  function tx(lo) { return Math.floor((lo + 180) / 360 * n); } function ty(la) { var r = la * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); }
  var todo = [], list = [], got = 0, i = 0; for (var x = tx(meta.lon - b); x <= tx(meta.lon + b); x++) for (var y = ty(meta.lat + a); y <= ty(meta.lat - a); y++) todo.push([x, y]);
  async function lane() { while (i < todo.length) { var t = todo[i++], u = url.replace('{z}', Z).replace('{x}', t[0]).replace('{y}', t[1]), r = await fetch(u, { signal: signal }); if (r.status === 404 || r.status === 204) continue; if (!r.ok) throw new Error('The backup map service returned an error (' + r.status + ').'); var bf = await r.arrayBuffer(); got += bf.byteLength; onBytes(got); if (bf.byteLength) list.push({ x: t[0], y: t[1], d: decode(bf, WANT) }); } }
  await Promise.all([lane(), lane(), lane(), lane()]);
  var m = assemble(list, meta); m.bytes = got; if (!m.ways.length) throw new Error('No streets found there. Try another place.'); return m;
}
window.LBTiles = { pack: pack, decode: decode, assemble: assemble, WANT: WANT };
})();
