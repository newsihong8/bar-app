/* 예약·결제 — app.js 가 화면을 그린 뒤 initOrder() 로 켭니다.
   떡 상세에서 단위별 수량 → 담기 → 주문서(받는 날·방법·주문자·결제수단) → 서버에 주문 저장 → 결제(PAY.request) → 접수 화면
   결제 켜짐/꺼짐·결제 수단은 서버 설정을 [주문서 보기]·[결제하기] 때마다 다시 읽습니다. */
window.initOrder = function () {
  const A = window.APP, $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
  const esc = A.esc, won = n => Number(n).toLocaleString("ko-KR");
  const sheet = $("#sheet"), toast = A.toast;
  let PAYCFG = A.M.pay, STORE = A.M.store, TODAY = A.M.today;
  const CART_KEY = "hsw-cart";
  const cart = [];                                   // {id, name, img, uid(단위 고유 id), unit, price, qty, lead, min}
  let skew = new Date(PAYCFG.now).getTime() - Date.now();   // 서버 시각 - 이 기기 시각 (기기 시계가 틀려도 서버 기준으로)
  const nowSrv = () => new Date(Date.now() + skew);
  let rid = null;                                    // 주문 재시도용 번호표: 같은 주문을 다시 보내도 서버가 하나만 만듦
  const newRid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12));
  const sum = () => cart.reduce((a, c) => a + c.price * c.qty, 0), cnt = () => cart.reduce((a, c) => a + c.qty, 0);
  const cur = () => A.find(sheet.dataset.oid);
  const methods = () => PAYCFG.on ? PAYCFG.methods : [];
  const payOn = () => methods().length > 0;
  const PAUSED = "지금은 온라인 결제를 쉬고 있어요. 전화·문자로 주문해 주세요.";
  const saveCart = () => { try { localStorage.setItem(CART_KEY, JSON.stringify({ t: Date.now(), cart })); } catch (_) {} };

  /* 새로고침해도 담은 떡이 남게 (값이 바뀐 떡은 빼고) */
  if (A.M.orderFeature === false) { try { localStorage.removeItem(CART_KEY); } catch (_) {} }   // 주문 기능을 끄면 남은 장바구니도 비움
  else try {
    const sv = JSON.parse(localStorage.getItem(CART_KEY) || "null");
    if (sv && Date.now() - sv.t < 3 * 86400000 && Array.isArray(sv.cart)) sv.cart.forEach(c => {
      const it = A.find(c.id), u = it && it.units.find(x => x[4] === c.uid);
      if (!it || !u || u[0] !== c.unit || u[1] !== c.price || !it.pay || it.badges.includes("soldout")) return;
      cart.push({ id: it.id, name: it.name, img: it.imgs[0] || "", uid: c.uid, unit: u[0], price: u[1], qty: Math.max(+c.qty || 0, u[3] || 1), lead: it.reserveDays || 0, min: u[3] || 1 });
    });
  } catch (_) {}

  async function refreshPay() {                       // 서버의 최신 결제 설정
    try { const m = await API.menu(); PAYCFG = m.pay; STORE = m.store; TODAY = m.today; skew = new Date(m.pay.now).getTime() - Date.now(); }
    catch (_) { /* 못 읽으면 지난 값으로 */ }
    paintState();
  }

  document.body.insertAdjacentHTML("beforeend", `
    <button class="cartbar" id="cartbar" hidden><span><b id="cb-n">0</b>개 담음</span><strong id="cb-sum">0원</strong><em>주문서 보기</em></button>
    <section class="order" id="order" role="dialog" aria-modal="true" aria-label="주문서" aria-hidden="true"></section>`);

  /* 0. 첫 화면 상태 띠 */
  function paintState() {
    const on = payOn(); let bar = $("#paystate");
    if (!bar) { const top = $(".top"); if (!top) return; top.insertAdjacentHTML("afterend", `<div class="paystate" id="paystate"></div>`); bar = $("#paystate"); }
    bar.className = "paystate " + (on ? "is-on" : "is-off");
    bar.innerHTML = on
      ? `<b>바로 예약·결제</b><span>떡을 누르고 수량을 고르면 여기서 바로 주문할 수 있어요${PAY.mode === "test" ? " (지금은 시험 결제 · 실제 돈은 안 나가요)" : ""}</span><em>${methods().slice(0, 3).map(m => esc(m[1])).join(" · ")}${methods().length > 3 ? " 외" : ""}</em>`
      : `<b>지금은 전화·문자 주문만 받아요</b><span>온라인 결제는 잠시 쉬고 있어요. 떡을 누르면 문의할 수 있어요</span><a href="tel:${esc(A.telRaw)}">전화하기</a>`;
    document.body.classList.toggle("pay-on", on); document.body.classList.toggle("pay-off", !on);
    $("#cartbar").classList.toggle("paused", !on && cart.length > 0);
    $("#cartbar em").textContent = on ? "주문서 보기" : "결제 쉬는 중";
  }

  /* 1. 상세 화면: 단위별 수량 고르기 */
  function enhance() {
    if (!sheet.classList.contains("on")) return;
    const id = sheet.dataset.oid, cta = $(".sheet-cta", sheet);
    if (!cta || cta.dataset.ord === id) return;
    const it = A.find(id); if (!it) return;
    cta.dataset.ord = id;
    if (!payOn()) { $(".btn-fill", cta).insertAdjacentHTML("beforebegin", `<p class="cta-note">${PAUSED}</p>`); const rv0 = $(".det-reserve", sheet); if (rv0) rv0.insertAdjacentHTML("afterend", `<p class="det-pay off">온라인 결제는 쉬는 중 · 아래 [이 떡 문의하기]로 주문해 주세요</p>`); return; }
    const sold = it.badges.includes("soldout");
    let any = false;
    if (it.pay && !sold) $$(".units tr", sheet).forEach((tr, i) => {
      const u = it.units[i]; if (!u || u[1] == null) return; any = true;
      tr.insertAdjacentHTML("beforeend", `<td class="qty" data-i="${i}" data-min="${Math.max(1, u[3] || 1)}"><button aria-label="${esc(u[0])} 줄이기">−</button><span>0</span><button aria-label="${esc(u[0])} 늘리기">+</button></td>`);
    });
    const ask = $(".btn-fill", cta);
    if (!any) { ask.insertAdjacentHTML("beforebegin", `<p class="cta-note">${sold ? "오늘은 품절이라 문의로 안내해 드려요." : !it.pay ? "이 떡은 문의로 주문받아요." : "구성에 따라 가격이 달라 문의로 주문받아요."}</p>`); return; }
    ask.className = "btn btn-line ask"; ask.setAttribute("aria-label", "문자로 문의"); ask.lastChild.textContent = "";
    cta.insertAdjacentHTML("beforeend", `<button class="btn btn-fill add" disabled>수량을 골라 주세요</button>`);
    const rv = $(".det-reserve", sheet); if (rv) rv.insertAdjacentHTML("afterend", `<p class="det-pay">바로 예약·결제할 수 있어요 · ${methods().map(m => esc(m[1])).join(" · ")}</p>`);
  }
  new MutationObserver(enhance).observe(sheet, { childList: true, attributes: true, attributeFilter: ["class"] });
  enhance();

  function refreshAdd() {
    const it = cur(), add = $(".add", sheet); if (!add || !it) return;
    let t = 0, n = 0; $$(".qty", sheet).forEach(q => { const k = +$("span", q).textContent; n += k; t += k * it.units[+q.dataset.i][1]; });
    add.disabled = !n; add.textContent = n ? `${won(t)}원 담기` : "수량을 골라 주세요";
  }
  function closeSheet(tries) {                        // 화면 전환 효과가 끝나기 전이면 잠깐 뒤에 다시 닫음
    if (!sheet.classList.contains("on")) return;
    const x = $(".x", sheet); if (x) x.click();
    if (tries > 0) setTimeout(() => closeSheet(tries - 1), 350);
  }
  sheet.addEventListener("click", e => {
    const b = e.target.closest(".qty button");
    if (b) { const q = b.parentNode, s = $("span", q), min = +q.dataset.min; let v = +s.textContent;
      v = b.textContent === "+" ? (v === 0 ? min : Math.min(999, v + 1)) : (v <= min ? 0 : v - 1);
      s.textContent = v; q.classList.toggle("has", v > 0); return refreshAdd(); }
    if (e.target.closest(".add")) {
      const it = cur(); if (!it) return;
      $$(".qty", sheet).forEach(q => { const k = +$("span", q).textContent; if (!k) return; const u = it.units[+q.dataset.i], uid = u[4];
        const ex = cart.find(c => c.id === it.id && c.uid === uid);
        if (ex) ex.qty = Math.min(999, ex.qty + k); else cart.push({ id: it.id, name: it.name, img: it.imgs[0] || "", uid, unit: u[0], price: u[1], qty: k, lead: it.reserveDays || 0, min: +q.dataset.min }); });
      drawBar(); toast("담았어요. 아래 ‘주문서 보기’에서 예약·결제할 수 있어요."); closeSheet(3);
    }
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshPay(); });

  /* 2. 담은 떡 막대 */
  function drawBar() { rid = null; const bar = $("#cartbar"); bar.hidden = !cart.length; $("#cb-n").textContent = cnt(); $("#cb-sum").textContent = won(sum()) + "원"; document.body.classList.toggle("has-cart", !!cart.length); saveCart(); paintState(); }
  $("#cartbar").addEventListener("click", openOrder);
  drawBar();

  /* 3. 주문서 */
  const order = $("#order"), W = "일월화수목금토";
  const dayOf = s => new Date(s + "T00:00:00");
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fmt = d => `${d.getMonth() + 1}월 ${d.getDate()}일 (${W[d.getDay()]})`;
  let days = [], paintTimes = () => {};
  const tHour = t => {   // 서버 time_hour 와 같은 규칙: '오전 10시', '낮 12시', '오후 2시 30분', '14:30'
    let m = /^\s*(오전|낮|오후|저녁|밤)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?\s*$/.exec(t || ""), h, mi;
    if (m) { h = +m[2]; mi = +(m[3] || 0); if (["오후", "저녁", "밤"].includes(m[1]) && h < 12) h += 12; }
    else { m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(t || ""); if (!m) return null; h = +m[1]; mi = +m[2]; }
    return h <= 23 && mi <= 59 ? [h, mi] : null;
  };
  const itemRow = (c, i) => `<li data-c="${i}">${c.img ? `<img src="${esc(c.img)}" alt="">` : `<i class="o-noimg"></i>`}
    <div><b>${esc(c.name)}</b><small>${esc(c.unit)} · ${won(c.price)}원${c.min > 1 ? ` · 최소 ${c.min}개` : ""}</small></div>
    <div class="qty has"><button aria-label="줄이기">−</button><span>${c.qty}</span><button aria-label="늘리기">+</button></div>
    <strong>${won(c.price * c.qty)}원</strong></li>`;
  async function openOrder() {
    await refreshPay();
    if (!payOn()) return toast(PAUSED + " 담은 떡은 그대로 두었어요.");
    const need = Math.max(0, ...cart.map(c => c.lead)), today = dayOf(TODAY);
    /* 고를 수 있는 날: 예약 일수 + 온라인 주문 마감(받는 날 n일 전 h시) + 이미 지난 시간 빼기 — 서버 검사와 같은 규칙 */
    const okTimes = d => PAYCFG.times.filter(t => { const hm = tHour(t); if (!hm) return false; const pick = new Date(d); pick.setHours(hm[0], hm[1], 0, 0); return pick - nowSrv() >= PAYCFG.leadMinutes * 60000; });
    const deadlineOk = d => { const dl = new Date(d); dl.setDate(dl.getDate() - PAYCFG.cutoffDays); dl.setHours(PAYCFG.cutoffHour, 0, 0, 0); return nowSrv() <= dl; };
    const start = new Date(today); start.setDate(start.getDate() + need);
    for (let k = 0; k < 30 && !(deadlineOk(start) && okTimes(start).length); k++) start.setDate(start.getDate() + 1);
    days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d; });
    paintTimes = () => {
      const db = $(".o-days .on", order), d = days[db ? +db.dataset.d : 0], ok = okTimes(d);
      $$(".o-times button", order).forEach(b => { const can = ok.includes(b.dataset.t); b.disabled = !can; if (!can) b.classList.toggle("on", false); });
      if (!$(".o-times .on", order)) { const f = $$(".o-times button", order).find(b => !b.disabled); if (f) f.classList.add("on"); }
    };
    const startsLate = start > today && !need;
    const how = PAYCFG.how, times = PAYCFG.times, ST = STORE;
    const tag = PAY.mode === "test" ? `<em class="o-tag">${esc(PAY.label)}</em>` : "";
    order.innerHTML = `
      <header class="o-head"><button class="o-x" aria-label="닫기">←</button><h2>주문서</h2><span>예약 · 결제</span>${tag}</header>
      <div class="o-body">
        <section><h3>담은 떡</h3><ul class="o-items">${cart.map(itemRow).join("")}</ul>
          <button class="o-more">+ 다른 떡 더 담기</button></section>

        <section><h3>받는 날</h3>
          <p class="o-hint">${need ? `담은 떡 중 예약이 필요한 떡이 있어 <b>${fmt(days[0])}</b>부터 받을 수 있어요.` : startsLate ? `온라인 주문은 ${esc(PAYCFG.deadline)} 받아서 <b>${fmt(days[0])}</b>부터 고를 수 있어요. 오늘 필요하시면 전화로 물어봐 주세요.` : "오늘부터 받을 수 있어요. (남은 수량은 확정 문자로 알려 드려요)"}</p>
          <div class="o-days">${days.map((d, i) => `<button class="${i ? "" : "on"}" data-d="${i}"><small>${d.getDate() === 1 || !i ? d.getMonth() + 1 + "월 " : ""}${W[d.getDay()]}</small><b>${d.getDate()}</b></button>`).join("")}</div>
          <div class="o-times">${times.map(t => `<button data-t="${esc(t)}">${esc(t)}</button>`).join("")}</div>
          <p class="o-hint">온라인 주문 마감: ${esc(PAYCFG.deadline)} · 지난 시간은 고를 수 없어요</p></section>

        <section><h3>받는 방법</h3>
          <div class="o-pick">${how.map((m, i) => `<label class="${i ? "" : "on"}" data-k="${esc(m[0])}"><input type="radio" name="how" ${i ? "" : "checked"}><b>${esc(m[1])}</b><small>${esc(m[2])}</small></label>`).join("")}</div>
          <div class="o-quick" hidden><label class="o-field"><span>받는 곳</span><input id="o-addr" maxlength="100" placeholder="예: 고현동 ○○빌딩 3층"></label>
            <p class="o-hint">배달비는 결제 금액에 포함되지 않아요. 확정 문자에서 금액을 알려 드리고 받을 때 내시면 됩니다.</p></div></section>

        <section><h3>주문하시는 분</h3>
          <label class="o-field"><span>이름</span><input id="o-name" maxlength="20" placeholder="예: 홍길동" autocomplete="name"></label>
          <label class="o-field"><span>연락처</span><input id="o-tel" inputmode="tel" maxlength="14" placeholder="010-0000-0000" autocomplete="tel"></label>
          <p class="o-priv">이름·연락처는 주문 확인과 수령 안내에만 씁니다. <a href="#" class="o-link">개인정보 안내 보기</a></p></section>

        <section><h3>요청사항 <small>선택</small></h3>
          <div class="o-req-chips">${["답례 스티커 문구", "보자기 포장", "리본 포장", "초·성냥 넣어 주세요", "덜 달게", "도착 전 전화 주세요"].map(t => `<button>${t}</button>`).join("")}</div>
          <textarea id="o-req" rows="3" maxlength="200" placeholder="사모님께 전할 말을 적어 주세요. 예: 스티커에 ‘감사합니다 - 지우네’ 라고 넣어 주세요."></textarea>
          <p class="o-hint o-req-n"><span id="o-req-n">0</span> / 200자 · 적어 주신 내용은 확정 문자 보낼 때 사모님이 확인합니다.</p></section>

        <section><h3>결제 수단</h3>
          <div class="o-pay">${methods().map((m, i) => `<button class="${i ? "" : "on"} pm-${esc(m[0])}" data-m="${esc(m[0])}" data-n="${esc(m[1])}">${m[0] === "naver" ? '<i class="npay-n">N</i>' : ""}${esc(m[1])}</button>`).join("")}</div>
          ${PAY.mode === "test" ? `<p class="o-hint o-testnote">지금은 <b>시험 결제</b>예요. 결제 단계에서 실제 돈은 나가지 않아요.</p>` : ""}
          <h4>취소·환불 안내 <small>예시 문구 · 사모님과 확정 필요</small></h4>
          <p class="o-rule-txt">${esc(PAYCFG.refund)}</p>
          <label class="o-agree"><input type="checkbox" id="o-ok"> <span>주문 내용, 취소·환불 안내, 개인정보 안내를 확인했습니다 <b>(필수)</b></span></label></section>

        <p class="o-biz">허성원명가 · 대표 ${esc(ST.owner)} · 사업자등록번호 ${esc(ST.bizNo)} · 통신판매업 신고 ${esc(ST.mailOrderNo)}<br>${esc(ST.addr)} · 전화 ${esc(ST.tel)}</p>
      </div>
      <footer class="o-foot"><div><small>결제할 금액</small><b id="o-sum">${won(sum())}원</b></div><button class="btn btn-fill" id="o-go">결제하기</button></footer>`;
    order.classList.add("on"); order.setAttribute("aria-hidden", "false"); document.body.classList.add("lock");
    paintTimes();
    $(".o-x", order).focus();
  }
  function closeOrder() { order.classList.remove("on"); order.setAttribute("aria-hidden", "true"); if (!sheet.classList.contains("on")) document.body.classList.remove("lock"); $("#cartbar").focus(); }
  document.addEventListener("keydown", e => { if (e.key === "Escape" && order.classList.contains("on") && !$(".paytest")) { e.stopPropagation(); closeOrder(); } }, true);

  function privacy() {
    const box = document.createElement("div");
    box.className = "paytest";
    box.innerHTML = `<div class="pt-card"><p class="pt-tag">예시 문구 · 사모님 확인 필요</p><h3>개인정보 안내</h3>
      <p class="pt-note"><b>받는 것</b> 이름, 연락처, (퀵일 때) 받는 곳, 요청사항<br><b>쓰는 곳</b> 주문 확인, 확정·수령 안내 문자, 취소·환불 처리<br><b>보관</b> 주문 처리와 법에서 정한 기간 동안 보관한 뒤 지웁니다<br><b>문의</b> 전화 ${esc(STORE.tel)}</p>
      <div class="pt-act"><button class="btn btn-fill" data-pt="ok">확인</button></div></div>`;
    document.body.appendChild(box);
    box.querySelector("button").focus();
    box.addEventListener("click", e => { if (e.target.closest("[data-pt]") || e.target === box) box.remove(); });
    box.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); box.remove(); } });
  }

  let sending = false;
  order.addEventListener("input", e => { if (e.target.id === "o-req") $("#o-req-n").textContent = e.target.value.length; });
  order.addEventListener("click", async e => {
    if (e.target.closest(".o-x, .o-more, .o-done")) return closeOrder();
    const chip = e.target.closest(".o-req-chips button");
    if (chip) { const ta = $("#o-req"), next = (ta.value ? ta.value.replace(/\s+$/, "") + "\n" : "") + chip.textContent + ": ";
      if (next.length > 200) return toast("요청사항은 200자까지 적을 수 있어요."); ta.value = next; ta.focus(); $("#o-req-n").textContent = ta.value.length; return; }
    if (e.target.closest(".o-link")) { e.preventDefault(); return privacy(); }
    if (e.target.closest(".o-copy")) {
      const url = e.target.closest(".o-copy").dataset.url;
      try { await navigator.clipboard.writeText(url); toast("주문 확인 주소를 복사했어요."); } catch (_) { toast("복사하지 못했어요. 링크를 길게 눌러 복사해 주세요."); }
      return;
    }
    const q = e.target.closest(".o-items .qty button");
    if (q) {                                           /* 수량만 고치고, 적어 둔 날짜·이름 등은 그대로 둠 */
      const li = q.closest("li"), c = cart[+li.dataset.c], next = c.qty + (q.textContent === "+" ? 1 : -1);
      if (next < (c.min || 1)) {
        cart.splice(+li.dataset.c, 1); toast(`${c.name} ${c.unit}을(를) 뺐어요.`);
        if (!cart.length) { drawBar(); return closeOrder(); }
        $(".o-items", order).innerHTML = cart.map(itemRow).join("");
      } else { c.qty = Math.min(999, next); $(".qty span", li).textContent = c.qty; $("strong", li).textContent = won(c.price * c.qty) + "원"; }
      $("#o-sum").textContent = won(sum()) + "원"; return drawBar();
    }
    const one = e.target.closest(".o-days button, .o-times button, .o-pay button");
    if (one) { if (one.disabled) return; $$("button", one.parentNode).forEach(b => b.classList.toggle("on", b === one)); if (one.closest(".o-days")) paintTimes(); return; }
    const lab = e.target.closest(".o-pick label");
    if (lab) { $$("label", lab.parentNode).forEach(l => l.classList.toggle("on", l === lab)); $(".o-quick", order).hidden = lab.dataset.k !== "quick"; return; }
    if (e.target.closest("#o-go")) {
      if (sending) return;
      sending = true;                                  // 첫 클릭 바로 잠금 (연타로 주문이 여러 개 생기지 않게)
      const go = $("#o-go");
      const name = $("#o-name").value.trim(), tel = $("#o-tel").value.replace(/\D/g, ""), how = $(".o-pick .on", order).dataset.k, quick = how === "quick", addr = $("#o-addr").value.trim();
      const miss = !name ? ["#o-name", "이름을 적어 주세요."] : !/^0\d{8,10}$/.test(tel) ? ["#o-tel", "연락처를 다시 확인해 주세요."] : quick && !addr ? ["#o-addr", "받는 곳을 적어 주세요."] : !$("#o-ok").checked ? ["#o-ok", "안내를 확인하고 체크해 주세요."] : null;
      if (miss) { sending = false; toast(miss[1]); const el = $(miss[0]); el.scrollIntoView({ block: "center" }); return el.focus(); }
      const pm = $(".o-pay .on", order);
      go.disabled = true;
      await refreshPay();
      if (!payOn()) { sending = false; go.disabled = false; toast(PAUSED); return closeOrder(); }
      if (!pm || !methods().some(m => m[0] === pm.dataset.m)) { sending = false; go.disabled = false; toast("고르신 결제 수단은 지금 받지 않아요. 주문서를 다시 열어 주세요."); return closeOrder(); }
      paintTimes();
      const tb = $(".o-times .on", order);
      if (!tb) { sending = false; go.disabled = false; return toast("그날은 고를 수 있는 시간이 없어요. 다른 날을 골라 주세요."); }
      const day = days[+$(".o-days .on", order).dataset.d], time = tb.dataset.t, req = $("#o-req").value.trim();
      go.textContent = "주문 저장 중…";
      let res;
      if (!rid) rid = newRid();
      const payload = { rid, items: cart.map(c => ({ id: c.id, unit: c.uid, price: c.price, qty: c.qty })), day: iso(day), time, how, addr: quick ? addr : "", name, tel, req, method: pm.dataset.m, agree: true };
      for (let tries = 0; ; tries++) {
        try { res = await API.createOrder(payload); break; }
        catch (err) {
          if (err.status === 0 && tries < 2) { await new Promise(r => setTimeout(r, 1200)); continue; }   // 응답만 끊긴 경우: 같은 번호표로 다시 (중복 주문 안 생김)
          sending = false; go.disabled = false; go.textContent = "결제하기";
          toast(err.message, 4000);
          const d = err.data || {};
          if (d.timeGone) paintTimes();
          if (d.paused || d.methodChanged) closeOrder();
          if (d.itemGone || d.priceChanged) { closeOrder(); setTimeout(() => location.reload(), 2500); }   // 다시 불러오면 값이 바뀐 떡은 장바구니에서 빠짐
          return;
        }
      }
      cart.length = 0; drawBar();
      go.textContent = "결제 창 여는 중…";
      const pr = await PAY.request({ token: res.token, method: pm.dataset.m, methodName: pm.dataset.n, total: res.total });
      sending = false;
      showDone(pr.ok ? pr.order : res.order, res.token, pr);
    }
  });

  function showDone(o, token, pr) {
    const url = new URL("order.html?t=" + token, location.href).href;
    const st = o.pay.status, wait = st === "wait", unpaid = st === "ready";
    const list = o.items.map(c => `<li><span>${esc(c.name)} · ${esc(c.unit)} × ${c.qty}</span><b>${won(c.price * c.qty)}원</b></li>`).join("");
    order.innerHTML = `<div class="o-done-wrap"><div class="o-stamp">${unpaid ? "결제<br>전" : wait ? "입금<br>대기" : "주문<br>접수"}</div><h2>${unpaid ? "주문은 저장됐어요" : "주문이 접수됐어요"}</h2><p>주문번호 <b>${esc(o.no)}</b></p>
      <ul class="o-receipt">${list}<li class="tot"><span>${wait ? "입금하실 금액" : unpaid ? "결제할 금액" : "결제 금액"} (${esc(o.pay.method)}${o.pay.mode === "test" && !unpaid ? " · 시험" : ""})</span><b>${won(o.total)}원</b></li></ul>
      <dl class="o-when"><dt>받는 날</dt><dd>${fmt(dayOf(o.day))} ${esc(o.time)}</dd><dt>받는 방법</dt><dd>${esc(o.how)}${o.addr ? " · " + esc(o.addr) : ""}</dd><dt>주문하신 분</dt><dd>${esc(o.name)}</dd>${o.req ? `<dt>요청사항</dt><dd class="o-reqv">${esc(o.req)}</dd>` : ""}</dl>
      <p class="o-msg">${unpaid ? `결제가 끝나지 않았어요${pr && pr.error ? ` (${esc(pr.error)})` : ""}. 아래 ‘주문 확인’에서 이어서 결제하거나 전화로 말씀해 주세요.` : `${wait ? "입금이 확인되면 " : ""}사모님이 확인한 뒤 <b>확정 문자</b>를 보내 드려요.`}<br>주문 확인·취소 요청은 아래 주소에서 할 수 있어요. 꼭 저장해 두세요.</p>
      <p class="o-link-box"><a href="order.html?t=${esc(token)}" target="_blank" rel="noopener">주문 확인 열기</a><button class="btn btn-line o-copy" data-url="${esc(url)}">주소 복사</button></p>
      ${o.pay.mode === "test" ? `<p class="o-demo">시험 결제라 실제로 돈은 나가지 않았어요.</p>` : ""}
      <button class="btn btn-fill o-done">메뉴로 돌아가기</button></div>`;
    $(".o-done", order).focus();
  }

  paintState();
};
