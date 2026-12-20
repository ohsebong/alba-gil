"""수도권 시·구 × 직종별 알바몬 공고 수를 세어 data/counts.json에 저장 (GitHub Actions에서 하루 한 번).
알바몬 검색 결과 페이지 제목의 'N건'만 읽음. 요청 사이 1초 이상 쉼."""
import json, re, time, random, urllib.parse, urllib.request, datetime, sys, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def load_js(name):
    s = open(os.path.join(ROOT, 'data', name), encoding='utf-8').read()
    return s
dongs = load_js('dongs.js'); dongs = json.loads(dongs[dongs.index('=') + 1:dongs.rindex(';')])
jobs = [(m.group(1), m.group(2)) for m in re.finditer(r"id: '(\w+)'.*?kw: '([^']*)'", load_js('jobs.js'), re.S) if m.group(2)]

def sgg_term(sido, sgg):  # 수원시영통구 → 영통구, 나머지는 그대로
    m = re.match(r'^.+시(.+구)$', sgg)
    return m.group(1) if m else sgg

UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
def count(q):
    url = 'https://www.albamon.com/total-search?keyword=' + urllib.parse.quote(q)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'ko-KR,ko;q=0.9'})
            html = urllib.request.urlopen(req, timeout=20).read().decode('utf-8', 'ignore')
            m = re.search(r'<title>[^<]*?([\d,]+)건', html)
            if m:
                return int(m.group(1).replace(',', ''))
        except Exception as e:
            print('retry', q, e, file=sys.stderr)
        time.sleep(5 + attempt * 5)
    return None

sggs = sorted({(d[0], d[1]) for d in dongs})
out, fails = {}, 0
for sido, sgg in sggs:
    term = sgg_term(sido, sgg)
    row = {}
    for jid, kw in jobs:
        n = count(f'{term} {kw}')
        if n is None:
            fails += 1
        else:
            row[jid] = n
        time.sleep(1 + random.random())
    out[sido + '|' + sgg] = row
    print(sido, sgg, row, flush=True)
    if fails > 40:
        sys.exit('알바몬 응답 실패가 많아 중단 (기존 counts.json 유지)')

kst = datetime.datetime.utcnow() + datetime.timedelta(hours=9)
json.dump({'updated': kst.strftime('%Y-%m-%d %H:%M'), 'source': '알바몬 검색 결과 수', 'counts': out},
          open(os.path.join(ROOT, 'data', 'counts.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('done', len(out), 'fails', fails)
