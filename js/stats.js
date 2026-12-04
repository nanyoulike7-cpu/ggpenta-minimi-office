// GGPENTA 미니미 오피스 — 문답 참여율 계산 (순수 함수, 네트워크·DB 접근 없음)
// 입력은 reader.js가 읽어 온 최소 필드만 사용한다: 선수 {uid,name,school}, 기록 {uid,name,date,session,recordState}

export const SESSIONS = ['PRE', 'POST'];
export const SESSION_KO = { PRE: '훈련 전', POST: '훈련 후' };
const DONE = ['complete', 'completed', 'final', 'saved'];
const EXCUSED = ['팀 휴식', '개인 휴식', '부상'];

export function isDone(r) {
  return !r.recordState || DONE.includes(r.recordState);
}

export function excuseFor(rest, name) {
  if (!rest) return null;
  if (rest.rest && (!rest.scope || rest.scope === 'all')) return '팀 휴식';
  if (rest.individualRest && rest.individualRest[name]) return '개인 휴식';
  if (rest.individualInjury && rest.individualInjury[name]) return '부상';
  return null;
}

// 하루치 계산. excluded: 집계에서 뺄 선수 이름 목록(기기에만 저장)
export function computeDay({ date, profiles, records, drafts, rest, excluded = [] }) {
  const ex = new Set(excluded);
  const roster = profiles
    .filter(p => p && p.name && !ex.has(p.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const rosterUids = new Set(roster.map(p => p.uid));
  const rosterNames = new Set(roster.map(p => p.name));
  const out = {
    date,
    teamRest: excuseFor(rest, '') === '팀 휴식',
    rosterSize: roster.length,
    sessions: {},
  };
  for (const s of SESSIONS) {
    const day = r => r && r.date === date && r.session === s;
    const doneRecs = records.filter(r => day(r) && isDone(r));
    const draftRecs = [...drafts.filter(day), ...records.filter(r => day(r) && !isDone(r))];
    const has = (list, p) => list.some(r => (r.uid && r.uid === p.uid) || (!r.uid && r.name === p.name));
    const rows = roster.map(p => {
      const excuse = excuseFor(rest, p.name);
      let status;
      if (has(doneRecs, p)) status = '제출';
      else if (excuse) status = excuse;
      else if (has(draftRecs, p)) status = '작성 중';
      else status = '미입력';
      return { name: p.name, school: p.school || '', status };
    });
    const target = rows.filter(r => r.status === '제출' || !EXCUSED.includes(r.status)).length;
    const submitted = rows.filter(r => r.status === '제출').length;
    out.sessions[s] = {
      target,
      submitted,
      rate: target ? submitted / target : null,
      drafting: rows.filter(r => r.status === '작성 중').map(r => r.name),
      missing: rows.filter(r => r.status === '미입력').map(r => r.name),
      excused: rows.filter(r => EXCUSED.includes(r.status)).map(r => `${r.name}(${r.status})`),
      outsideRoster: doneRecs.filter(r => !(r.uid && rosterUids.has(r.uid)) && !rosterNames.has(r.name)).length,
    };
  }
  return out;
}

// 여러 날 요약: 날짜별 결과 + 선수별 미입력 횟수
export function summarizeDays(days) {
  const missCount = new Map();
  let sub = 0, tgt = 0;
  for (const d of days) {
    for (const s of SESSIONS) {
      const x = d.sessions[s];
      sub += x.submitted; tgt += x.target;
      for (const n of x.missing) missCount.set(n, (missCount.get(n) || 0) + 1);
    }
  }
  return {
    days,
    rate: tgt ? sub / tgt : null,
    submitted: sub,
    target: tgt,
    topMissing: [...missCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')),
  };
}

// 날짜 도우미 (YYYY-MM-DD 문자열, 한국 날짜 기준으로 넘겨받음)
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function weekday(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function datesBetween(start, end) {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}
// 명령 문장에서 기간 해석. today = 한국 날짜
export function periodFor(text, today) {
  const t = text.replace(/\s+/g, '');
  const mon = addDays(today, -((weekday(today) + 6) % 7));
  if (t.includes('지난주')) return { label: '지난주', start: addDays(mon, -7), end: addDays(mon, -1) };
  if (t.includes('이번주') || t.includes('주간') || t.includes('일주일')) return { label: '이번 주', start: mon, end: today };
  if (t.includes('그제') || t.includes('그저께')) { const d = addDays(today, -2); return { label: '그제', start: d, end: d }; }
  if (t.includes('어제')) { const d = addDays(today, -1); return { label: '어제', start: d, end: d }; }
  return { label: '오늘', start: today, end: today };
}
export const pctText = r => (r == null ? '대상 없음' : Math.round(r * 100) + '%');
