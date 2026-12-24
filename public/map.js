/* LAST BAR map engine. Packs streets and places from OpenStreetMap into the phone, draws them,
   and works out walking routes on the phone. No map library, no network once packed. */
(function () {
'use strict';
var OVERPASS = 'https://overpass.private.coffee/api/interpreter';
var IMG = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/';
var KINDS = [
 ['hospital','Hospital','#ff5b45'],['clinic','Clinic','#ff9a8c'],['water','Water','#4db4ff'],['pharmacy','Pharmacy','#5fd38a'],['aed','AED','#ffd34d'],
 ['responder','Fire & police','#b69bff'],['food','Food','#f3a64a'],['fuel','Fuel','#c9c9c9']];
var CLS = { motorway:0,trunk:0,primary:1,secondary:2,tertiary:2,residential:3,unclassified:3,living_street:3,road:3,service:4,pedestrian:5,footway:5,path:5,steps:5,cycleway:5,track:5,bridleway:5 };
function bbox(lat, lon, r) { var a = r / 110.574, b = r / (111.32 * Math.cos(lat * Math.PI / 180)); return [lat - a, lon - b, lat + a, lon + b]; }
function dist(a, b, c, d) { var k = Math.PI / 180, x = (d - b) * k * Math.cos((a + c) / 2 * k), y = (c - a) * k; return Math.sqrt(x * x + y * y) * 6371000; }
function bearing(a, b, c, d) { var k = Math.PI / 180, y = Math.sin((d - b) * k) * Math.cos(c * k), x = Math.cos(a * k) * Math.sin(c * k) - Math.sin(a * k) * Math.cos(c * k) * Math.cos((d - b) * k); return (Math.atan2(y, x) / k + 360) % 360; }
/* anyone can edit the public map: keep only ordinary-looking numbers, never pay-per-call ones */
function phone(v) { v = String(v || '').split(/[;,\/]/)[0].trim(); var d = v.replace(/[^0-9]/g, ''); return /^[+0-9 ().-]{7,22}$/.test(v) && d.length >= 7 && d.length <= 15 && !/^1?9[07]0/.test(d) ? v : ''; }
function kindOf(t) {
  if (t.amenity === 'hospital') return 'hospital'; if (t.amenity === 'clinic') return 'clinic'; if (t.amenity === 'pharmacy') return 'pharmacy';
  if (t.amenity === 'drinking_water' || t.natural === 'spring' || /^water_(tap|well)$/.test(t.man_made || '')) return 'water';
  if (t.emergency === 'defibrillator') return 'aed'; if (/^(police|fire_station)$/.test(t.amenity || '')) return 'responder';
  if (/^(supermarket|convenience)$/.test(t.shop || '')) return 'food'; if (t.amenity === 'fuel') return 'fuel'; return null;
}
function box(q) { return '(' + q.map(function (n) { return n.toFixed(5); }).join(',') + ')'; }
function places(b, far, part) { var B = box(b), F = box(far || b); return (part ? '' : '[out:json][timeout:20];') + '(nwr[amenity~"^(hospital|clinic|pharmacy|drinking_water|police|fire_station|fuel)$"]' + B + ';nwr[shop~"^(supermarket|convenience)$"]' + B + ';nwr[natural=spring]' + B + ';nwr[man_made~"^water_(tap|well)$"]' + B + ';node[emergency=defibrillator]' + B + ';nwr[amenity=hospital]' + F + ';);out tags center;'; }
function query(b, r, far) {
  var B = box(b);
  var hw = r <= 2 ? '^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|road|service|pedestrian|footway|path|steps|cycleway|track|bridleway)(_link)?$'
    : r <= 4 ? '^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|road|pedestrian|path|track)(_link)?$'
    : '^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|road)(_link)?$';
  return '[out:json][timeout:90];way[highway~"' + hw + '"][access!="private"]' + B + ';out body geom;' +
    places(b, far, 1) +
    '(way[natural=water]' + B + ';way[waterway~"^(river|stream|canal)$"]' + B + ';way[leisure=park]' + B + ';);out tags geom;rel[natural=water]' + B + '->.w;(way(r.w)' + B + ';way[natural=coastline]' + B + ';);out tags geom;';
}
async function readAll(res, onBytes) {
  if (!res.body || !res.body.getReader) return res.text();
  var rd = res.body.getReader(), parts = [], n = 0;
  for (;;) { var x = await rd.read(); if (x.done) break; parts.push(x.value); n += x.value.length; onBytes(n); }
  return new Blob(parts).text();
}
function build(json, meta) {
  var ways = [], pois = [], areas = [], ids = new Map(), next = 0, seen = {};
  json.elements.forEach(function (e) {
    var t = e.tags || {};
    if (e.type === 'way' && e.geometry && e.nodes && t.highway) {
      var c = CLS[t.highway.replace(/_link$/, '')]; if (c === undefined) return;
      var g = new Float64Array(e.geometry.length * 2), nd = new Uint32Array(e.nodes.length);
      e.geometry.forEach(function (p, i) { g[i * 2] = p.lat; g[i * 2 + 1] = p.lon; var k = e.nodes[i]; if (!ids.has(k)) ids.set(k, next++); nd[i] = ids.get(k); });
      ways.push({ c: c, n: t.name || t.ref || '', w: c === 0 || t.foot === 'no' ? 0 : 1, k: t.highway, g: g, i: nd }); return;
    }
    if (e.type === 'way' && e.geometry && (t.natural === 'water' || t.waterway || t.leisure === 'park')) {
      var a = new Float64Array(e.geometry.length * 2); e.geometry.forEach(function (p, i) { a[i * 2] = p.lat; a[i * 2 + 1] = p.lon; });
      areas.push({ k: t.leisure === 'park' ? 'park' : t.waterway ? 'line' : 'water', g: a }); return;
    }
    if (e.type === 'way' && e.geometry) { if (t.natural !== 'coastline' && Object.keys(t).length && !t.source) return; var h = new Float64Array(e.geometry.length * 2); e.geometry.forEach(function (p, i) { h[i * 2] = p.lat; h[i * 2 + 1] = p.lon; }); areas.push({ k: 'shore', g: h }); return; }
    var k = kindOf(t); if (!k) return;
    var la = e.lat !== undefined ? e.lat : e.center && e.center.lat, lo = e.lon !== undefined ? e.lon : e.center && e.center.lon; if (la === undefined) return;
    var nm = (t.name || '').slice(0, 90) || t.brand || { water: t.natural === 'spring' ? 'Spring (treat before drinking)' : t.man_made === 'water_well' ? 'Well (treat before drinking)' : t.man_made === 'water_tap' ? 'Water tap' : 'Drinking water', aed: 'Defibrillator', responder: t.amenity === 'police' ? 'Police' : 'Fire station' }[k] || k.charAt(0).toUpperCase() + k.slice(1);
    var key = k + nm + la.toFixed(3) + lo.toFixed(3); if (seen[key]) return; seen[key] = 1;
    pois.push({ k: k, n: nm, la: la, lo: lo, d: [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ') || (t['defibrillator:location'] || ''), p: phone(t.phone || t['contact:phone']) });
  });
  return Object.assign({ ways: ways, pois: pois, areas: areas, nodes: next, date: Date.now() }, meta);
}
/* Streets come from OpenFreeMap. A volunteer-run server then adds phone numbers, defibrillators and hospitals farther out, if it is up. */
async function pack(meta, onBytes, signal) {
  var m, bad; try { m = await window.LBTiles.pack(meta, onBytes, signal); }
  catch (e) { if (signal && signal.aborted) throw new Error('Stopped.'); bad = e; }
  if (!m) { try { return await packOne(meta, onBytes, signal); } catch (e) { throw /No streets/.test(bad.message) ? bad : e; } }
  await extras(m, signal); if (signal && signal.aborted) throw new Error('Stopped.'); return m;
}
/* the small part that changes most: adds or refreshes places on a map that is already saved. Leaves the streets and photos alone. */
async function extras(m, signal) {
  var ab = new AbortController(), t = setTimeout(function () { ab.abort(); }, 20000), stop = function () { ab.abort(); }; if (signal) signal.addEventListener('abort', stop);
  try { var r = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(places(bbox(m.lat, m.lon, m.r), bbox(m.lat, m.lon, m.r + 24))), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ab.signal }); if (!r.ok) throw 0; var x = build(JSON.parse(await r.text()), {}); if (!x.pois.length) throw 0;
    x.pois.forEach(function (p) { p.x = 1; }); m.pois = x.pois.concat(m.pois.filter(function (p) { return !p.x && !x.pois.some(function (q) { return q.k === p.k && dist(p.la, p.lo, q.la, q.lo) < 120; }); })); m.extra = true; m.placed = Date.now(); return true;
  } catch (e) { m.extra = m.extra || false; return false; }
  finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', stop); }
}
async function packOne(meta, onBytes, signal) {
  var res;
  try { res = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(query(bbox(meta.lat, meta.lon, meta.r), meta.r, bbox(meta.lat, meta.lon, meta.r + 24))), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: signal }); }
  catch (e) { throw new Error(e.name === 'AbortError' ? 'Stopped.' : 'Could not reach the map service. Check your connection and try again.'); }
  if (!res.ok) throw new Error(res.status === 429 || res.status === 504 ? 'The free map service is busy. Wait a minute and try again.' : 'The map service returned an error (' + res.status + '). Try again shortly.');
  var txt = await readAll(res, onBytes), js;
  try { js = JSON.parse(txt); } catch (e) { throw new Error('The map service is having trouble. Wait a few minutes and try again.'); }
  if (js.remark && /error|timed out/i.test(js.remark)) throw new Error('That area was too big for the map service. Pick a smaller size.');
  var m = build(js, meta); m.bytes = txt.length;
  if (!m.ways.length) throw new Error('No streets found there. Try another place.');
  return m;
}
/* satellite photos: US Geological Survey, public domain, United States only */
function inUS(la, lo) { return (la > 24 && la < 49.6 && lo > -125 && lo < -66.5) || (la > 51 && la < 72 && lo > -170 && lo < -129) || (la > 18.5 && la < 22.5 && lo > -161 && lo < -154) || (la > 17.5 && la < 18.7 && lo > -67.5 && lo < -64.4); }
function tx(lo, z) { return (lo + 180) / 360 * (1 << z); }
function ty(la, z) { var r = la * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * (1 << z); }
function tlo(x, z) { return x / (1 << z) * 360 - 180; }
function tla(y, z) { var n = Math.PI - 2 * Math.PI * y / (1 << z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
function tiles(m) {
  var b = bbox(m.lat, m.lon, m.r), top = m.r <= 2 ? 16 : m.r <= 4 ? 15 : 14, out = [];
  for (var z = top - 2; z <= top; z += 2) for (var x = Math.floor(tx(b[1], z)); x <= Math.floor(tx(b[3], z)); x++) for (var y = Math.floor(ty(b[2], z)); y <= Math.floor(ty(b[0], z)); y++) out.push([z, x, y]);
  return out;
}
async function packPhotos(m, put, onStep, signal) {
  var list = tiles(m), done = 0, ok = 0, bytes = 0, i = 0;
  async function lane() { while (i < list.length) { var t = list[i++]; if (signal && signal.aborted) return;
    try { var r = await fetch(IMG + t[0] + '/' + t[2] + '/' + t[1], { signal: signal }); if (r.ok) { var bl = await r.blob(); if (/^image/.test(bl.type) && bl.size > 300) { await put(m.id + '/' + t.join('/'), bl); ok++; bytes += bl.size; } } } catch (e) { if (e.name === 'QuotaExceededError') throw e; }
    onStep(++done, list.length); } }
  await Promise.all([lane(), lane(), lane(), lane()]);
  return { ok: ok, total: list.length, bytes: bytes };
}
/* walking routes: A* over the packed streets */
function graph(m) {
  if (m._g) return m._g;
  var la = new Float64Array(m.nodes), lo = new Float64Array(m.nodes), adj = new Array(m.nodes);
  m.ways.forEach(function (w, wi) { for (var i = 0; i < w.i.length; i++) { var a = w.i[i]; la[a] = w.g[i * 2]; lo[a] = w.g[i * 2 + 1];
    if (i && w.w) { var b = w.i[i - 1], d = dist(la[a], lo[a], la[b], lo[b]), k = w.c === 1 ? 1.25 : w.k === 'steps' ? 1.4 : 1; (adj[a] = adj[a] || []).push(b, d, wi, k); (adj[b] = adj[b] || []).push(a, d, wi, k); } } });
  /* label connected pieces so a start on a cut-off path still finds the main network */
  var comp = new Int32Array(m.nodes).fill(-1), size = [], st = [];
  for (var s = 0; s < m.nodes; s++) { if (comp[s] >= 0 || !adj[s]) continue; var c = size.length, n = 0; st.push(s); comp[s] = c; while (st.length) { var u = st.pop(); n++; for (var e = 0; e < adj[u].length; e += 4) if (comp[adj[u][e]] < 0) { comp[adj[u][e]] = c; st.push(adj[u][e]); } } size.push(n); }
  var main = 0; size.forEach(function (n, i) { if (n > size[main]) main = i; });
  return (m._g = { la: la, lo: lo, adj: adj, comp: comp, main: main });
}
function near(g, la, lo) { var best = -1, bd = Infinity; for (var i = 0; i < g.la.length; i++) { if (g.comp[i] !== g.main) continue; var d = dist(la, lo, g.la[i], g.lo[i]); if (d < bd) { bd = d; best = i; } } return [best, bd]; }
function route(m, a, b) {
  var g = graph(m), S = near(g, a[0], a[1]), T = near(g, b[0], b[1]); if (S[0] < 0 || T[0] < 0 || S[1] > 1500 || T[1] > 1500) return null;
  var N = m.nodes, G = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1), done = new Uint8Array(N), H = [], tla_ = g.la[T[0]], tlo_ = g.lo[T[0]];
  function push(f, n) { H.push([f, n]); var i = H.length - 1; while (i) { var p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; var t = H[p]; H[p] = H[i]; H[i] = t; i = p; } }
  function pop() { var r = H[0], l = H.pop(); if (H.length) { H[0] = l; var i = 0; for (;;) { var c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[i][0] <= H[c][0]) break; var t = H[c]; H[c] = H[i]; H[i] = t; i = c; } } return r; }
  G[S[0]] = 0; push(0, S[0]);
  while (H.length) { var u = pop()[1]; if (done[u]) continue; done[u] = 1; if (u === T[0]) break; var A = g.adj[u];
    for (var e = 0; e < A.length; e += 4) { var v = A[e], c2 = G[u] + A[e + 1] * A[e + 3]; if (c2 < G[v]) { G[v] = c2; from[v] = u; via[v] = A[e + 2]; push(c2 + dist(g.la[v], g.lo[v], tla_, tlo_), v); } } }
  if (T[0] !== S[0] && from[T[0]] < 0) return null;
  var path = [], wy = [], x = T[0]; while (x >= 0) { path.push(x); wy.push(via[x]); x = from[x]; } path.reverse(); wy.reverse();
  var pts = [a].concat(path.map(function (n) { return [g.la[n], g.lo[n]]; }), [b]), len = 0, steps = [], cur = null;
  for (var i = 1; i < pts.length; i++) {
    var d = dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); len += d; if (d < 1) continue;
    var w = i >= 2 && i <= path.length ? m.ways[wy[i - 1]] : null, nm = w ? (w.n || (w.c === 5 ? 'the footpath' : w.c === 4 ? 'the service road' : 'the unnamed road')) : 'open ground', br = bearing(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    if (cur && cur.n === nm) { cur.d += d; cur.end = br; } else { var turn = cur ? ((br - cur.end + 540) % 360) - 180 : 0; if (cur && d < 12 && nm === 'open ground') { cur.d += d; continue; }
      cur = { n: nm, d: d, end: br, br: br, t: !steps.length ? 'start' : Math.abs(turn) < 30 ? 'on' : turn < 0 ? (turn < -120 ? 'sharp left' : 'left') : (turn > 120 ? 'sharp right' : 'right'), at: pts[i - 1] }; steps.push(cur); } }
  return { pts: pts, len: len, min: Math.max(1, Math.round(len / 80)), steps: steps };
}
/* drawing */
function View(cv, m, opts) {
  var ctx = cv.getContext('2d'), k = Math.cos(m.lat * Math.PI / 180) * 111320, ky = 110574, self = this, dpr = 1, W = 0, H = 0, raf = 0, cells = {}, CELL = 600, imgs = {}, dead = false;
  function X(lo) { return (lo - m.lon) * k; } function Y(la) { return (m.lat - la) * ky; }
  self.x = 0; self.y = 0; self.s = 0.2; self.kind = null; self.me = null; self.dest = null; self.route = null; self.photo = false;
  function cell(x, y) { var id = Math.floor(x / CELL) + ',' + Math.floor(y / CELL); return cells[id] || (cells[id] = { x: Math.floor(x / CELL), y: Math.floor(y / CELL), p: [], l: [] }); }
  var A = { water: new Path2D(), park: new Path2D(), line: new Path2D(), shore: new Path2D() };
  m.areas.forEach(function (a) { var p = A[a.k], g = a.g; for (var i = 0; i < g.length; i += 2) p[i ? 'lineTo' : 'moveTo'](X(g[i + 1]), Y(g[i])); if (a.k === 'water' || a.k === 'park') p.closePath(); });
  m.ways.forEach(function (w) { var g = w.g, best = 0, bi = 0; for (var i = 2; i < g.length; i += 2) { var x0 = X(g[i - 1]), y0 = Y(g[i - 2]), x1 = X(g[i + 1]), y1 = Y(g[i]), c = cell(x0, y0), p = c.p[w.c] || (c.p[w.c] = new Path2D()); p.moveTo(x0, y0); p.lineTo(x1, y1); var L = Math.hypot(x1 - x0, y1 - y0); if (L > best) { best = L; bi = i; } }
    if (w.n && best > 25) { var ax = X(g[bi - 1]), ay = Y(g[bi - 2]), bx = X(g[bi + 1]), by = Y(g[bi]); cell(ax, ay).l.push({ n: w.n, x: (ax + bx) / 2, y: (ay + by) / 2, a: Math.atan2(by - ay, bx - ax), c: w.c }); } });
  function size() { dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; if (self.onSize) self.onSize(); draw(); }
  function tile(t) { var id = t.join('/'); if (imgs[id] !== undefined) return imgs[id]; imgs[id] = null; opts.getTile(m.id + '/' + id).then(function (b) { if (!b || dead) return; return createImageBitmap(b).then(function (im) { imgs[id] = im; self.draw(); }); }).catch(function () {}); return null; }
  function draw() {
    raf = 0; if (!W || dead) return; var sun = document.documentElement.dataset.look === 'sun', s = self.s, ph = self.photo;
    var C = sun ? { bg: '#f3f1ea', water: '#a9d3ef', park: '#d3e5c5', r: ['#d9822b', '#6f6f6f', '#8b8b8b', '#a9a9a9', '#c4c4c4', '#c49a6c'], t: '#141414', h: '#f3f1ea' } : { bg: '#0c0f12', water: '#12324a', park: '#132418', r: ['#a8602c', '#8d98a3', '#6b7681', '#46505a', '#323a42', '#6d5638'], t: '#dfe5ea', h: '#0c0f12' };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - self.x * s), dpr * (H / 2 - self.y * s));
    var hw = W / 2 / s, hh = H / 2 / s, vis = [], P = 900;
    for (var id in cells) { var c = cells[id]; if (c.x * CELL < self.x + hw + P && (c.x + 1) * CELL > self.x - hw - P && c.y * CELL < self.y + hh + P && (c.y + 1) * CELL > self.y - hh - P) vis.push(c); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (ph && m.photos) tiles(m).forEach(function (t) { var x0 = X(tlo(t[1], t[0])), y0 = Y(tla(t[2], t[0])), x1 = X(tlo(t[1] + 1, t[0])), y1 = Y(tla(t[2] + 1, t[0])); if (x1 < self.x - hw || x0 > self.x + hw || y1 < self.y - hh || y0 > self.y + hh) return; var im = tile(t); if (im) ctx.drawImage(im, x0, y0, x1 - x0 + 0.6 / s, y1 - y0 + 0.6 / s); });
    else { ctx.fillStyle = C.park; ctx.fill(A.park); ctx.fillStyle = C.water; ctx.fill(A.water); ctx.strokeStyle = C.water; ctx.lineWidth = Math.max(4, 2 / s); ctx.stroke(A.line); ctx.strokeStyle = sun ? '#5fa5d3' : '#2f7fae'; ctx.lineWidth = 3.5 / s; ctx.stroke(A.shore); }
    var wpx = [5, 4.2, 3.2, 2.4, 1.4, 1.2], minS = [0, 0, 0, 0.045, 0.16, 0.13];
    for (var q = 5; q >= 0; q--) { if (s < minS[q]) continue; ctx.globalAlpha = ph ? 0.55 : 1; ctx.strokeStyle = ph ? '#fff' : C.r[q]; ctx.lineWidth = wpx[q] * Math.min(2.6, Math.max(0.55, s * 3.4)) / s; vis.forEach(function (c) { if (c.p[q]) ctx.stroke(c.p[q]); }); }
    ctx.globalAlpha = 1;
    if (self.route) { var rp = new Path2D(); self.route.pts.forEach(function (p, i) { rp[i ? 'lineTo' : 'moveTo'](X(p[1]), Y(p[0])); }); ctx.strokeStyle = '#111'; ctx.lineWidth = 10 / s; ctx.stroke(rp); ctx.strokeStyle = '#ff6a2b'; ctx.lineWidth = 6 / s; ctx.stroke(rp); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    function px(x) { return W / 2 + (x - self.x) * s; } function py(y) { return H / 2 + (y - self.y) * s; }
    var used = {}, cnt = 0, boxes = [];
    function free(x, y, w, h) { for (var i = 0; i < boxes.length; i++) { var b = boxes[i]; if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]) return false; } boxes.push([x, y, w, h]); return true; }
    var P2 = m.pois.filter(function (p) { return self.kind ? p.k === self.kind : (p.k === 'hospital' || s > 0.22); }), col = {}; KINDS.forEach(function (z) { col[z[0]] = z[2]; });
    P2.forEach(function (p) { var x = px(X(p.lo)), y = py(Y(p.la)); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) return; boxes.push([x - 9, y - 9, 18, 18]); });
    if (s > 0.09) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '600 12px system-ui,sans-serif'; ctx.lineWidth = 3.5;
      vis.forEach(function (c) { c.l.forEach(function (l) { if (cnt > 46 || l.c > (s > 0.3 ? 5 : s > 0.17 ? 3 : 2)) return; var x = px(l.x), y = py(l.y); if (x < 20 || y < 20 || x > W - 20 || y > H - 20) return; var kk = l.n + Math.round(x / 260) + ',' + Math.round(y / 260); if (used[kk]) return; var w = ctx.measureText(l.n).width, a = l.a; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; var bw = Math.abs(Math.cos(a)) * w + 14, bh = Math.abs(Math.sin(a)) * w + 14; if (!free(x - bw / 2, y - bh / 2, bw, bh)) return; used[kk] = 1; cnt++; ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.strokeStyle = ph ? '#000' : C.h; ctx.strokeText(l.n, 0, 0); ctx.fillStyle = ph ? '#fff' : C.t; ctx.fillText(l.n, 0, 0); ctx.restore(); }); }); }
    P2.forEach(function (p) { var x = px(X(p.lo)), y = py(Y(p.la)); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) return; ctx.beginPath(); ctx.arc(x, y, p.k === 'hospital' ? 9 : 7, 0, 7); ctx.fillStyle = col[p.k]; ctx.fill(); ctx.strokeStyle = '#0c0f12'; ctx.lineWidth = 2; ctx.stroke(); if (p.k === 'hospital') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.stroke(); } });
    if (opts.pins) opts.pins().forEach(function (p) { var x = px(X(p.lo)), y = py(Y(p.la)); if (x < -60 || y < -10 || x > W + 60 || y > H + 40) return; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y - 18, 10, Math.PI * 0.8, Math.PI * 0.2); ctx.closePath(); ctx.fillStyle = '#ff6fd0'; ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke(); ctx.beginPath(); ctx.arc(x, y - 18, 3.5, 0, 7); ctx.fillStyle = '#111'; ctx.fill();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 13px system-ui,sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = ph ? '#000' : C.h; ctx.strokeText(p.n, x, y + 11); ctx.fillStyle = ph ? '#fff' : C.t; ctx.fillText(p.n, x, y + 11); });
    if (self.dest) { var dx = px(X(self.dest.lo)), dy = py(Y(self.dest.la)); ctx.beginPath(); ctx.moveTo(dx, dy); ctx.arc(dx, dy - 20, 11, Math.PI * 0.8, Math.PI * 0.2); ctx.closePath(); ctx.fillStyle = '#ff6a2b'; ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke(); }
    if (self.org && !self.org.me) { var ox = px(X(self.org.lo)), oy = py(Y(self.org.la)); ctx.beginPath(); ctx.arc(ox, oy, 7, 0, 7); ctx.fillStyle = C.bg; ctx.fill(); ctx.strokeStyle = ph ? '#fff' : C.t; ctx.lineWidth = 4; ctx.stroke(); }
    if (self.me) { var mx = px(X(self.me.lo)), my = py(Y(self.me.la)); ctx.beginPath(); ctx.arc(mx, my, Math.max(12, (self.me.acc || 0) * s), 0, 7); ctx.fillStyle = 'rgba(80,170,255,.2)'; ctx.fill(); ctx.beginPath(); ctx.arc(mx, my, 8, 0, 7); ctx.fillStyle = '#3aa0ff'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
    var u = opts.miles() ? [[1609.34, '1 mi'], [804.67, '½ mi'], [402.34, '¼ mi'], [152.4, '500 ft'], [30.48, '100 ft']] : [[1000, '1 km'], [500, '500 m'], [200, '200 m'], [100, '100 m'], [50, '50 m']], sc = u.filter(function (q) { return q[0] * s < 120; })[0] || u[4];
    ctx.fillStyle = ph ? 'rgba(0,0,0,.6)' : C.h; ctx.fillRect(10, H - 30, sc[0] * s + 12, 20); ctx.fillStyle = ph ? '#fff' : C.t; ctx.fillRect(16, H - 14, sc[0] * s, 2); ctx.textAlign = 'left'; ctx.font = '600 11px system-ui,sans-serif'; ctx.fillText(sc[1], 16, H - 21);
  }
  self.draw = function () { if (!raf) raf = requestAnimationFrame(draw); };
  self.go = function (la, lo, s) { self.x = X(lo); self.y = Y(la); if (s) self.s = s; self.draw(); };
  self.fit = function (pts, pad) { var a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; pts.forEach(function (p) { var x = X(p[1]), y = Y(p[0]); a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }); var B = self.cover || 0, R = W < 760 ? 70 : 0, L = W < 760 ? 0 : B ? 400 : 0, T = 64; if (W >= 760) B = 0; self.s = Math.min(1.2, Math.max(0.02, Math.min((W - R - L) / (b - a + (pad || 200)), (H - B - T) / (d - c + (pad || 200))))); self.x = (a + b) / 2 + (R - L) / 2 / self.s; self.y = (c + d) / 2 + (B - T) / 2 / self.s; self.draw(); };
  self.zoom = function (f, cx, cy) { cx = cx === undefined ? W / 2 : cx; cy = cy === undefined ? H / 2 : cy; var n = Math.min(3, Math.max(0.018, self.s * f)), wx = self.x + (cx - W / 2) / self.s, wy = self.y + (cy - H / 2) / self.s; self.s = n; self.x = wx - (cx - W / 2) / n; self.y = wy - (cy - H / 2) / n; self.draw(); };
  /* the spot under a point on the screen, and the reverse: slide the map so a spot sits under that point */
  self.at = function (px, py) { return [m.lat - (self.y + (py - H / 2) / self.s) / ky, m.lon + (self.x + (px - W / 2) / self.s) / k]; };
  self.hold = function (la, lo, px, py) { self.x = X(lo) - (px - W / 2) / self.s; self.y = Y(la) - (py - H / 2) / self.s; self.draw(); };
  self.aim = function () { var B = self.cover || 0; return W < 760 ? [W / 2, (64 + H - B) / 2] : [(400 + W) / 2, H / 2]; };
  self.center = function () { return [m.lat - self.y / ky, m.lon + self.x / k]; };
  self.inside = function (la, lo) { return Math.abs(X(lo)) < m.r * 1080 && Math.abs(Y(la)) < m.r * 1080; };
  var ptr = {}, last = null, moved = 0, press = 0;
  function did() { if (self.onMove) self.onMove(); }
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  function rel(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  cv.addEventListener('pointerdown', function (e) { try { cv.setPointerCapture(e.pointerId); } catch (x) {} ptr[e.pointerId] = rel(e); last = null; moved = 0; clearTimeout(press); if (Object.keys(ptr).length === 1 && !e.button) { var q = rel(e); press = setTimeout(function () { if (moved < 8 && Object.keys(ptr).length === 1 && opts.onHold && !dead) { moved = 99; opts.onHold(self.at(q[0], q[1])); } }, 600); } });
  cv.addEventListener('pointermove', function (e) { if (!ptr[e.pointerId]) return; var o = ptr[e.pointerId], n = rel(e); ptr[e.pointerId] = n; var K = Object.keys(ptr); moved += Math.hypot(n[0] - o[0], n[1] - o[1]);
    if (K.length === 1) { self.x -= (n[0] - o[0]) / self.s; self.y -= (n[1] - o[1]) / self.s; self.draw(); }
    else { var a = ptr[K[0]], b = ptr[K[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (last) { self.x -= (c[0] - last.c[0]) / self.s; self.y -= (c[1] - last.c[1]) / self.s; self.zoom(d / last.d, c[0], c[1]); } last = { d: d || 1, c: c }; } did(); });
  function up(e) { var p = ptr[e.pointerId]; delete ptr[e.pointerId]; last = null; clearTimeout(press); if (e.type === 'pointerup' && p && moved < 8 && !Object.keys(ptr).length && !self.onMove) { var best = null, bd = 26;
    (opts.pins ? opts.pins() : []).forEach(function (q) { var d = Math.hypot(W / 2 + (X(q.lo) - self.x) * self.s - p[0], H / 2 + (Y(q.la) - self.y) * self.s - 14 - p[1]); if (d < bd) { bd = d; best = q; } }); if (best) return opts.onPlace(best); m.pois.forEach(function (q) { if (self.kind ? q.k !== self.kind : !(q.k === 'hospital' || self.s > 0.22)) return; var d = Math.hypot(W / 2 + (X(q.lo) - self.x) * self.s - p[0], H / 2 + (Y(q.la) - self.y) * self.s - p[1]); if (d < bd) { bd = d; best = q; } }); if (best) opts.onPlace(best); } }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', function (e) { e.preventDefault(); var p = rel(e); self.zoom(e.deltaY < 0 ? 1.18 : 0.85, p[0], p[1]); did(); }, { passive: false });
  var ro = new ResizeObserver(size); ro.observe(cv);
  self.close = function () { dead = true; clearTimeout(press); ro.disconnect(); for (var i in imgs) if (imgs[i] && imgs[i].close) imgs[i].close(); };
  size(); self.s = Math.max(0.02, Math.min(W, H) / (m.r * 1000)); self.draw();
}
window.LBMap = { pack: pack, extras: extras, build: build, packPhotos: packPhotos, tiles: tiles, inUS: inUS, route: route, dist: dist, bearing: bearing, View: View, KINDS: KINDS, query: query };
})();
