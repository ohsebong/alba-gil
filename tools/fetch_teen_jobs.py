"""다산동·구리시 '청소년 가능' 알바 공고 모으기 → data/teen_jobs.js

알바몬 검색(나이 조건 age=15/16/17)으로 받은 공고 중에서
청소년이 실제로 할 수 있는 것만 한 번 더 걸러 저장한다.
 - 나이: 공고의 나이 범위에 15~17세가 들어가는 것 (연령무관 포함)
 - 시간: 22:00~06:00에 걸치는 근무 제외 (시간협의는 남김)
 - 업종: 청소년 고용 금지·위험 업종, 운전·배달·사무직 제외
 - 급여: 월급·연봉(전일제) 제외
하루 한 번 작업 스케줄러가 update_teen_jobs.cmd로 실행한다.
"""
import json, random, re, sys, time, urllib.parse, urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'teen_jobs.js'
KEYWORDS = ['다산동', '구리시']
AGES = [15, 16, 17]
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

BANNED = ['PC방', '피시방', '노래', '호프', '주점', '술집', '포차', '라운지', '모텔', '숙박', '호텔', '만화방', '멀티방',
          'DVD', '비디오방', '룸카페', '키스', '마사지', '유흥', '단란', '게임장', '오락실', '성인', '바텐더', '와인바', '칵테일',
          '사우나', '찜질방', '스파', '클럽', '헌팅', '이자카야', '요리주점', '감성주점', '맥주', '(bar)', 'BAR', 'Bar', '펍', 'PUB']
TITLE_BAD = ['배달', '택배', '야간', '대리운전', '물류', '상하차', '19세', '20세', '성인', '미성년', '학생불가', '학생 불가',
             '고등학생불가', '고등학생 불가', '군필', '운전면허', '마감조', '새벽']
NOT_TEEN = ['택배', '배송기사', '화물', '운송', '이사', '납품', '상하차', '배달', '라이더', '대리운전', '운전', '기사',
            '인사·총무', '경리', '사무직', '영업', '텔레마케팅', '상담원', '간호', '의료', '요양', '보육',
            '건설', '공사', '경비', '보안', '시설', '물류', '지게차', '생산직', '용접', '정비', '세차', '부동산', '보험',
            '강사', '교사', '튜터', '디자인', '개발', '모델', '방송', '야간', '병동', '외래', '간병', '치과', '피부관리']
CATS = [  # app의 직종 id ← 알바몬 업직종 이름
    ('cafe', ['바리스타', '커피', '카페']),
    ('bakery', ['베이커리', '제과', '도넛', '떡', '디저트']),
    ('fastfood', ['패스트푸드', '햄버거', '버거']),
    ('icecream', ['아이스크림', '빙수', '주스', '버블티', '스무디']),
    ('conv', ['편의점']),
    ('cinema', ['영화']),
    ('mart', ['마트', '유통점', '백화점', '시식', '진열', '판촉']),
    ('event', ['행사', '전시', '이벤트', '공연']),
    ('package', ['포장', '단순', '제조', '조립']),
    ('restaurant', ['서빙', '음식점', '레스토랑', '뷔페', '식당', '주방보조']),
]


def fetch(keyword, age, page):
    q = urllib.parse.urlencode({'keyword': keyword, 'age': age, 'page': page, 'size': 100})
    req = urllib.request.Request('https://www.albamon.com/total-search?' + q, headers={'User-Agent': UA, 'Accept-Language': 'ko'})
    html = urllib.request.urlopen(req, timeout=30).read().decode('utf-8')
    data = json.loads(re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S).group(1))
    base = data['props']['pageProps']['dehydratedState']['queries'][0]['state']['data']['base']
    return base['pagination']['totalCount'], base['normal']['collection']


def age_range(s):
    if not s or '무관' in s:
        return 0, 99
    nums = [int(n) for n in re.findall(r'\d+', s)]
    if not nums:
        return 0, 99
    if '이상' in s:
        return nums[0], 99
    if '이하' in s:
        return 0, nums[0]
    return nums[0], nums[-1] if len(nums) > 1 else 99


def night_overlap(s):
    """22:00~06:00과 겹치면 True. 시간협의 등 알 수 없으면 False"""
    m = re.match(r'\s*(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})', s or '')
    if not m:
        return False
    a = int(m[1]) * 60 + int(m[2]); b = int(m[3]) * 60 + int(m[4])
    if b <= a:  # 다음 날로 넘어감
        b += 1440
    for lo, hi in [(-120, 360), (1320, 1800), (2760, 3240)]:  # 전날 22~06, 22~06, 다음날 22~06
        if a < hi and b > lo:
            return True
    return False


def category(parts, title):
    text = ' '.join(parts)
    for cid, kws in CATS:
        if any(k in text for k in kws):
            return cid
    for cid, kws in CATS:
        if any(k in title for k in kws):
            return cid
    return 'etc'


def main():
    raw = {}
    for kw in KEYWORDS:
        for age in AGES:
            page, got = 1, 0
            while page <= 15:
                total, items = fetch(kw, age, page)
                for it in items:
                    it['_ages'] = raw.get(it['recruitNo'], {}).get('_ages', set()) | {age}
                    raw[it['recruitNo']] = it
                got += len(items)
                print(f'{kw} 만{age}세 {page}쪽: {len(items)}건 (전체 {total})', flush=True)
                if not items or got >= total:
                    break
                page += 1
                time.sleep(random.uniform(2.0, 4.5))
            time.sleep(random.uniform(2.0, 4.5))

    jobs, drop = [], {'나이': 0, '밤': 0, '업종': 0, '급여': 0, '위치': 0}
    for it in raw.values():
        title, comp = it.get('recruitTitle', ''), it.get('companyName', '')
        parts = it.get('parts') or []
        lo, hi = age_range(it.get('age'))
        if hi < 15 or lo > 17:
            drop['나이'] += 1; continue
        title_times = re.findall(r'\d{1,2}:\d{2}\s*[-~]\s*\d{1,2}:\d{2}', title)
        if night_overlap(it.get('workingTime')) or any(night_overlap(x.replace('-', '~')) for x in title_times):
            drop['밤'] += 1; continue
        text = ' '.join([title, comp] + parts)
        if any(b in text for b in BANNED) or any(b in ' '.join(parts) for b in NOT_TEEN) or any(b in title for b in TITLE_BAD):
            drop['업종'] += 1; continue
        pay_type = (it.get('payType') or {}).get('description', '')
        if pay_type in ('월급', '연봉'):
            drop['급여'] += 1; continue
        if not it.get('latitude') or not it.get('longitude'):
            drop['위치'] += 1; continue
        addr = re.sub(r'\s*\(.*$', '', it.get('workplaceAddress') or '').strip()
        jobs.append({
            'id': it['recruitNo'], 't': title.strip(), 'c': comp.strip().rstrip('.'),
            'pt': pay_type, 'pay': it.get('pay', ''), 'time': it.get('workingTime', ''),
            'week': it.get('workingWeek', ''), 'period': it.get('workingPeriod', ''),
            'parts': parts[:3], 'cat': category(parts, title), 'age': it.get('age', ''),
            'amin': lo, 'amax': hi, 'ages': sorted(it['_ages']),
            'teen': bool(re.search(r'(?<!소아)청소년|고등학생|고딩|학생\s*가능|학생\s*환영|10대', title)),
            'area': it.get('workplaceArea', ''), 'addr': addr,
            'lat': round(it['latitude'], 6), 'lng': round(it['longitude'], 6),
            'close': it.get('closingDateWithDDay', ''), 'posted': it.get('postedDate', ''),
        })
    seen, uniq = set(), []
    for j in sorted(jobs, key=lambda j: -j['id']):  # 같은 가게·같은 제목 반복 공고는 최신 하나만
        k = (j['c'], j['t'])
        if k not in seen:
            seen.add(k); uniq.append(j)
    jobs = sorted(uniq, key=lambda j: (not j['teen'], -j['id']))
    out = {'updated': datetime.now().strftime('%Y-%m-%d %H:%M'), 'areas': KEYWORDS,
           'fetched': len(raw), 'dropped': drop, 'jobs': jobs}
    OUT.write_text('// 다산동·구리시 청소년 가능 공고 (tools/fetch_teen_jobs.py가 매일 만듦)\nwindow.TEEN_JOBS = '
                   + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    print(f"저장: {len(jobs)}건 / 받은 공고 {len(raw)}건, 제외 {drop}")


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
