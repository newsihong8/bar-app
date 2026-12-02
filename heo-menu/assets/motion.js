/* 그래픽 효과 — 시안 motion.js 를 그대로 옮기고, 데이터를 서버에서 받은 뒤 app.js 가 initMotion() 으로 켜게만 바꿈.
   이 파일을 빼면 효과만 사라지고 화면은 그대로 동작합니다. 효과를 켜다가 문제가 생기면 전부 끄고 원래 화면으로 돌아갑니다. */
window.initMotion = function () {
  const root = document.documentElement, $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
  const rm = matchMedia("(prefers-reduced-motion: reduce)");
  if (rm.matches || !("IntersectionObserver" in window)) return;
  if (rm.addEventListener) rm.addEventListener("change", () => location.reload());
  const V = document.body.dataset.variant, KEY = "hsw-splash-" + V;
  const seen = () => { try { return sessionStorage.getItem(KEY); } catch (_) { return "1"; } };
  const setSeen = () => { try { sessionStorage.setItem(KEY, "1"); } catch (_) {} };
  const showAll = () => $$("[data-rv]").forEach(el => el.classList.add("in"));

  try {
    root.dataset.v = V;
    /* 이달의 떡 사진을 틀로 감싸 깊이감을 줌 */
    $$(".m-card").forEach(c => { const im = c.firstElementChild; const w = document.createElement("div"); w.className = "m-ph"; c.insertBefore(w, im); w.appendChild(im); });
    root.classList.add("mo");

    /* 1. 시작 화면 (같은 방문에서는 한 번만, 떡 하나만 보는 링크에서는 생략) */
    let intro = 0;
    if (!seen() && !location.hash) {
      setSeen(); intro = 1.5;
      const sp = document.createElement("div"); sp.className = "splash"; sp.setAttribute("aria-hidden", "true");
      sp.innerHTML = '<div class="splash-in"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="88" pathLength="1"/><circle cx="103" cy="98" r="80" pathLength="1"/></svg><img src="assets/logo-word.png" alt=""><p>거제 떡 맛집</p></div>';
      document.body.appendChild(sp);
      setTimeout(() => sp.remove(), 2200);
    } else root.classList.add("no-intro");
    root.style.setProperty("--base", intro + "s");
    setTimeout(() => root.style.setProperty("--base", "0s"), intro * 1000 + 100);

    /* 2. 차례로 떠오름 */
    const SEL = ".top-in > *, .band, .sec-title, .m-card, .n-card, .ns-card, .card, .row, .group, .info, .count";
    const io = new IntersectionObserver(es => {
      es.filter(e => e.isIntersecting).forEach((e, i) => { e.target.style.setProperty("--d", Math.min(i, 8) * 0.07 + "s"); e.target.classList.add("in"); io.unobserve(e.target); });
    }, { rootMargin: "0px 0px -6% 0px" });
    const mark = (scope = document) => $$(SEL, scope).forEach(el => { if (!el.dataset.rv) { el.dataset.rv = "1"; io.observe(el); } });
    mark();
    new MutationObserver(() => mark($("#grid"))).observe($("#grid"), { childList: true });
    /* 안전장치: 뒤로가기로 돌아왔거나 관찰이 멈춘 경우에도 내용이 숨은 채 남지 않게 */
    addEventListener("pageshow", e => { if (e.persisted) showAll(); });
    setInterval(() => $$("[data-rv]:not(.in)").forEach(el => { const r = el.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0) el.classList.add("in"); }), 2500);

    /* 4. 깊이감 + 기울기 (느린 기기에서는 끔) */
    const weak = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
    if (!weak) {
      const phs = $$(".m-ph"); let tick = false;
      const para = () => { tick = false; const vh = innerHeight; phs.forEach(p => { const r = p.getBoundingClientRect(); if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > innerWidth) return; const t = (r.top + r.height / 2 - vh / 2) / vh; p.style.setProperty("--py", (t * -r.height * 0.07).toFixed(1) + "px"); }); };
      addEventListener("scroll", () => { if (!tick) { tick = true; requestAnimationFrame(para); } }, { passive: true }); para();
      if (matchMedia("(hover: hover) and (min-width: 900px)").matches) $$(".m-card").forEach(c => {
        c.addEventListener("pointermove", e => { const r = c.getBoundingClientRect(); c.style.setProperty("--ry", ((e.clientX - r.left) / r.width - .5) * 5 + "deg"); c.style.setProperty("--rx", ((e.clientY - r.top) / r.height - .5) * -5 + "deg"); });
        c.addEventListener("pointerleave", () => { c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); });
      });
    } else root.classList.add("no-para");

    /* 3·5. 상세: 사진이 커지며 이어지고, 가격 숫자가 올라감 */
    const countUp = sheet => $$(".units tr", sheet).forEach((tr, i) => {
      tr.style.setProperty("--i", i); const b = $("td b", tr); if (!b) return;
      const txt = b.textContent, to = Number(txt.replace(/,/g, "")); if (!isFinite(to) || to <= 0) return;
      const t0 = performance.now() + 300 + i * 70; b.textContent = "0";
      const step = t => { const k = Math.min(1, Math.max(0, (t - t0) / 650)); if (k >= 1 || !b.isConnected) { b.textContent = txt; return; } b.textContent = (Math.round(to * (1 - Math.pow(1 - k, 3)) / 100) * 100).toLocaleString("ko-KR"); requestAnimationFrame(step); };
      requestAnimationFrame(step);
      setTimeout(() => { b.textContent = txt; }, 1400 + i * 70);   // 화면이 가려져 있어도 마지막엔 반드시 원래 가격
    });
    const hasVT = !!document.startViewTransition;
    let busy = false, lastThumb = null;
    const clearNames = () => $$('[style*="view-transition-name"]').forEach(el => { el.style.viewTransitionName = ""; });
    const play = (update, after) => {
      busy = true;
      let vt = null; try { vt = document.startViewTransition(update); } catch (_) { update(); }
      let fin = false;
      const done = () => { if (fin) return; fin = true; clearNames(); busy = false; if (after) after(); };
      if (vt) vt.finished.then(done, done); else done();
      setTimeout(done, 1500);   // 안전장치: 전환이 끝났다는 신호가 안 와도(뒤에 숨은 탭 등) 1.5초 뒤엔 다시 누를 수 있게
    };
    window.MOTION = {
      open(card, open, sheet) {
        if (busy) return;
        const thumb = $("img", card);
        if (!hasVT || document.visibilityState !== "visible" || !thumb) { open(); return countUp(sheet); }
        lastThumb = thumb; clearNames(); thumb.style.viewTransitionName = "hero"; sheet.classList.add("vt");
        play(() => { thumb.style.viewTransitionName = ""; open(); const big = $(".gal-rail .slide img", sheet); if (big) big.style.viewTransitionName = "hero"; countUp(sheet); });
      },
      close(close, sheet) {
        if (busy) return;
        if (!hasVT || document.visibilityState !== "visible" || !sheet.classList.contains("vt")) return close();
        const big = $(".gal-rail .slide img", sheet), th = lastThumb, r = th && th.isConnected && th.getBoundingClientRect();
        const back = r && r.top < innerHeight && r.bottom > 0 && $(".gal-rail", sheet).scrollLeft < 10;
        clearNames(); if (big && back) big.style.viewTransitionName = "hero";
        play(() => { if (big) big.style.viewTransitionName = ""; if (back) th.style.viewTransitionName = "hero"; close(); }, () => sheet.classList.remove("vt"));
      },
    };
    /* 떡 하나만 보는 링크로 바로 열린 경우에도 가격 숫자 효과 */
    const sh = $("#sheet"); if (sh && sh.classList.contains("on")) countUp(sh);
  } catch (err) {
    root.classList.remove("mo"); showAll(); window.MOTION = null;
  }
};
