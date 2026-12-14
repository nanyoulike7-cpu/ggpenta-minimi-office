// GGPENTA 미니미 오피스 — 읽기 전용 Firebase 연결
// 이 파일은 읽기 함수만 불러온다. 저장·수정·삭제 함수는 일부러 넣지 않았다 (tests/stats.test.mjs가 검사).
// 로그인은 기존 지도자 페이지와 같은 지도자 계정을 쓴다. 기본은 메모리에만 두고(새로고침하면 로그아웃),
// '로그인 유지'를 고른 기기에서만 브라우저에 로그인 상태를 남긴다.
const V = '11.0.2';
const BASE = `https://www.gstatic.com/firebasejs/${V}/`;
const COACH_EMAIL = 'coach@ggpenta.local';
let A, AU, FS, app, auth, db;

async function boot(cfg) {
  if (db) return;
  [A, AU, FS] = await Promise.all([
    import(BASE + 'firebase-app.js'),
    import(BASE + 'firebase-auth.js'),
    import(BASE + 'firebase-firestore.js'),
  ]);
  app = A.getApps().find(a => a.name === 'ggpenta-office-readonly') || A.initializeApp(cfg, 'ggpenta-office-readonly');
  auth = AU.getAuth(app);
  db = FS.getFirestore(app);
}

export async function login(cfg, pin, remember = false) {
  if (!/^\d{4,12}$/.test(String(pin || ''))) throw new Error('PIN 숫자를 확인해 주세요.');
  await boot(cfg);
  await AU.setPersistence(auth, remember ? AU.browserLocalPersistence : AU.inMemoryPersistence);
  await AU.signInWithEmailAndPassword(auth, COACH_EMAIL, `GGPENTA-COACH-${pin}-2026`);
  if (String(auth.currentUser?.email || '').toLowerCase() !== COACH_EMAIL) {
    await AU.signOut(auth);
    throw new Error('지도자 계정이 아닙니다.');
  }
  return true;
}

export async function logout() {
  if (auth) await AU.signOut(auth).catch(() => {});
}

export const isSignedIn = () => !!auth?.currentUser;

// '로그인 유지'로 남아 있는 지도자 로그인이 있으면 다시 연결한다.
export async function resume(cfg) {
  await boot(cfg);
  await auth.authStateReady();
  return String(auth.currentUser?.email || '').toLowerCase() === COACH_EMAIL;
}

// 기간 데이터 읽기: 필요한 최소 필드만 남기고 답변 본문은 버린다.
export async function loadRange(start, end, dates) {
  if (!auth?.currentUser) throw new Error('지도자 로그인이 필요합니다.');
  const { collection, query, where, getDocs, doc, getDoc } = FS;
  const ranged = c => getDocs(query(collection(db, c), where('date', '>=', start), where('date', '<=', end)));
  const slim = d => { const v = d.data() || {}; return { uid: v.uid || '', name: v.name || '', date: v.date || '', session: v.session || '', recordState: v.recordState || '' }; };
  const [ps, rs, ds, rests] = await Promise.all([
    getDocs(collection(db, 'athleteProfiles')),
    ranged('dailyRecords'),
    ranged('dailyDrafts'),
    Promise.all(dates.map(dt => getDoc(doc(db, 'teamRestDays', dt)).then(s => [dt, s.exists() ? s.data() : null]))),
  ]);
  return {
    profiles: ps.docs.map(d => { const v = d.data() || {}; return { uid: v.uid || d.id, name: v.name || '', school: v.school || '' }; }).filter(p => p.name),
    records: rs.docs.map(slim),
    drafts: ds.docs.map(slim),
    rest: Object.fromEntries(rests.map(([dt, v]) => [dt, v ? { rest: !!v.rest, scope: v.scope || '', individualRest: v.individualRest || {}, individualInjury: v.individualInjury || {} } : null])),
  };
}

// 오류를 사람이 읽을 말로
export function explain(e) {
  const c = String(e?.code || e?.message || '');
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('invalid-login')) return 'PIN이 맞지 않아요.';
  if (c.includes('too-many-requests')) return '로그인 시도가 많아 잠시 막혔어요. 몇 분 뒤 다시 시도해 주세요.';
  if (c.includes('referer') || c.includes('api-key') || c.includes('API key')) return 'Firebase가 이 주소에서의 접속을 막고 있어요(API 키 허용 주소 설정). README의 문제 해결을 봐 주세요.';
  if (c.includes('permission-denied')) return 'DB 읽기 권한이 없어요(보안 규칙 확인 필요).';
  if (c.includes('failed to fetch') || c.includes('Failed to fetch') || c.includes('network') || c.includes('dynamically imported')) return '인터넷 연결 또는 Firebase 서버에 닿지 못했어요.';
  if (c.includes('index')) return 'DB 색인이 필요하다는 응답이 왔어요. 오류 내용을 Claude에게 알려 주세요.';
  return '확인 불가: ' + c.slice(0, 120);
}
