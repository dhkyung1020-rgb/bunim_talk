/**
 * 분임 토의 기록 · 발표자료 웹앱 (Google Apps Script)
 *
 * 해마다 쓰는 방법
 *   관리자 화면 → [양식 관리] → 올해 분임 토의 안내 자료(PDF·HWPX·DOCX)를 올리면
 *   AI가 안건과 논의 항목을 뽑아 '양식' 시트를 만들고, 입력 화면과 발표 슬라이드가 그 양식대로 바뀝니다.
 *   '양식' 시트를 직접 고쳐도 바로 반영됩니다.
 *
 * 스크립트 속성(프로젝트 설정 → 스크립트 속성)
 *   CLAUDE_API_KEY : Anthropic API 키 (sk-ant-...) ← 브라우저로 전달되지 않습니다.
 *   ADMIN_PASSWORD : 관리자 화면 비밀번호
 *   CLAUDE_MODEL   : (선택) 기본값 claude-sonnet-5-5
 */

const PROPS = PropertiesService.getScriptProperties();
const TPL_HEADER = ['안건', '안건 제목', '안건 안내', '항목 ID', '항목 제목', '안내 문구', '입력 방식', '선택지', '연동 항목', '선택별 안내', '슬라이드 넓게'];
const SET_HEADER = ['항목', '값'];
const SUB_HEADER = ['분임', '서기', '제출 시각', '핵심 결론', '양식 버전', '원본(JSON)', '슬라이드(JSON)'];
const SUM_HEADER = ['안건', '분임 수', '정리 시각', '핵심 결론', '종합(JSON)'];
const TYPES = ['선택', '장단점', '서술', '짧은답'];

/* 올해(2026) 양식 — setup() 때 '양식' 시트가 비어 있으면 이 내용으로 채웁니다. */
const DEFAULT_SETTINGS = [['학교명', '송례중학교'], ['행사명', '2026학년도 학교발전협의회'], ['행사 날짜', '12. 14.(월)'], ['분임 수', 8]];
const DEFAULT_TEMPLATE = [
  [1, '현장체험학습, 어떤 형태로 운영하면 좋을까?', '현장체험학습은 놀러 가는 행사가 아니라 교육과정과 연계된 교육활동의 일환입니다. “어떤 형태가 학생의 배움에 가장 효과적일까”를 중심으로 논의해 주세요.', 'form', '운영 형태', '숙박형·당일형·혼합형 중 무엇으로 운영할까?', '선택', '숙박형 | 당일형 | 혼합형(숙박 2일 + 당일 1일)', '', '', ''],
  [1, '', '', 'proscons', '형태별 장단점', '각 형태의 장점과 단점', '장단점', '숙박형 | 당일형 | 혼합형', '', '', 'Y'],
  [1, '', '', 'plan', '세부 운영 방안', '선택한 형태에 맞춰 작성', '서술', '', 'form', '숙박형=유형(수련회/수학여행) · 기간(1박 2일/2박 3일) · 대상 학년\n당일형=기간(3일 연속/2일+1일/1일씩 분산) · 형태(소풍, 진로·문화체험, 학급별 테마, 교내 캠프 등) · 내실화 방안\n혼합형(숙박 2일 + 당일 1일)=숙박 2일 + 당일 1일 구성 · 숙박 부분 유형·대상 학년 · 당일 부분 형태·시기와 연계 방안', ''],
  [1, '', '', 'consent', '동의율 조사 방법', '숙박형·혼합형 운영 시. 단계별이면 교사 동의율 기준(%), 동시면 기준 동의율(%)도 적어 주세요.', '선택', '단계별(교사 동의율 ○% 이상이면 학생·학부모 조사) | 3주체 동시 조사', '', '', ''],
  [1, '', '', 'etc', '기타 의견', '', '서술', '', '', '', ''],
  [2, '학교 보안, 어떻게 지킬까?', '외부인 출입 통제와 교내 보안 체계를 점검하고, 우리 학교 여건에서 실제로 적용할 수 있는 방안을 정리해 주세요.', 'parcel', '택배함 위치', 'A: 쌓이는 택배 해결 방안 / B: 설치 위치, 날씨·예산·주차 1칸 감소, 외부 택배 보안', '선택', 'A. 현재 위치 유지 | B. 외부 보관함 설치', '', '', ''],
  [2, '', '', 'visit', '방문객 출입', '사전 예약자 외 출입 금지. 교사 요청으로 오는 학부모(예약 없음)를 지킴이실에 알리는 방법', '서술', '', '', '', ''],
  [2, '', '', 'after', '일과 후 출입', '폐쇄할 교문, 보안 방식(지문인식·카드키 등)', '서술', '', '', '', ''],
  [2, '', '', 'pw', '건물 비밀번호 변경', '학생에게 공개된 비밀번호, 바꾼다면 방식·주기·공유 범위', '서술', '', '', '', ''],
  [2, '', '', 'party', '학급 단합대회 보안', '공간 제한, 보안 시스템 운영', '서술', '', '', '', ''],
  [2, '', '', 'etc', '기타 의견', '', '서술', '', '', '', '']
];

const RULES = [
  '작성 규칙(앞 스크린에 띄울 발표 자료):',
  '- 개조식·명사형 종결(예: "~필요", "~방안 마련", "~으로 운영").',
  '- 한 항목은 25자 안팎으로 짧게, 칸마다 1~3개 항목.',
  '- 입력에 없는 내용을 지어내지 말고, 키워드를 자연스러운 구로 다듬기만 합니다.',
  '- 입력이 비어 있는 칸은 빈 배열 [].',
  '- headline은 그 안건에 대한 핵심 결론 한 문장(35자 이내).'
].join('\n');

/* ───────── 화면 ───────── */
function doGet(e) {
  const admin = e && e.parameter && e.parameter.page === 'admin';
  const t = HtmlService.createTemplateFromFile(admin ? 'Admin' : 'Index');
  t.appUrl = ScriptApp.getService().getUrl();
  return t.evaluate()
    .setTitle(admin ? '분임 토의 · 관리자' : '분임 토의 기록')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function include(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }

/* ───────── GitHub Pages 화면이 부르는 창구 ─────────
 * 화면(GitHub Pages)은 {fn, args}를 POST로 보내고, 여기서 허용된 함수만 실행해 JSON으로 돌려줍니다.
 * API 키는 이 서버(스크립트 속성)에만 있고 화면으로 나가지 않습니다. */
const API_FNS = ['getTemplate', 'organize', 'submit', 'adminLogin', 'adminData', 'setGroups', 'deleteSubmission',
  'summarize', 'adminParseTemplate', 'adminApplyTemplate', 'adminNewSession'];
function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (API_FNS.indexOf(req.fn) < 0) throw new Error('알 수 없는 요청입니다.');
    const fn = { getTemplate, organize, submit, adminLogin, adminData, setGroups, deleteSubmission,
      summarize, adminParseTemplate, adminApplyTemplate, adminNewSession }[req.fn];
    out = { ok: true, result: fn.apply(null, Array.isArray(req.args) ? req.args : []) };
  } catch (err) {
    out = { ok: false, error: (err && err.message) || String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ───────── 시트 ───────── */
function ss_() {
  const id = PROPS.getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function sheet_(name, header, seed) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#E6EFF1');
    sh.setFrozenRows(1);
    if (seed && seed.length) sh.getRange(2, 1, seed.length, header.length).setValues(seed);
  }
  return sh;
}
function rows_(sh, n) { return sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues(); }

/** 처음 한 번 실행: 설정·양식·제출·종합 시트를 만듭니다. */
function setup() {
  sheet_('설정', SET_HEADER, DEFAULT_SETTINGS).autoResizeColumns(1, 2);
  const t = sheet_('양식', TPL_HEADER, DEFAULT_TEMPLATE);
  t.setColumnWidths(1, 11, 160); t.getDataRange().setWrap(true).setVerticalAlignment('top');
  sheet_('제출', SUB_HEADER);
  sheet_('종합', SUM_HEADER);
}

/* ───────── 양식 읽기 ───────── */
function settings_() {
  const o = {};
  rows_(sheet_('설정', SET_HEADER, DEFAULT_SETTINGS), 2).forEach(r => { if (r[0]) o[String(r[0]).trim()] = r[1]; });
  return o;
}
const split_ = s => String(s || '').split(/\s*[|\n]\s*/).map(x => x.trim()).filter(Boolean);

function getTemplate() {
  const set = settings_();
  const agendas = [], byNo = {};
  rows_(sheet_('양식', TPL_HEADER, DEFAULT_TEMPLATE), TPL_HEADER.length).forEach((r, i) => {
    const no = Number(r[0]); if (!no || !String(r[4]).trim()) return;
    let a = byNo[no];
    if (!a) { a = byNo[no] = { no, title: '', intro: '', items: [] }; agendas.push(a); }
    if (String(r[1]).trim()) a.title = String(r[1]).trim();
    if (String(r[2]).trim()) a.intro = String(r[2]).trim();
    const type = TYPES.indexOf(String(r[6]).trim()) >= 0 ? String(r[6]).trim() : '서술';
    const hints = {};
    split_(r[9]).forEach(line => { const k = line.indexOf('='); if (k > 0) hints[line.slice(0, k).trim()] = line.slice(k + 1).trim(); });
    let id = String(r[3]).trim().replace(/[^A-Za-z0-9_]/g, '') || 'q' + (i + 1);
    while (a.items.some(x => x.id === id)) id += '_';
    a.items.push({ id, title: String(r[4]).trim(), hint: String(r[5]).trim(), type, options: split_(r[7]),
      link: String(r[8]).trim(), choiceHints: hints, wide: /^(y|o|예|넓게|true)$/i.test(String(r[10]).trim()) });
  });
  agendas.sort((x, y) => x.no - y.no);
  const meta = { school: String(set['학교명'] || ''), event: String(set['행사명'] || ''), date: String(set['행사 날짜'] || ''), groups: Number(set['분임 수'] || 8) };
  const version = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(agendas))).slice(0, 8);
  return { meta, agendas, version };
}

/* ───────── 서기 ───────── */
function organize(answers) {
  const tpl = getTemplate();
  const body = tpl.agendas.map(a => `[안건 ${a.no}] ${a.title}\n${a.intro ? '- 취지: ' + a.intro + '\n' : ''}` +
    a.items.map(it => `- (${it.id}) ${it.title}: ${answerText_(it, (answers || {})[a.no] || {})}`).join('\n')).join('\n\n');
  const shape = '{' + tpl.agendas.map(a => `"${a.no}":{"headline":"","sections":{${a.items.map(it => `"${it.id}":[]`).join(',')}}}`).join(',') + '}';
  const prompt = `${tpl.meta.event} 분임 토의에서 서기가 메모한 내용을 발표 슬라이드용으로 정리해 주세요.
괄호 안 영문은 칸 ID입니다. 각 칸에는 그 항목의 메모만 정리합니다.

${body}

${RULES}
- 장단점 항목은 "형태: 장점 … / 단점 …"처럼 선택지별 한 항목씩(입력 있는 것만).
- 선택 항목은 고른 선택지를 먼저 쓰고 이유를 덧붙입니다.

다음 JSON만 출력하세요:
${shape}`;
  const r = callClaude_([{ type: 'text', text: prompt }], 2500);
  const out = {};
  tpl.agendas.forEach(a => out[a.no] = clean_(a, r[a.no] || r[String(a.no)]));
  return out;
}
function answerText_(it, ans) {
  const v = ans[it.id] || {};
  const s = x => String(x || '').slice(0, 1500).trim();
  if (it.type === '장단점') return it.options.map(o => { const p = (v.pros || {})[o], c = (v.cons || {})[o]; return p || c ? `${o} 장점: ${s(p)} / 단점: ${s(c)}` : ''; }).filter(Boolean).join(' ; ');
  if (it.type === '선택') return [v.choice ? '선택: ' + s(v.choice) : '', s(v.text)].filter(Boolean).join(' / ');
  return s(v.text);
}

function submit(d, answers, slides) {
  const g = Number(d && d.group);
  if (!g || g < 1 || g > 40) throw new Error('분임을 선택해 주세요.');
  const tpl = getTemplate();
  const s = {}; tpl.agendas.forEach(a => s[a.no] = clean_(a, slides && slides[a.no]));
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = sheet_('제출', SUB_HEADER);
    const now = new Date();
    const row = [g, String(d.secretary || '').slice(0, 30), now, tpl.agendas.map(a => `[${a.no}] ${s[a.no].headline}`).join('\n'), tpl.version, JSON.stringify(answers || {}), JSON.stringify(s)];
    const i = rows_(sh, 1).findIndex(r => Number(r[0]) === g);
    if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
    return { at: now.getTime() };
  } finally { lock.releaseLock(); }
}

/* ───────── 관리자 ───────── */
function check_(pw) {
  const real = PROPS.getProperty('ADMIN_PASSWORD');
  if (!real || String(pw) !== real) throw new Error('비밀번호가 맞지 않습니다.');
}
function adminLogin(pw) { check_(pw); return true; }
function adminData(pw) {
  check_(pw);
  const subs = rows_(sheet_('제출', SUB_HEADER), SUB_HEADER.length).map(r => {
    let answers = {}, slides = null;
    try { answers = JSON.parse(r[5]); } catch (e) {}
    try { slides = JSON.parse(r[6]); } catch (e) {}
    return { group: Number(r[0]), secretary: String(r[1] || ''), at: r[2] instanceof Date ? r[2].getTime() : 0, version: String(r[4] || ''), answers, slides };
  }).filter(s => s.group).sort((a, b) => a.group - b.group);
  const summary = {};
  rows_(sheet_('종합', SUM_HEADER), SUM_HEADER.length).forEach(r => { try { summary[r[0]] = JSON.parse(r[4]); } catch (e) {} });
  return { template: getTemplate(), subs, summary, sheetUrl: ss_().getUrl() };
}
function setGroups(pw, n) {
  check_(pw);
  n = Math.max(1, Math.min(40, Number(n) || 8));
  setSetting_('분임 수', n);
  return n;
}
function setSetting_(k, v) {
  const sh = sheet_('설정', SET_HEADER, DEFAULT_SETTINGS);
  const i = rows_(sh, 1).findIndex(r => String(r[0]).trim() === k);
  if (i >= 0) sh.getRange(i + 2, 2).setValue(v); else sh.appendRow([k, v]);
}
function deleteSubmission(pw, g) {
  check_(pw);
  const sh = sheet_('제출', SUB_HEADER);
  const i = rows_(sh, 1).findIndex(r => Number(r[0]) === Number(g));
  if (i >= 0) sh.deleteRow(i + 2);
  return true;
}

function summarize(pw, no) {
  check_(pw);
  const tpl = getTemplate(), a = tpl.agendas.find(x => x.no === Number(no));
  if (!a) throw new Error('안건을 확인해 주세요.');
  const list = adminData(pw).subs.filter(s => s.slides && s.slides[a.no]);
  if (!list.length) throw new Error('제출된 자료가 없습니다.');
  const text = list.map(s => `[${s.group}분임] ${s.slides[a.no].headline}\n` + a.items.map(it => {
    const p = (s.slides[a.no].sections || {})[it.id] || [];
    return p.length ? `■ (${it.id}) ${it.title}\n` + p.map(x => '  - ' + x).join('\n') : '';
  }).filter(Boolean).join('\n')).join('\n\n');
  const prompt = `분임 토의의 분임별 정리 결과를 하나의 종합 슬라이드로 묶어 주세요.
안건: ${a.title}

${text}

${RULES}
- 공통 의견을 먼저 쓰고, 의견이 갈린 부분은 "(1·3분임 vs 2분임)"처럼 표시합니다.
- headline은 전체 분임의 공통된 방향 한 문장.
다음 JSON만 출력하세요: {"headline":"","sections":{${a.items.map(it => `"${it.id}":[]`).join(',')}}}`;
  const r = clean_(a, callClaude_([{ type: 'text', text: prompt }], 2000));
  r.count = list.length; r.at = Date.now();
  const sh = sheet_('종합', SUM_HEADER);
  const row = [a.no, r.count, new Date(r.at), r.headline, JSON.stringify(r)];
  const i = rows_(sh, 1).findIndex(x => Number(x[0]) === a.no);
  if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
  return r;
}

/* ── 양식 관리: 안내 자료 → AI가 양식 초안 → 확인 후 적용 ── */
function adminParseTemplate(pw, file) {
  check_(pw);
  file = file || {};
  const name = String(file.name || '').toLowerCase();
  let content;
  if (file.text) content = [{ type: 'text', text: '안내 자료 내용:\n' + String(file.text).slice(0, 60000) }];
  else if (/\.pdf$/.test(name)) content = [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file.data } }];
  else if (/\.(docx|hwpx)$/.test(name)) content = [{ type: 'text', text: '안내 자료 내용:\n' + zipText_(file.data, name).slice(0, 60000) }];
  else if (/\.hwp$/.test(name)) throw new Error('.hwp 파일은 읽을 수 없습니다. 한글에서 [파일 → PDF로 저장하기] 또는 HWPX로 저장해 올려 주세요.');
  else throw new Error('PDF, HWPX, DOCX 파일을 올리거나 내용을 붙여 넣어 주세요.');
  content.push({ type: 'text', text: `위 자료는 학교 협의회의 "분임 토의 안내 및 결과 기록지"입니다.
분임 서기가 결과를 입력할 웹 양식과 발표 슬라이드 칸을 만들기 위해, 안건과 논의 항목을 JSON으로 뽑아 주세요.

규칙:
- 안건마다 기록지의 "결과 기록" 칸·논의 질문을 기준으로 항목 3~7개. 자료에 없는 항목은 만들지 않되, 마지막에 "기타 의견"(서술)은 넣습니다.
- type은 "선택"(체크박스·선택지가 있는 질문) / "장단점"(여러 형태의 장점·단점 비교) / "서술"(그 외) / "짧은답"(한 줄 답) 중 하나.
- options는 선택·장단점일 때의 선택지(짧게).
- hint는 그 항목에서 논의할 내용을 한 줄로(자료의 질문·예시 활용).
- 어떤 서술 항목의 안내가 선택 항목의 선택지에 따라 달라지면 link에 그 선택 항목 id, choiceHints에 {"선택지":"안내"}.
- 내용이 많은 항목(장단점 등)은 wide: true.
- id는 영문 소문자 짧게(안건 안에서 겹치지 않게).
- meta에는 학교명·행사명(예: 2027학년도 학교발전협의회)·행사 날짜를 자료에서 찾아 넣습니다(없으면 빈 문자열).

다음 JSON만 출력하세요:
{"meta":{"school":"","event":"","date":""},"agendas":[{"no":1,"title":"","intro":"","items":[{"id":"","title":"","hint":"","type":"서술","options":[],"link":"","choiceHints":{},"wide":false}]}]}` });
  const r = callClaude_(content, 4000);
  if (!r || !Array.isArray(r.agendas) || !r.agendas.length) throw new Error('안건을 찾지 못했습니다. 다른 파일로 다시 시도하거나 내용을 붙여 넣어 주세요.');
  return r;
}
function zipText_(b64, name) {
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), 'application/zip', 'f.zip');
  const files = Utilities.unzip(blob);
  const want = /\.docx$/.test(name) ? (f => f.getName() === 'word/document.xml') : (f => /^Contents\/section\d+\.xml$/.test(f.getName()));
  const xml = files.filter(want).sort((a, b) => a.getName().localeCompare(b.getName())).map(f => f.getDataAsString('UTF-8')).join('\n');
  if (!xml) throw new Error('파일 안에서 본문을 찾지 못했습니다.');
  return xml.replace(/<\/(w|hp):p>/g, '\n').replace(/<(w:tab|hp:tab)[^>]*\/>/g, '\t').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n');
}

/** 양식 적용: 기존 양식은 '양식_보관_날짜' 시트로 복사해 둡니다. */
function adminApplyTemplate(pw, t) {
  check_(pw);
  if (!t || !Array.isArray(t.agendas) || !t.agendas.length) throw new Error('양식이 비어 있습니다.');
  const rows = [];
  t.agendas.forEach((a, ai) => (a.items || []).forEach((it, i) => {
    const type = TYPES.indexOf(it.type) >= 0 ? it.type : '서술';
    const hints = Object.keys(it.choiceHints || {}).map(k => `${k}=${it.choiceHints[k]}`).join('\n');
    rows.push([Number(a.no) || ai + 1, i === 0 ? String(a.title || '') : '', i === 0 ? String(a.intro || '') : '', String(it.id || ''), String(it.title || ''),
      String(it.hint || ''), type, (it.options || []).join(' | '), String(it.link || ''), hints, it.wide ? 'Y' : '']);
  }));
  if (!rows.length) throw new Error('논의 항목이 없습니다.');
  const ss = ss_(), stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd_HHmm');
  const old = ss.getSheetByName('양식');
  if (old) { old.copyTo(ss).setName('양식_보관_' + stamp); ss.deleteSheet(old); }
  const sh = sheet_('양식', TPL_HEADER, rows);
  sh.setColumnWidths(1, 11, 160); sh.getDataRange().setWrap(true).setVerticalAlignment('top');
  const m = t.meta || {};
  if (m.school) setSetting_('학교명', m.school);
  if (m.event) setSetting_('행사명', m.event);
  if (m.date) setSetting_('행사 날짜', m.date);
  return getTemplate();
}

/** 새 협의회 시작: 제출·종합 기록을 보관 시트로 옮기고 비웁니다. */
function adminNewSession(pw) {
  check_(pw);
  const ss = ss_(), stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd_HHmm');
  [['제출', SUB_HEADER], ['종합', SUM_HEADER]].forEach(([n, h]) => {
    const sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() > 1) { sh.copyTo(ss).setName(n + '_보관_' + stamp); sh.deleteRows(2, sh.getLastRow() - 1); }
    sheet_(n, h);
  });
  return true;
}

/* ───────── 내부 ───────── */
function clean_(a, o) {
  o = o || {};
  const out = { headline: String(o.headline || '').trim().slice(0, 80), sections: {} };
  a.items.forEach(it => {
    const arr = Array.isArray(o.sections && o.sections[it.id]) ? o.sections[it.id] : [];
    out.sections[it.id] = arr.map(x => String(x || '').trim().slice(0, 80)).filter(Boolean).slice(0, 4);
  });
  return out;
}
function callClaude_(content, maxTokens) {
  const key = PROPS.getProperty('CLAUDE_API_KEY');
  if (!key) throw new Error('관리자가 아직 AI 키를 설정하지 않았습니다.');
  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({
      model: PROPS.getProperty('CLAUDE_MODEL') || 'claude-sonnet-5-5',
      max_tokens: maxTokens || 2000,
      system: '당신은 학교 회의 자료를 정리하는 도우미입니다. 요청한 JSON 객체 하나만 출력하고, 다른 말은 쓰지 않습니다.',
      messages: [{ role: 'user', content }]
    })
  });
  const code = res.getResponseCode();
  if (code === 429 || code === 529) throw new Error('AI 요청이 많습니다. 잠시 후 다시 눌러 주세요.');
  if (code !== 200) throw new Error('AI 호출에 실패했습니다 (' + code + '). 관리자에게 알려 주세요.');
  const text = (JSON.parse(res.getContentText()).content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('AI 응답을 읽지 못했습니다. 다시 눌러 주세요.');
  return JSON.parse(text.slice(a, b + 1));
}

/** 설치 확인용: 편집기에서 실행하면 API 키가 동작하는지 로그로 보여 줍니다. */
function testClaude() {
  const tpl = getTemplate(), a = tpl.agendas[0], it = a.items[0];
  const ans = {}; ans[a.no] = {}; ans[a.no][it.id] = { choice: it.options[0] || '', text: '테스트 메모: 학생 의견 반영 필요' };
  Logger.log(JSON.stringify(organize(ans), null, 2));
}
