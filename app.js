// frame: 다른 사이트 안에 발주 화면이 끼워져 열리는 것 차단 (몰래 버튼을 누르게 하는 공격 방지)
if (window.top !== window.self) { try { window.top.location = window.location.href; } catch (_) { document.documentElement.innerHTML = ''; } }
{
// ───────── 설정 ─────────
const CFG = window.P88 || {};
const API_URL = CFG.API_URL;
const KAKAO = CFG.KAKAO || 'https://pf.kakao.com/_xoLUeX/chat';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = n => Number(n || 0).toLocaleString('ko-KR');
const DW = ['일', '월', '화', '수', '목', '금', '토'];
const dOf = ymd => { const [y, m, d] = String(ymd).split('-').map(Number); return new Date(y, m - 1, d); };
const md = ymd => { const d = dOf(ymd); return `${d.getMonth() + 1}/${d.getDate()}(${DW[d.getDay()]})`; };
const ymdL = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600); };
const busy = (on, msg) => { $('busy').hidden = !on; $('busyMsg').textContent = on && msg ? msg : ''; };
const newRid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^\w-]/g, '').slice(0, 40);

// ───────── 로그인 정보 보관 ─────────
const store = {
  get(k) { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch (_) { return null; } },
  set(k, v, keep) { try { (keep ? localStorage : sessionStorage).setItem(k, v); (keep ? sessionStorage : localStorage).removeItem(k); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (_) {} },
};
let TOKEN = store.get('p88_token') || '';
let ME = null;

async function api(action, body = {}, opt = {}) {
  if (!API_URL) throw new Error('API 주소가 설정되지 않았어요');
  if (!opt.quiet) busy(true, opt.msg);
  try {
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action, token: TOKEN }, body)) });
    const j = await res.json();
    if (!j.ok) {
      if (j.code === 'AUTH') { logout(true); }
      const e = new Error(j.error || '문제가 생겼어요'); e.code = j.code; throw e;
    }
    return j.data;
  } catch (e) {
    if (!e.code && !opt.quiet) e.message = e.message.includes('Failed to fetch') ? '연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요' : e.message;
    throw e;
  } finally { if (!opt.quiet) busy(false); }
}
function setToken(t, keep) { TOKEN = t || ''; if (t) store.set('p88_token', t, keep); else store.del('p88_token'); }
function logout(silent) {
  setToken(''); ME = null; clearQ(); OPEN = null; mode = 'new';
  if (!silent) location.hash = 'login';
}

// ───────── 카탈로그 (품목·일정·공급자) ─────────
let ALL = [], byId = {}, SH = null, SUP = {};
const kOf = p => ({ id: p.code, 카테고리: p.cat, 원산지: p.origin, 품명: p.name, 품종: p.variety, 사이즈: p.size, 규격: p.spec, 판매단위: p.unit || '박스',
  단가: p.price || '', 과세: p.tax, 보관: p.storage, 상태: p.status, kg: p.basis === 'kg', 기준중량: p.std || 0 });
const kg3 = x => Math.round(x * 1000) / 1000;
const floor100 = x => Math.floor(Math.round(x * 1000) / 1000 / 100) * 100;   // 소수 오차만 정리하고 100원 미만 절사
const estSup = (it, n) => it.kg ? floor100(+it['단가'] * kg3(it['기준중량'] * n)) : +it['단가'] * n;
const fullName = it => `${it['품명']}${it['품종'] ? ' ' + it['품종'] : ''} ${it['사이즈']}`.trim();
const orgTag = it => `<span class="org ${it['원산지'] === '국내산' ? 'kr' : 'im'}">${esc(it['원산지'])}</span>`;
const CATSHIP = { 과일: '다음 날 오전 6시 이전 도착', 수산: '다음 날 택배 발송' };
const SHIP = { 과일: () => `${md(SH.fruit)} 오전 6시 이전 도착`, 수산: () => `${md(SH.ship)} 발송, ${md(SH.arr)} 도착` };
const shipKey = cat => cat === '수산' ? '수산' : '과일';
const shipHTML = (cs = ['과일', '수산']) => `<div class="shipl">${cs.filter(c => SHIP[c]).map(c => `<span>${c} <b>${SHIP[c]()}</b></span>`).join('')}</div>`;
function groupCats(list) {
  const cats = [];
  list.forEach(it => {
    let c = cats.find(x => x.name === it['카테고리']); if (!c) { c = { name: it['카테고리'], groups: [], n: 0 }; cats.push(c); }
    const key = [it['품명'], it['품종'], it['원산지'], it['보관']].join('|'); const last = c.groups[c.groups.length - 1];
    if (last && last.key === key) last.rows.push(it); else c.groups.push({ key, head: it, rows: [it] }); c.n++;
  });
  return cats;
}
const catH = c => `<h2>${esc(c.name)}<span>${c.n}개 품목</span>${CATSHIP[c.name] ? `<em class="cship">${CATSHIP[c.name]}</em>` : ''}</h2>`;
const priceHTML = it => !it['단가'] ? '<div class="pr ask">단가 문의</div>'
  : it.kg ? `<div class="pr">${won(it['단가'])}<small>원/kg</small>${it['기준중량'] ? `<span class="vat">1${esc(it['규격'] || '개')} 약 ${it['기준중량']}kg · 예상 ${won(estSup(it, 1))}원</span>` : ''}</div>`
  : `<div class="pr">${won(it['단가'])}<small>원</small>${it['과세'] === '과세' ? '<span class="vat">VAT 별도</span>' : ''}</div>`;
const grpHead = g => `<div class="gh"><div class="gn">${orgTag(g.head)}${esc(g.head['품명'])}${g.head['품종'] ? ` <i>${esc(g.head['품종'])}</i>` : ''}</div>
  <div class="tags"><span class="tag ${g.head['보관'] === '냉동' ? 'cold' : ''}">${esc(g.head['보관'])}</span></div></div>`;

function weekLabel() {
  const t = new Date(); const mon = new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7)); const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  const f = d => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}.${DW[d.getDay()]}`;
  return `${f(mon)} - ${f(sun)}`;
}
function renderPrice() {
  const items = ALL.filter(o => o['상태'] === '판매중' || o['상태'] === '일시품절');   // 일시품절도 회색으로 보여줘요
  const cats = groupCats(items);
  $('week').textContent = weekLabel();
  $('shipP').innerHTML = `<p>${SH.late ? '내일' : '오늘'} ${SUP.발주마감시간 ? SUP.발주마감시간.split(':')[0] : 21}시까지 발주하면</p>` + shipHTML() +
    `<small>매일 발주 가능 · 과일 월~토 도착 · 수산 월~금 발송${SH.note ? ' · ' + esc(SH.note) : ''}</small>`;
  $('nav').innerHTML = cats.map((c, i) => `<a href="#cat-${i}" class="${i ? '' : 'on'}">${esc(c.name)}<span>${c.n}</span></a>`).join('');
  $('list').innerHTML = cats.length ? cats.map((c, i) => `<section id="cat-${i}">${catH(c)}${c.groups.map(g => `<div class="grp">${grpHead(g)}
    ${g.rows.map(r => `<div class="row ${r['상태'] === '일시품절' ? 'sold' : ''}"><div class="sz">${esc(r['사이즈'])}${soldTag(r)}</div>${priceHTML(r)}<div class="spec">${esc(r['규격'])} / ${esc(r['판매단위'])}</div></div>`).join('')}</div>`).join('')}</section>`).join('')
    : '<p class="empty">이번 주 단가를 준비하고 있어요</p>';
  $('footInfo').innerHTML = `<b>${esc(SUP.상호)}</b><br>사업자등록번호 ${esc(SUP.사업자번호)} · 대표 ${esc(SUP.대표자)}<br>${esc(SUP.주소)}<br>전화 ${esc(SUP.전화번호)} · ${esc(SUP.이메일)}<br><a href="#privacy">개인정보 처리방침</a>`;
  $('privOwner').textContent = `성명 ${SUP.대표자 || ''} (대표) · 전화 ${SUP.전화번호 || ''} · ${SUP.이메일 || ''}`;
  const links = [...document.querySelectorAll('#nav a')];
  const spy = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-140px 0px -60% 0px' });
  document.querySelectorAll('#list section').forEach(s => spy.observe(s));
}
async function loadCatalog() {
  const d = await api('catalog', {}, { quiet: true });
  ALL = d.products.map(kOf); byId = Object.fromEntries(ALL.map(o => [o.id, o])); SH = d.schedule; SUP = d.settings;
  renderPrice();
}

// ───────── 화면 전환 ─────────
const VIEWS = ['login', 'register', 'pending', 'order', 'confirm', 'done', 'history', 'doc', 'privacy'];
const NEED_LOGIN = ['order', 'confirm', 'done', 'history'];
function route() {
  const h0 = location.hash.slice(1); const h = h0 === 'fix' ? 'register' : h0;
  let v = VIEWS.includes(h) ? h : 'price';
  if (NEED_LOGIN.includes(v) && !TOKEN) { location.hash = 'login'; return; }
  document.querySelectorAll('.view').forEach(el => el.hidden = el.id !== 'v-' + v);
  $('tabbar').hidden = !['order', 'history'].includes(v);
  $('tabbar').querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.tab === v));
  if (v !== 'price') window.scrollTo(0, 0);
  if (v === 'order') enterOrder();
  if (v === 'history') renderHist();
  if (v === 'confirm') fillConfirm();
  if (v === 'register' && h0 === 'register' && fixMode) setFix(false);
}
window.addEventListener('hashchange', route);
document.querySelectorAll('.kakao').forEach(a => a.href = KAKAO);

// ───────── 입력 서식 ─────────
const digits = s => s.replace(/\D/g, '');
const fmtBiz = v => { const d = digits(v).slice(0, 10); return d.length > 5 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d; };
const fmtTel = v => { const d = digits(v).slice(0, 11); return d.length > 7 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d; };
const bizOk = v => { const d = digits(v); if (d.length !== 10) return false; const w = [1, 3, 7, 1, 3, 7, 1, 3, 5]; let s = 0; for (let i = 0; i < 9; i++) s += +d[i] * w[i]; s += Math.floor(+d[8] * 5 / 10); return (10 - s % 10) % 10 === +d[9]; };
['lBiz', 'rBiz'].forEach(id => $(id).addEventListener('input', e => { e.target.value = fmtBiz(e.target.value); }));
$('rTel').addEventListener('input', e => { e.target.value = fmtTel(e.target.value); });
document.querySelectorAll('.pin').forEach(p => p.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 6); }));

// ───────── 로그인 ─────────
let npToken = '';
const lCheck = () => { $('lBtn').disabled = !(digits($('lBiz').value).length === 10 && $('lPin').value.length === 6); };
['lBiz', 'lPin'].forEach(id => $(id).addEventListener('input', lCheck));
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault(); $('lMsg').textContent = '';
  if (!bizOk($('lBiz').value)) { $('lMsg').textContent = '사업자등록번호를 다시 확인해 주세요'; return; }
  try {
    const d = await api('login', { biz: $('lBiz').value, pin: $('lPin').value, keep: $('lKeep').checked });
    $('lPin').value = ''; lCheck();
    afterLogin(d, $('lKeep').checked);
  } catch (err) { $('lMsg').textContent = err.message; }
});
function afterLogin(d, keep) {
  if (d.status === 'newpin') { npToken = d.token; $('loginForm').hidden = true; $('npForm').hidden = false; return; }
  setToken(d.token, keep); ME = d.customer;
  if (d.status === 'ok') { location.hash = 'order'; return; }
  if (d.status === 'pending') { showPending('등록 신청이 접수되었습니다', { 상호: d.customer.name, 사업자등록번호: d.customer.biz, 상태: '승인 대기' }); return; }
  if (d.status === 'fix') { fixData = d.customer.full; fixReason = d.reason; location.hash = 'fix'; setFix(true); }
}
$('npForm').addEventListener('submit', async e => {
  e.preventDefault(); $('npMsg').textContent = '';
  const a = $('np1').value, b = $('np2').value;
  if (a.length !== 6 || a !== b) { $('npMsg').textContent = 'PIN 6자리가 서로 같은지 확인해 주세요'; return; }
  try {
    const d = await api('setPin', { token: npToken, pin: a });
    $('npForm').hidden = true; $('loginForm').hidden = false; $('np1').value = $('np2').value = '';
    toast('새 PIN으로 바꿨어요'); afterLogin(d, true);
  } catch (err) { $('npMsg').textContent = err.message; }
});
function showPending(title, o) {
  $('pTitle').textContent = title;
  $('pSum').innerHTML = Object.entries(o).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  location.hash = 'pending';
}

// ───────── 등록 신청 · 보완 ─────────
let bizChecked = false, fixMode = false, fixData = null, fixReason = '';
const files = { biz: null, bank: null };
const TAX0 = '신청 후 국세청 정보로 확인해요';
$('rBiz').addEventListener('input', () => { bizChecked = false; $('rBiz').className = ''; $('rBizMsg').className = 'hint'; $('rBizMsg').textContent = '숫자 10자리를 입력하고 확인을 눌러주세요'; $('rTax').textContent = TAX0; rCheck(); });
function bizResult(ok, msg) {
  bizChecked = ok; $('rBiz').className = ok ? 'ok' : 'bad'; $('rBizMsg').className = 'hint ' + (ok ? 'okm' : 'badm'); $('rBizMsg').textContent = msg; rCheck();
}
// [확인]: 형식 → 국세청 상태까지 바로 확인. 조회가 안 될 때는 형식만 통과시키고, 신청 때 서버가 다시 확인해요
$('rBizBtn').addEventListener('click', async () => {
  const v = $('rBiz').value;
  if (!bizOk(v)) return bizResult(false, '유효하지 않은 사업자등록번호예요. 다시 확인해 주세요');
  const btn = $('rBizBtn'); btn.disabled = true; $('rBizMsg').className = 'hint'; $('rBizMsg').textContent = '국세청에서 사업자 상태를 확인하고 있어요…';
  let r = null;
  try { r = await api('checkBiz', { biz: v }, { quiet: true }); } catch (_) { r = null; }
  btn.disabled = false;
  if ($('rBiz').value !== v) return;   // 확인 중에 번호를 고쳤으면 결과 무시
  if (!r || !r.checked) return bizResult(true, '번호 형식이 확인되었어요. 신청 후 사업자 상태를 함께 확인해요');
  if (r.ok) { $('rTax').textContent = r.taxType || '확인됨'; return bizResult(true, `정상 사업자예요 (${r.status}${r.taxType ? ' · ' + r.taxType : ''})`); }
  bizResult(false, r.status === '미등록' ? '국세청에 등록되지 않은 번호예요. 다시 확인해 주세요' : `${r.status}로 조회되는 번호예요. 정상 사업자만 등록할 수 있어요`);
});
$('rSame').addEventListener('change', e => { if (e.target.checked) $('rShip').value = $('rAddr').value; $('rShip').readOnly = e.target.checked; rCheck(); });
$('rAddr').addEventListener('input', () => { if ($('rSame').checked) $('rShip').value = $('rAddr').value; });
const MAXB = 8 * 1024 * 1024;
[['fBiz', 'fBizBox', 'biz'], ['fBank', 'fBankBox', 'bank']].forEach(([i, b, k]) => $(i).addEventListener('change', e => {
  const f = e.target.files[0]; files[k] = null;
  if (f && f.size > MAXB) { toast('파일이 너무 커요 (8MB 이하)'); e.target.value = ''; }
  else if (f) files[k] = f;
  $(b).classList.toggle('has', !!files[k]); $(b).querySelector('span').textContent = files[k] ? files[k].name : (fixMode ? '기존 파일 유지' : '파일 선택'); rCheck();
}));
function rCheck() {
  const miss = [];
  if (!fixMode && !bizChecked) miss.push('사업자번호 확인');
  document.querySelectorAll('#regForm [data-req]').forEach(i => { if (!i.value.trim()) miss.push(i.closest('.f').querySelector('span').textContent.replace(' *', '').trim()); });
  if (digits($('rTel').value).length < 10) miss.push('휴대폰');
  if (!/^\S+@\S+\.\S+$/.test($('rMail').value)) miss.push('이메일');
  if (!fixMode && !files.biz) miss.push('사업자등록증');
  if (!fixMode && !files.bank) miss.push('통장 사본');
  const p = $('rPin').value, p2 = $('rPin2').value;
  if (!fixMode) {
    $('rPinMsg').className = 'hint ' + (p2 ? (p === p2 && p.length === 6 ? 'okm' : 'badm') : '');
    $('rPinMsg').textContent = p2 ? (p === p2 && p.length === 6 ? 'PIN이 일치해요' : 'PIN이 일치하지 않아요') : '';
    if (!(p.length === 6 && p === p2)) miss.push('PIN');
  }
  if (!$('rAgree').checked) miss.push('동의');
  $('rBtn').disabled = miss.length > 0;
  $('rLeft').textContent = miss.length ? `남은 항목 ${miss.length}개 · ${miss.slice(0, 3).join(', ')}${miss.length > 3 ? ' 외' : ''}` : '모든 항목이 준비되었어요';
}
$('regForm').addEventListener('input', rCheck); $('regForm').addEventListener('change', rCheck);
const readFile = f => new Promise((res, rej) => { if (!f) return res(null); const r = new FileReader(); r.onload = () => res({ name: f.name, mime: f.type || 'application/octet-stream', data: String(r.result).split(',')[1] }); r.onerror = rej; r.readAsDataURL(f); });
function formData() {
  return { biz: $('rBiz').value, name: $('rName').value, store: $('rStore').value, ceo: $('rCeo').value, addr: $('rAddr').value, type: $('rType').value,
    item: $('rItem').value, mgr: $('rMgr').value, tel: $('rTel').value, mail: $('rMail').value, ship: $('rShip').value, access: $('rMemo').value,
    channel: (document.querySelector('input[name=rCh]:checked') || {}).value || 'both', pin: $('rPin').value, agree: $('rAgree').checked,
    from: new URLSearchParams(location.search).get('from') || (document.referrer ? '링크' : '단가표 QR') };
}
$('regForm').addEventListener('submit', async e => {
  e.preventDefault(); if ($('rBtn').disabled) return;
  try {
    const fl = { biz: await readFile(files.biz), bank: await readFile(files.bank) };
    if (fixMode) {
      await api('resubmit', { form: formData(), files: fl });
      showPending('보완 신청이 접수되었습니다', { 상호: $('rName').value, 사업자등록번호: $('rBiz').value, 상태: '재신청 · 승인 대기' });
    } else {
      await api('register', { form: formData(), files: fl });
      showPending('등록 신청이 접수되었습니다', { 상호: $('rName').value, 사업자등록번호: $('rBiz').value, 담당자: $('rMgr').value, 상태: '승인 대기' });
    }
    $('regForm').reset(); files.biz = files.bank = null; setFix(false);
  } catch (err) { toast(err.message); $('rLeft').textContent = err.message; }
});
function setFix(on) {
  fixMode = on; $('fixBox').hidden = !on; $('fs5').hidden = on; $('fs4').classList.toggle('need', on);
  $('rTitle').textContent = on ? '등록 신청 보완' : '거래처 등록 신청';
  $('rLead').textContent = on ? '처음 신청하신 내용이 그대로 채워져 있어요. 안내된 부분만 고쳐서 다시 신청해 주세요.' : '한 번 등록하시면 다음부터는 로그인만으로 바로 발주하실 수 있어요. 승인 후 카카오톡과 이메일로 안내드립니다.';
  $('rBtn').textContent = on ? '다시 신청하기' : '등록 신청하기';
  $('rBiz').readOnly = on; $('rBizBtn').hidden = on;
  if (on && fixData) {
    $('fixMsg').textContent = fixReason || '';
    const f = fixData; const set = { rBiz: f.biz, rName: f.name, rStore: f.store, rCeo: f.ceo, rAddr: f.addr, rType: f.type, rItem: f.item, rMgr: f.mgr, rTel: f.tel, rMail: f.mail, rShip: f.ship, rMemo: f.access };
    Object.entries(set).forEach(([k, v]) => $(k).value = v || '');
    const ch = { '카카오톡+이메일': 'both', '카카오톡': 'kakao', '이메일': 'mail' }[f.channel] || 'both';
    const r = document.querySelector(`input[name=rCh][value=${ch}]`); if (r) r.checked = true;
    $('rAgree').checked = true; bizChecked = true;
    ['fBizBox', 'fBankBox'].forEach(b => { $(b).classList.remove('has'); $(b).querySelector('span').textContent = '기존 파일 유지 · 다시 올리기'; });
  }
  if (!on) { $('rBiz').readOnly = false; ['fBizBox', 'fBankBox'].forEach(b => { $(b).classList.remove('has'); $(b).querySelector('span').textContent = '파일 선택'; }); }
  rCheck();
}

// ───────── 발주서 ─────────
const qty = {};
let OPEN = null, FAV = [], mode = 'new', lastResult = null;
const clearQ = () => Object.keys(qty).forEach(k => delete qty[k]);
const can = it => it['상태'] === '판매중' && !!it['단가'] && (!it.kg || it['기준중량'] > 0);
const soldTag = it => it['상태'] === '일시품절' ? '<span class="soldtag">일시품절</span>' : '';
const stepHTML = it => `<div class="step"><button type="button" data-d="-1" data-i="${esc(it.id)}" aria-label="빼기" ${can(it) ? '' : 'disabled'}>−</button><output data-q="${esc(it.id)}">0</output><button type="button" data-d="1" data-i="${esc(it.id)}" aria-label="더하기" ${can(it) ? '' : 'disabled'}>+</button></div>`;
function renderOrderList() {
  const oCats = groupCats(ALL);
  const favItems = FAV.map(c => byId[c]).filter(Boolean);
  const favHTML = favItems.length ? `<section class="fav" id="ofav"><h2>자주 주문하는 품목<span>최근 발주 기준</span></h2><div class="grp">${favItems.map(it => `
    <div class="row frow ${it['상태'] === '일시품절' ? 'sold' : ''}" data-t="${esc(Object.values(it).join(' '))}">
      <div class="nm">${orgTag(it)}${esc(fullName(it))}${soldTag(it)}</div>${priceHTML(it)}
      <div class="spec">${esc(it['규격'])} / ${esc(it['판매단위'])}</div>${stepHTML(it)}</div>`).join('')}</div></section>` : '';
  $('onav').innerHTML = (favItems.length ? `<a href="#order" data-go="ofav" class="on">자주 주문</a>` : '') + oCats.map((c, i) => `<a href="#order" data-go="ocat-${i}" class="${!favItems.length && !i ? 'on' : ''}">${esc(c.name)}<span>${c.n}</span></a>`).join('');
  $('olist').innerHTML = favHTML + oCats.map((c, i) => `<section id="ocat-${i}">${catH(c)}${c.groups.map(g => `<div class="grp">${grpHead(g)}
    ${g.rows.map(r => `<div class="row orow ${r['상태'] === '일시품절' ? 'sold' : ''}" data-t="${esc(Object.values(r).join(' '))}"><div class="sz">${esc(r['사이즈'])}${soldTag(r)}</div>${priceHTML(r)}
    <div class="spec">${esc(r['규격'])} / ${esc(r['판매단위'])}</div>${stepHTML(r)}</div>`).join('')}</div>`).join('')}</section>`).join('') + '<p class="empty" id="onone" hidden>검색 결과가 없어요</p>';
  paint();
}
$('onav').addEventListener('click', e => { const a = e.target.closest('a[data-go]'); if (!a) return; e.preventDefault(); $('onav').querySelectorAll('a').forEach(x => x.classList.toggle('on', x === a)); $(a.dataset.go).scrollIntoView({ behavior: 'smooth' }); });
$('olist').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (!b) return; const id = b.dataset.i; qty[id] = Math.max(0, Math.min(99, (qty[id] || 0) + +b.dataset.d)); if (!qty[id]) delete qty[id]; paint(); });
const linesOf = m => Object.entries(m).filter(([id, n]) => n > 0 && byId[id]).map(([id, n]) => { const it = byId[id]; const sup = estSup(it, n); return { it, n, sup, vat: it['과세'] === '과세' ? Math.round(sup * 0.1) : 0 }; });
function paint() {
  document.querySelectorAll('[data-q]').forEach(o => { const n = qty[o.dataset.q] || 0; o.textContent = n; o.closest('.row').classList.toggle('on', n > 0); });
  const L = linesOf(qty); const tot = L.reduce((s, l) => s + l.sup + l.vat, 0);
  $('ocnt').textContent = L.length ? `${L.length}개 품목${L.some(l => l.it.kg) ? ' · kg 품목 예상 금액 포함' : ''}` : '품목을 담아주세요';
  $('otot').textContent = (L.some(l => l.it.kg) ? '약 ' : '') + won(tot) + '원'; $('oNext').disabled = !L.length;
  $('oNext').textContent = { new: '발주 확인', add: '기존 발주에 추가', edit: '수정 확인' }[mode];
}
$('q').addEventListener('input', e => {
  const k = e.target.value.trim().toLowerCase(); let any = false;
  if ($('ofav')) $('ofav').hidden = !!k;
  document.querySelectorAll('#olist section:not(.fav)').forEach(sec => { let sv = false;
    sec.querySelectorAll('.grp').forEach(g => { let gv = false; g.querySelectorAll('.row').forEach(r => { const v = !k || r.dataset.t.toLowerCase().includes(k); r.hidden = !v; gv = gv || v; }); g.hidden = !gv; sv = sv || gv; });
    sec.hidden = !sv; any = any || sv; });
  $('onone').hidden = any; $('onav').hidden = !!k;
});
async function enterOrder() {
  try {
    const d = await api('orderHome');
    ME = d.customer; FAV = d.favorites || []; OPEN = d.open;
    if (!OPEN && mode !== 'new') mode = 'new';
    if (OPEN && mode === 'new') mode = 'add';
    $('custName').textContent = ME.store || ME.name; $('custBiz').textContent = '사업자등록번호 ' + ME.biz; $('custAddr').textContent = ME.ship || ME.addr;
    $('hName').textContent = ME.store || ME.name;
    const sched = OPEN ? OPEN.schedule : SH; const late = !OPEN && SH.late;
    $('due').className = 'due' + (late ? ' late' : '');
    $('due').innerHTML = (late ? `<span>21시 이후 발주는 내일 발주로 접수돼요</span>` : `<span>오늘 ${SUP.발주마감시간 ? SUP.발주마감시간.split(':')[0] : 21}시까지 발주하면</span>`) + shipHTML() + (SH.note ? `<small>${esc(SH.note)}</small>` : '');
    $('omini').innerHTML = `<b>${esc(ME.store || ME.name)}</b><span>·</span><em>과일 ${md(SH.fruit)} · 수산 ${md(SH.arr)} 도착</em>`;
    if (!enterOrder.obs) { enterOrder.obs = new IntersectionObserver(es => { $('omini').hidden = es[0].isIntersecting; }, { rootMargin: '-140px 0px 0px 0px' }); enterOrder.obs.observe($('oband')); }
    renderOrderList(); syncCard(sched);
  } catch (e) { toast(e.message); }
}
function syncCard() {
  const c = $('ocard');
  if (!OPEN) { c.hidden = true; paint(); return; }
  c.hidden = false; c.className = 'card ocard' + (mode === 'edit' ? ' editing' : '');
  const cats = [...new Set(OPEN.lines.map(l => shipKey(l.cat)))];
  c.innerHTML = mode === 'edit'
    ? `<div class="oc-h"><b>발주 수정 중</b><span>주문번호 ${esc(OPEN.no)}</span></div><p>수량을 바꾼 뒤 아래 [수정 확인]을 눌러주세요.</p><button class="btn sub full" type="button" id="ocStop">수정 그만두기</button>`
    : `<div class="oc-h"><b>진행 중인 발주</b><span>발주일 ${md(OPEN.D)}</span></div>
      <p>주문번호 ${esc(OPEN.no)} · ${OPEN.count}개 품목 · <b>${won(OPEN.total)}원</b>${shipHTML(cats)}<small>${md(OPEN.D)} ${esc(SUP.발주마감시간 || '21:00')}까지 수정·취소 가능 · 아래에서 품목을 담으면 이 발주에 추가돼요</small></p>
      <div class="two"><button class="btn sub full" type="button" id="ocDoc">명세서</button><button class="btn sub full" type="button" id="ocMod">발주 수정</button></div>
      <button class="btn sub full" type="button" id="ocCan" style="margin-top:8px">발주 취소</button>
      <div class="cancelask" id="ocAsk" hidden><p>발주를 취소할까요? 취소 안내가 함께 발송돼요.</p><div class="two"><button class="btn danger full" type="button" id="ocCanOk">취소 확정</button><button class="btn sub full" type="button" id="ocCanNo">돌아가기</button></div></div>`;
  paint();
}
function startEdit() { if (!OPEN) return; mode = 'edit'; clearQ(); OPEN.lines.forEach(l => { if (byId[l.code]) qty[l.code] = l.qty; }); paint(); syncCard(); location.hash = 'order'; window.scrollTo(0, 0); }
let cancelRid = null;
async function doCancel(no) {
  cancelRid = cancelRid || newRid();
  try { const r = await api('cancelOrder', { no, rid: cancelRid }, { msg: '취소하고 있어요' }); cancelRid = null; OPEN = null; mode = 'new'; clearQ(); lastResult = { kind: 'cancel', order: r }; location.hash = 'done'; fillDone(); sendStatementBg(r.no, true); }
  catch (e) { toast(e.message); }
}
/** 완료 화면을 먼저 보여주고, 거래명세서 PDF·메일은 뒤에서 마저 처리 (진행 상황을 완료 화면에 표시) */
async function sendStatementBg(no, cancel) {
  const el = $('dMail'); const doc = cancel ? '취소 안내' : '거래명세서';
  const show = (st, txt) => { el.className = 'mailst ' + st; el.innerHTML = `<i></i><span>${txt}</span>`; };
  show('ing', `${doc}를 보내고 있어요`);
  for (let i = 0; i < 2; i++) {
    try {
      const r = await api('issueStatement', { no }, { quiet: true });
      const t = new Date(); const hhmm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      if (/카톡\+메일 발송/.test(r.send)) return show('ok', `${doc} 카카오톡·메일 발송 완료 · ${hhmm}`);
      if (/카톡 발송/.test(r.send)) return show('ok', `${doc} 카카오톡 발송 완료 · ${hhmm}`);
      if (/메일 발송/.test(r.send)) return show('ok', `${doc} 메일 발송 완료 · ${hhmm}`);
      if (/미사용/.test(r.send)) return show('ok', cancel ? '취소가 반영됐어요' : '거래명세서가 준비됐어요 · 아래에서 바로 볼 수 있어요');
      if (!r.done) { await new Promise(z => setTimeout(z, 4000)); continue; }
      return show('wait', cancel ? '취소 안내가 몇 분 안에 도착해요' : '안내가 몇 분 안에 도착해요 · 명세서는 지금 바로 볼 수 있어요');
    } catch (e) { await new Promise(z => setTimeout(z, 3000)); }
  }
  show('wait', cancel ? '취소 안내가 몇 분 안에 도착해요' : '안내가 몇 분 안에 도착해요 · 명세서는 지금 바로 볼 수 있어요');
}
$('ocard').addEventListener('click', e => { const id = e.target.id;
  if (id === 'ocMod') startEdit();
  if (id === 'ocDoc') openStmt(OPEN.no);
  if (id === 'ocCan') $('ocAsk').hidden = false;
  if (id === 'ocCanNo') $('ocAsk').hidden = true;
  if (id === 'ocCanOk') doCancel(OPEN.no);
  if (id === 'ocStop') { mode = 'add'; clearQ(); paint(); syncCard(); }
});
$('oNext').addEventListener('click', () => { location.hash = 'confirm'; });
function previewLines() {
  if (mode === 'add' && OPEN) { const m = {}; OPEN.lines.forEach(l => m[l.code] = l.qty); for (const [k, n] of Object.entries(qty)) m[k] = (m[k] || 0) + n; return m; }
  return Object.assign({}, qty);
}
function fillConfirm() {
  confirmRid = null;
  if (!Object.keys(qty).length) { location.hash = 'order'; return; }
  const fin = linesOf(previewLines());
  $('cTitle').textContent = { new: '발주 내용을 확인해 주세요', add: '기존 발주에 추가할 내용을 확인해 주세요', edit: '수정할 발주 내용을 확인해 주세요' }[mode];
  const D = OPEN && mode !== 'new' ? OPEN.D : SH.D;
  $('cDue').textContent = `발주일 ${md(D)} · ${SUP.발주마감시간 || '21:00'} 마감` + (OPEN && mode !== 'new' ? ` · 주문번호 ${OPEN.no}` : '');
  const grp = [...new Set(fin.map(l => l.it['카테고리']))];
  $('cLines').innerHTML = grp.map(g => `<div class="cg">${esc(g)} · ${SHIP[shipKey(g)]()}</div>` + fin.filter(l => l.it['카테고리'] === g).map(l => {
    const add = mode === 'add' && qty[l.it.id] ? `<i class="addtag">+${qty[l.it.id]} 추가</i>` : '';
    return `<div class="cl"><b>${esc(l.it['원산지'])} ${esc(fullName(l.it))}${add}</b><em>${l.it.kg ? '약 ' : ''}${won(l.sup)}원</em><span>${l.it.kg ? `${l.n}${esc(l.it['규격'] || '개')} · ${won(l.it['단가'])}원/kg × 예상 ${kg3(l.it['기준중량'] * l.n)}kg` : `${esc(l.it['규격'])} · ${won(l.it['단가'])}원 × ${l.n}${esc(l.it['판매단위'])}`}</span></div>`; }).join('')).join('')
    + (fin.some(l => l.it.kg) ? '<p class="kgnote">kg 정산 품목은 예상 중량 기준 금액이에요. 포장할 때 실제 중량으로 확정해 거래명세서를 다시 보내드려요.</p>' : '');
  const sup = fin.reduce((s, l) => s + l.sup, 0), vat = fin.reduce((s, l) => s + l.vat, 0);
  $('cSup').textContent = won(sup) + '원'; $('cVat').textContent = vat ? won(vat) + '원' : '면세'; $('cTot').textContent = (fin.some(l => l.it.kg) ? '약 ' : '') + won(sup + vat) + '원';
  $('cShip').textContent = ME ? (ME.ship || ME.addr) : ''; $('cRecv').textContent = ME ? `${ME.mgr || ''} · ${ME.tel || ''}` : ''; $('cChan').textContent = ME ? ME.channel : '';
  $('cOk').textContent = { new: '발주 확정', add: '추가 확정', edit: '수정 확정' }[mode];
}
let confirmRid = null;
$('cOk').addEventListener('click', async () => {
  const items = Object.entries(qty).filter(([, n]) => n > 0).map(([code, n]) => ({ code, qty: n }));
  confirmRid = confirmRid || newRid();   // 응답이 끊겨 다시 눌러도 같은 요청으로 처리돼요 (중복 발주 없음)
  try {
    if (mode === 'edit') {
      const r = await api('editOrder', { no: OPEN.no, items, rid: confirmRid }, { msg: '수정하고 있어요' }); lastResult = { kind: 'edit', order: r };
    } else {
      const r = await api('placeOrder', { items, note: $('cNote').value, rid: confirmRid }, { msg: '발주를 접수하고 있어요' }); lastResult = { kind: r.merged ? 'add' : 'new', order: r.order };
    }
    confirmRid = null;
    clearQ(); $('cNote').value = ''; mode = 'add'; OPEN = lastResult.order; location.hash = 'done'; fillDone();
    sendStatementBg(lastResult.order.no);
  } catch (e) { toast(e.message); }
});
function fillDone() {
  if (!lastResult) { location.hash = 'order'; return; }
  const o = lastResult.order; const c = lastResult.kind === 'cancel';
  $('dTitle').textContent = c ? '발주가 취소되었습니다' : { new: '발주가 완료되었습니다', add: '기존 발주에 추가되었습니다', edit: '발주가 수정되었습니다' }[lastResult.kind];
  const ch = ME && ME.channel ? ME.channel.replace('+', '과 ') : '이메일';
  $('dLead').innerHTML = c ? `취소 안내를 <b>${esc(ch)}</b>로 보내드려요.` : `${lastResult.kind === 'new' ? '' : '수정된 '}거래명세서를 <b>${esc(ch)}</b>로 보내드려요.`;
  const cats = [...new Set((o.lines || []).map(l => shipKey(l.cat)))];
  const sc = o.schedule || SH;
  const rows = [['주문번호', o.no], ['발주일', md(o.D)], ...(c ? [] : cats).map(k => [k, k === '수산' ? `${md(sc.ship)} 발송, ${md(sc.arr)} 도착` : `${md(sc.fruit)} 오전 6시 이전 도착`]), ['품목', (o.count || 0) + '개'], ['합계', won(o.total) + '원'], ['상태', c ? '취소' : '접수']];
  $('dSum').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  $('dLimit').textContent = `${md(o.D)} ${SUP.발주마감시간 || '21:00'} 마감 전까지 수정·취소할 수 있어요`;
  $('dEdit').hidden = c || !o.editable; $('dDoc').hidden = c; $('dAsk').hidden = true; $('dDocMsg').textContent = '';
  $('dNew').textContent = c ? '새 발주하기' : '품목 추가하기';
  if (c) { OPEN = null; mode = 'new'; }
}
$('dDoc').addEventListener('click', () => lastResult && openStmt(lastResult.order.no));
$('dMod').addEventListener('click', () => { OPEN = lastResult.order; startEdit(); });
$('dCan').addEventListener('click', () => { $('dAsk').hidden = false; });
$('dCanNo').addEventListener('click', () => { $('dAsk').hidden = true; });
$('dCanOk').addEventListener('click', () => doCancel(lastResult.order.no));
$('dNew').addEventListener('click', () => { clearQ(); });
['logout', 'logout2'].forEach(id => $(id).addEventListener('click', e => { e.preventDefault(); logout(); }));

// ───────── 내 거래내역 ─────────
let hm = new Date(); hm = new Date(hm.getFullYear(), hm.getMonth(), 1);
let HIST = null;
const ST = { 접수: 'ok', 수정: 'edit', 취소: 'cancel' };
const ymOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
async function renderHist(flashNo) {
  $('mLabel').textContent = `${hm.getFullYear()}년 ${hm.getMonth() + 1}월`;
  try { HIST = await api('history', { ym: ymOf(hm) }); } catch (e) { toast(e.message); return; }
  const now = new Date(); const curM = ymOf(hm) === ymOf(now);
  $('mSum').innerHTML = `<small>${hm.getMonth() + 1}월 거래 ${HIST.count}건${curM ? ` · ${md(ymdL(now))} 기준` : ''}</small><div class="big">${won(HIST.total)}원</div>
    <div class="hd-a"><button class="btn sub" type="button" id="ledgerView" ${HIST.count ? '' : 'disabled'}>거래원장 보기</button><button class="btn main" type="button" id="ledgerSend" ${HIST.count ? '' : 'disabled'}>거래원장 받기</button></div>`;
  $('hList').innerHTML = HIST.orders.length ? HIST.orders.map(o => `<div class="card hday ${o.status === '취소' ? 'cx' : ''}" id="h-${esc(o.no)}">
      <div class="hd-h"><b>${md(o.D)}<span class="st ${ST[o.status] || 'ok'}">${esc(o.status)}</span></b><span>${esc(o.no)}</span></div>
      <div class="hd-b"><span>${esc(o.first)}${o.count > 1 ? ` 외 ${o.count - 1}건` : ''}</span><b>${won(o.total)}원</b></div>
      ${o.dedAmt ? `<span class="ded">${esc(o.dedNote)} −${won(o.dedAmt)}원</span>` : ''}
      ${o.pendingWeight ? '<span class="ded">중량 확정 대기 · 예상 금액</span>' : ''}
      ${o.status === '취소' ? '' : o.editable
        ? `<div class="hd-a three"><button class="btn sub" type="button" data-act="view" data-no="${esc(o.no)}">명세서</button><button class="btn sub" type="button" data-act="mod">수정</button><button class="btn sub" type="button" data-act="can" data-no="${esc(o.no)}">취소</button></div>`
        : `<div class="hd-a"><button class="btn sub" type="button" data-act="view" data-no="${esc(o.no)}">명세서 보기</button><button class="btn sub" type="button" data-act="resend" data-no="${esc(o.no)}">다시 받기</button></div>`}
    </div>`).join('') : '<p class="empty">이 달의 거래내역이 없어요</p>';
  $('iSum').hidden = !HIST.items.length;
  $('iSum').innerHTML = `<summary>${hm.getMonth() + 1}월 품목별 합계</summary>` + HIST.items.map(v => `<div class="ir"><div>${esc(v.name)}</div><span>${v.qty}${esc(v.unit)}</span><b>${won(v.amt)}원</b></div>`).join('');
  if (flashNo) { const el = document.getElementById('h-' + flashNo); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); } }
}
$('mPrev').addEventListener('click', () => { hm = new Date(hm.getFullYear(), hm.getMonth() - 1, 1); renderHist(); });
$('mNext').addEventListener('click', () => { hm = new Date(hm.getFullYear(), hm.getMonth() + 1, 1); renderHist(); });
$('mSum').addEventListener('click', async e => {
  if (e.target.id === 'ledgerView') openLedger(ymOf(hm));
  if (e.target.id === 'ledgerSend') { try { const r = await api('sendLedger', { ym: ymOf(hm) }); toast(r.sent ? `${hm.getMonth() + 1}월 거래원장을 이메일로 보냈어요` : '이메일 수신을 선택하지 않아 발송하지 않았어요'); } catch (er) { toast(er.message); } }
});
$('hList').addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return; const a = b.dataset.act;
  if (a === 'view') openStmt(b.dataset.no);
  if (a === 'resend') { try { const r = await api('resendStatement', { no: b.dataset.no }); toast(/발송/.test(r.send) ? '거래명세서를 이메일로 다시 보냈어요' : '이메일 수신을 선택하지 않아 발송하지 않았어요'); } catch (er) { toast(er.message); } }
  if (a === 'mod') { await enterOrder(); startEdit(); }
  if (a === 'can') { if (b.dataset.sure) doCancel(b.dataset.no); else { b.dataset.sure = '1'; b.textContent = '정말 취소'; b.classList.add('danger'); } }
});
$('dFind').addEventListener('change', async e => {
  const v = e.target.value; $('dFindMsg').textContent = ''; if (!v) return;
  const [y, m, d] = v.split('-').map(Number); hm = new Date(y, m - 1, 1);
  await renderHist(); const hit = HIST && HIST.orders.find(x => x.D === v);
  if (hit) renderHist(hit.no); else $('dFindMsg').textContent = `${m}/${d}에는 거래내역이 없어요`;
});

// ───────── 거래명세서 · 거래원장 ─────────
let docOrig = false, docBackTo = '#history';
const splitNm = n => { const i = String(n).lastIndexOf(' / '); return i < 0 ? [n, ''] : [n.slice(0, i), n.slice(i + 3)]; };
const orgB = o => o ? `<span class="org ${o === '국내산' ? 'kr' : 'im'}">${esc(o)}</span>` : '';
function headTable(S, C) {
  return `<div class="ptw"><table class="pt"><colgroup><col style="width:24px"><col style="width:72px"><col><col style="width:56px"><col><col style="width:24px"><col style="width:72px"><col><col style="width:56px"><col></colgroup>
 <tr><td class="v" rowspan="5">공<br>급<br>자</td><td class="k">사업자번호</td><td colspan="3">${esc(S.사업자번호)}</td><td class="v" rowspan="5">공<br>급<br>받<br>는<br>자</td><td class="k">사업자번호</td><td colspan="3">${esc(C.biz)}</td></tr>
 <tr><td class="k">상호</td><td>${esc(S.상호)}</td><td class="k">대표자</td><td>${esc(S.대표자)}</td><td class="k">상호</td><td>${esc(C.name)}</td><td class="k">대표자</td><td>${esc(C.ceo)}</td></tr>
 <tr><td class="k">주소</td><td colspan="3">${esc(S.주소)}</td><td class="k">주소</td><td colspan="3">${esc(C.addr)}</td></tr>
 <tr><td class="k">업태</td><td>${esc(S.업태)}</td><td class="k">종목</td><td>${esc(S.종목)}</td><td class="k">업태</td><td>${esc(C.type)}</td><td class="k">종목</td><td>${esc(C.item)}</td></tr>
 <tr><td class="k">전화번호</td><td>${esc(S.전화번호)}</td><td class="k">FAX/<br>EMAIL</td><td class="em">${esc(S.이메일)}</td><td class="k">전화번호</td><td>${esc(C.tel)}</td><td class="k">FAX/<br>EMAIL</td><td class="em">${esc(C.mail)}</td></tr>
 </table><img src="stamp.png" alt="도장"></div>`;
}
const TH = '<tr><th style="width:34px">순번</th><th style="width:78px">날짜</th><th>품명</th><th style="width:80px">규격</th><th style="width:38px">수량</th><th style="width:62px">단가</th><th style="width:70px">공급가</th><th style="width:48px">부가세</th><th style="width:74px">합계액</th></tr>';
const trOf = (r, i, D) => `<tr class="${r.minus ? 'mi' : ''}"><td>${i}</td><td>${esc(D)}</td><td>${esc(r.name)}</td><td>${esc(r.spec)}</td><td>${r.qty === '' ? '' : esc(r.qty)}</td><td class="r">${r.price ? won(r.price) : ''}</td><td class="r">${won(r.sup)}</td><td class="r">${r.vat ? won(r.vat) : ''}</td><td class="r">${won(r.total)}</td></tr>`;
const lnHTML = r => r.minus ? `<div class="dln minus"><b>${esc(r.name)}</b><em>−${won(-r.total)}원</em><span>차감</span></div>`
  : (([n, o]) => `<div class="dln"><b>${orgB(o)}${esc(n)}</b><em>${won(r.sup)}원</em><span>${r.kg ? `${esc(r.spec)} · ${won(r.price)}원/kg × ${esc(r.qty)}kg` : `${esc(r.spec)} · ${won(r.price)}원 × ${esc(r.qty)}박스`}</span></div>`)(splitNm(r.name));
const bankCard = S => `<div class="card"><div class="dsec">입금 계좌</div>${esc(S.은행)} ${esc(S.계좌번호)}<br><span style="font-size:13px;color:var(--sub)">예금주 ${esc(S.예금주)}</span></div>`;
const custCard = C => `<div class="card"><div class="dsec">공급받는자</div><dl class="dkv"><dt>상호</dt><dd><b>${esc(C.store || C.name)}</b></dd><dt>사업자번호</dt><dd>${esc(C.biz)}</dd><dt>대표자</dt><dd>${esc(C.ceo)}</dd><dt>주소</dt><dd>${esc(C.addr)}</dd></dl></div>`;
async function openStmt(no, sTok) {
  let d; try { d = await api('statement', sTok ? { s: sTok, token: '' } : { no }); } catch (e) { toast(e.message); return; }
  docBackTo = sTok ? '#' : (location.hash || '#history');
  const rows = d.lines.map(l => l).concat(d.deds.map(x => ({ name: x.note, spec: '', qty: '', price: '', sup: -x.amt, vat: 0, total: -x.amt, minus: true })));
  const cx = d.status === '취소';
  const tag = cx ? ' · <b>취소</b>' : d.status === '수정' ? ' · <b>수정본</b>' : '';
  $('docCard').innerHTML = `<div class="${cx ? 'cxmark' : ''}"><div class="dh"><h1>거래명세서</h1><span>No. ${esc(d.no)}</span></div>
   <p class="dsub">발주일 ${esc(d.D)}(${DW[dOf(d.D).getDay()]}) · ${esc(d.sup.상호.split(' (')[0])} 발행${tag}</p>
   <div class="card"><div style="font-size:13px;color:var(--sub)">합계${d.totals.vat ? '' : ' (면세)'}${d.pendingWeight ? ' · 중량 확정 전 예상 금액' : ''}</div><div class="dbig">${won(d.totals.total)}원</div></div>${custCard(d.cust)}
   <div class="card"><div class="dsec">품목 ${d.lines.length}개</div>${rows.map(lnHTML).join('')}
   <dl class="dsum"><dt>공급가</dt><dd>${won(d.totals.sup)}원</dd><dt>부가세</dt><dd>${d.totals.vat ? won(d.totals.vat) + '원' : '면세'}</dd><dt class="g">합계</dt><dd class="g">${won(d.totals.total)}원</dd></dl></div>${bankCard(d.sup)}</div>`;
  $('docPaper').className = 'paper' + (cx ? ' cxmark' : '');
  $('docPaper').innerHTML = `<h1>거래명세서</h1><div class="no">No. ${esc(d.no)}${d.status === '수정' ? ' (수정본)' : ''} · 발행 ${esc(d.D)}</div>${headTable(d.sup, d.cust)}
   <div class="ptot"><span>총 액 :</span><span>${won(d.totals.total)}</span></div><table class="pit">${TH}${rows.map((r, i) => trOf(r, i + 1, d.D)).join('')}</table>
   <div class="pbank">${esc(d.sup.은행)} / ${esc(d.sup.계좌번호)} / ${esc(d.sup.예금주)}</div>`;
  showDoc('거래명세서_' + d.no);
}
async function openLedger(ym) {
  let d; try { d = await api('ledger', { ym }); } catch (e) { toast(e.message); return; }
  docBackTo = '#history';
  const [y, m] = ym.split('-').map(Number); const label = `${y}년 ${m}월`;
  const last = d.days.length ? d.days[d.days.length - 1].D : '';
  $('docCard').innerHTML = `<div class="dh"><h1>거래원장</h1><span>${label}</span></div>
   <p class="dsub">${esc(d.cust.store || d.cust.name)} · ${d.days.length ? `${md(d.days[0].D)} ~ ${md(last)} · 거래일 ${d.days.length}일` : '거래 없음'}</p>
   <div class="card"><div style="font-size:13px;color:var(--sub)">${m}월 합계</div><div class="dbig">${won(d.totals.total)}원</div></div>
   <div class="card">${d.days.map(day => `<div class="dday"><span>${md(day.D)}</span></div>${day.rows.map(lnHTML).join('')}<div class="dsubt"><span>일자 소계</span><b>${won(day.sub)}원</b></div>`).join('')}
   <dl class="dsum"><dt>공급가</dt><dd>${won(d.totals.total - d.totals.vat)}원</dd><dt>부가세</dt><dd>${d.totals.vat ? won(d.totals.vat) + '원' : '면세'}</dd><dt class="g">${m}월 합계</dt><dd class="g">${won(d.totals.total)}원</dd></dl></div>${bankCard(d.sup)}`;
  let i = 0; $('docPaper').className = 'paper';
  $('docPaper').innerHTML = `<h1>거래원장</h1><div class="no">${label} · ${d.days.length ? `${d.days[0].D} ~ ${last}` : ''} · 발행 ${ymdL(new Date())}</div>${headTable(d.sup, d.cust)}
   <div class="ptot"><span>${m}월 총 액 :</span><span>${won(d.totals.total)}</span></div>
   <table class="pit">${TH}${d.days.map(day => day.rows.map(r => trOf(r, ++i, day.D)).join('') + `<tr class="pst"><td colspan="6">${esc(day.D)} 소계</td><td class="r">${won(day.sub)}</td><td></td><td class="r">${won(day.sub)}</td></tr>`).join('')}
   <tr class="gt"><td colspan="6">${m}월 합계</td><td class="r">${won(d.totals.total)}</td><td></td><td class="r">${won(d.totals.total)}</td></tr></table>
   <div class="pbank">${esc(d.sup.은행)} / ${esc(d.sup.계좌번호)} / ${esc(d.sup.예금주)}</div>`;
  showDoc(`거래원장_${ym}`);
}
let docName = '문서';
function fitPaper() { if ($('docOrig').hidden) return; const f = $('docFit'), p = $('docPaper'); const s = Math.min(1, f.clientWidth / 794); p.style.transform = `scale(${s})`; f.style.height = p.offsetHeight * s + 'px'; }
function paintDoc() { $('docCard').hidden = docOrig; $('docOrig').hidden = !docOrig; $('docToggle').textContent = docOrig ? '요약 화면으로 보기' : '원본 양식(A4) 보기'; fitPaper(); }
function showDoc(name) { docName = name; docOrig = false; $('docBack').setAttribute('href', docBackTo); location.hash = 'doc'; setTimeout(() => { paintDoc(); window.scrollTo(0, 0); }, 0); }
$('docToggle').addEventListener('click', () => { docOrig = !docOrig; paintDoc(); window.scrollTo(0, 0); });
window.addEventListener('resize', fitPaper);
// 이미지 저장: 보고 있는 화면 그대로 (html2canvas)
$('docImg').addEventListener('click', async () => {
  if (!window.html2canvas) { toast('잠시 후 다시 눌러주세요'); return; }
  busy(true);
  try {
    let target = $('docCard');
    if (docOrig) { target = $('docPaper').cloneNode(true); target.style.transform = 'none'; target.style.position = 'fixed'; target.style.left = '-10000px'; document.body.appendChild(target); }
    const cv = await html2canvas(target, { scale: 2, backgroundColor: '#ffffff' });
    if (docOrig) target.remove();
    const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = docName + '.png'; a.click();
  } catch (_) { toast('이미지를 만들지 못했어요'); } finally { busy(false); }
});
// PDF 저장: A4 원본을 인쇄 → "PDF로 저장"
$('docPdf').addEventListener('click', () => { docOrig = true; paintDoc(); document.body.classList.add('printing'); setTimeout(() => { window.print(); document.body.classList.remove('printing'); }, 100); });

// ───────── 시작 ─────────
(async function init() {
  const params = new URLSearchParams(location.search);
  if (!location.hash) document.querySelectorAll('.view').forEach(el => el.hidden = el.id !== 'v-price');
  try { await loadCatalog(); } catch (e) { $('list').innerHTML = `<p class="empty">${esc(e.message || '단가표를 불러오지 못했어요')}</p>`; }
  if (params.get('s')) { await openStmt(null, params.get('s')); history.replaceState(null, '', location.pathname + '#doc'); return; }
  route();
})();
}
