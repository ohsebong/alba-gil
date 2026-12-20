// 직종 정보 · 근로 기준 (2026-12-20 정리)
// teen: true = 만 18세 미만도 할 수 있는 일, false = 성인(대학생)부터
// count: false = 알바몬 공고 수로 막지 않음 (과외는 숨고 등에서 찾음)
// times: 일이 많은 시간대 (morning 오전 / day 낮 / evening 저녁 / night 밤 / weekend 주말)
window.JOBS = [
  { id: 'cafe', name: '카페', icon: '☕', teen: true, times: ['morning', 'day', 'weekend'], kw: '카페',
    good: '깨끗한 실내, 또래 알바생이 많아요. 음료 만드는 법을 배워요.', care: '바쁜 시간엔 서서 계속 일해요. 오픈·마감 시간 확인하기.' },
  { id: 'bakery', name: '베이커리·디저트', icon: '🥐', teen: true, times: ['morning', 'day', 'weekend'], kw: '베이커리',
    good: '포장·계산 위주라 처음 하기 좋아요.', care: '오븐 근처 화상 조심. 아침 일찍 시작하는 곳이 많아요.' },
  { id: 'fastfood', name: '패스트푸드', icon: '🍔', teen: true, times: ['day', 'evening', 'weekend'], kw: '패스트푸드',
    good: '교육 과정이 잘 짜여 있고 청소년 채용이 많아요. 시간 고르기 쉬워요.', care: '튀김기 화상 조심. 22시 넘는 마감조는 청소년 불가.' },
  { id: 'icecream', name: '아이스크림·음료 전문점', icon: '🍦', teen: true, times: ['day', 'evening', 'weekend'], kw: '아이스크림',
    good: '일이 단순하고 매장이 깔끔해요.', care: '겨울엔 공고가 적은 편이에요.' },
  { id: 'conv', name: '편의점 (낮 시간)', icon: '🏪', teen: true, times: ['morning', 'day', 'weekend'], kw: '편의점',
    good: '집 근처에서 찾기 쉬워요. 혼자 일하는 시간이 많아요.', care: '청소년은 22시~06시 근무 금지. 술·담배 판매 때 신분증 확인 필수.' },
  { id: 'restaurant', name: '음식점 서빙', icon: '🍽️', teen: true, times: ['day', 'evening', 'weekend'], kw: '서빙',
    good: '점심·저녁 피크만 짧게 하는 자리도 있어요.', care: '술 위주 주점·호프는 청소년 고용 금지.' },
  { id: 'cinema', name: '영화관', icon: '🎬', teen: true, times: ['day', 'evening', 'weekend'], kw: '영화관',
    good: '매표·매점 일이라 분위기가 밝아요. 방학 단기 채용이 있어요.', care: '심야 상영 마감은 청소년 불가.' },
  { id: 'mart', name: '마트 진열·시식', icon: '🛒', teen: true, times: ['day', 'weekend'], kw: '마트',
    good: '주말·단기 자리가 많아요.', care: '오래 서 있어요. 무거운 짐 옮기기는 무리하지 않기.' },
  { id: 'event', name: '행사·전시 스태프', icon: '🎪', teen: true, times: ['day', 'weekend'], kw: '행사',
    good: '하루~며칠짜리 단기. 방학에 경험 쌓기 좋아요.', care: '만 18세 이상만 뽑는 행사도 많아요. 지급일 꼭 확인.' },
  { id: 'package', name: '포장·단순 작업 (단기)', icon: '📦', teen: true, times: ['day'], kw: '포장',
    good: '말을 많이 안 해도 돼요.', care: '물류센터 대부분은 만 18세 이상. 업체 정보가 불분명하면 피하기.' },
  { id: 'academy', name: '학원 보조·채점', icon: '📚', teen: false, times: ['day', 'evening'], kw: '조교',
    good: '공부한 걸 살릴 수 있고 일이 깔끔해요.', care: '대부분 대학생 이상을 뽑아요.' },
  { id: 'tutor', name: '과외', icon: '✏️', teen: false, count: false, times: ['evening', 'weekend'], kw: '과외',
    good: '시간당 보수가 높아요. 숨고·김과외 같은 연결 앱을 써요.', care: '첫 수업 전 수업료·환불 조건을 문자로 남기기.' },
  { id: 'logistics', name: '물류센터 (단기)', icon: '🚚', teen: false, times: ['day', 'night', 'weekend'], kw: '물류',
    good: '하루 단위로 바로 일할 수 있고 일당이 높아요.', care: '체력 소모가 커요. 만 18세 이상.' },
  { id: 'conv_night', name: '편의점 (야간)', icon: '🌙', teen: false, times: ['night'], kw: '편의점 야간',
    good: '야간수당(5인 이상 사업장)으로 시급이 높을 수 있어요.', care: '생활 리듬이 깨져요. 만 18세 이상.' },
  { id: 'freelance', name: '재능 판매 (디자인·번역 등)', icon: '💻', teen: false, times: ['day', 'evening', 'night', 'weekend'], kw: '',
    good: '크몽·숨고에서 시간·장소 상관없이 일해요.', care: '처음엔 후기가 없어 일감 받기가 어려워요.' },
  { id: 'campus', name: '교내 근로장학생', icon: '🏫', teen: false, times: ['day'], kw: '',
    good: '학교 안에서 일하고 수업 시간에 맞춰 줘요.', care: '학기마다 한국장학재단·학교 공지로 신청해요.' }
];

// 청소년 고용이 금지되거나 제한되는 곳 (청소년보호법) — 공고 이름·메모에 이 말이 있으면 경고
window.TEEN_BANNED = ['PC방', '피시방', '노래방', '노래연습장', '코인노래', '호프', '주점', '술집', '포차', '바(bar)', '라운지', '모텔', '숙박', '만화방', '멀티방', 'DVD방', '비디오방', '룸카페', '키스방', '마사지', '유흥', '단란', '게임장', '오락실', '성인'];
window.TEEN_RISKY = ['배달', '오토바이', '라이더', '고소', '공사', '건설'];

// 최저임금 (시간급)
window.MIN_WAGE = [
  { from: '2026-01-01', wage: 10320 },
  { from: '2027-01-01', wage: 10700 }
];
