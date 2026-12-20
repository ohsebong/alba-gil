"""OSM Overpass 결과에서 수도권 전철역(이름·노선·좌표)을 뽑아 data/stations.js로 저장. 같은 이름은 하나로 합침."""
import json, sys, math, re
src, out = sys.argv[1], sys.argv[2]
els = json.load(open(src, encoding='utf-8'))['elements']
st = {}
for e in els:
    t = e.get('tags', {})
    name = t.get('name:ko') or t.get('name') or ''
    if not name or t.get('railway') in ('halt',) and t.get('station') == 'light_rail' and False:
        continue
    net = (t.get('network') or '') + ' ' + (t.get('operator') or '')
    if t.get('usage') == 'tourism' or 'museum' in str(t.get('railway:historic', '')):
        continue
    if t.get('disused') == 'yes' or t.get('railway') == 'proposed' or t.get('construction'):
        continue
    if not any(k in net for k in ('수도권', '서울', '코레일', '한국철도', '인천', '신분당', '경기', '용인', '의정부', '김포', '우이', '공항', 'Seoul', 'Korail')) and t.get('station') != 'subway':
        continue
    name = name.removesuffix('역').strip()
    if not re.search('[가-힣]', name):
        continue
    line = t.get('line') or ''
    if line in ('yes', 'no'):
        line = ''
    key = name
    lat, lon = e['lat'], e['lon']
    if key in st:
        # 이름이 같지만 멀리 떨어진 다른 역이면 따로
        p = st[key]
        if math.hypot(p['lat'] - lat, p['lon'] - lon) > 0.03:
            key = name + '#' + str(e['id'])
        else:
            if line and line not in p['lines']:
                p['lines'].append(line)
            continue
    st[key] = {'name': name, 'lat': lat, 'lon': lon, 'lines': [line] if line else []}
rows = [[v['name'], round(v['lat'], 5), round(v['lon'], 5), ','.join(v['lines'])[:40]] for v in st.values()]
rows.sort()
with open(out, 'w', encoding='utf-8') as fp:
    fp.write('// 수도권 전철역 [이름, 위도, 경도, 노선] (OpenStreetMap, ODbL)\n')
    fp.write('window.STATIONS=' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(len(rows))
