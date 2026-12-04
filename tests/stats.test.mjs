// 가상 데이터로 집계 규칙 검증 (실제 선수 데이터 사용 안 함)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeDay, summarizeDays, periodFor, addDays, pctText } from '../js/stats.js';

const P = [
  { uid: 'u1', name: '테스트가', school: 'high' },
  { uid: 'u2', name: '테스트나', school: 'high' },
  { uid: 'u3', name: '테스트다', school: 'middle' },
  { uid: 'u4', name: '테스트라', school: 'middle' },
  { uid: 'u5', name: '테스트마', school: 'middle' },
];
const D = '2026-12-04';
const rec = (uid, name, session, state = 'complete', date = D) => ({ uid, name, date, session, recordState: state });

let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('PASS', name); };

t('기본 참여율·미입력·작성 중', () => {
  const r = computeDay({
    date: D, profiles: P,
    records: [rec('u1', '테스트가', 'PRE'), rec('u2', '테스트나', 'PRE'), rec('u3', '테스트다', 'PRE', 'autosave'), rec('u9', '명단외', 'PRE')],
    drafts: [rec('u4', '테스트라', 'PRE', 'draft')],
    rest: null,
  });
  const s = r.sessions.PRE;
  assert.equal(s.target, 5); assert.equal(s.submitted, 2); assert.equal(pctText(s.rate), '40%');
  assert.deepEqual(s.drafting.sort(), ['테스트다', '테스트라']);
  assert.deepEqual(s.missing, ['테스트마']);
  assert.equal(s.outsideRoster, 1);
  assert.equal(r.sessions.POST.submitted, 0); assert.equal(r.sessions.POST.missing.length, 5);
});

t('개인 휴식·부상은 대상에서 제외, 제출했으면 제출로 인정', () => {
  const r = computeDay({
    date: D, profiles: P, records: [rec('u2', '테스트나', 'PRE')], drafts: [],
    rest: { date: D, individualRest: { 테스트나: true, 테스트다: true }, individualInjury: { 테스트라: true } },
  });
  const s = r.sessions.PRE;
  assert.equal(s.target, 3); assert.equal(s.submitted, 1);
  assert.deepEqual(s.excused.sort(), ['테스트다(개인 휴식)', '테스트라(부상)']);
  assert.deepEqual(s.missing.sort(), ['테스트가', '테스트마']);
});

t('팀 휴식일은 대상 없음', () => {
  const r = computeDay({ date: D, profiles: P, records: [], drafts: [], rest: { rest: true, scope: 'all' } });
  assert.equal(r.teamRest, true); assert.equal(r.sessions.PRE.target, 0); assert.equal(r.sessions.PRE.rate, null);
  assert.equal(pctText(r.sessions.PRE.rate), '대상 없음');
});

t('제외 선수 설정', () => {
  const r = computeDay({ date: D, profiles: P, records: [], drafts: [], rest: null, excluded: ['테스트마'] });
  assert.equal(r.rosterSize, 4); assert.ok(!r.sessions.PRE.missing.includes('테스트마'));
});

t('다른 날짜 기록은 섞이지 않음', () => {
  const r = computeDay({ date: D, profiles: P, records: [rec('u1', '테스트가', 'PRE', 'complete', '2026-12-03')], drafts: [], rest: null });
  assert.equal(r.sessions.PRE.submitted, 0);
});

t('여러 날 요약과 미입력 많은 순', () => {
  const d1 = computeDay({ date: D, profiles: P.slice(0, 2), records: [rec('u1', '테스트가', 'PRE')], drafts: [], rest: null });
  const d2 = computeDay({ date: addDays(D, 1), profiles: P.slice(0, 2), records: [], drafts: [], rest: null });
  const s = summarizeDays([d1, d2]);
  assert.equal(s.target, 8); assert.equal(s.submitted, 1);
  assert.deepEqual(s.topMissing[0], ['테스트나', 4]);
});

t('기간 해석 (2026-12-04 금요일 기준)', () => {
  assert.deepEqual(periodFor('오늘 참여율', D), { label: '오늘', start: D, end: D });
  assert.deepEqual(periodFor('이번 주 참여율', D), { label: '이번 주', start: '2026-11-30', end: D });
  assert.deepEqual(periodFor('지난주', D), { label: '지난주', start: '2026-11-23', end: '2026-11-29' });
  assert.equal(periodFor('어제 미입력', D).start, '2026-12-03');
});

t('읽기 전용 보장: reader.js에 쓰기·삭제 함수 없음', () => {
  const src = readFileSync(new URL('../js/reader.js', import.meta.url), 'utf8');
  for (const w of ['setDoc', 'addDoc', 'updateDoc', 'deleteDoc', 'writeBatch', 'runTransaction', 'createUserWith', 'updatePassword', 'deleteUser'])
    assert.ok(!src.includes(w), `reader.js에 ${w} 포함됨`);
});

t('공개 파일에 선수 이름 목록이 없음', () => {
  const files = ['../index.html', '../js/reader.js', '../js/stats.js', '../js/config.js'];
  const all = files.map(f => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  assert.ok(!/const\s+HIST\s*=/.test(all), '답변 데이터 상수 포함됨');
  assert.ok(!/ATHLETES\s*=\s*\[/.test(all), '선수 명단 배열 포함됨');
});

console.log(`\n${pass}개 테스트 통과`);
