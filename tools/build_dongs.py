"""행정동 경계(geojson, vuski/admdongkor)에서 서울·인천·경기 동 중심 좌표를 뽑아 data/dongs.js로 저장."""
import json, sys
src, out = sys.argv[1], sys.argv[2]
g = json.load(open(src, encoding='utf-8'))
KEEP = {'11', '28', '41'}

def ring_centroid(r):
    a = cx = cy = 0.0
    for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
        c = x1 * y2 - x2 * y1
        a += c; cx += (x1 + x2) * c; cy += (y1 + y2) * c
    if abs(a) < 1e-12:
        return abs(a), sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r)
    return abs(a / 2), cx / (3 * a), cy / (3 * a)

rows = []
for f in g['features']:
    p = f['properties']
    if p['sido'] not in KEEP:
        continue
    geom = f['geometry']
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    best = max((ring_centroid(poly[0]) for poly in polys), key=lambda t: t[0])
    sgg = p['sggnm']
    dong = p['adm_nm'].split(' ')[-1]
    rows.append([p['sidonm'].replace('특별시', '').replace('광역시', '').replace('도', '') if p['sido'] != '41' else '경기', sgg, dong, round(best[2], 5), round(best[1], 5)])
rows.sort(key=lambda r: (r[0], r[1], r[2]))
with open(out, 'w', encoding='utf-8') as fp:
    fp.write('// 서울·인천·경기 행정동 중심 좌표 [시도, 시군구, 동, 위도, 경도] (2026-10-01 기준)\n')
    fp.write('window.DONGS=' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(len(rows))
