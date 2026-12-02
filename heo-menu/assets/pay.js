/* 결제 — 한 곳에 모아 둔 결제 함수 PAY.request()
   지금은 결제대행사·네이버페이 계약 전이라 '시험 결제'만 합니다. 실제 돈은 나가지 않습니다.

   진짜 결제로 바꿀 때 (README '결제 갈아 끼우기' 참고)
   1) 아래 testPay() 대신 결제대행사 결제창을 여는 코드를 넣습니다 (예: 결제창 → 성공 콜백에서 결제 키 받기).
   2) 받은 결제 키를 서버로 보내 '승인 확인'을 하게 합니다 (server.py 의 pay_order 를 바꿈).
   3) 화면의 "시험 결제" 표시는 이 파일의 MODE 가 "test" 일 때만 나옵니다.
   화면 코드(order.js)는 PAY.request() 만 부르므로 바꾸지 않아도 됩니다. */
(function () {
  const MODE = "test";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const won = n => Number(n).toLocaleString("ko-KR");

  /* 시험 결제 창: [시험 결제하기]를 누르면 서버에 '시험 결제 완료'로 적습니다. */
  function testPay({ token, method, methodName, total }) {
    return new Promise(resolve => {
      const bank = method === "bank";
      const box = document.createElement("div");
      box.className = "paytest";
      box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "시험 결제");
      box.innerHTML = `<div class="pt-card">
          <p class="pt-tag">시험 결제 · 실제 돈은 안 나가요</p>
          <h3>${esc(methodName)}${bank ? " (입금 안내)" : " 결제"}</h3>
          <p class="pt-sum"><small>${bank ? "입금하실 금액" : "결제할 금액"}</small><b>${won(total)}원</b></p>
          <p class="pt-note">${bank ? "계좌이체를 고르면 주문은 ‘입금 대기’로 접수되고, 사모님이 입금을 확인한 뒤 확정 문자를 보내 드려요. 지금은 시험이라 계좌번호를 보여 드리지 않아요."
            : "아직 결제대행사·네이버페이와 계약하기 전이라, 진짜 결제창 대신 이 시험 창이 열려요. 아래 버튼을 눌러도 카드나 계좌에서 돈이 빠져나가지 않아요."}</p>
          <div class="pt-act"><button class="btn btn-line" data-pt="no">돌아가기</button><button class="btn btn-fill" data-pt="ok">${bank ? "입금 대기로 접수" : "시험 결제하기"}</button></div>
        </div>`;
      document.body.appendChild(box);
      const ok = box.querySelector('[data-pt="ok"]');
      ok.focus();
      const done = async yes => {
        if (!yes) { box.remove(); return resolve({ ok: false, canceled: true }); }
        ok.disabled = true; ok.textContent = "처리 중…";
        try { const order = await API.payTest(token, method); box.remove(); resolve({ ok: true, order }); }
        catch (e) { box.remove(); resolve({ ok: false, error: e.message }); }
      };
      box.addEventListener("click", e => { const b = e.target.closest("[data-pt]"); if (b) done(b.dataset.pt === "ok"); });
      box.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); done(false); } });
    });
  }

  window.PAY = {
    mode: MODE,
    label: MODE === "test" ? "시험 결제 · 실제 돈은 안 나감" : "",
    /** 결제 요청 — 주문이 서버에 저장된 뒤 부릅니다.
     *  입력 { token, method, methodName, total } → 결과 { ok, order?, canceled?, error? } */
    request(p) {
      if (MODE === "test") return testPay(p);
      return Promise.resolve({ ok: false, error: "결제가 아직 연결되지 않았어요." });
    },
  };
})();
