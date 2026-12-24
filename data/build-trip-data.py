"""Builds public/tripdata.js and public/emb/*.json for trip packs. Run from apps/last-bar with python3.
   Sources, all fetched from GitHub:
   - Embassies: database-of-embassies (public domain, from Wikidata, last updated August 2024)
   - Emergency numbers: Google libphonenumber ShortNumberMetadata.xml (Apache 2.0), used to confirm the
     police|ambulance|fire labels in emergency.txt (from Wikipedia, read 21 Dec 2026).
     A labeled number is only kept when both lists have it.
   - Country facts: the neatlabs.ai OUTBOUND file (mledoze/countries, ODbL)"""
import csv, io, json, os, re, itertools, math, urllib.request, xml.etree.ElementTree as ET
try: import re._parser as sp
except ImportError: import sre_parse as sp
RAW = 'https://raw.githubusercontent.com/'
def web(u): return urllib.request.urlopen(RAW + u, timeout=60).read()
here = os.path.dirname(os.path.abspath(__file__)); pub = os.path.join(here, '..', 'public')
C = json.loads(web('mledoze/countries/master/countries.json')); N = {}
for c in C:
    for n in [c['name']['common'], c['name']['official']] + c['altSpellings']: N.setdefault(n.lower(), c['cca2'])
for c in C: N[c['name']['common'].lower()] = c['cca2']
N.update({'turkey': 'TR', 'the gambia': 'GM', 'the bahamas': 'BS', 'ministry of foreign affairs of algeria': 'DZ', "ministry of foreign affairs of the people's republic of china": 'CN', 'ministry of foreign affairs of the russian federation': 'RU', 'government of sweden': 'SE', 'government of the philippines': 'PH', 'ministry of foreign affairs and cooperation of the republic of rwanda': 'RW'})
def dist(a, b, c, d):
    k = math.pi / 180; x = (d - b) * k * math.cos((a + c) / 2 * k); y = (c - a) * k; return math.hypot(x, y) * 6371000
def coarse(v): return any(abs(v * m - round(v * m)) < 1e-3 for m in (60, 10))   # rounded to a minute or a tenth: could be a mile off
# places the US has closed or suspended; better to list none than to send someone to a locked gate
CLOSED = {('US', h) for h in ('AF', 'SY', 'YE', 'SD', 'LY', 'BY', 'VE', 'SO')}
KIND = lambda t: 'e' if re.search(r'embassy|high commission|apostolic nunciature', t, re.I) and not re.search('assistant|European', t) else 'c' if re.search('consul', t, re.I) and 'honorary' not in t else ''
E = {}
for r in csv.DictReader(io.StringIO(web('database-of-embassies/database-of-embassies/master/database_of_embassies.csv').decode()), delimiter=';'):
    o, h, k = N.get(r['operator'].lower()), N.get(r['country'].lower()), KIND(r['type'])
    if not o or not h or o == h or not k or (o, h) in CLOSED or (o == 'US' and h == 'RU' and k == 'c'): continue
    if h == 'PS' and 'Israel' in r['jurisdictions'].split('|'): h = 'IL'
    la = lo = None
    if r['latitude']:
        la, lo = float(r['latitude']), float(r['longitude'])
        if coarse(la) and coarse(lo): la = lo = None
    ph = r['phone'].split('|')[0].strip(); dg = re.sub(r'\D', '', ph); ph = ph if ph.startswith('+') and 8 <= len(dg) <= 15 and re.fullmatch(r'[+0-9 ().\-]+', ph) else ''
    w = r['website'].split('|')[0].strip(); w = re.sub(r'(usembassy\.gov)/.*', r'\1/', w); w = w if re.fullmatch(r'https?://[^\s"<>]{4,140}', w) else ''
    L = E.setdefault(o, {}).setdefault(h, []); row = [k, r['city'].split('|')[0][:40], la and round(la, 5), lo and round(lo, 5), ph, w]
    same = [x for x in L if x[0] == k and (x[2] is not None and la is not None and dist(x[2], x[3], la, lo) < 1500 or (x[2] is None or la is None) and (k == 'e' or x[1] == row[1]))]
    if same:
        x = same[0]
        if x[2] is None and la is not None: x[2], x[3] = row[2], row[3]
        x[4] = x[4] or ph; x[5] = x[5] or w
    else: L.append(row)
os.makedirs(pub + '/emb', exist_ok=True)
for f in os.listdir(pub + '/emb'): os.remove(pub + '/emb/' + f)
for o, H in E.items(): json.dump(H, open(f'{pub}/emb/{o}.json', 'w'), separators=(',', ':'), ensure_ascii=False, sort_keys=True)
# ---- emergency numbers
def expand(p):
    def go(seq):
        out = ['']
        for op, av in seq:
            o = str(op)
            if o == 'LITERAL': c = [chr(av)]
            elif o == 'IN': c = [x for a, b in av for x in ([chr(b)] if str(a) == 'LITERAL' else [chr(i) for i in range(b[0], b[1] + 1)] if str(a) == 'RANGE' else '0123456789')]
            elif o == 'SUBPATTERN': c = go(av[-1])
            elif o == 'BRANCH': c = [x for s in av[1] for x in go(s)]
            elif o == 'MAX_REPEAT': g = go(av[2]); c = [''.join(t) for n in range(av[0], av[1] + 1) for t in itertools.product(g, repeat=n)]
            else: raise ValueError(o)
            out = [a + b for a in out for b in c]
        return out
    return go(sp.parse(p))
G = {}
for t in ET.fromstring(web('google/libphonenumber/master/resources/ShortNumberMetadata.xml')).iter('territory'):
    e = t.find('emergency')
    if e is not None:
        p = re.sub(r'\s', '', e.find('nationalNumberPattern').text)
        if p != 'NA': G[t.get('id')] = sorted(set(expand(p)), key=lambda x: (len(x), x))
EU = set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS NO LI'.split())
S = {}
for l in open(here + '/emergency.txt'):
    if '|' not in l or l[0] == '#': continue
    cc, *v = l.strip().split('|'); ok = G.get(cc, [])
    if cc in EU: S[cc] = ['112', '112', '112', '']; continue
    for i in (1, 2): v[i] = v[i] or v[i - 1]
    pick = lambda s: ('112' if '112' in s.split('/') and '112' in ok else next((x for x in s.split('/') if x in ok), ''))
    a = [pick(x) for x in v[:3]]; rest = [x for x in ok if x not in a] if not all(a) else []
    if any(a) or rest: S[cc] = a + ['/'.join(rest) if len(rest) <= 6 else '']
for cc, ok in G.items():
    if cc not in S and len(ok) <= 6: S[cc] = ['', '', '', '/'.join(ok)]
F = json.load(open(here + '/../../../public/outbound/countries.json'))['facts']
# better-known main numbers, checked by hand
S.update({'GB': ['999'] * 3 + [''], 'IE': ['999'] * 3 + [''], 'GG': ['999'] * 3 + [''], 'JE': ['999'] * 3 + [''], 'IM': ['999'] * 3 + [''], 'CO': ['123'] * 3 + [''], 'NG': ['112'] * 3 + [''], 'JO': ['911'] * 3 + [''], 'KZ': ['102', '103', '101', ''], 'KG': ['102', '103', '101', ''], 'AM': ['102', '103', '101', ''], 'UZ': ['102', '103', '101', ''], 'RS': ['192', '194', '193', ''], 'GH': ['191', '193', '192', ''], 'BO': ['110', '118', '119', ''], 'PE': ['105', '106', '116', ''], 'TT': ['999', '811', '990', ''], 'SV': ['911', '132', '913', ''], 'SN': ['17', '1515', '18', '']})
S.update({c: ['17', '15', '18', ''] for c in 'GP PF PM NC GF BL MF'.split()})
S = {k: v for k, v in S.items() if k in F}
open(pub + '/tripdata.js', 'w').write('/* Built by data/build-trip-data.py. Country facts: mledoze/countries (ODbL 1.0). Emergency numbers: Wikipedia, confirmed against Google libphonenumber (Apache 2.0).\n   F: capital, currency, languages, driving side, calling code, region. S: police, ambulance, fire, others on record. E: passports with an embassy list in /emb/. */\nwindow.LB_TRIP = ' + json.dumps({'F': F, 'S': S, 'E': sorted(E)}, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(len(E), 'passports', sum(len(x) for H in E.values() for x in H.values()), 'places;', len(S), 'countries with numbers,', sum(bool(v[1]) for v in S.values()), 'with a confirmed ambulance number; none for', sorted(set(F) - set(S)))
