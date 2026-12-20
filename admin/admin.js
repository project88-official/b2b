// frame: 다른 사이트 안에 관리자 화면이 끼워져 열리는 것 차단
if (window.top !== window.self) { try { window.top.location = window.location.href; } catch (_) { document.documentElement.innerHTML = ''; } }
{
const CFG = window.P88 || {};
const API_URL = CFG.API_URL;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = n => Number(n || 0).toLocaleString('ko-KR');
const DW = ['일', '월', '화', '수', '목', '금', '토'];
const dOf = ymd => { const [y, m, d] = String(ymd).split('-').map(Number); return new Date(y, m - 1, d); };
const md = ymd => { const d = dOf(ymd); return `${d.getMonth() + 1}/${d.getDate()}(${DW[d.getDay()]})`; };
const ymdL = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDay = (ymd, n) => { const d = dOf(ymd); d.setDate(d.getDate() + n); return ymdL(d); };
const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600); };
const busy = on => { $('busy').hidden = !on; };
const orgTag = o => o ? `<span class="org ${o === '국내산' ? 'kr' : 'im'}">${esc(o)}</span>` : '';
const splitNm = n => { const i = String(n).lastIndexOf(' / '); return i < 0 ? [n, ''] : [n.slice(0, i), n.slice(i + 3)]; };
const kg3 = x => Math.round(x * 1000) / 1000;
const floor100 = x => Math.floor(Math.round(x * 1000) / 1000 / 100) * 100;   // 소수 오차만 정리하고 100원 미만 절사
const estSup = (p, n) => p.basis === 'kg' ? floor100(p.price * kg3((p.std || 0) * n)) : p.price * n;
const wLabel = l => l.basis !== 'kg' ? `${l.qty}박스` : l.wstate === '확정' ? `${l.qty}${esc(l.spec || '개')} · ${kg3(l.weight)}kg` : `${l.qty}${esc(l.spec || '개')} · 중량 대기`;
const nmHTML = n => { const [a, o] = splitNm(n); return orgTag(o) + esc(a); };

// ── 로그인 정보 ──
const store = {
  get(k) { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch (_) { return null; } },
  set(k, v, keep) { try { (keep ? localStorage : sessionStorage).setItem(k, v); (keep ? sessionStorage : localStorage).removeItem(k); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (_) {} },
};
let TOKEN = store.get('p88_admin') || '';
async function api(action, body = {}, quiet) {
  if (!API_URL) throw new Error('API 주소가 설정되지 않았어요');
  if (!quiet) busy(true);
  try {
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, token: TOKEN }, body)) });
    const j = await res.json();
    if (!j.ok) { if (j.code === 'AUTH') showLogin(); const e = new Error(j.error || '문제가 생겼어요'); e.code = j.code; throw e; }
    return j.data;
  } catch (e) { if (String(e.message).includes('Failed to fetch')) e.message = '연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요'; throw e; }
  finally { if (!quiet) busy(false); }
}

// ── 상태 ──
let sel = '', tab = 'sum', DATA = null;
const VIEW = { sum: renderSum, ord: renderOrd, out: renderOut, cus: renderCus, acc: renderAcc };
async function load(D) {
  try { DATA = await api('adminData', { date: D || sel }); sel = DATA.date; renderAll(); }
  catch (e) { toast(e.message); }
}
const setDate = D => load(D);
$('dPrev').onclick = () => setDate(addDay(sel, -1));
$('dNext').onclick = () => setDate(addDay(sel, 1));
$('dToday').onclick = () => setDate(DATA.today);
$('dPick').onchange = e => { if (e.target.value) setDate(e.target.value); };
function renderAll() {
  if (!DATA) return;
  const isT = sel === DATA.today;
  $('dLabel').innerHTML = `${md(sel)}${isT ? '<em>오늘</em>' : ''}`; $('dToday').hidden = isT; $('dPick').value = sel;
  const pend = DATA.pending.filter(p => p.status === '대기').length; $('badge').hidden = !pend; $('badge').textContent = pend;
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.t === tab));
  $('main').innerHTML = VIEW[tab](); window.scrollTo(0, 0);
}
function route() { const h = location.hash.slice(1); if (VIEW[h]) { tab = h; if (!$('vApp').hidden) renderAll(); } }
window.addEventListener('hashchange', route);
const live = () => DATA.orders.filter(o => o.status !== '취소');
const shipKey = cat => cat === '수산' ? '수산' : '과일';
// 출고 대상: 과일은 같은 날 도착, 수산은 같은 날 발송되는 주문 전부 (주말 발주분 포함)
const outList = k => (DATA.out || []).filter(o => k === '수산' ? o.outS : o.outF);
const odTag = o => o.D !== sel ? ` <small style="color:var(--sub)">(${md(o.D)} 발주)</small>` : '';

// ── ① 요약 ──
function renderSum() {
  const O = DATA.orders, V = live(), s = DATA.schedule;
  const boxes = k => outList(k).reduce((a, o) => a + o.lines.filter(l => shipKey(l.cat) === k).reduce((x, l) => x + l.qty, 0), 0);
  const isT = sel === DATA.today; const [ch, cm] = DATA.cutoff.split(':').map(Number);
  let cut;
  if (isT) { const n = new Date(); const left = ch * 60 + cm - (n.getHours() * 60 + n.getMinutes()); cut = left > 0 ? `<b>${Math.floor(left / 60)}시간 ${left % 60}분</b><i>${DATA.cutoff} 마감까지</i>` : `<b>마감</b><i>이후 발주는 내일 발주로 접수 중</i>`; }
  else cut = `<b>${sel < DATA.today ? '마감' : '예정'}</b><i>${md(sel)} ${DATA.cutoff} 마감</i>`;
  const fail = V.filter(o => /실패/.test(o.send)).length; const pend = DATA.pending.filter(p => p.status === '대기').length;
  return `<h2>${md(sel)} 요약</h2>
  <div class="grid2">
    <a class="stat wide" href="#ord"><small>발주</small><b>${V.length}건 · ${won(V.reduce((a, o) => a + o.total, 0))}원</b><i>취소 ${O.length - V.length}건 제외</i></a>
    <div class="stat ${isT && cut.includes('시간') ? 'hot' : ''}"><small>발주 마감</small>${cut}</div>
    <a class="stat ${pend ? 'hot' : ''}" href="#cus"><small>등록 승인 대기</small><b>${pend}건</b><i>날짜 무관 전체</i></a>
    <a class="stat" href="#out"><small>과일 출고</small><b>${boxes('과일')}박스</b><i>${md(s.fruit)} 오전 6시 이전 도착</i></a>
    <a class="stat" href="#out"><small>수산 출고</small><b>${boxes('수산')}박스</b><i>${md(s.ship)} 택배 발송</i></a>
    ${DATA.pendingWeights.length ? `<a class="stat wide hot" href="#out" data-wgo="${esc(DATA.pendingWeights[0].D)}"><small>중량 입력 대기 (kg 정산)</small><b>${DATA.pendingWeights.reduce((a, x) => a + x.n, 0)}건</b><i>${DATA.pendingWeights.map(x => `${md(x.D)} ${esc(x.name)}`).slice(0, 3).join(' · ')}</i></a>` : ''}
    <a class="stat wide ${fail ? 'hot' : ''}" href="#ord"><small>명세서 발송 실패</small><b>${fail}건</b><i>${fail ? '발주 탭에서 다시 보낼 수 있어요' : '모두 정상 발송됐어요'}</i></a>
  </div>`;
}

// ── ② 발주 ──
const ST = { 접수: '<span class="tg g">접수</span>', 수정: '<span class="tg o">수정됨</span>', 취소: '<span class="tg">취소</span>' };
function ordCard(o) {
  const cx = o.status === '취소'; const failed = /실패/.test(o.send);
  return `<div class="card ord ${cx ? 'cx' : ''}">
   <div class="oh" data-tog>
     <b>${esc(o.cust.name)}</b><div class="amt">${won(o.total)}원</div>
     <small>${esc(o.time)} · ${esc(o.no)}</small><small style="text-align:right">${o.lines.length}개 품목</small>
     <div class="tags">${ST[o.status] || ''}${o.proxy ? '<span class="tg">대리 발주</span>' : ''}${cx ? '' : failed ? '<span class="tg r">명세서 발송 실패</span>' : /준비|발송 중/.test(o.send) ? '<span class="tg">명세서 보내는 중</span>' : o.send ? '<span class="tg g">명세서 발송됨</span>' : ''}${o.note ? '<span class="tg o">요청사항</span>' : ''}${o.dedAmt ? '<span class="tg o">차감 적용</span>' : ''}${o.pendingWeight ? '<span class="tg r">중량 대기</span>' : ''}</div>
   </div>
   <div class="ob" hidden>
     ${o.lines.map(l => `<div class="ln"><div>${nmHTML(l.name)}</div><span>${wLabel(l)}</span><b>${won(l.sup)}원</b></div>`).join('')}
     ${o.deds.map(d => `<div class="ln"><div>${esc(d.note)}</div><span></span><b style="color:var(--acc)">−${won(d.amt)}원</b></div>`).join('')}
     ${o.note ? `<div class="note">요청사항 · ${esc(o.note)}</div>` : ''}
     ${o.send ? `<div class="note" style="background:transparent;padding:4px 0;color:var(--sub)">발송 · ${esc(o.send)}</div>` : ''}
     <div class="row2"><button class="btn sub" data-a="view" data-no="${esc(o.no)}">명세서 보기</button><button class="btn ${failed ? 'main' : 'sub'}" data-a="resend" data-no="${esc(o.no)}">${failed ? '재발송' : '다시 보내기'}</button></div>
     ${o.editable ? `<button class="btn sub full" style="margin-top:8px" data-a="cancel" data-no="${esc(o.no)}">발주 취소</button>` : ''}
   </div></div>`;
}
function renderOrd() {
  const O = DATA.orders;
  return `<h2>${md(sel)} 발주<span>${O.length}건 · 들어온 순서</span></h2>
  <button class="btn main full" id="proxyBtn">+ 대리 발주 입력</button>
  <p class="hintp">대리 발주는 지금 접수 중인 발주일로 들어가요</p>
  <div style="margin-top:12px">${O.length ? O.map(ordCard).join('') : '<p class="empty">이 날짜의 발주가 없어요</p>'}</div>`;
}

// ── ③ 출고 ──
function aggOf(k) {
  const m = {};
  outList(k).forEach(o => o.lines.filter(l => shipKey(l.cat) === k).forEach(l => { const a = m[l.code] || (m[l.code] = { name: l.name, spec: l.spec, n: 0, c: new Set() }); a.n += l.qty; a.c.add(o.cust.name); }));
  return Object.entries(m).sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x[1]);
}
const dlist = k => outList(k);
function renderOut() {
  const s = DATA.schedule;
  const aggHTML = A => A.length ? A.map(a => `<div class="ag"><b>${nmHTML(a.name)}</b><div class="n">${a.n}박스</div><small>${esc(a.spec)} · ${a.c.size}곳</small></div>`).join('') : '<p class="empty">출고할 품목이 없어요</p>';
  const dHTML = k => { const L = dlist(k); return L.length ? L.map((o, i) => `<div class="dl"><div class="no">${i + 1}</div><b>${esc(o.cust.name)}${odTag(o)}</b><span>${esc(o.cust.addr)} · ${esc(o.cust.tel)}</span>
     <span>${o.lines.filter(l => shipKey(l.cat) === k).map(l => `${esc(splitNm(l.name)[0])} ${l.qty}`).join(' · ')}</span>${(o.cust.access || o.note) ? `<em>${[o.cust.access, o.note ? '요청 · ' + o.note : ''].filter(Boolean).map(esc).join('<br>')}</em>` : '<span></span>'}</div>`).join('') : '<p class="empty">배송할 거래처가 없어요</p>'; };
  return `<h2>출고<span>${md(sel)} 발주 기준 · 주말 발주분 함께 표시</span></h2>
  <div class="card" style="background:var(--pale);border-color:transparent;font-size:15px">과일 <b class="ok">${md(s.fruit)} 오전 6시 이전 도착</b><br>수산 <b class="ok">${md(s.ship)} 발송, ${md(s.arr)} 도착</b></div>
  <div class="card"><div class="sec">A. 출고 집계 · 과일 ${md(s.fruit)} 도착분<button class="btn sub" data-copy="aggF">텍스트 복사</button></div>${aggHTML(aggOf('과일'))}
    <div class="sec">A. 출고 집계 · 수산 ${md(s.ship)} 발송분<button class="btn sub" data-copy="aggS">텍스트 복사</button></div>${aggHTML(aggOf('수산'))}</div>
  <div class="card"><div class="sec">B. 과일 배송 리스트<button class="btn sub" data-copy="dF">텍스트 복사</button></div>${dHTML('과일')}</div>
  <div class="card"><div class="sec">B. 수산 택배 리스트<button class="btn sub" data-copy="dS">텍스트 복사</button></div>${dHTML('수산')}</div>
  ${weightHTML()}`;
}
function weightHTML() {
  const L = []; (DATA.out || []).forEach(o => o.lines.filter(l => l.basis === 'kg' && (shipKey(l.cat) === '수산' ? o.outS : o.outF)).forEach(l => L.push({ o, l })));
  if (!L.length) return '';
  return `<div class="card"><div class="sec">C. 중량 입력 · kg 정산<span style="font-size:12px;color:var(--sub);font-weight:400">주문의 kg 품목을 모두 저장하면 확정 명세서가 자동 발송돼요</span></div>
  ${L.map(({ o, l }) => `<div class="wi"><div><b>${esc(o.cust.name)}</b>${odTag(o)} · ${nmHTML(l.name)}<br><small>${l.qty}${esc(l.spec || '개')} · 예상 ${kg3((l.std || 0) * l.qty)}kg · ${won(l.price)}원/kg${l.wstate === '확정' ? ` · <b class="ok">확정 ${kg3(l.weight)}kg</b>` : ''}</small></div>
    <div class="wrow"><input type="number" inputmode="decimal" step="0.001" min="0" placeholder="실중량 kg" value="${l.wstate === '확정' ? kg3(l.weight) : ''}" data-wkg="${esc(o.no)}|${esc(l.code)}"><span class="wamt" data-wamt="${esc(o.no)}|${esc(l.code)}" data-price="${l.price}"></span>
    <button class="btn ${l.wstate === '확정' ? 'sub' : 'main'}" data-wsave="${esc(o.no)}|${esc(l.code)}">${l.wstate === '확정' ? '다시 저장' : '저장'}</button></div></div>`).join('')}</div>`;
}
function copyText(kind) {
  const s = DATA.schedule; const k = kind.endsWith('F') ? '과일' : '수산';
  if (kind.startsWith('agg')) return `[${k} ${k === '과일' ? md(s.fruit) + ' 도착분' : md(s.ship) + ' 발송분'} 출고 집계]\n` + aggOf(k).map(a => `- ${a.name} ${a.n}박스`).join('\n');
  return `[${k === '과일' ? md(s.fruit) + ' 오전 6시 이전 배송' : md(s.ship) + ' 택배 발송'}]\n` + dlist(k).map((o, i) => `${i + 1}. ${o.cust.name}\n   ${o.cust.addr} / ${o.cust.tel}\n   ${o.lines.filter(l => shipKey(l.cat) === k).map(l => splitNm(l.name)[0] + ' ' + l.qty).join(', ')}${o.cust.access ? '\n   출입: ' + o.cust.access : ''}${o.note ? '\n   요청: ' + o.note : ''}`).join('\n');
}

// ── ④ 거래처 ──
const FIX = [['서류 사진 흐림', '사업자등록증 사진이 흐려서 내용 확인이 어려워요. 선명한 사진이나 PDF로 다시 올려주세요.'],
  ['사업자번호 불일치', '입력하신 사업자등록번호와 사업자등록증의 번호가 달라요. 확인 후 다시 입력해 주세요.'],
  ['통장 사본 누락', '통장 사본이 첨부되지 않았어요. 통장 사본을 올려주세요.'],
  ['주소 확인 필요', '배송지 주소를 정확히 확인하기 어려워요. 상세 주소(동·호수, 층)를 입력해 주세요.']];
let cq = '';
function renderCus() {
  const P = DATA.pending.filter(p => p.status === '대기'), F = DATA.pending.filter(p => p.status === '보완요청');
  const list = DATA.customers.filter(c => !cq || (c.name + c.biz).includes(cq));
  const memoOk = p => /국세청/.test(p.memo || '') ? `<span class="${/계속사업자/.test(p.memo) ? 'ok' : 'warn'}">· ${esc(p.memo)}</span>` : '';
  return `<h2>등록 승인 대기<span>${P.length}건 · 날짜 무관</span></h2>
  ${P.length ? P.map((p, i) => `<div class="card">
    <b style="font-size:17px">${esc(p.store || p.name)}</b>${p.store ? `<small style="color:var(--sub)"> · ${esc(p.name)}</small>` : ''}<dl class="kv">
      <dt>사업자번호</dt><dd>${esc(p.biz)} ${memoOk(p)}</dd>
      <dt>대표자</dt><dd>${esc(p.ceo)}</dd><dt>업태·종목</dt><dd>${esc(p.type)} · ${esc(p.item)}</dd><dt>주소</dt><dd>${esc(p.addr)}</dd>
      <dt>배송지</dt><dd>${esc(p.ship)}</dd><dt>담당자</dt><dd>${esc(p.mgr)} · ${esc(p.tel)}</dd><dt>이메일</dt><dd>${esc(p.mail)}</dd>
      <dt>신청일</dt><dd>${p.applied ? md(p.applied.slice(0, 10)) : '-'}${p.from ? ' · ' + esc(p.from) : ''}</dd></dl>
    <div class="row2">${p.docBiz ? `<a class="btn sub" href="${esc(p.docBiz)}" target="_blank" rel="noopener">사업자등록증 보기</a>` : '<span></span>'}${p.docBank ? `<a class="btn sub" href="${esc(p.docBank)}" target="_blank" rel="noopener">통장 사본 보기</a>` : ''}</div>
    <div class="row2"><button class="btn ok" data-ap="${esc(p.biz)}">승인</button><button class="btn sub" data-fix="${i}">보완 요청</button></div>
    <div data-fixbox="${i}" hidden style="margin-top:10px"><div class="chips">${FIX.map(f => `<button class="chipb" data-fq="${i}" data-txt="${esc(f[1])}">${esc(f[0])}</button>`).join('')}</div><textarea rows="2" placeholder="예) 사업자등록증 사진이 흐려요. 다시 올려주세요"></textarea><button class="btn main full" style="margin-top:8px" data-fixsend="${esc(p.biz)}" data-fi="${i}">보완 요청 보내기</button></div>
  </div>`).join('') : '<p class="empty">승인 대기 중인 신청이 없어요</p>'}
  ${F.length ? `<h2>보완 요청 중<span>${F.length}건 · 거래처가 다시 신청하면 대기로 올라와요</span></h2><div class="card">${F.map(p => `<div class="cust"><b>${esc(p.store || p.name)}</b><span class="tg o">보완 요청</span><small>${esc(p.biz)} · ${esc(p.memo)}</small></div>`).join('')}</div>` : ''}
  <h2>전체 거래처<span>${DATA.customers.length}곳</span></h2>
  <input id="cq" type="search" placeholder="상호 또는 사업자번호 검색" value="${esc(cq)}" style="margin-bottom:10px">
  <div class="card">${list.length ? list.map(c => `<div class="cust"><b>${esc(c.name)}</b><button class="btn sub" data-pin="${esc(c.biz)}" data-pn="${esc(c.name)}">PIN 초기화</button><small>${esc(c.biz)} · 최근 발주 ${c.last ? md(c.last) : '-'}</small></div>`).join('') : '<p class="empty">검색 결과가 없어요</p>'}</div>`;
}

// ── ⑤ 정산 ──
function renderAcc() {
  const M = DATA.month; const m = +M.ym.slice(5);
  const tot = M.rows.reduce((a, r) => a + r.amt, 0), n = M.rows.reduce((a, r) => a + r.n, 0);
  return `<h2>${m}월 정산<span>${md(sel)} 기준</span></h2>
  <div class="grid2"><div class="stat"><small>${m}월 발주</small><b>${n}건</b></div><div class="stat"><small>${m}월 합계</small><b>${won(tot)}원</b></div></div>
  <div class="card" style="margin-top:12px"><div class="sec" style="margin-top:0">거래처별 합계<button class="btn main" id="ledAll" ${M.rows.length && M.ym < DATA.today.slice(0, 7) ? '' : 'disabled'}>${m}월 원장 일괄 발송</button></div>
  ${M.ym >= DATA.today.slice(0, 7) ? `<p class="hint" style="margin:0 0 8px;color:var(--sub);font-size:12px">일괄 발송은 달이 끝난 뒤에 할 수 있어요. 지난달 원장은 위 날짜를 지난달로 옮겨 보내세요</p>` : ''}
  ${M.rows.length ? `<table class="tbl"><tbody>${M.rows.map(r => `<tr><td><b>${esc(r.name)}</b><br><small style="color:var(--sub)">${r.n}건 · ${won(r.amt)}원</small></td><td class="n"><button class="btn sub" data-lv="${esc(r.biz)}">보기</button> <button class="btn sub" data-led="${esc(r.biz)}" data-ln="${esc(r.name)}">발송</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">이 달의 거래가 없어요</p>'}</div>
  <h2>차감 대기<span>다음 발주에 자동 적용</span><button class="btn main r" id="dedNew">+ 차감 등록</button></h2>
  <div class="card">${DATA.deductions.length ? DATA.deductions.map(d => `<div class="cust"><b>${esc(d.name)}</b><button class="btn sub" data-dedx="${esc(d.id)}">취소</button><small>${esc(d.note)} · <b style="color:var(--acc)">−${won(d.amt)}원</b> · 원주문 ${esc(d.orig)}</small></div>`).join('') : '<p class="empty">대기 중인 차감이 없어요</p>'}</div>`;
}

// ── 하단 시트: 대리 발주 / 차감 등록 ──
const openSheet = h => { $('sheetIn').innerHTML = h; $('sheet').hidden = false; };
const closeSheet = () => { $('sheet').hidden = true; };
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet' || e.target.dataset.close !== undefined) closeSheet(); });
let pq = {};
const PNM = p => `${p.name}${p.variety ? ' ' + p.variety : ''} ${p.size}`;
function proxySheet() {
  pq = {};
  if (!DATA.customers.length) { toast('승인된 거래처가 아직 없어요'); return; }
  openSheet(`<h3>대리 발주 입력<button class="btn sub" data-close>닫기</button></h3>
  <label class="f"><span>거래처</span><select id="pc">${DATA.customers.map(c => `<option value="${esc(c.biz)}">${esc(c.name)} · ${esc(c.biz)}</option>`).join('')}</select></label>
  <label class="f"><span>품목 검색</span><input id="pqs" type="search" placeholder="예: 오렌지, 새우"></label>
  <div id="plist">${DATA.products.map(p => `<div class="pi" data-t="${esc(PNM(p) + ' ' + p.origin)}"><div>${orgTag(p.origin)}${esc(PNM(p))}<br><small>${p.basis === 'kg' ? `${won(p.price)}원/kg · 1${esc(p.spec || '개')} 예상 ${p.std || '-'}kg` : `${esc(p.spec)} · ${won(p.price)}원${p.tax === '과세' ? ' + VAT' : ''}`}</small></div>
    <div class="st"><button data-pd="-1" data-pi="${esc(p.code)}">−</button><output data-po="${esc(p.code)}">0</output><button data-pd="1" data-pi="${esc(p.code)}">+</button></div></div>`).join('')}</div>
  <label class="f" style="margin-top:12px"><span>요청사항 <small style="color:var(--sub)">선택</small></span><input id="pnote" maxlength="300" placeholder="전화·카톡으로 받은 메모"></label>
  <button class="btn main full" id="psave" disabled>발주 확정 · 0원</button>
  <p class="hintp">같은 발주일에 이미 발주가 있으면 그 발주에 더해지고, 거래명세서가 자동 발송돼요</p>`);
}
function proxyPaint() {
  const P = Object.fromEntries(DATA.products.map(p => [p.code, p]));
  const t = Object.entries(pq).reduce((a, [id, n]) => { const p = P[id]; const s = estSup(p, n); return a + s + (p.tax === '과세' ? Math.round(s * 0.1) : 0); }, 0);
  document.querySelectorAll('[data-po]').forEach(o => o.textContent = pq[o.dataset.po] || 0);
  $('psave').disabled = !t; $('psave').textContent = `발주 확정 · ${won(t)}원`;
}
let dedOrders = [];
function dedSheet() {
  if (!DATA.customers.length) { toast('승인된 거래처가 아직 없어요'); return; }
  openSheet(`<h3>차감 등록<button class="btn sub" data-close>닫기</button></h3>
  <label class="f"><span>거래처</span><select id="dc">${DATA.customers.map(c => `<option value="${esc(c.biz)}">${esc(c.name)}</option>`).join('')}</select></label>
  <label class="f"><span>원주문</span><select id="do"></select></label>
  <label class="f"><span>품목</span><select id="di"></select></label>
  <div class="pi" style="border:0"><div>차감 수량</div><div class="st"><button data-dd="-1">−</button><output id="dn">1</output><button data-dd="1">+</button></div></div>
  <label class="f"><span>사유</span><input id="dr" maxlength="60" placeholder="예) 무름, 수량 부족"></label>
  <div class="card" style="background:var(--pale);border:0">차감 금액 <b id="damt" style="color:var(--acc)">0원</b><br><small style="color:var(--sub)">이 거래처의 다음 발주에 자동으로 적용돼요</small></div>
  <button class="btn main full" id="dsave" disabled>차감 등록</button>`);
  dedLoad();
}
async function dedLoad() {
  try { dedOrders = await api('adminCustOrders', { biz: $('dc').value }); } catch (e) { toast(e.message); dedOrders = []; }
  $('do').innerHTML = dedOrders.length ? dedOrders.map((o, i) => `<option value="${i}">${md(o.D)} · ${esc(o.no)} · ${won(o.total)}원</option>`).join('') : '<option value="">최근 발주가 없어요</option>';
  dedFill();
}
function dedFill() {
  const o = dedOrders[$('do').value];
  $('di').innerHTML = o ? o.lines.map((l, i) => `<option value="${i}">${esc(splitNm(l.name)[0])} (${l.qty}박스)</option>`).join('') : '';
  $('dn').textContent = 1; dedAmt();
}
const dedLine = () => { const o = dedOrders[$('do').value]; return o ? o.lines[$('di').value] : null; };
function dedAmt() {
  const l = dedLine(); const n = +$('dn').textContent;
  const kgWait = l && l.basis === 'kg' && l.wstate !== '확정';
  const a = l ? (l.basis === 'kg' ? floor100(l.sup * n / l.qty) : l.price * n) : 0; const v = l && l.tax ? Math.round(a * 0.1) : 0;
  $('damt').textContent = kgWait ? '중량 확정 후 차감할 수 있어요' : l ? `−${won(a + v)}원${v ? ' (부가세 포함)' : ''}` : '0원';
  $('dsave').disabled = !l || kgWait;
}

// ── 명세서 발송은 뒤에서 (끝나면 알림 + 목록 새로고침) ──
let proxyRid = null;
const newRid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^\w-]/g, '').slice(0, 40);
async function issueBg(no, what) {
  for (let i = 0; i < 3; i++) {
    try { const r = await api('adminIssue', { no }, true); if (r.done) { toast(/발송/.test(r.send) ? `${no} ${what}을 보냈어요 (${r.send})` : `${no} ${what} · ${r.send}`); load(); return; } }
    catch (e) { /* 잠시 후 다시 */ }
    await new Promise(z => setTimeout(z, 4000));
  }
  toast(`${no} ${what}는 몇 분 안에 자동으로 발송돼요`);
}

// ── 이벤트 ──
document.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-tog]'); if (!t) return; const ds = t.dataset;
  try {
    if (ds.tog !== undefined) { t.nextElementSibling.hidden = !t.nextElementSibling.hidden; return; }
    if (ds.a === 'view') openStmt(ds.no);
    if (ds.a === 'resend') { const r = await api('adminResend', { no: ds.no }); toast(/발송|완료/.test(r.send) ? '거래명세서를 다시 보냈어요' : r.send); load(); }
    if (ds.a === 'cancel') { if (!ds.sure) { ds.sure = 1; t.textContent = '취소 확정 (한 번 더 누르기)'; t.classList.add('danger'); return; } await api('adminCancel', { no: ds.no }); toast('발주를 취소했어요 · 취소 안내를 보내는 중'); load(); issueBg(ds.no, '취소 안내'); }
    if (t.id === 'proxyBtn') proxySheet();
    if (ds.pi) { const id = ds.pi; pq[id] = Math.max(0, Math.min(99, (pq[id] || 0) + +ds.pd)); if (!pq[id]) delete pq[id]; proxyPaint(); }
    if (t.id === 'psave') {
      const items = Object.entries(pq).map(([code, qty]) => ({ code, qty }));
      proxyRid = proxyRid || newRid();
      const r = await api('proxyOrder', { biz: $('pc').value, items, note: $('pnote').value, rid: proxyRid }); proxyRid = null;
      closeSheet(); toast(r.merged ? '기존 발주에 더했어요 · 명세서를 보내는 중' : '대리 발주를 접수했어요 · 명세서를 보내는 중');
      tab = 'ord'; location.hash = 'ord'; load(r.order ? r.order.D : sel); issueBg(r.no, '명세서');
    }
    if (ds.copy) { const txt = copyText(ds.copy); navigator.clipboard.writeText(txt).then(() => toast('복사했어요. 카톡에 붙여넣기 하세요'), () => toast('복사하지 못했어요. 브라우저 권한을 확인해 주세요')); }
    if (ds.ap) { const r = await api('approve', { biz: ds.ap }); toast('승인했어요. 승인 안내를 보냈어요'); load(); }
    if (ds.fq !== undefined) { const ta = document.querySelector(`[data-fixbox="${ds.fq}"] textarea`); ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + ds.txt; t.classList.add('on'); }
    if (ds.fix) document.querySelector(`[data-fixbox="${ds.fix}"]`).hidden = false;
    if (ds.fixsend) { const reason = document.querySelector(`[data-fixbox="${ds.fi}"] textarea`).value.trim(); if (!reason) { toast('보완 사유를 적어주세요'); return; } await api('requestFix', { biz: ds.fixsend, reason }); toast('보완 요청을 보냈어요'); load(); }
    if (ds.pin) {
      if (!ds.sure) { ds.sure = 1; t.textContent = '초기화 확정'; t.classList.add('danger'); return; }
      const r = await api('resetPin', { biz: ds.pin });
      openSheet(`<h3>임시 PIN 발급<button class="btn sub" data-close>닫기</button></h3><p>${esc(ds.pn)}에 아래 임시 PIN을 전달해 주세요. 로그인하면 새 PIN을 정하게 돼요.</p>
        <div class="tmppin">${esc(r.tempPin)}</div><button class="btn main full" id="pinCopy" data-v="${esc(r.tempPin)}" data-n="${esc(ds.pn)}">안내 문구 복사</button>`);
      renderAll();
    }
    if (t.id === 'pinCopy') navigator.clipboard.writeText(`[프로젝트88] ${ds.n}님 임시 PIN은 ${ds.v} 입니다. 로그인 후 새 PIN을 설정해 주세요.`).then(() => toast('복사했어요'), () => toast('복사하지 못했어요'));
    if (ds.lv) openLedger(ds.lv, DATA.month.ym);
    if (ds.led) { const r = await api('adminSendLedger', { biz: ds.led, ym: DATA.month.ym }); toast(r.sent ? `${ds.ln}에 거래원장을 보냈어요` : `보내지 않았어요 · ${r.reason || ''}`); }
    if (t.id === 'ledAll') {
      if (!ds.sure) { ds.sure = 1; t.textContent = '전체 발송 확정'; return; }
      const r = await api('adminSendAllLedgers', { ym: DATA.month.ym }); const ok = r.results.filter(x => x.sent).length;
      toast(`거래원장 ${ok}곳 발송 · ${r.results.length - ok}곳 제외`); renderAll();
    }
    if (ds.wsave) {
      const [no, code] = ds.wsave.split('|'); const inp = document.querySelector(`[data-wkg="${CSS.escape(ds.wsave)}"]`); const kg = kg3(+inp.value);
      if (!(kg > 0)) { toast('실중량(kg)을 입력해 주세요'); inp.focus(); return; }
      const r = await api('adminSetWeight', { no, code, kg });
      if (r.pending) { toast(`${kg}kg 확정 · 확정 명세서를 보내는 중`); load(); issueBg(no, '확정 명세서'); }
      else { toast(`${kg}kg 저장 · 남은 kg 품목 ${r.left}개를 입력하면 확정 명세서가 나가요`); load(); }
    }
    if (t.id === 'dedNew') dedSheet();
    if (ds.dd) { const l = dedLine(); if (!l) return; $('dn').textContent = Math.max(1, Math.min(l.qty, +$('dn').textContent + +ds.dd)); dedAmt(); }
    if (t.id === 'dsave') {
      const o = dedOrders[$('do').value], l = dedLine(); if (!l) return;
      t.disabled = true;
      try { await api('addDeduction', { orig: o.no, code: l.code, qty: +$('dn').textContent, reason: $('dr').value, rid: t.dataset.rid || (t.dataset.rid = 'ded-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)) }); }
      finally { t.disabled = false; }
      closeSheet(); toast('차감을 등록했어요. 다음 발주에 자동 적용돼요'); load();
    }
    if (ds.dedx) { if (!ds.sure) { ds.sure = 1; t.textContent = '취소 확정'; t.classList.add('danger'); return; } await api('cancelDeduction', { id: ds.dedx }); toast('차감을 취소했어요'); load(); }
  } catch (err) { toast(err.message); }
});
document.addEventListener('click', e => { const a = e.target.closest('[data-wgo]'); if (a && a.dataset.wgo !== sel) { tab = 'out'; load(a.dataset.wgo); } });
document.addEventListener('input', e => {
  if (e.target.id === 'cq') { cq = e.target.value.trim(); const pos = e.target.selectionStart; $('main').innerHTML = renderCus(); const n = $('cq'); n.focus(); n.setSelectionRange(pos, pos); }
  if (e.target.dataset.wkg) { const k = e.target.dataset.wkg; const sp = document.querySelector(`[data-wamt="${CSS.escape(k)}"]`); const v = kg3(+e.target.value); sp.textContent = v > 0 ? won(floor100(+sp.dataset.price * v)) + '원' : ''; }
  if (e.target.id === 'pqs') { const k = e.target.value.trim(); document.querySelectorAll('#plist .pi').forEach(r => r.hidden = !!k && !r.dataset.t.includes(k)); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'dc') dedLoad();
  if (e.target.id === 'do') dedFill();
  if (e.target.id === 'di') { $('dn').textContent = 1; dedAmt(); }
});

// ── 거래명세서 · 거래원장 ──
let docOrig = false, docCur = null;
function headTable(S, C) {
  return `<div class="ptw"><table class="pt"><colgroup><col style="width:24px"><col style="width:72px"><col><col style="width:56px"><col><col style="width:24px"><col style="width:72px"><col><col style="width:56px"><col></colgroup>
 <tr><td class="v" rowspan="5">공<br>급<br>자</td><td class="k">사업자번호</td><td colspan="3">${esc(S.사업자번호)}</td><td class="v" rowspan="5">공<br>급<br>받<br>는<br>자</td><td class="k">사업자번호</td><td colspan="3">${esc(C.biz)}</td></tr>
 <tr><td class="k">상호</td><td>${esc(S.상호)}</td><td class="k">대표자</td><td>${esc(S.대표자)}</td><td class="k">상호</td><td>${esc(C.name)}</td><td class="k">대표자</td><td>${esc(C.ceo)}</td></tr>
 <tr><td class="k">주소</td><td colspan="3">${esc(S.주소)}</td><td class="k">주소</td><td colspan="3">${esc(C.addr)}</td></tr>
 <tr><td class="k">업태</td><td>${esc(S.업태)}</td><td class="k">종목</td><td>${esc(S.종목)}</td><td class="k">업태</td><td>${esc(C.type)}</td><td class="k">종목</td><td>${esc(C.item)}</td></tr>
 <tr><td class="k">전화번호</td><td>${esc(S.전화번호)}</td><td class="k">FAX/<br>EMAIL</td><td class="em">${esc(S.이메일)}</td><td class="k">전화번호</td><td>${esc(C.tel)}</td><td class="k">FAX/<br>EMAIL</td><td class="em">${esc(C.mail)}</td></tr>
 </table><img src="../stamp.png" alt="도장"></div>`;
}
const TH = '<tr><th style="width:34px">순번</th><th style="width:78px">날짜</th><th>품명</th><th style="width:80px">규격</th><th style="width:38px">수량</th><th style="width:62px">단가</th><th style="width:70px">공급가</th><th style="width:48px">부가세</th><th style="width:74px">합계액</th></tr>';
const trOf = (r, i, D) => `<tr class="${r.minus ? 'mi' : ''}"><td>${i}</td><td>${esc(D)}</td><td>${esc(r.name)}</td><td>${esc(r.spec)}</td><td>${r.qty === '' ? '' : esc(r.qty)}</td><td class="r">${r.price ? won(r.price) : ''}</td><td class="r">${won(r.sup)}</td><td class="r">${r.vat ? won(r.vat) : ''}</td><td class="r">${won(r.total)}</td></tr>`;
const lnHTML = r => r.minus ? `<div class="dln minus"><b>${esc(r.name)}</b><em>−${won(-r.total)}원</em><span>차감</span></div>`
  : `<div class="dln"><b>${nmHTML(r.name)}</b><em>${won(r.sup)}원</em><span>${r.kg ? `${esc(r.spec)} · ${won(r.price)}원/kg × ${esc(r.qty)}kg` : `${esc(r.spec)} · ${won(r.price)}원 × ${esc(r.qty)}박스`}</span></div>`;
const bankCard = S => `<div class="card"><div class="dsec">입금 계좌</div>${esc(S.은행)} ${esc(S.계좌번호)}<br><span style="font-size:13px;color:var(--sub)">예금주 ${esc(S.예금주)}</span></div>`;
const custCard = C => `<div class="card"><div class="dsec">공급받는자</div><dl class="dkv"><dt>상호</dt><dd><b>${esc(C.store || C.name)}</b></dd><dt>사업자번호</dt><dd>${esc(C.biz)}</dd><dt>대표자</dt><dd>${esc(C.ceo)}</dd><dt>주소</dt><dd>${esc(C.addr)}</dd></dl></div>`;
async function openStmt(no) {
  let d; try { d = await api('adminStatement', { no }); } catch (e) { toast(e.message); return; }
  const rows = d.lines.concat(d.deds.map(x => ({ name: x.note, spec: '', qty: '', price: '', sup: -x.amt, vat: 0, total: -x.amt, minus: true })));
  const cx = d.status === '취소';
  docCur = { kind: 'stmt', no: d.no, name: d.cust.store || d.cust.name, file: '거래명세서_' + d.no }; $('docTitle').textContent = '거래명세서';
  $('docCard').innerHTML = `<div class="${cx ? 'cxmark' : ''}"><div class="dh"><h1>거래명세서</h1><span>No. ${esc(d.no)}</span></div>
   <p class="dsub">발주일 ${esc(d.D)}(${DW[dOf(d.D).getDay()]}) · ${esc(d.time)} 접수${d.proxy ? ' · 대리 발주' : ''}${cx ? ' · <b>취소</b>' : d.status === '수정' ? ' · <b>수정본</b>' : ''}</p>
   <div class="card"><div style="font-size:13px;color:var(--sub)">합계${d.totals.vat ? '' : ' (면세)'}</div><div class="dbig">${won(d.totals.total)}원</div></div>${custCard(d.cust)}
   <div class="card"><div class="dsec">품목 ${d.lines.length}개</div>${rows.map(lnHTML).join('')}
   <dl class="dsum"><dt>공급가</dt><dd>${won(d.totals.sup)}원</dd><dt>부가세</dt><dd>${d.totals.vat ? won(d.totals.vat) + '원' : '면세'}</dd><dt class="g">합계</dt><dd class="g">${won(d.totals.total)}원</dd></dl></div>${bankCard(d.sup)}</div>`;
  $('docPaper').className = 'paper' + (cx ? ' cxmark' : '');
  $('docPaper').innerHTML = `<h1>거래명세서</h1><div class="no">No. ${esc(d.no)}${d.status === '수정' ? ' (수정본)' : ''} · 발행 ${esc(d.D)}</div>${headTable(d.sup, d.cust)}
   <div class="ptot"><span>총 액 :</span><span>${won(d.totals.total)}</span></div><table class="pit">${TH}${rows.map((r, i) => trOf(r, i + 1, d.D)).join('')}</table>
   <div class="pbank">${esc(d.sup.은행)} / ${esc(d.sup.계좌번호)} / ${esc(d.sup.예금주)}</div>`;
  showDoc();
}
async function openLedger(biz, ym) {
  let d; try { d = await api('adminLedger', { biz, ym }); } catch (e) { toast(e.message); return; }
  const [y, m] = ym.split('-').map(Number); const label = `${y}년 ${m}월`; const last = d.days.length ? d.days[d.days.length - 1].D : '';
  const nm = d.cust.store || d.cust.name;
  docCur = { kind: 'ledger', biz, ym, name: nm, file: `거래원장_${ym}_${nm}` }; $('docTitle').textContent = '거래원장';
  $('docCard').innerHTML = `<div class="dh"><h1>거래원장</h1><span>${label}</span></div>
   <p class="dsub">${esc(nm)} · ${d.days.length ? `${md(d.days[0].D)} ~ ${md(last)} · 거래일 ${d.days.length}일` : '거래 없음'}</p>
   <div class="card"><div style="font-size:13px;color:var(--sub)">${m}월 합계</div><div class="dbig">${won(d.totals.total)}원</div></div>
   <div class="card">${d.days.map(day => `<div class="dday"><span>${md(day.D)}</span></div>${day.rows.map(lnHTML).join('')}<div class="dsubt"><span>일자 소계</span><b>${won(day.sub)}원</b></div>`).join('')}
   <dl class="dsum"><dt>공급가</dt><dd>${won(d.totals.total - d.totals.vat)}원</dd><dt>부가세</dt><dd>${d.totals.vat ? won(d.totals.vat) + '원' : '면세'}</dd><dt class="g">${m}월 합계</dt><dd class="g">${won(d.totals.total)}원</dd></dl></div>${bankCard(d.sup)}`;
  let i = 0; $('docPaper').className = 'paper';
  $('docPaper').innerHTML = `<h1>거래원장</h1><div class="no">${label} · ${d.days.length ? `${d.days[0].D} ~ ${last}` : ''} · 발행 ${ymdL(new Date())}</div>${headTable(d.sup, d.cust)}
   <div class="ptot"><span>${m}월 총 액 :</span><span>${won(d.totals.total)}</span></div>
   <table class="pit">${TH}${d.days.map(day => day.rows.map(r => trOf(r, ++i, day.D)).join('') + `<tr class="pst"><td colspan="6">${esc(day.D)} 소계</td><td class="r">${won(day.sub)}</td><td></td><td class="r">${won(day.sub)}</td></tr>`).join('')}
   <tr class="gt"><td colspan="6">${m}월 합계</td><td class="r">${won(d.totals.total)}</td><td></td><td class="r">${won(d.totals.total)}</td></tr></table>
   <div class="pbank">${esc(d.sup.은행)} / ${esc(d.sup.계좌번호)} / ${esc(d.sup.예금주)}</div>`;
  showDoc();
}
function fitPaper() { if ($('docOrig').hidden) return; const f = $('docFit'), p = $('docPaper'); const s = Math.min(1, f.clientWidth / 794); p.style.transform = `scale(${s})`; f.style.height = p.offsetHeight * s + 'px'; }
function paintDoc() { $('docCard').hidden = docOrig; $('docOrig').hidden = !docOrig; $('docToggle').textContent = docOrig ? '요약 화면으로 보기' : '원본 양식(A4) 보기'; fitPaper(); }
function showDoc() { docOrig = false; $('docV').hidden = false; $('tabs').hidden = true; paintDoc(); $('docV').scrollTo(0, 0); }
$('docClose').onclick = () => { $('docV').hidden = true; $('tabs').hidden = false; };
$('docToggle').onclick = () => { docOrig = !docOrig; paintDoc(); $('docV').scrollTo(0, 0); };
window.addEventListener('resize', fitPaper);
$('docImg').onclick = async () => {
  if (!window.html2canvas) { toast('잠시 후 다시 눌러주세요'); return; }
  busy(true);
  try {
    let target = $('docCard');
    if (docOrig) { target = $('docPaper').cloneNode(true); target.style.transform = 'none'; target.style.position = 'fixed'; target.style.left = '-10000px'; document.body.appendChild(target); }
    const cv = await html2canvas(target, { scale: 2, backgroundColor: '#ffffff' });
    if (docOrig) target.remove();
    const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = docCur.file + '.png'; a.click();
  } catch (_) { toast('이미지를 만들지 못했어요'); } finally { busy(false); }
};
$('docPdf').onclick = () => { docOrig = true; paintDoc(); document.body.classList.add('printing'); setTimeout(() => { window.print(); document.body.classList.remove('printing'); }, 100); };
$('docSend').onclick = async () => {
  try {
    if (docCur.kind === 'stmt') { const r = await api('adminResend', { no: docCur.no }); toast(/발송|완료/.test(r.send) ? `${docCur.name}에 거래명세서를 다시 보냈어요` : r.send); }
    else { const r = await api('adminSendLedger', { biz: docCur.biz, ym: docCur.ym }); toast(r.sent ? `${docCur.name}에 거래원장을 보냈어요` : `보내지 않았어요 · ${r.reason || ''}`); }
  } catch (e) { toast(e.message); }
};

// ── 로그인 ──
function showLogin() { TOKEN = ''; store.del('p88_admin'); $('vApp').hidden = true; $('tabs').hidden = true; $('docV').hidden = true; $('vLogin').hidden = false; }
async function enter() { $('vLogin').hidden = true; $('vApp').hidden = false; $('tabs').hidden = false; if (!VIEW[location.hash.slice(1)]) location.hash = 'sum'; tab = location.hash.slice(1); await load(''); }
$('lf').addEventListener('submit', async e => {
  e.preventDefault(); $('lmsg').textContent = '';
  try { const r = await api('adminLogin', { pw: $('pw').value, keep: $('keep').checked, td: store.get('p88_td') || '' }); TOKEN = r.token; store.set('p88_admin', TOKEN, $('keep').checked); if (r.td) store.set('p88_td', r.td, true); $('pw').value = ''; enter(); }
  catch (err) { $('lmsg').textContent = err.message; }
});
$('logout').addEventListener('click', e => { e.preventDefault(); showLogin(); });
if (TOKEN) enter();
}
