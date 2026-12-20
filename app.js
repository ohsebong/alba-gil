/* 알바 길잡이 — 동 선택·반경 넓히기·교통 어림·알바 추천·후보 비교 (데이터는 이 기기 브라우저에만 저장) */
(() => {
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = n => Math.round(n).toLocaleString('ko-KR') + '원';

const RADII = [0.5, 1, 2, 3, 5, 7, 10, 15, 20];
const DAYS = ['월', '화', '수', '목', '금', '토', '일'];
const MODE_NAME = { walk: '도보', bus: '버스', subway: '지하철' };
const MODE_ICON = { walk: '🚶', bus: '🚌', subway: '🚇' };
const KEY = 'alba-gilJabi-v1';

/* ---------- 데이터 ---------- */
const DONGS = window.DONGS.map(([sido, sgg, dong, lat, lng]) => ({ sido, sgg, dong, lat, lng, id: sido + '|' + sgg + '|' + dong }));
const STATIONS = window.STATIONS.map(([name, lat, lng, line]) => ({ name, lat, lng, line }));
const JOBS = window.JOBS;
const JOB = Object.fromEntries(JOBS.map(j => [j.id, j]));

// 매일 새벽 GitHub Actions가 세는 시·구 × 직종별 알바몬 공고 수 (data/counts.json)
let COUNTS = null;
fetch('data/counts.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null)
  .then(j => { if (j && j.counts) { COUNTS = j; if (S.home) renderReco(); } }).catch(() => {});
const sggTerm = sgg => { const m = sgg.match(/^.+시(.+구)$/); return m ? m[1] : sgg; };
function areaSggs() {
  const m = new Map();
  if (S.home) m.set(S.home.sido + '|' + S.home.sgg, S.home);
  for (const d of dongsInRadius()) if (!m.has(d.sido + '|' + d.sgg)) m.set(d.sido + '|' + d.sgg, d);
  return [...m.entries()].map(([key, d]) => ({ key, sgg: d.sgg, term: sggTerm(d.sgg) }));
}
const sggCount = (key, jid) => COUNTS?.counts?.[key]?.[jid];
function areaCount(jid) {
  if (!COUNTS) return null;
  let n = 0, known = false;
  for (const a of areaSggs()) { const v = sggCount(a.key, jid); if (v != null) { n += v; known = true; } }
  return known ? n : null;
}

const sggLabel = s => s.replace(/^(.+시)(.+구)$/, '$1 $2');
// 검색용 동 이름: 역삼1동 → 역삼동, 종로1·2·3·4가동 → 종로동
const searchDong = d => d.replace(/제?[\d·.,]+(가)?동$/, '동');
const placeLabel = d => `${d.sido} ${sggLabel(d.sgg)} ${d.dong}`;

/* ---------- 상태 ---------- */
const DEF = { stage: 'teen', home: null, radiusIdx: 3, modes: ['walk', 'bus', 'subway'], maxMin: 40,
  days: [0, 1, 2, 3, 4], tStart: '10:00', tEnd: '18:00', jobs: [], picked: null, placeK: 'station', cands: [] };
let S;
try { S = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { S = { ...DEF }; }
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

/* ---------- 거리·교통 어림 ---------- */
function km(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const walkMin = d => d * 1.3 / 4.5 * 60; // 길이 직선보다 30% 길다고 보고 시속 4.5km
const nearCache = new Map();
function nearestStation(p) {
  const k = p.lat.toFixed(4) + ',' + p.lng.toFixed(4);
  if (nearCache.has(k)) return nearCache.get(k);
  let best = null, bd = 1e9;
  for (const s of STATIONS) { const d = km(p, s); if (d < bd) { bd = d; best = s; } }
  const r = { st: best, d: bd };
  nearCache.set(k, r);
  return r;
}
// 직선거리 기반 어림 (실제 노선·배차는 길찾기로 확인)
function commute(from, to, modes = S.modes) {
  const d = km(from, to);
  const r = { d, opts: {} };
  if (d <= 2.5) r.opts.walk = walkMin(d);
  if (d >= 0.8 && d <= 30) r.opts.bus = d * 1.35 / 17 * 60 + 9; // 시속 17km + 정류장까지·기다림 9분
  const a = nearestStation(from), b = nearestStation(to);
  if (a.d <= 1.5 && b.d <= 1.5 && a.st !== b.st && d >= 1.2) {
    const rail = km(a.st, b.st);
    r.opts.subway = walkMin(a.d) + walkMin(b.d) + 5 + rail * 1.25 / 32 * 60 + (rail > 8 ? 6 : 0);
    r.from = a.st; r.to = b.st;
  }
  if (d < 0.8) r.opts.walk = walkMin(d);
  for (const m in r.opts) r.opts[m] = Math.max(3, Math.round(r.opts[m]));
  let best = null;
  for (const m of ['walk', 'subway', 'bus']) {
    if (!modes.includes(m) || r.opts[m] == null) continue;
    if (!best || r.opts[m] < best.min - (m === 'bus' ? 3 : 0)) best = { mode: m, min: r.opts[m] };
  }
  r.best = best;
  return r;
}

/* ---------- 링크 ---------- */
const enc = encodeURIComponent;
const LINKS = {
  albamon: q => `https://www.albamon.com/total-search?keyword=${enc(q)}`,
  alba: q => `https://www.alba.co.kr/search/Search?wsSrchWord=${enc(q)}`,
  daangn: q => `https://jobs.daangn.com/s?query=${enc(q)}`,
  kakaoRoute: (a, b) => `https://map.kakao.com/link/by/traffic/${enc(a.name)},${a.lat},${a.lng}/${enc(b.name)},${b.lat},${b.lng}`,
};
const homePoint = () => S.home && { name: S.home.dong, lat: S.home.lat, lng: S.home.lng };

/* ---------- 최저임금 ---------- */
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function minWageAt() {
  const ymd = today();
  let w = window.MIN_WAGE[0];
  for (const m of window.MIN_WAGE) if (ymd >= m.from) w = m;
  return w;
}
const nextWage = () => window.MIN_WAGE.find(m => m.from > today());

/* ---------- 시간 ---------- */
const toH = t => { const [h, m] = t.split(':').map(Number); return h + m / 60; };
const TIMES = Array.from({ length: 49 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
function fillTimes(sel, val) { sel.innerHTML = TIMES.map(t => `<option ${t === val ? 'selected' : ''}>${t}</option>`).join(''); }
// 사용자 시간대 → 태그
function timeTags() {
  const s = toH(S.tStart), e = toH(S.tEnd) <= s ? toH(S.tEnd) + 24 : toH(S.tEnd);
  const ov = (a, b) => Math.max(0, Math.min(e, b) - Math.max(s, a));
  const tags = new Set();
  if (ov(6, 11) >= 2) tags.add('morning');
  if (ov(11, 17) >= 2) tags.add('day');
  if (ov(17, 22) >= 2) tags.add('evening');
  if (ov(22, 30) >= 2) tags.add('night');
  if (S.days.some(d => d >= 5)) tags.add('weekend');
  return tags;
}

/* ---------- 공통 UI ---------- */
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }
function chipToggle(container, attr, arr, onChange) {
  container.addEventListener('click', e => {
    const b = e.target.closest('button[data-' + attr + ']'); if (!b || b.classList.contains('off-teen')) return;
    let v = b.dataset[attr]; if (/^\d+$/.test(v)) v = Number(v);
    const i = arr().indexOf(v); i >= 0 ? arr().splice(i, 1) : arr().push(v);
    b.classList.toggle('on', i < 0); onChange();
  });
}
function autocomplete(input, list, search, onPick) {
  let items = [], act = -1;
  const render = () => {
    list.innerHTML = items.map((it, i) => `<li data-i="${i}" class="${i === act ? 'act' : ''}">${esc(it.label)}<small>${esc(it.sub || '')}</small></li>`).join('');
    list.classList.toggle('show', items.length > 0);
  };
  input.addEventListener('input', () => { items = search(input.value.trim()); act = -1; render(); });
  input.addEventListener('keydown', e => {
    if (!items.length) return;
    if (e.key === 'ArrowDown') { act = Math.min(items.length - 1, act + 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { act = Math.max(0, act - 1); render(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(items[Math.max(0, act)]); }
    else if (e.key === 'Escape') { items = []; render(); }
  });
  list.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); pick(items[+li.dataset.i]); } });
  input.addEventListener('blur', () => setTimeout(() => { items = []; render(); }, 150));
  function pick(it) { if (!it) return; items = []; render(); input.value = ''; onPick(it); }
}
const norm = s => s.replace(/\s/g, '').toLowerCase();
function searchDongs(q, limit = 30) {
  if (!q) return [];
  const n = norm(q).replace(/역$/, '');
  const head = [], rest = [];
  for (const d of DONGS) {
    const full = norm(d.sido + d.sgg + d.dong);
    if (!full.includes(n) && !norm(searchDong(d.dong)).includes(n)) continue;
    (d.dong.startsWith(n) ? head : rest).push(d);
  }
  return [...head, ...rest].slice(0, limit).map(d => ({ label: d.dong, sub: d.sido + ' ' + sggLabel(d.sgg), d }));
}
function searchStations(q, limit = 10) {
  if (!q) return [];
  const n = norm(q).replace(/역$/, '');
  return STATIONS.filter(s => norm(s.name).includes(n)).sort((a, b) => (b.name.startsWith(n)) - (a.name.startsWith(n)))
    .slice(0, limit).map(s => {
      const nd = nearestDong(s);
      return { label: s.name + '역', sub: (nd ? nd.sido + ' ' + sggLabel(nd.sgg) : '') + (s.line ? ' · ' + s.line : ''), s };
    });
}
function nearestDong(p) { let b = null, bd = 1e9; for (const d of DONGS) { const x = km(p, d); if (x < bd) { bd = x; b = d; } } return b; }

/* ---------- 상단·탭 ---------- */
function renderStage() {
  $('#stageBtn').textContent = S.stage === 'teen' ? '🎒 고등학생 (만 18세 미만)' : '🎓 대학생·성인';
}
$('#stageBtn').addEventListener('click', () => {
  S.stage = S.stage === 'teen' ? 'adult' : 'teen';
  if (S.stage === 'teen') S.jobs = S.jobs.filter(j => JOB[j]?.teen);
  save(); renderStage(); renderJobChips(); renderReco(); renderCands(); renderGuide();
  toast(S.stage === 'teen' ? '청소년 근로 기준으로 바꿨어요' : '성인 기준으로 바꿨어요');
});
function showTab(name) {
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  $$('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + name));
  if (name === 'setup' && map) setTimeout(() => map.invalidateSize(), 50);
  if (name === 'reco') renderReco();
  if (name === 'cand') renderCands();
  window.scrollTo({ top: 0 });
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showTab(b.dataset.tab); });
$('#goReco').addEventListener('click', () => showTab('reco'));

/* ---------- ① 내 조건 ---------- */
autocomplete($('#dongInput'), $('#dongList'), q => searchDongs(q), it => {
  const d = it.d; S.home = { sido: d.sido, sgg: d.sgg, dong: d.dong, lat: d.lat, lng: d.lng }; save();
  renderHome(); renderArea(true);
});
function renderHome() {
  $('#homeBox').innerHTML = S.home
    ? `<span class="home-pill">📍 ${esc(S.home.dong)} <small>${esc(S.home.sido + ' ' + sggLabel(S.home.sgg))}</small></span>`
      + (() => { const n = nearestStation(S.home); return ` <small class="hint">가까운 역: ${esc(n.st.name)}역 (약 ${n.d.toFixed(1)}km)</small>`; })()
    : '<p class="hint">아직 출발지를 고르지 않았어요.</p>';
}
const radiusKm = () => RADII[S.radiusIdx];
function dongsInRadius() { return S.home ? DONGS.filter(d => km(S.home, d) <= radiusKm()) : []; }
function stationsInRadius() { return S.home ? STATIONS.filter(s => km(S.home, s) <= radiusKm() + 0.3) : []; }

let map, layer;
function initMap() {
  if (!window.L) { $('#map').innerHTML = '<p class="hint" style="padding:16px">지도를 불러오지 못했어요 (인터넷 연결 확인). 검색·추천은 그대로 쓸 수 있어요.</p>'; return; }
  map = L.map('map', { zoomControl: true, attributionControl: true }).setView([37.5, 127.0], 10);
  // 웹 주소(https)에서는 OSM 지도(한국 18단계까지 자세함). 파일로 열면 OSM이 막아서 Esri 사용 — Esri는 한국이 13단계까지라 그 이상은 확대해서 보여 줌
  if (location.protocol === 'https:') L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  else L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, maxNativeZoom: 13, attribution: '지도 © Esri' }).addTo(map);
  layer = L.layerGroup().addTo(map);
  map.on('click', e => {
    const d = nearestDong({ lat: e.latlng.lat, lng: e.latlng.lng });
    if (d && km(d, { lat: e.latlng.lat, lng: e.latlng.lng }) < 3) {
      S.home = { sido: d.sido, sgg: d.sgg, dong: d.dong, lat: d.lat, lng: d.lng }; save(); renderHome(); renderArea(false);
      toast(d.dong + '을(를) 출발지로 정했어요');
    }
  });
}
function renderArea(fit) {
  $('#radiusLabel').textContent = radiusKm() < 1 ? radiusKm() * 1000 + 'm' : radiusKm() + 'km';
  $('#radius').value = S.radiusIdx;
  const ds = dongsInRadius();
  if (map && S.home) {
    layer.clearLayers();
    const c = L.circle([S.home.lat, S.home.lng], { radius: radiusKm() * 1000, color: '#ff6b4a', weight: 2, fillOpacity: .08 }).addTo(layer);
    ds.forEach(d => L.circleMarker([d.lat, d.lng], { radius: 4, color: '#1f2a44', weight: 1, fillOpacity: .7 }).bindTooltip(d.dong).addTo(layer));
    stationsInRadius().forEach(s => L.circleMarker([s.lat, s.lng], { radius: 5, color: '#14967f', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(s.name + '역').addTo(layer));
    L.marker([S.home.lat, S.home.lng]).bindTooltip('출발: ' + S.home.dong).addTo(layer);
    if (fit !== false) map.fitBounds(c.getBounds(), { padding: [10, 10] });
  }
  if (!S.home) { $('#areaSummary').innerHTML = ''; return; }
  const bySgg = {};
  ds.forEach(d => { const k = d.sido + ' ' + sggLabel(d.sgg); (bySgg[k] ||= new Set()).add(searchDong(d.dong)); });
  $('#areaSummary').innerHTML = `<b style="color:var(--ink)">동네 ${ds.length}곳 · 역 ${stationsInRadius().length}곳</b> 이 범위 안에 있어요. <small>(초록 동그라미 = 역)</small>`
    + Object.entries(bySgg).map(([k, set]) => `<div class="gu"><b>${esc(k)}</b> ${esc([...set].join(', '))}</div>`).join('');
}
$('#radius').addEventListener('input', e => { S.radiusIdx = +e.target.value; save(); renderArea(true); });

function renderModes() { $$('#modeChips button').forEach(b => b.classList.toggle('on', S.modes.includes(b.dataset.mode))); $('#maxMin').value = S.maxMin; }
chipToggle($('#modeChips'), 'mode', () => S.modes, () => { if (!S.modes.length) { S.modes.push('walk'); renderModes(); toast('하나는 골라야 해요'); } save(); });
$('#maxMin').addEventListener('change', e => { S.maxMin = +e.target.value; save(); });

function renderDays() {
  $('#dayChips').innerHTML = DAYS.map((d, i) => `<button data-day="${i}" class="${S.days.includes(i) ? 'on' : ''}">${d}</button>`).join('');
  fillTimes($('#tStart'), S.tStart); fillTimes($('#tEnd'), S.tEnd); timeHint();
}
function timeHint() {
  const s = toH(S.tStart), e = toH(S.tEnd);
  let msg = `일주일 최대 ${S.days.length}일 · 하루 ${Math.max(0, (e <= s ? e + 24 : e) - s)}시간 가능`;
  if (S.stage === 'teen' && (e > 22 || s < 6 || e <= s)) msg += ' · ⚠️ 청소년은 밤 10시~아침 6시에 일할 수 없어요';
  $('#timeHint').textContent = msg;
}
chipToggle($('#dayChips'), 'day', () => S.days, () => { S.days.sort(); save(); timeHint(); });
$('#tStart').addEventListener('change', e => { S.tStart = e.target.value; save(); timeHint(); });
$('#tEnd').addEventListener('change', e => { S.tEnd = e.target.value; save(); timeHint(); });

function renderJobChips() {
  $('#jobChips').innerHTML = JOBS.map(j => {
    const off = S.stage === 'teen' && !j.teen;
    return `<button data-job="${j.id}" class="${S.jobs.includes(j.id) ? 'on' : ''} ${off ? 'off-teen' : ''}" title="${off ? '만 18세 이상' : ''}">${j.icon} ${esc(j.name)}</button>`;
  }).join('');
  $('#candJob').innerHTML = JOBS.filter(j => j.kw !== '' || j.id === 'freelance').map(j => `<option value="${j.id}">${j.icon} ${esc(j.name)}${!j.teen ? ' (성인)' : ''}</option>`).join('') + '<option value="etc">기타</option>';
}
chipToggle($('#jobChips'), 'job', () => S.jobs, () => { save(); });

/* ---------- ② 추천 ---------- */
function rankJobs() {
  const tags = timeTags();
  return JOBS.filter(j => S.stage !== 'teen' || j.teen).map(j => {
    const hit = j.times.filter(t => tags.has(t)).length;
    let fit = hit / j.times.length;
    if (S.stage === 'teen' && j.times.length === 1 && j.times[0] === 'night') fit = 0;
    const like = S.jobs.includes(j.id);
    const cnt = j.kw && j.count !== false ? areaCount(j.id) : null, none = cnt === 0;
    return { j, fit, like, cnt, none, score: none ? -1 : fit + (like ? 1.2 : 0) };
  }).sort((a, b) => b.score - a.score);
}
function renderReco() {
  const has = !!S.home;
  $('#recoEmpty').style.display = has ? 'none' : 'block';
  $('#recoBody').style.display = has ? 'block' : 'none';
  $('#collegeCard').style.display = S.stage === 'teen' ? 'block' : 'none';
  if (!has) return;
  const ranked = rankJobs();
  const cur = ranked.find(r => r.j.id === S.picked);
  if (!cur || cur.none) S.picked = (ranked.find(r => r.j.kw && !r.none) || ranked[0])?.j.id;
  $('#jobReco').innerHTML = ranked.map(({ j, fit, like, cnt, none }) => {
    const cls = none ? 'lo' : fit >= 0.5 ? 'hi' : fit > 0 ? 'mid' : 'lo';
    const lbl = none ? '공고 없음' : fit >= 0.5 ? '시간 잘 맞아요' : fit > 0 ? '조금 맞아요' : '시간 안 맞음';
    return `<div class="job ${j.id === S.picked ? 'on' : ''} ${none ? 'none' : ''}" data-job="${j.id}">
      <div class="ic">${j.icon}</div>
      <div><b>${esc(j.name)}</b>${like ? ' <small style="color:var(--pt)">♥ 관심</small>' : ''}${cnt ? ` <small class="cnt">공고 ${cnt.toLocaleString()}건</small>` : ''}
      ${none ? '<p>지금 이 범위에는 올라온 공고가 없어요. 반경을 넓혀 보세요.</p>' : `<p>${esc(j.good)}</p><p class="care">⚠ ${esc(j.care)}</p>`}</div>
      <span class="fit ${cls}">${lbl}</span></div>`;
  }).join('');
  $('#countNote').textContent = COUNTS ? `공고 수: 반경 안 시·구의 알바몬 검색 결과 (${COUNTS.updated} 기준, 매일 새벽 갱신)` : '';
  $$('#placeSeg button').forEach(b => b.classList.toggle('on', b.dataset.k === S.placeK));
  renderPlaces();
}
$('#jobReco').addEventListener('click', e => {
  const c = e.target.closest('.job'); if (!c) return;
  if (c.classList.contains('none')) { toast('이 범위에는 지금 공고가 없어요'); return; }
  S.picked = c.dataset.job; save();
  $$('#jobReco .job').forEach(x => x.classList.toggle('on', x === c));
  renderPlaces();
  if (window.innerWidth < 720) $('#placeSeg').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#placeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.placeK = b.dataset.k; save(); renderReco(); });

let placeLimit = 12;
function renderPlaces(more) {
  if (!more) placeLimit = 12;
  const job = JOB[S.picked];
  $('#pickedJob').textContent = job ? `· ${job.icon} ${job.name}` : '';
  const home = homePoint();
  if (job && !job.kw) {
    const box = job.id === 'freelance'
      ? `<div class="link-grid"><a target="_blank" rel="noopener" href="https://kmong.com/">크몽<small>재능 판매 등록</small></a><a target="_blank" rel="noopener" href="https://soomgo.com/">숨고<small>고수로 가입</small></a></div>`
      : `<div class="link-grid"><a target="_blank" rel="noopener" href="https://www.kosaf.go.kr/">한국장학재단<small>국가근로장학금 신청</small></a></div><p class="hint" style="margin-top:8px">교내 근로는 학교 홈페이지 공지도 함께 보세요.</p>`;
    $('#placeList').innerHTML = `<p class="hint">이 일은 동네 상관없이 온라인으로 찾아요.</p>${box}`;
    return;
  }
  const raw = S.placeK === 'station'
    ? stationsInRadius().map(s => ({ name: s.name + '역', kwArea: s.name + '역', sub: (s.line || '') , lat: s.lat, lng: s.lng }))
    : dedupDongs(dongsInRadius()).map(d => ({ name: d.dong, kwArea: searchDong(d.dong), sub: sggLabel(d.sgg), lat: d.lat, lng: d.lng }));
  const rows = raw.map(p => ({ p, c: commute(home, p) })).filter(r => r.c.best);
  const ok = rows.filter(r => r.c.best.min <= S.maxMin).sort((a, b) => a.c.best.min - b.c.best.min);
  if (!ok.length) {
    $('#placeList').innerHTML = `<p class="hint">조건(편도 ${S.maxMin}분, ${S.modes.map(m => MODE_NAME[m]).join('·')}) 안에 들어오는 ${S.placeK === 'station' ? '역' : '동네'}가 없어요. ① 내 조건에서 반경이나 시간을 늘려 보세요.</p>`;
    return;
  }
  const kw = job ? job.kw : '';
  const wide = areaSggs().slice(0, 8).map(a => {
    const n = job ? sggCount(a.key, job.id) : null;
    if (n === 0) return '';
    return `<a class="ghost" target="_blank" rel="noopener" href="${LINKS.albamon((a.term + ' ' + kw).trim())}">${esc(a.term)}${n != null ? ` <b>${n.toLocaleString()}건</b>` : ''}</a>`;
  }).join('');
  const wideBox = wide ? `<div class="wide"><small>시·구 전체에서 넓게 찾기 (알바몬)</small><div class="btns">${wide}</div></div>` : '';
  $('#placeList').innerHTML = wideBox + ok.slice(0, placeLimit).map(({ p, c }) => {
    const q = (p.kwArea + ' ' + kw).trim();
    const opts = ['walk', 'subway', 'bus'].filter(m => c.opts[m] != null && S.modes.includes(m))
      .map(m => `<span class="${m === c.best.mode ? 'best' : ''}">${MODE_ICON[m]} ${MODE_NAME[m]} 약 ${c.opts[m]}분</span>`).join('');
    const via = c.best.mode === 'subway' && c.from ? `<small class="hint">${esc(c.from.name)}역 → ${esc(c.to.name)}역</small>` : '';
    return `<div class="place">
      <div class="place-head"><b>${esc(p.name)}</b><small>${esc(p.sub)} · ${c.d.toFixed(1)}km</small></div>
      <div class="commute">${opts}</div>${via}
      <div class="btns">
        <a class="ghost dark" target="_blank" rel="noopener" href="${LINKS.albamon(q)}">알바몬</a>
        <a class="ghost dark" target="_blank" rel="noopener" href="${LINKS.alba(q)}">알바천국</a>
        <a class="ghost" target="_blank" rel="noopener" href="${LINKS.daangn(q)}">당근알바</a>
        <button class="ghost" data-copy="${esc(q)}">급구용 복사</button>
        <a class="ghost" target="_blank" rel="noopener" href="${LINKS.kakaoRoute(home, p)}">🗺 길찾기</a>
      </div></div>`;
  }).join('') + (ok.length > placeLimit ? `<button class="ghost more" id="morePlaces">더 보기 (${ok.length - placeLimit}곳 더)</button>` : '');
}
function dedupDongs(ds) { // 역삼1동·역삼2동처럼 검색어가 같은 동은 하나로 (출발지와 가까운 쪽)
  const m = new Map();
  for (const d of ds) { const k = d.sgg + searchDong(d.dong); const o = m.get(k); if (!o || km(S.home, d) < km(S.home, o)) m.set(k, d); }
  return [...m.values()];
}
$('#placeList').addEventListener('click', async e => {
  if (e.target.id === 'morePlaces') { placeLimit += 12; renderPlaces(true); return; }
  const b = e.target.closest('[data-copy]'); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); toast(`'${b.dataset.copy}' 복사했어요. 급구 앱에서 붙여 넣으세요`); }
  catch { prompt('복사해서 쓰세요', b.dataset.copy); }
});

/* ---------- ③ 후보 비교 ---------- */
let candLoc = null, candDays = [0, 1, 2, 3, 4];
autocomplete($('#candLoc'), $('#candLocList'), q => [...searchStations(q, 8), ...searchDongs(q, 12)], it => {
  candLoc = it.s ? { name: it.s.name + '역', lat: it.s.lat, lng: it.s.lng } : { name: it.d.dong, lat: it.d.lat, lng: it.d.lng, sub: it.d.sido + ' ' + sggLabel(it.d.sgg) };
  $('#candLocPicked').textContent = '✓ ' + candLoc.name + (candLoc.sub ? ' (' + candLoc.sub + ')' : '');
});
function renderCandDays() { $('#candDays').innerHTML = DAYS.map((d, i) => `<button type="button" data-day="${i}" class="${candDays.includes(i) ? 'on' : ''}">${d}</button>`).join(''); }
chipToggle($('#candDays'), 'day', () => candDays, () => candDays.sort());
$('#candForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target);
  if (!candLoc && $('#candLoc').value.trim()) { // 목록에서 안 골랐으면 첫 결과 사용
    const q = $('#candLoc').value.trim(), it = [...searchStations(q, 1), ...searchDongs(q, 1)][0];
    if (it) candLoc = it.s ? { name: it.s.name + '역', lat: it.s.lat, lng: it.s.lng } : { name: it.d.dong, lat: it.d.lat, lng: it.d.lng };
  }
  if (!candLoc) { toast('일하는 곳(역 또는 동)을 검색해서 골라 주세요'); $('#candLoc').focus(); return; }
  if (!candDays.length) { toast('근무 요일을 골라 주세요'); return; }
  S.cands.push({ id: Date.now(), name: f.get('name').trim(), job: f.get('job'), loc: candLoc, wage: +f.get('wage') || 0,
    days: [...candDays], start: f.get('start'), end: f.get('end'), url: f.get('url').trim(), memo: f.get('memo').trim() });
  save(); e.target.reset(); $('#candLoc').value = ''; candLoc = null; $('#candLocPicked').textContent = ''; fillTimes($('#cStart'), '10:00'); fillTimes($('#cEnd'), '16:00');
  renderCands(); toast('비교 목록에 넣었어요');
  setTimeout(() => $('#candList').scrollIntoView({ behavior: 'smooth' }), 100);
});

function analyze(c) {
  const teen = S.stage === 'teen';
  const s = toH(c.start), e0 = toH(c.end), e = e0 <= s ? e0 + 24 : e0;
  const span = e - s;
  const brk = span >= 8 ? 1 : span >= 4 ? 0.5 : 0; // 법정 휴게시간 (보통 무급)
  const daily = span - brk, weekly = daily * c.days.length;
  const checks = []; let score = 100, legalBad = false;
  const add = (lv, t) => { checks.push({ lv, t }); if (lv === 'bad') legalBad = true; };

  // 교통
  let cm = null;
  if (S.home) {
    cm = commute(homePoint(), c.loc);
    if (!cm.best) { add('warn', `🚏 고른 이동수단(${S.modes.map(m => MODE_NAME[m]).join('·')})으로는 어림이 어려워요 (${cm.d.toFixed(1)}km) — 길찾기로 확인`); score -= 15; }
    else {
      const over = cm.best.min - S.maxMin;
      score -= Math.min(15, cm.best.min / S.maxMin * 12);
      if (over > 0) { score -= Math.min(25, 10 + over); add('warn', `${MODE_ICON[cm.best.mode]} ${MODE_NAME[cm.best.mode]} 약 ${cm.best.min}분 — 정한 시간(${S.maxMin}분)보다 멀어요`); }
      else add('ok', `${MODE_ICON[cm.best.mode]} ${MODE_NAME[cm.best.mode]} 약 ${cm.best.min}분${cm.best.mode === 'subway' && cm.from ? ` (${cm.from.name}역→${cm.to.name}역)` : ''} · ${cm.d.toFixed(1)}km`);
    }
  }
  // 시간표
  const offDays = c.days.filter(d => !S.days.includes(d));
  const us = toH(S.tStart), ue0 = toH(S.tEnd), ue = ue0 <= us ? ue0 + 24 : ue0;
  if (offDays.length) { score -= 8 * offDays.length; add('warn', `📅 내가 안 되는 요일이 있어요: ${offDays.map(d => DAYS[d]).join('·')}`); }
  if (s < us || e > ue) { score -= 12; add('warn', `⏰ 내 가능 시간(${S.tStart}~${S.tEnd})을 벗어나요`); }
  if (!offDays.length && s >= us && e <= ue) add('ok', `📅 ${c.days.map(d => DAYS[d]).join('')} ${c.start}~${c.end} — 내 시간에 맞아요`);
  add('ok', `⌛ 하루 ${daily}시간 일함${brk ? ` (휴게 ${brk * 60}분 빼고)` : ''} · 주 ${weekly}시간`);

  // 청소년 기준
  const text = (c.name + ' ' + c.memo);
  if (teen) {
    if (s < 6 || e > 22) add('bad', '🚫 청소년은 밤 10시~아침 6시 근무 금지 (본인 동의 + 노동부 인가가 있어야만 예외)');
    if (daily > 8) add('bad', `🚫 청소년은 하루 7시간까지 (합의해도 8시간까지) — 지금 ${daily}시간`);
    else if (daily > 7) add('warn', `⚠️ 청소년은 하루 7시간이 기본, 합의하면 1시간 더 — 지금 ${daily}시간`);
    if (weekly > 40) add('bad', `🚫 청소년은 주 35시간까지 (합의해도 40시간까지) — 지금 ${weekly}시간`);
    else if (weekly > 35) add('warn', `⚠️ 청소년은 주 35시간이 기본 — 지금 ${weekly}시간`);
    const ban = window.TEEN_BANNED.find(w => text.toLowerCase().includes(w.toLowerCase()));
    if (ban) add('bad', `🚫 '${ban}' — 청소년 고용이 금지·제한되는 업소일 수 있어요`);
    const risky = window.TEEN_RISKY.find(w => text.includes(w));
    if (risky) add('warn', `⚠️ '${risky}' — 청소년에게 위험하거나 제한될 수 있는 일이에요`);
    if (JOB[c.job] && !JOB[c.job].teen) add('bad', `🚫 ${JOB[c.job].name}은(는) 보통 만 18세 이상만 뽑아요`);
  }
  // 시급
  const mw = minWageAt(), nw = nextWage();
  let pay = null;
  if (c.wage) {
    if (c.wage < mw.wage) add('bad', `🚫 시급 ${won(c.wage)} — 최저임금(${won(mw.wage)}) 미달`);
    else if (nw && c.wage < nw.wage) add('warn', `⚠️ ${nw.from.slice(0, 4)}년 1월 1일부터 최저임금이 ${won(nw.wage)}이라, 그때부터는 미달이에요`);
    else add('ok', `💰 시급 ${won(c.wage)} (최저 ${won((nw || mw).wage)}보다 ${won(c.wage - (nw || mw).wage)} 많음)`);
    const ref = (nw || mw).wage;
    score += Math.max(-10, Math.min(10, (c.wage - ref) / ref * 60));
    const juhyu = weekly >= 15 ? c.wage * Math.min(weekly, 40) / 40 * 8 : 0;
    const week = c.wage * weekly + juhyu;
    pay = { week, month: week * 4.345, juhyu };
    if (weekly >= 15) add('ok', `➕ 주 15시간 이상이라 주휴수당 대상 (한 주 다 나가면 약 ${won(juhyu)} 더)`);
    else add('warn', `주 15시간 미만이라 주휴수당은 없어요 (${15 - weekly}시간 더 하면 대상)`);
  } else { add('warn', '시급을 적으면 최저임금·예상 수입을 계산해요'); score -= 5; }

  score = Math.round(Math.max(0, Math.min(100, score)));
  if (legalBad) score = Math.min(score, 30);
  return { checks, score, cm, pay, weekly };
}
function renderCands() {
  fillTimes($('#cStart'), $('#cStart').value || '10:00'); fillTimes($('#cEnd'), $('#cEnd').value || '16:00');
  if (!S.cands.length) { $('#candList').innerHTML = '<div class="empty">아직 넣은 공고가 없어요.<br>② 추천에서 공고를 찾아 마음에 드는 걸 여기에 넣어 보세요.</div>'; return; }
  if (!S.home) { $('#candList').innerHTML = '<div class="empty">① 내 조건에서 출발지를 고르면 교통까지 비교해요.</div>'; }
  const list = S.cands.map(c => ({ c, a: analyze(c) })).sort((x, y) => y.a.score - x.a.score);
  $('#candList').innerHTML = (S.home ? '' : $('#candList').innerHTML) + list.map(({ c, a }, i) => {
    const cls = a.score >= 70 ? 'hi' : a.score >= 45 ? 'mid' : 'lo';
    const j = JOB[c.job];
    return `<div class="cand">
      <div class="cand-head"><div class="score ${cls}">${a.score}</div>
        <div class="t">${i === 0 && list.length > 1 ? '<span class="rank">추천 1위</span>' : ''}<b>${esc(c.name)}</b>
        <small>${j ? j.icon + ' ' + esc(j.name) : '기타'} · 📍 ${esc(c.loc.name)}</small></div></div>
      <ul class="checks">${a.checks.map(x => `<li class="${x.lv}">${esc(x.t)}</li>`).join('')}</ul>
      ${a.pay ? `<div class="money"><span>한 주 약 <b>${won(a.pay.week)}</b></span><span>한 달(4.3주) 약 <b>${won(a.pay.month)}</b></span></div>` : ''}
      ${c.memo ? `<p class="hint">📝 ${esc(c.memo)}</p>` : ''}
      <div class="btns">
        ${S.home ? `<a class="ghost dark" target="_blank" rel="noopener" href="${LINKS.kakaoRoute(homePoint(), c.loc)}">🗺 카카오맵 길찾기</a>` : ''}
        ${/^https?:\/\//.test(c.url) ? `<a class="ghost" target="_blank" rel="noopener" href="${esc(c.url)}">공고 열기</a>` : ''}
        <button class="ghost" data-del="${c.id}">삭제</button>
      </div></div>`;
  }).join('') + '<p class="hint">점수 = 교통 + 내 시간과 맞는 정도 + 시급. 법 기준에 걸리면 30점 이하로 낮춰요. 세금·보험(3.3% 등)은 빼기 전 금액이에요.</p>';
}
$('#candList').addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  if (!confirm('이 공고를 목록에서 뺄까요?')) return;
  S.cands = S.cands.filter(c => String(c.id) !== b.dataset.del); save(); renderCands();
});

/* ---------- ④ 꼭 알기 ---------- */
function renderGuide() {
  const mw = minWageAt(), nw = nextWage();
  const wageTxt = nw ? `${mw.from.slice(0, 4)}년 <b>${won(mw.wage)}</b> → ${nw.from.slice(0, 4)}년 1월 1일부터 <b>${won(nw.wage)}</b>` : `${mw.from.slice(0, 4)}년 <b>${won(mw.wage)}</b>`;
  const teen = S.stage === 'teen';
  $('#guideBody').innerHTML = `
  <div class="card g-sec"><h3>💰 최저시급</h3><p>${wageTxt}<br><small class="hint">나이·학생 여부와 상관없이 똑같아요. 수습이라도 1년 미만 계약이거나 단순한 일이면 깎을 수 없어요.</small></p></div>
  ${teen ? `
  <div class="card g-sec"><h3>🎒 청소년(만 15~18세 미만) 알바 규칙</h3><ul>
    <li><b>서류 2가지</b>: 가족관계증명서 + 부모님(친권자) 동의서를 가게에 내요.</li>
    <li><b>근무시간</b>: 하루 7시간, 일주일 35시간까지 (서로 합의하면 하루 1시간·주 5시간까지 더).</li>
    <li><b>밤 10시 ~ 아침 6시, 휴일 근무 금지</b> (본인 동의 + 고용노동부 인가가 있을 때만 예외).</li>
    <li><b>일할 수 없는 곳</b>: 술집·호프, 노래방, PC방, 숙박업소, 만화방·멀티방 등 청소년 고용 금지·제한 업소.</li>
    <li>오토바이 배달처럼 위험한 일은 피하기.</li></ul></div>` : ''}
  <div class="card g-sec"><h3>📝 일 시작 전에 꼭</h3><ul>
    <li><b>근로계약서</b>를 쓰고 한 부 받아요 (시급, 일하는 시간, 쉬는 시간, 휴일, 일하는 곳, 하는 일). 안 써 주면 사장님이 벌금을 받는 일이에요.</li>
    <li><b>4시간 일하면 30분, 8시간이면 1시간</b> 쉬는 시간이 있어요 (보통 무급).</li>
    <li><b>주휴수당</b>: 일주일에 15시간 이상, 정한 날 다 나가면 하루치 임금을 더 받아요.</li>
    <li>월급날·지급 방법을 미리 문자로 남겨 두기. 통장·신분증 사본 말고 <b>비밀번호·카드</b>는 절대 주지 않기.</li>
    <li>"교육 기간이라 무급", "유니폼값 월급에서 뺌"은 대부분 안 되는 일이에요.</li></ul></div>
  <div class="card g-sec"><h3>🚩 이런 공고는 피하기</h3><ul>
    <li>하는 일에 비해 시급이 너무 높거나 "쉬운 일, 고수익"만 강조</li>
    <li>가게 이름·주소가 없고 카톡·텔레그램으로만 연락</li>
    <li>통장·체크카드 빌려 달라, 물건 대신 받아 달라 (범죄에 쓰여요)</li>
    <li>면접을 술집·차 안·숙소에서 보자고 함</li></ul></div>
  <div class="card g-sec"><h3>☎ 도움받는 곳</h3><div class="g-call">
    <a href="tel:1350">1350<small>고용노동부 상담 (임금 체불·부당 대우)</small></a>
    <a href="tel:16443119">1644-3119<small>청소년근로권익센터</small></a></div></div>
  <div class="card g-tip">이 앱의 이동 시간은 직선거리로 어림한 값이에요. 실제 버스·지하철 노선과 배차는 <b>🗺 길찾기</b>(카카오맵)로 꼭 확인하세요.</div>`;
}

/* ---------- 시작 ---------- */
renderStage(); renderHome(); renderModes(); renderDays(); renderJobChips(); renderCandDays();
fillTimes($('#cStart'), '10:00'); fillTimes($('#cEnd'), '16:00');
initMap(); renderArea(true); renderGuide();
if (S.home) renderReco();
})();
