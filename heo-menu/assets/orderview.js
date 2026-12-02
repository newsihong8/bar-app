/* 손님 주문 확인 화면 (/o/주문주소) — 내 주문 다시 보기, 받는 날 n일 전까지 취소 요청, 결제가 덜 끝났으면 이어서 결제 */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const won = n => Number(n).toLocaleString("ko-KR");
  const W = "일월화수목금토";
  const fmt = s => { const d = new Date(s + "T00:00:00"); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${W[d.getDay()]})`; };
  const hm = s => s ? `${+s.slice(5, 7)}.${+s.slice(8, 10)} ${s.slice(11, 16)}` : "";
  const token = ((new URLSearchParams(location.search).get("t") || "").match(/^[A-Za-z0-9_-]{10,40}$/) || [])[0];
  const toast = t => { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), 2800); };
  const box = $("#ov");

  function draw(o) {
    const tel = (o.storeTel || "").replace(/[^0-9]/g, "");
    const st = o.status === "cancel" ? ["취소된 주문", "gray"] : o.cancelReq ? ["취소 요청됨 · 사모님 확인 중", "warn"] : o.status === "done" ? ["전달 완료", "gray"] : o.status === "ing" ? ["확정 · 준비 중", ""] : ["사모님 확인 전", "warn"];
    const unpaid = o.orderFeature !== false && o.pay.status === "ready" && (o.status === "new" || o.status === "ing");   // 주문 기능을 끄면 결제 이어서 하기 숨김
    box.innerHTML = `
      <div class="ov-top"><a href="./"><img class="logo" src="assets/logo-word.png" alt="허성원명가"></a><h1 class="sr">주문 확인</h1>
        <p>주문번호 <b>${esc(o.no)}</b></p>
        <div class="ov-st"><em class="${st[1]}">${esc(st[0])}</em><em class="${o.pay.status === "test_paid" ? "" : "warn"}">${esc(o.pay.label)}${o.pay.mode === "test" && /test/.test(o.pay.status) ? " (실제 돈은 안 나감)" : ""}</em></div></div>
      <ul class="o-receipt">${o.items.map(c => `<li><span>${esc(c.name)} · ${esc(c.unit)} × ${c.qty}</span><b>${won(c.price * c.qty)}원</b></li>`).join("")}
        <li class="tot"><span>합계 (${esc(o.pay.method)})</span><b>${won(o.total)}원</b></li></ul>
      <dl class="o-when"><dt>받는 날</dt><dd>${fmt(o.day)} ${esc(o.time)}</dd><dt>받는 방법</dt><dd>${esc(o.how)}${o.addr ? " · " + esc(o.addr) : ""}</dd>
        <dt>주문하신 분</dt><dd>${esc(o.name)} · ${esc(o.tel)}</dd>${o.req ? `<dt>요청사항</dt><dd class="o-reqv">${esc(o.req)}</dd>` : ""}</dl>
      <ul class="ov-hist">${o.history.map(h => `<li><time>${esc(hm(h.at))}</time><span>${esc(h.act)}</span></li>`).join("")}</ul>
      <div class="ov-act">
        ${unpaid ? `<button class="btn btn-fill" id="ov-pay">${PAY.mode === "test" ? "시험 결제 이어서 하기" : "결제 이어서 하기"}</button>` : ""}
        ${o.canCancel ? `<button class="btn btn-cancel" id="ov-cancel">${unpaid ? "주문 취소하기" : "취소 요청하기"}</button>` : ""}
        <a class="btn btn-line" href="tel:${esc(tel)}">전화로 물어보기</a>
        <a class="btn btn-line" href="./">메뉴 보기</a>
      </div>
      <p class="ov-note">${o.status === "cancel" ? "취소된 주문이에요." : o.cancelReq ? "취소 요청을 받았어요. 사모님이 확인한 뒤 환불해 드려요." : o.orderFeature === false ? "지금은 온라인 주문을 쉬고 있어요. 바꾸거나 취소할 것은 가게로 전화해 주세요." : o.canCancel ? `${fmt(o.cancelUntil)}까지는 여기서 취소를 요청할 수 있어요.` : o.status === "done" ? "맛있게 드세요." : "취소 기한이 지났어요. 바꿀 것이 있으면 전화로 말씀해 주세요."}</p>`;
  }

  async function load() {
    if (!token) { box.innerHTML = `<p class="ov-note">주문 주소가 올바르지 않아요. 문자로 받은 주소를 다시 눌러 주세요.</p>`; return; }
    try { const o = await API.order(token); draw(o); window.__order = o; }
    catch (e) { box.innerHTML = `<p class="ov-note">${esc(e.message)}</p><p class="ov-note"><a href="./">메뉴 보기</a></p>`; }
  }

  box.addEventListener("click", async e => {
    const o = window.__order; if (!o) return;
    if (e.target.closest("#ov-cancel")) {
      if (!confirm(o.pay.status === "ready" ? "이 주문을 취소할까요?" : "이 주문의 취소를 요청할까요? 사모님이 확인한 뒤 환불해 드려요.")) return;
      e.target.disabled = true;
      try { draw(window.__order = await API.cancelOrder(token)); toast(window.__order.status === "cancel" ? "주문을 취소했어요." : "취소 요청을 보냈어요."); }
      catch (err) { toast(err.message); e.target.disabled = false; }
    }
    if (e.target.closest("#ov-pay")) {
      const r = await PAY.request({ token, method: o.pay.key, methodName: o.pay.method, total: o.total });
      if (r.ok) { draw(window.__order = r.order); toast("결제를 마쳤어요."); } else if (r.error) toast(r.error);
    }
  });
  load();
})();
