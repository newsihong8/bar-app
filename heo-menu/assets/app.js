/* 허성원명가 떡 안내 — 손님 화면 (확정안 A 한지 상자)
   데이터는 서버(API.menu)에서 받아 그립니다. 그린 뒤 motion.js(그래픽 효과) → order.js(예약·결제) 순서로 켭니다. */
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const won = n => n == null ? null : Number(n).toLocaleString("ko-KR");
  const MONTH_KO = ["일", "이", "삼", "사", "오", "유", "칠", "팔", "구", "시", "십일", "십이"];
  const ICON = {
    tel: '<svg viewBox="0 0 24 24"><path d="M6.6 3h3l1.5 4.5-2 1.4a12 12 0 0 0 6 6l1.4-2L21 14.4v3A2.6 2.6 0 0 1 18.4 20 15.4 15.4 0 0 1 4 5.6 2.6 2.6 0 0 1 6.6 3Z"/></svg>',
    sms: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9.5h8M8 12.5h5"/></svg>',
    map: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.500" r="2.500"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.500v13l11-6.500-11-6.500Z" fill="currentColor" stroke="none"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/></svg>',
  };
  const GI = {
    feat: '<svg viewBox="0 0 24 24"><path d="M12 3c3 3.500 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5.500 5-9Z"/></svg>',
    keep: '<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 10h12M9.500 6.500v1M9.500 13v2"/></svg>',
    eat: '<svg viewBox="0 0 24 24"><path d="M5 11h14a7 7 0 0 1-14 0ZM9 4c-1 1.500 1 2.500 0 4M13 4c-1 1.500 1 2.500 0 4M8 20h8"/></svg>',
  };
  const VID = { reels: "인스타 릴스", shorts: "유튜브 쇼츠", youtube: "유튜브 영상" };

  function fail(msg) {
    document.body.insertAdjacentHTML("afterbegin", `<main class="loadfail"><img class="logo" src="assets/logo-word.png" alt="허성원명가">
      <p>${esc(msg)}</p><p>잠시 뒤 다시 열어 주시거나 전화로 물어봐 주세요.</p><button class="btn btn-fill" id="reload">다시 불러오기</button></main>`);
    $("#reload").addEventListener("click", () => location.reload());
  }

  async function start() {
    let M;
    try { M = await API.menu(); }
    catch (e) { return fail("메뉴를 불러오지 못했어요. " + e.message); }
    const qs = new URLSearchParams(location.search);
    let previewing = false;
    if (qs.get("preview") === "1") {      // 관리 화면의 '손님 화면 미리보기' (저장 전 모습)
      try {
        const pv = JSON.parse(localStorage.getItem("hsw-preview") || "null");
        if (pv && pv.item && Date.now() - pv.t < 30 * 60 * 1000) {
          const k = M.items.findIndex(d => d.id === pv.item.id);
          if (k >= 0) M.items[k] = pv.item; else M.items.unshift(pv.item);
          if (pv.item.badges.includes("month") && !M.month.includes(pv.item.id)) M.month.push(pv.item.id);
          if (!pv.item.badges.includes("month")) M.month = M.month.filter(x => x !== pv.item.id);
          previewing = true;
        }
      } catch (_) {}
    }
    render(M, previewing);
  }

  function render(M, previewing) {
    const DATA = M.items, ST = M.store;
    const telRaw = (ST.tel || "").replace(/[^0-9]/g, "");
    const CATS = ["전체", ...M.cats.filter(c => DATA.some(d => d.cat === c))];
    const BADGE = { month: ["이달의 떡", "b-month"], new: ["신메뉴", "b-new"], today: ["당일 가능", "b-today"], reserve: ["예약", "b-reserve"], soldout: ["품절", "b-soldout"], season: ["제철", "b-season"] };
    const minPrice = it => { const p = it.units.map(u => u[1]).filter(x => x != null); return p.length ? Math.min(...p) : null; };
    const priceText = it => { const m = minPrice(it); return m == null ? `<b>가격 문의</b>` : `<b>${won(m)}</b>원${it.units.filter(u => u[1] != null).length > 1 ? "~" : ""}`; };
    const smsHref = name => `sms:${telRaw}?&body=${encodeURIComponent(`[허성원명가] ${name ? name + " 문의드려요. " : "떡 문의드려요. "}`)}`;
    const photo = (it, cls = "") => it.imgs.length
      ? `<img class="${cls}" src="${esc(it.imgs[0])}" alt="${esc(it.name)}" loading="lazy">`
      : `<div class="nophoto ${cls}"><span>${esc(it.name)}</span><i>허성원명가</i></div>`;
    const badgeText = (it, b) => b === "season" && it.season ? "제철 " + it.season : b === "reserve" ? `예약 ${it.reserveDays}일 전` : BADGE[b][0];
    const badges = (it, only) => it.badges.filter(b => BADGE[b] && (!only || only.includes(b))).map(b => `<em class="badge ${BADGE[b][1]}">${esc(badgeText(it, b))}</em>`).join("");

    /* 이달의 떡 */
    const months = M.month.map(id => DATA.find(d => d.id === id)).filter(Boolean);
    const monthMedia = it => {
      const v = it.video;
      if (it.monthMain !== "video" || !v) return photo(it);
      if (v.kind === "upload") return `<div class="m-media is-video real"><video src="${esc(v.src)}" ${it.imgs[0] ? `poster="${esc(it.imgs[0])}"` : ""} autoplay muted loop playsinline preload="metadata" aria-label="${esc(it.name)} 영상"></video><span class="m-vtag">${ICON.play}영상</span></div>`;
      return `<div class="m-media is-video real">${photo(it)}<span class="m-vtag">${ICON.play}${esc(VID[v.platform] || "영상")}</span></div>`;
    };
    const monthCard = it => `<article class="m-card" data-id="${esc(it.id)}">${monthMedia(it)}
        <div class="m-side"><p class="m-vert">${esc(it.month || it.name)}</p></div>
        <div class="m-foot"><h3>${esc(it.name)}</h3><p class="price">${priceText(it)}</p>${badges(it, ["today", "season", "reserve"])}</div></article>`;
    /* 이달의 소식 */
    const NT = { gif: "GIF", video: "영상", photo: "소식" };
    const newsMedia = n => {
      const m = n.media;
      if (!m) return `<div class="ns-media"><div class="nophoto"><span>소식</span><i>허성원명가</i></div></div>`;
      if (m.kind === "video") return `<div class="ns-media is-video real"><video src="${esc(m.src)}" autoplay muted loop playsinline preload="metadata"></video><span class="m-vtag">${ICON.play}영상</span></div>`;
      return `<div class="ns-media${m.kind === "gif" ? " real" : ""}"><img src="${esc(m.src)}" alt="" loading="lazy">${m.kind === "gif" ? `<span class="m-vtag">GIF</span>` : ""}</div>`;
    };
    const newsCard = n => `<article class="ns-card"${n.item ? ` data-id="${esc(n.item)}"` : ""}>${newsMedia(n)}
        <div class="ns-tx"><time>${esc(n.date)}</time><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p>${n.item ? `<span class="ns-go">이 떡 보기 →</span>` : ""}</div></article>`;
    /* 카드 */
    const card = it => `<article class="card${it.badges.includes("soldout") ? " is-soldout" : ""}" data-id="${esc(it.id)}">
        <div class="ph">${photo(it)}<div class="ph-badges">${badges(it, ["new", "month", "soldout"])}</div>${it.video ? `<span class="ph-video">${ICON.play}</span>` : ""}</div>
        <div class="tx"><h3>${esc(it.name)}</h3><p class="price">${priceText(it)}</p><div class="tx-badges">${badges(it, ["today", "reserve", "season"])}</div></div></article>`;
    const newCard = it => `<article class="n-card" data-id="${esc(it.id)}"><div class="ph">${photo(it)}</div><h3>${esc(it.name)}</h3><p class="price">${priceText(it)}</p></article>`;
    const secTitle = ([t, s]) => `<header class="sec-title"><h2>${esc(t)}</h2>${s ? `<span>${esc(s)}</span>` : ""}</header>`;
    const mo = new Date(M.today + "T00:00:00").getMonth();
    const newItems = DATA.filter(d => d.badges.includes("new"));
    const priceDate = (ST.priceDate || "").replace(/-/g, ".");

    document.body.insertAdjacentHTML("afterbegin", `
      ${previewing ? `<div class="previewbar">미리보기 · 아직 저장하지 않은 모습이에요 (이 창은 닫아도 됩니다)</div>` : ""}
      <header class="top"><div class="band">${esc(ST.band || "")}</div>
        <div class="top-in"><img class="logo" src="assets/logo-word.png" alt="허성원명가">
        <p class="hours">${esc(ST.hours)} · 본점 / 상동점(무인판매)</p>
        <div class="top-btns"><a class="btn btn-fill" href="tel:${esc(telRaw)}">${ICON.tel}전화하기</a><a class="btn btn-line" href="${esc(smsHref())}">${ICON.sms}문자 문의</a></div></div></header>
      <main>
        ${months.length ? `<section class="month">${secTitle(["이달의 떡", MONTH_KO[mo] + "월, 사모님이 고른 떡"])}<div class="m-rail">${months.map(monthCard).join("")}</div>
          <div class="dots m-dots">${months.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div></section>` : ""}
        ${newItems.length ? `<section class="new">${secTitle(["새로 나온 떡", ""])}<div class="n-rail">${newItems.map(newCard).join("")}</div></section>` : ""}
        ${M.news.length ? `<section class="news">${secTitle(["이달의 소식", ""])}<div class="ns-rail">${M.news.map(newsCard).join("")}</div></section>` : ""}
        <div class="filter" id="filter">
          <nav class="tabs">${CATS.map((c, i) => `<button class="${i ? "" : "on"}" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}</nav>
          <div class="tools"><label class="search">${ICON.search}<input type="search" placeholder="떡 이름 검색 (예: 백설기)" id="q" aria-label="떡 이름 검색"></label></div>
        </div>
        <section class="list">${secTitle(["전체 떡", ""])}<p class="count" id="count"></p><div id="grid"></div></section>
        <section class="info">
          <h2>주문 안내</h2>
          <dl><dt>주문 방법</dt><dd>${M.pay.on ? "이 페이지에서 바로 예약 · " : ""}전화 · 문자${ST.insta ? ` · 인스타 DM(@${esc(ST.insta)})` : ""}</dd>
            <dt>예약</dt><dd>배지에 적힌 날짜 전까지 주문해 주세요. 행사 성격에 맞춰 구성 변경 가능합니다.</dd>
            <dt>수령</dt><dd>본점 방문 · 상동점(무인판매) · 퀵/택배는 문의</dd>
            <dt>길찾기</dt><dd><a class="maplink" href="${esc(ST.map1)}" target="_blank" rel="noopener">본점 지도</a> · <a class="maplink" href="${esc(ST.map2)}" target="_blank" rel="noopener">상동점 지도</a></dd></dl>
          <p class="note">가격 기준일 ${esc(priceDate)} · 전화 ${esc(ST.tel)}</p>
        </section>
      </main>
      <nav class="dock"><a href="tel:${esc(telRaw)}">${ICON.tel}<span>전화</span></a><a href="${esc(smsHref())}">${ICON.sms}<span>문자</span></a><a href="#" id="go-map">${ICON.map}<span>길찾기</span></a></nav>
      <div class="where" id="where"><a href="${esc(ST.map1)}" target="_blank" rel="noopener">본점 <small>거제 중곡동 · 지도 열기</small></a><a href="${esc(ST.map2)}" target="_blank" rel="noopener">상동점 (무인판매) <small>지도 열기</small></a></div>
      <div class="toast" id="toast" role="status" aria-live="polite"></div>
      <div class="scrim" id="scrim"></div>
      <aside class="sheet" id="sheet" aria-hidden="true" role="dialog" aria-modal="true" aria-label="떡 자세히 보기"></aside>`);

    /* 목록 */
    let cat = "전체", q = "";
    function draw() {
      const list = DATA.filter(d => (cat === "전체" || d.cat === cat) && (!q || d.name.includes(q)));
      $("#count").textContent = `${cat} ${list.length}가지`;
      $("#grid").innerHTML = list.length ? `<div class="grid">${list.map(card).join("")}</div>` : `<p class="empty">"${esc(q)}" 떡을 찾지 못했어요.<br>전화나 문자로 물어봐 주세요.</p>`;
    }
    draw();
    $(".tabs").addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      cat = b.dataset.cat; document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b)); draw();
      b.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    });
    $("#q").addEventListener("input", e => { q = e.target.value.trim(); draw(); });
    const rail = $(".m-rail"), mdots = $(".m-dots");
    if (rail && mdots) rail.addEventListener("scroll", () => { const i = Math.round(rail.scrollLeft / (rail.scrollWidth / months.length)); mdots.querySelectorAll("i").forEach((d, k) => d.classList.toggle("on", k === i)); });

    /* 상세 (아래에서 올라오는 시트 / PC는 창) */
    const sheet = $("#sheet"), scrim = $("#scrim");
    function guideHtml(it) {
      const g = it.guide || {}, rows = [["feat", "이런 떡이에요", g.feat], ["keep", "보관은 이렇게", g.keep], ["eat", "맛있게 먹는 법", g.eat]].filter(r => r[2]);
      if (!rows.length) return "";
      return `<section class="guide"><h3>떡 안내</h3><dl>${rows.map(r => `<div><dt>${GI[r[0]]}${r[1]}</dt><dd>${esc(r[2])}</dd></div>`).join("")}</dl>
        <p class="guide-note">떡은 받은 날 드시는 게 가장 좋아요. 보관이 걱정되면 매장에 물어봐 주세요.</p></section>`;
    }
    function open(id) {
      const it = DATA.find(d => d.id === id); if (!it) return;
      const slides = [];
      slides.push(`<div class="slide">${it.imgs[0] ? `<img src="${esc(it.imgs[0])}" alt="${esc(it.name)}">` : photo(it)}</div>`);
      const v = it.video;
      if (v && v.kind === "upload") slides.push(`<div class="slide vid real"><video src="${esc(v.src)}" ${it.imgs[0] ? `poster="${esc(it.imgs[0])}"` : ""} controls playsinline preload="metadata"></video></div>`);
      else if (v) slides.push(`<div class="slide vid">${photo(it)}<button class="play" data-url="${esc(v.url)}" aria-label="${esc(VID[v.platform] || "영상")} 새 창으로 보기">${ICON.play}</button><span class="vid-tag">${esc(VID[v.platform] || "영상")} · 누르면 새 창</span></div>`);
      it.imgs.slice(1).forEach(s => slides.push(`<div class="slide"><img src="${esc(s)}" alt="${esc(it.name)} 사진"></div>`));
      const reserve = it.badges.includes("soldout") ? "오늘은 품절이에요. 다음 입고는 전화로 물어봐 주세요."
        : it.badges.includes("today") ? "당일 구매 가능해요. 수량이 많으면 미리 연락 주세요."
        : it.reserveDays ? `받으실 날 ${it.reserveDays}일 전까지 예약해 주세요.` : "수량이 많으면 미리 연락 주세요.";
      sheet.innerHTML = `
        <div class="grab"></div><button class="x" aria-label="닫기">${ICON.close}</button>
        <div class="sheet-body">
          <div class="gal"><div class="gal-rail">${slides.join("")}</div>${slides.length > 1 ? `<button class="gal-nav prev" aria-label="이전 사진">${ICON.next}</button><button class="gal-nav next" aria-label="다음 사진">${ICON.next}</button>` : ""}
            <div class="dots gal-dots">${slides.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div><span class="gal-count">1 / ${slides.length}</span></div>
          <div class="det">
            <p class="det-cat">${esc(it.cat)}</p><h2>${esc(it.name)}</h2><div class="det-badges">${badges(it)}</div>
            ${it.desc ? `<p class="det-desc">${esc(it.desc)}</p>` : ""}
            <table class="units"><caption>단위별 가격</caption><tbody>${it.units.map(u => `<tr><th>${esc(u[0])}${u[2] || u[3] > 1 ? `<small>${esc([u[3] > 1 ? `최소 ${u[3]}개부터` : "", u[2]].filter(Boolean).join(" · "))}</small>` : ""}</th><td>${u[1] == null ? "<span>문의</span>" : `<b>${won(u[1])}</b>원`}</td></tr>`).join("")}</tbody></table>
            <p class="det-reserve">${reserve}</p>
            <p class="det-note">행사 성격에 맞춰 구성 변경 가능합니다 · 가격 기준일 ${esc(priceDate)}</p>
            ${guideHtml(it)}
          </div>
        </div>
        <div class="sheet-cta"><a class="btn btn-fill" href="${esc(smsHref(it.name))}">${ICON.sms}이 떡 문의하기</a><a class="btn btn-line" href="tel:${esc(telRaw)}" aria-label="전화">${ICON.tel}</a><button class="btn btn-line share" aria-label="이 떡 링크 복사">${ICON.share}</button></div>`;
      const gr = $(".gal-rail", sheet);
      gr.addEventListener("scroll", () => { const i = Math.round(gr.scrollLeft / gr.clientWidth); sheet.querySelectorAll(".gal-dots i").forEach((d, k) => d.classList.toggle("on", k === i)); $(".gal-count", sheet).textContent = `${i + 1} / ${slides.length}`; });
      history.replaceState(null, "", location.pathname + location.search + "#" + id);
      sheet.dataset.oid = id;
      sheet.classList.add("on"); scrim.classList.add("on"); sheet.setAttribute("aria-hidden", "false"); document.body.classList.add("lock");
    }
    function close() {
      sheet.querySelectorAll("video").forEach(v => { try { v.pause(); } catch (_) {} });
      sheet.classList.remove("on"); scrim.classList.remove("on"); sheet.setAttribute("aria-hidden", "true"); document.body.classList.remove("lock");
      history.replaceState(null, "", location.pathname + location.search);
    }
    const toast = (t, ms = 2600) => { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), ms); };
    const copy = async text => {
      try { await navigator.clipboard.writeText(text); return true; }
      catch (_) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (_) {} ta.remove(); return ok; }
    };
    document.addEventListener("click", async e => {
      if (e.target.closest("#go-map")) { e.preventDefault(); return $("#where").classList.toggle("on"); }
      $("#where").classList.remove("on");
      if (e.target.closest(".paytest, .order")) return;
      const nav = e.target.closest(".gal-nav");
      if (nav) { const gr = $(".gal-rail", sheet); return gr.scrollBy({ left: nav.classList.contains("next") ? gr.clientWidth : -gr.clientWidth, behavior: "smooth" }); }
      if (e.target.closest(".share")) {
        const url = new URL("./#" + sheet.dataset.oid, location.href).href;
        return toast(await copy(url) ? "이 떡만 보이는 링크를 복사했어요. 문자에 붙여 보내세요." : "복사하지 못했어요. 주소창의 주소를 길게 눌러 복사해 주세요.");
      }
      const pl = e.target.closest(".play");
      if (pl) { if (pl.dataset.url) window.open(pl.dataset.url, "_blank", "noopener"); return; }
      if (e.target.closest(".x") || e.target === scrim) { const Mo = window.MOTION; return Mo && Mo.close ? Mo.close(close, sheet) : close(); }
      if (e.target.closest(".sheet")) return;
      const c = e.target.closest("[data-id]");
      if (c) { const Mo = window.MOTION; Mo && Mo.open ? Mo.open(c, () => open(c.dataset.id), sheet) : open(c.dataset.id); }
    });
    document.addEventListener("keydown", e => { if (e.key !== "Escape" || !sheet.classList.contains("on")) return; const Mo = window.MOTION; Mo && Mo.close ? Mo.close(close, sheet) : close(); });

    window.APP = { M, DATA, find: id => DATA.find(d => d.id === id), toast, open, close, esc, won, telRaw, smsHref, previewing };
    const hash = decodeURIComponent(location.hash.slice(1));
    if (hash) {
      if (DATA.some(d => d.id === hash)) open(hash);     // 떡 하나만 콕 집어 보내는 링크
      else { history.replaceState(null, "", location.pathname + location.search); setTimeout(() => toast("그 떡은 지금 메뉴에 없어요. 전화로 물어봐 주세요."), 300); }
    }
    try { if (window.initMotion) window.initMotion(); } catch (_) {}
    if (window.initOrder) window.initOrder();
  }

  start();
})();
