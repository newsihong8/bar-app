/* 사모님 메뉴판 — 관리 화면 동작. 서버와는 api.js 의 API.* 로만 이야기합니다. */
(function () {
  const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
  const esc = t => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const won = n => n == null ? "문의" : Number(n).toLocaleString("ko-KR");
  const NAME = { s: "사모님", d: "대표님", seed: "처음 데이터", "손님": "손님" };
  const AV = { s: "사", d: "대" };
  const TITLES = { list: "떡 목록", month: "이달의 떡 · 소식", board: "가격표 이미지 보관함", todo: "반영할 일 · 변경 이력", set: "설정", order: "주문 관리" };
  const UNITS = ["조각", "되", "말", "개", "박스", "세트", "판", "1kg"];
  const W = "일월화수목금토";
  const IMG_MAX = 8 * 1024 * 1024, VIDEO_MAX = 60 * 1024 * 1024;
  const toast = (t, ms = 2800) => { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), ms); };
  const clone = o => JSON.parse(JSON.stringify(o));
  const ago = iso => {
    if (!iso) return ""; const s = (Date.now() - new Date(iso).getTime()) / 1000;
    return s < 60 ? "방금" : s < 3600 ? `${Math.floor(s / 60)}분 전` : s < 86400 ? `${Math.floor(s / 3600)}시간 전` : `${Math.floor(s / 86400)}일 전`;
  };
  const md = iso => { if (!iso) return ""; const d = new Date(iso); return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, "0")} ${W[d.getDay()]} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const dayLabel = s => { const d = new Date(s + "T00:00:00"); return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, "0")} (${W[d.getDay()]})`; };
  const whoChip = u => `<i class="who ${u === "s" || u === "d" ? "w-" + u : "w-x"}">${esc(NAME[u] || u)}</i>`;

  let S = null, ME = null, ORDERS = [], lastNew = -1;

  /* ================= 로그인 ================= */
  let lgUser = "s", lgPin = "", lgBusy = false;
  function paintLogin() {
    $$("#lg-who button").forEach(b => b.classList.toggle("on", b.dataset.u === lgUser));
    $("#lg-hint").textContent = NAME[lgUser] + " 비밀번호 4자리";
    $$("#lg-dots i").forEach((d, i) => d.classList.toggle("on", i < lgPin.length));
  }
  function showLogin(msg) {
    document.body.classList.add("locked"); document.body.classList.remove("editing");
    lgPin = ""; paintLogin(); $("#lg-msg").textContent = msg || "";
    stopPolling();
  }
  API.onAuthLost = () => { if (!document.body.classList.contains("locked")) showLogin("다시 들어와 주세요. (로그인이 끝났어요)"); };
  async function tryLogin(user, pin, msgEl) {
    try { await API.login(user, pin); return true; }
    catch (e) { msgEl.textContent = e.message; return false; }
  }
  $("#lg-who").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; lgUser = b.dataset.u; lgPin = ""; $("#lg-msg").textContent = ""; paintLogin(); });
  async function lgKey(k) {
    if (lgBusy) return;
    if (k === "←") lgPin = lgPin.slice(0, -1); else if (/^\d$/.test(k) && lgPin.length < 4) lgPin += k;
    paintLogin();
    if (lgPin.length === 4) {
      lgBusy = true; $$("#lg-pad button").forEach(b => b.disabled = true);
      const ok = await tryLogin(lgUser, lgPin, $("#lg-msg"));
      lgBusy = false; $$("#lg-pad button").forEach(b => b.disabled = false); lgPin = ""; paintLogin();
      if (ok) boot();
    }
  }
  $("#lg-pad").addEventListener("click", e => { const b = e.target.closest("button"); if (b) lgKey(b.textContent.trim()); });
  document.addEventListener("keydown", e => {
    if (document.body.classList.contains("locked")) { if (/^\d$/.test(e.key)) lgKey(e.key); else if (e.key === "Backspace") lgKey("←"); }
  });

  /* ================= 시작 · 새로 불러오기 ================= */
  async function boot() {
    try { S = await API.state(); }
    catch (e) { if (e.status === 401) return showLogin(); return showLogin(e.message); }
    ME = S.me.user;
    document.body.classList.remove("locked");
    paintAll();
    startPolling();
    const h = location.hash.slice(1); if (TITLES[h] && !(h === "order" && S.orderFeature === false)) go(h);
    toast(NAME[ME] + "으로 들어왔어요.");
  }
  async function refresh(keepEdit = true) {
    try { S = await API.state(); } catch (e) { return toast(e.message); }
    paintAll(keepEdit);
  }
  /* 온라인 주문·결제 기능이 꺼져 있으면(서버 ORDER_FEATURE) 주문 관련 화면을 모두 숨김 — 가격표 전용 */
  function applyFeature() {
    const off = !!S && S.orderFeature === false;
    document.body.classList.toggle("no-order", off);
    $$('[data-go="order"], #p-order, .payset, .npayset, .order-only').forEach(el => { el.hidden = off; });
    const sw = document.querySelector('[data-b="pay"]'); const li = sw && sw.closest("li"); if (li) li.hidden = off;
    if (off && location.hash === "#order") go("list");
  }
  function paintAll(keepEdit = true) {
    applyFeature();
    paintMe(); paintCounts(); drawChips(); drawList(); fillSelects();
    drawMonth(); drawNews(); drawTodo(); drawSettings(); drawOrders();
    if (keepEdit && E && E.id && !isDirty()) { const it = item(E.id); if (it && !it.deleted) load(E.id, false, true); }
  }
  const item = id => S.items.find(x => x.id === id);
  const catName = id => (S.cats.find(c => c.id === id) || {}).name || "";
  const inMonth = id => S.month.slots.some(s => s.id === id);
  const soldToday = it => it.badges.soldout === S.today;

  /* 누가 들어와 있는지 · 다른 사람 접속 */
  function paintMe() {
    $$("[data-who]").forEach(a => { a.className = "av w-" + ME; a.textContent = AV[ME]; });
    $$("[data-who-name]").forEach(n => { n.textContent = NAME[ME]; });
    const o = (S.others || [])[0];
    $$("[data-also]").forEach(n => {
      n.hidden = !o;
      if (o) n.textContent = (n.classList.contains("also-side") ? "● " : "") + `${o.name}도 ${n.classList.contains("also-side") ? "지금 " : ""}접속 중`;
    });
  }
  function paintCounts() {
    const c = S.counts || {};
    $$('[data-cnt="order"]').forEach(x => { x.hidden = !c.newOrders; x.textContent = c.newOrders || ""; });
    $$('[data-cnt="todo"]').forEach(x => { x.hidden = !c.todo; x.textContent = c.todo || ""; });
    document.title = (c.newOrders && S.orderFeature !== false ? `(${c.newOrders}) ` : "") + "허성원명가 메뉴판";
  }

  /* 화면 이동 (폰: 아래 탭 / PC: 왼쪽 메뉴) */
  $("#tabbar").innerHTML = $("#nav").innerHTML;
  function go(k) {
    if (document.body.classList.contains("editing") && isDirty() && !confirm("저장하지 않은 내용이 있어요. 그냥 나갈까요?")) return;
    $$(".page").forEach(p => p.classList.toggle("on", p.id === "p-" + k));
    $$("[data-go]").forEach(b => b.classList.toggle("on", b.dataset.go === k));
    $("#title").textContent = TITLES[k]; document.body.classList.remove("editing"); window.scrollTo(0, 0);
    history.replaceState(null, "", k === "list" ? location.pathname : "#" + k);
    if (k === "order") pollOrders();
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) { e.preventDefault(); go(b.dataset.go); } });

  /* ================= 떡 목록 ================= */
  let cat = "all", q = "";
  function drawChips() {
    const chips = [["all", "전체"], ...S.cats.map(c => [c.id, c.name]), ["hidden", "숨긴 떡"], ["deleted", "지운 떡"]];
    if (!chips.some(c => c[0] === cat)) cat = "all";
    $("#cats").innerHTML = chips.map(([k, n]) => `<button class="${k === cat ? "on" : ""}" data-cat="${esc(k)}">${esc(n)}</button>`).join("");
  }
  const tagsOf = it => {
    const b = it.badges, t = [];
    if (inMonth(it.id)) t.push(["month", "이달의 떡"]);
    if (b.new) t.push(["new", "신메뉴"]);
    if (b.today) t.push(["today", "당일"]);
    if (b.reserve) t.push(["reserve1", `예약 ${b.reserve}일`]);
    if (soldToday(it)) t.push(["soldout", "품절"]);
    if (b.season && b.season.on) t.push(["season", "제철"]);
    if (b.hidden) t.push(["soldout", "숨김"]);
    if (!b.pay) t.push(["reserve1", "문의만"]);
    return t;
  };
  const minP = it => { const p = it.units.map(u => u.price).filter(x => x != null); return p.length ? won(Math.min(...p)) + "원~" : "가격 문의"; };
  const thumb = it => it.imgs && it.imgs[0] ? `<img src="${esc(it.imgs[0].src)}" alt="" loading="lazy">` : `<span class="noimg">사진<br>없음</span>`;
  function listed() {
    return S.items.filter(d => (cat === "deleted" ? d.deleted : !d.deleted) && (cat === "all" || cat === "deleted" || (cat === "hidden" ? d.badges.hidden : d.cat === cat)) && (!q || d.name.includes(q)));
  }
  function drawList() {
    const l = listed();
    $("#items").innerHTML = l.length ? l.map(it => `<li data-id="${esc(it.id)}" class="${E && it.id === E.id ? "cur" : ""}${it.deleted ? " deleted" : ""}">${it.deleted ? "<span></span>" : '<span class="drag" aria-label="끌어서 순서 바꾸기">≡</span>'}<span class="th">${thumb(it)}</span>
      <div class="nm"><b>${esc(it.name)}</b><small>${esc(catName(it.cat))} · 단위 ${it.units.length}줄${it.imgs.length ? "" : " · <em>사진 없음</em>"}</small></div>
      <div class="pr">${it.deleted ? `<button class="btn line restore" data-restore="${esc(it.id)}">되살리기</button>` : `<b>${minP(it)}</b><span>${tagsOf(it).map(([c, n]) => `<i class="tg t-${c}">${esc(n)}</i>`).join("")}</span>`}</div></li>`).join("")
      : `<li class="empty">${cat === "deleted" ? "지운 떡이 없어요." : q ? `‘${esc(q)}’ 떡이 없어요.` : "떡이 없어요."}</li>`;
  }
  $("#cats").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; cat = b.dataset.cat; $$("#cats button").forEach(x => x.classList.toggle("on", x === b)); drawList(); });
  $("#q").addEventListener("input", e => { q = e.target.value.trim(); drawList(); });
  $("#items").addEventListener("click", async e => {
    const r = e.target.closest("[data-restore]");
    if (r) { try { await API.restoreItem(r.dataset.restore); toast("되살렸어요."); await refresh(); } catch (err) { toast(err.message); } return; }
    if (e.target.closest(".drag")) return;
    const li = e.target.closest("li[data-id]"); if (!li || li.classList.contains("deleted")) return;
    if (E && E.id !== li.dataset.id && isDirty() && !confirm("저장하지 않은 내용이 있어요. 다른 떡으로 넘어갈까요?")) return;
    load(li.dataset.id);
  });

  /* 끌어서 순서 바꾸기 (목록·종류 공통) */
  function draggable(list, onDone, canStart) {
    let d = null;
    list.addEventListener("pointerdown", e => {
      const h = e.target.closest(".drag"); if (!h || !list.contains(h)) return;
      if (canStart && !canStart()) return;
      e.preventDefault();
      const li = h.closest("li"); d = { li, moved: false, id: e.pointerId };
      li.classList.add("dragging");
      try { h.setPointerCapture(e.pointerId); } catch (_) {}
    });
    list.addEventListener("pointermove", e => {
      if (!d) return;
      const y = e.clientY, sibs = [...list.children].filter(x => x !== d.li && !x.classList.contains("empty"));
      const t = sibs.find(s => { const r = s.getBoundingClientRect(); return y < r.top + r.height / 2; });
      if (t) { if (d.li.nextElementSibling !== t) { list.insertBefore(d.li, t); d.moved = true; } }
      else if (list.lastElementChild !== d.li) { list.appendChild(d.li); d.moved = true; }
      if (y < 60) window.scrollBy(0, -12); else if (y > innerHeight - 80) window.scrollBy(0, 12);
    });
    const end = () => { if (!d) return; d.li.classList.remove("dragging"); const moved = d.moved; d = null; if (moved) onDone(); };
    list.addEventListener("pointerup", end); list.addEventListener("pointercancel", end);
  }
  draggable($("#items"), async () => {
    const vis = $$("#items li[data-id]").map(li => li.dataset.id);
    const all = S.items.map(x => x.id), pos = vis.map(id => all.indexOf(id)).sort((a, b) => a - b);
    const next = all.slice(); pos.forEach((p, k) => { next[p] = vis[k]; });
    try { await API.orderItems(next); const m = new Map(S.items.map(x => [x.id, x])); S.items = next.map(id => m.get(id)); toast("순서를 바꿨어요. 손님 화면에도 이 순서로 나와요."); }
    catch (e) { toast(e.message); await refresh(); }
  }, () => { if (q) { toast("검색 중에는 순서를 바꿀 수 없어요. 검색어를 지워 주세요."); return false; } if (cat === "deleted") return false; return true; });

  /* ================= 떡 추가·수정 ================= */
  let E = null;          // { id, ver, imgs:[src], videos:[...], ownText:[...], snap }
  $("#quick").innerHTML = UNITS.map(u => `<button>${esc(u)}</button>`).join("");
  const unitRow = (u = {}) => `<div class="unit" data-uid="${esc(u.id || "")}"><input value="${esc(u.label || "")}" placeholder="예: 20조각" maxlength="30" aria-label="단위"><input inputmode="numeric" value="${u.price == null ? "" : won(u.price)}" placeholder="가격 또는 비우면 ‘문의’" aria-label="가격"><input value="${esc(u.note || "")}" placeholder="메모 (예: 리본 포장)" maxlength="60" aria-label="메모"><input class="u-min" inputmode="numeric" value="${u.min > 1 ? u.min : ""}" placeholder="최소 수량" maxlength="3" aria-label="최소 수량"><button class="del" aria-label="줄 삭제">×</button></div>`;
  function fillSelects() {
    $("#e-cat").innerHTML = S.cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
    $("#bulk-cat").innerHTML = S.cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
    const gsel = $("#gc-cat"), gv = gsel.value; gsel.innerHTML = S.cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join(""); if (gv) gsel.value = gv; fillGuideCat();
    const nl = $("#news-link"), nv = nl.value;
    nl.innerHTML = `<option value="">연결 안 함</option>` + S.items.filter(d => !d.deleted).map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join(""); nl.value = nv;
  }
  const catGuide = cid => (S.settings.guideCat || {})[cid] || { feat: "", keep: "", eat: "" };
  function paintGuide() {
    const def = $("#g-def").classList.contains("on");
    ["#g-feat", "#g-keep", "#g-eat"].forEach(s => { $(s).readOnly = def; });
    $("#gmode").classList.toggle("own", !def); $("#g-def").setAttribute("aria-checked", def);
    $("#gmode-t").textContent = def ? `‘${catName($("#e-cat").value)}’ 공통 문구를 그대로 씁니다` : "이 떡만 따로 적은 문구를 씁니다";
  }
  function fillDefGuide() { const c = catGuide($("#e-cat").value); $("#g-feat").value = c.feat || ""; $("#g-keep").value = c.keep || ""; $("#g-eat").value = c.eat || ""; }
  const setSw = (k, on) => { const sw = $(`.sw[data-b="${k}"]`); sw.classList.toggle("on", !!on); sw.setAttribute("aria-checked", !!on); };
  const swOn = k => $(`.sw[data-b="${k}"]`).classList.contains("on");

  function load(id, isNew, quiet) {
    const it = isNew ? { name: "", cat: (cat !== "all" && cat !== "hidden" && cat !== "deleted") ? cat : S.cats[0].id, desc: "", units: [{ label: "", price: null, note: "", min: 1 }], imgs: [], videos: [],
      badges: { new: true, today: false, reserve: 1, season: { on: false, from: 0, to: 0 }, soldout: "", hidden: false, pay: true, dailyMax: 10 }, guide: { own: false, feat: "", keep: "", eat: "" } } : item(id);
    if (!it) return;
    E = { id: isNew ? null : id, ver: isNew ? 0 : it.ver, imgs: it.imgs.map(p => p.src), videos: clone(it.videos || []), ownText: it.guide && it.guide.own ? [it.guide.feat, it.guide.keep, it.guide.eat] : (it.guide ? [it.guide.feat, it.guide.keep, it.guide.eat] : ["", "", ""]), uploading: 0 };
    $("#edit").classList.remove("empty");
    $("#e-title").textContent = isNew ? "새 떡 추가" : it.name + " 수정";
    $("#saved").textContent = isNew ? "" : `${ago(it.updatedAt)} · ${NAME[it.updatedBy] || it.updatedBy}${it.updatedBy === "seed" ? "" : "이 저장"}`;
    $("#e-name").value = it.name; $("#e-cat").value = it.cat; $("#e-desc").value = it.desc || "";
    $("#units").innerHTML = it.units.map(unitRow).join("");
    const b = it.badges;
    setSw("new", b.new); setSw("month", !isNew && inMonth(it.id)); setSw("today", b.today); setSw("reserve", b.reserve > 0);
    $("#e-days").value = b.reserve || 1;
    setSw("season", b.season && b.season.on); $("#e-sfrom").value = b.season && b.season.on ? b.season.from : ""; $("#e-sto").value = b.season && b.season.on ? b.season.to : "";
    setSw("soldout", !isNew && soldToday(it)); setSw("pay", b.pay); $("#e-max").value = b.dailyMax || 0; setSw("hidden", b.hidden);
    const own = it.guide && it.guide.own;
    $("#g-def").classList.toggle("on", !own);
    if (own) { $("#g-feat").value = it.guide.feat; $("#g-keep").value = it.guide.keep; $("#g-eat").value = it.guide.eat; } else fillDefGuide();
    paintGuide(); drawPhotos(); drawVideos();
    $("#v-url").value = ""; $("#del-item").hidden = isNew;
    E.snap = JSON.stringify(collect());
    if (!quiet) { document.body.classList.add("editing"); $(".edit-body").scrollTop = 0; }
    drawList();
  }
  function collect() {
    const price = v => { const t = String(v).replace(/[^\d]/g, ""); return t === "" ? null : Number(t); };
    const num = (v, d) => { const t = String(v).replace(/[^\d]/g, ""); return t === "" ? d : Number(t); };
    const def = $("#g-def").classList.contains("on");
    return {
      name: $("#e-name").value.trim(), cat: $("#e-cat").value, desc: $("#e-desc").value.trim(),
      units: $$("#units .unit").map(r => { const i = $$("input", r); return { id: r.dataset.uid || null, label: i[0].value.trim(), price: price(i[1].value), note: i[2].value.trim(), min: Math.max(1, num(i[3].value, 1)) }; }),
      imgs: E.imgs.map(src => ({ src })), videos: E.videos.map(v => v.kind === "upload" ? { kind: "upload", src: v.src, main: !!v.main } : { kind: "link", url: v.url, main: !!v.main }),
      badges: { new: swOn("new"), month: swOn("month"), today: swOn("today"), reserve: swOn("reserve") ? Math.max(1, num($("#e-days").value, 1)) : 0,
        season: swOn("season") ? { on: true, from: num($("#e-sfrom").value, 0), to: num($("#e-sto").value, 0) } : { on: false, from: 0, to: 0 },
        soldout: swOn("soldout"), hidden: swOn("hidden"), pay: swOn("pay"), dailyMax: num($("#e-max").value, 0) },
      guide: def ? { own: false, feat: E.ownText[0] || "", keep: E.ownText[1] || "", eat: E.ownText[2] || "" } : { own: true, feat: $("#g-feat").value.trim(), keep: $("#g-keep").value.trim(), eat: $("#g-eat").value.trim() },
    };
  }
  const isDirty = () => !!(E && E.snap && document.body.contains($("#edit")) && !$("#edit").classList.contains("empty") && JSON.stringify(collect()) !== E.snap);
  addEventListener("beforeunload", e => { if (isDirty()) { e.preventDefault(); e.returnValue = ""; } });

  $("#add").addEventListener("click", () => { if (isDirty() && !confirm("저장하지 않은 내용이 있어요. 새 떡을 추가할까요?")) return; load(null, true); $("#e-name").focus(); });
  $("#back").addEventListener("click", () => { if (isDirty() && !confirm("저장하지 않은 내용이 있어요. 그냥 나갈까요?")) return; document.body.classList.remove("editing"); });
  $("#addunit").addEventListener("click", () => { $("#units").insertAdjacentHTML("beforeend", unitRow()); $("#units").lastChild.querySelector("input").focus(); });
  $("#quick").addEventListener("click", e => { if (e.target.tagName !== "BUTTON") return; $("#units").insertAdjacentHTML("beforeend", unitRow({ label: e.target.textContent })); $$("input", $("#units").lastChild)[1].focus(); });
  $("#units").addEventListener("input", e => { const r = e.target.closest(".unit"), i = $$("input", r); if (e.target === i[1]) { const t = i[1].value.replace(/[^\d]/g, ""); i[1].value = t ? Number(t).toLocaleString("ko-KR") : ""; } });
  $("#edit").addEventListener("click", e => {
    if (e.target.closest(".unit .del")) { if ($$("#units .unit").length <= 1) return toast("단위·가격 줄은 한 줄 이상 있어야 해요."); e.target.closest(".unit").remove(); return; }
    const sg = e.target.closest("#vseg button"); if (sg) { $$("#vseg button").forEach(x => x.classList.toggle("on", x === sg)); $$(".vpane").forEach(p => p.classList.toggle("on", p.dataset.v === sg.dataset.v)); return; }
    const sw = e.target.closest(".sw[data-b]"); if (sw) { sw.classList.toggle("on"); sw.setAttribute("aria-checked", sw.classList.contains("on")); return; }
  });
  $("#g-def").addEventListener("click", () => {
    const sw = $("#g-def"); sw.classList.toggle("on");
    if (sw.classList.contains("on")) { E.ownText = [$("#g-feat").value, $("#g-keep").value, $("#g-eat").value]; fillDefGuide(); }
    else { $("#g-feat").value = E.ownText[0] || ""; $("#g-keep").value = E.ownText[1] || ""; $("#g-eat").value = E.ownText[2] || ""; }
    paintGuide();
  });
  $("#e-cat").addEventListener("change", () => { if ($("#g-def").classList.contains("on")) fillDefGuide(); paintGuide(); });

  /* 사진 */
  function drawPhotos(up = []) {
    $("#photos").innerHTML = E.imgs.map((s, i) => `<div class="ph" data-i="${i}"><img src="${esc(s)}" alt="" title="누르면 대표 사진으로">${i ? `<button class="mk" data-main="${i}">대표로</button>` : "<em>대표</em>"}<button class="del" data-delph="${i}" aria-label="사진 삭제">×</button></div>`).join("")
      + up.map(p => `<div class="ph up">${Math.round(p * 100)}%</div>`).join("")
      + `<button class="ph add" id="ph-cam"><b>+</b>사진 찍기</button><button class="ph add" id="ph-album"><b>+</b>앨범에서</button>`;
  }
  $("#photos").addEventListener("click", e => {
    if (e.target.closest("#ph-cam")) return $("#f-cam").click();
    if (e.target.closest("#ph-album")) return $("#f-album").click();
    const d = e.target.closest("[data-delph]"); if (d) { if (!confirm("이 사진을 뺄까요? (저장해야 반영돼요)")) return; E.imgs.splice(+d.dataset.delph, 1); return drawPhotos(); }
    const m = e.target.closest("[data-main]") || (e.target.tagName === "IMG" && e.target.closest(".ph"));
    if (m) { const i = +(m.dataset.main || m.dataset.i); if (!i) return; const [s] = E.imgs.splice(i, 1); E.imgs.unshift(s); drawPhotos(); toast("대표 사진으로 바꿨어요. 저장해야 손님 화면에 반영돼요."); }
  });
  async function uploadFiles(files, kind, onDone) {
    const list = [...files]; if (!list.length) return;
    const prog = list.map(() => 0);
    for (let k = 0; k < list.length; k++) {
      const f = list[k], isV = kind === "video";
      if (isV ? !/^video\//.test(f.type) : !/^image\//.test(f.type)) { toast(isV ? "영상 파일만 올릴 수 있어요." : "사진 파일만 올릴 수 있어요."); continue; }
      if (f.size > (isV ? VIDEO_MAX : IMG_MAX)) { toast(isV ? "영상은 60MB까지 올릴 수 있어요. 짧게 잘라 주세요." : "사진·GIF는 8MB까지 올릴 수 있어요."); continue; }
      const target = E;   // 올리는 동안 다른 떡을 열어도 처음 떡에만 붙게
      target && (target.uploading += 1);
      try { const r = await API.upload(f, p => { prog[k] = p; if (E !== target) return; if (kind === "photo") drawPhotos(prog.slice(k).filter((_, j) => j === 0)); else toast(`올리는 중… ${Math.round(p * 100)}%`, 1500); });
        if (target !== E && (kind === "photo" || kind === "video") && onDone.forItem) toast("다른 떡을 열어서 올린 파일은 붙이지 않았어요. 다시 올려 주세요."); else onDone(r); }
      catch (e) { toast(e.message); }
      finally { target && (target.uploading -= 1); }
    }
  }
  const forItem = fn => { fn.forItem = true; return fn; };
  const onPick = (inp, kind, fn) => inp.addEventListener("change", async () => { const files = inp.files; await uploadFiles(files, kind, fn); inp.value = ""; });
  onPick($("#f-cam"), "photo", forItem(r => { E.imgs.push(r.src); drawPhotos(); }));
  onPick($("#f-album"), "photo", forItem(r => { if (E.imgs.length >= 12) return toast("사진은 12장까지예요."); E.imgs.push(r.src); drawPhotos(); }));

  /* 영상 */
  const VN = { reels: "인스타 릴스", shorts: "유튜브 쇼츠", youtube: "유튜브 영상" };
  function drawVideos() {
    const first = E.imgs[0];
    $("#videos").innerHTML = E.videos.length ? E.videos.map((v, i) => `<li><span class="vthumb">${v.kind === "upload" ? `<video src="${esc(v.src)}" muted preload="metadata"></video>` : first ? `<img src="${esc(first)}" alt="">` : ""}<i>▶</i></span>
      <div><b>${v.kind === "upload" ? "매장 영상 (직접 올림)" : esc(VN[v.platform] || "영상 링크")}</b><small>${v.kind === "upload" ? `${v.at ? esc(md(v.at)) + " 올림" : "저장하면 올라가요"}` : `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.url)}</a>`}</small></div>
      <label class="radio"><input type="radio" name="mainv" data-mainv="${i}" ${v.main ? "checked" : ""}>대표</label><button class="del" data-delv="${i}" aria-label="영상 삭제">×</button></li>`).join("")
      : `<li class="none">아직 넣은 영상이 없어요.</li>`;
  }
  $("#videos").addEventListener("click", e => {
    const d = e.target.closest("[data-delv]"); if (d) { const [v] = E.videos.splice(+d.dataset.delv, 1); if (v.main && E.videos[0]) E.videos[0].main = true; return drawVideos(); }
    const m = e.target.closest("[data-mainv]"); if (m) { E.videos.forEach((v, i) => { v.main = i === +m.dataset.mainv; }); }
  });
  $("#v-drop").addEventListener("click", () => $("#f-video").click());
  onPick($("#f-video"), "video", forItem(r => { if (E.videos.length >= 5) return toast("영상은 5개까지예요."); E.videos.push({ kind: "upload", src: r.src, main: !E.videos.length }); drawVideos(); toast("영상을 올렸어요. 저장해야 반영돼요."); }));
  $("#v-add").addEventListener("click", () => {
    const u = $("#v-url").value.trim(), help = $("#v-help");
    let plat = null;
    if (/^https:\/\/(www\.|m\.)?instagram\.com\/(reel|reels|p)\/[A-Za-z0-9_-]+/.test(u)) plat = "reels";
    else if (/^https:\/\/(www\.|m\.)?youtube\.com\/shorts\/[A-Za-z0-9_-]+/.test(u)) plat = "shorts";
    else if (/^https:\/\/(www\.|m\.)?youtube\.com\/watch\?v=[A-Za-z0-9_-]{6,20}/.test(u) || /^https:\/\/youtu\.be\/[A-Za-z0-9_-]{6,20}/.test(u)) plat = "youtube";
    if (!plat) { help.className = "help"; help.textContent = "인스타 릴스나 유튜브 쇼츠 주소가 아니에요. [공유] → [링크 복사]로 얻은 https:// 주소를 붙여 주세요."; return; }
    if (E.videos.length >= 5) return toast("영상은 5개까지예요.");
    if (E.videos.some(v => v.url === u)) return toast("이미 넣은 주소예요.");
    E.videos.push({ kind: "link", url: u, platform: plat, main: !E.videos.length }); drawVideos();
    help.className = "help ok"; help.textContent = `✓ ${VN[plat]} 주소로 확인됐어요. 저장하면 반영돼요.`; $("#v-url").value = "";
  });

  /* 저장 · 충돌 */
  let pending = null;
  async function save(force) {
    if (E.uploading > 0) return toast("사진·영상을 올리는 중이에요. 끝난 뒤 저장해 주세요.");
    const data = collect();
    if (!data.name) { $("#e-name").focus(); return toast("이름을 적어 주세요."); }
    const bad = $$("#units .unit").find(r => !$("input", r).value.trim());
    if (bad) { bad.classList.add("bad"); $("input", bad).focus(); return toast("단위 칸을 적어 주세요. (안 쓰는 줄은 × 로 지워요)"); }
    const btn = $("#save"); btn.disabled = true; btn.textContent = "저장 중…";
    try {
      const ver = force ? force.ver : E.ver;
      const r = E.id ? await API.saveItem(E.id, ver, data) : await API.addItem(data);
      const before = S.counts.todo;
      E.id = r.item.id;
      await refresh(false);
      load(E.id, false, true);
      toast(S.counts.todo > before ? "저장했어요. 바뀐 가격이 ‘반영할 일’에 올라갔어요." : "저장했어요. 손님 화면에 바로 반영됩니다.");
    } catch (e) {
      if (e.status === 409 && e.data && e.data.conflict) showConflict(e.data, data);
      else toast(e.message);
    } finally { btn.disabled = false; btn.textContent = "저장"; }
  }
  $("#save").addEventListener("click", () => save());
  function showConflict(c, mine) {
    const cur = c.current, o = c.by === "s" || c.by === "d" ? c.by : (ME === "s" ? "d" : "s");
    pending = { cur, mine };
    $("#cf-av").className = "av w-" + o; $("#cf-av").textContent = AV[o];
    const nm = c.byName || NAME[o];
    $("#cf-title").textContent = c.by === ME ? "다른 기기에서 이 떡을 먼저 고쳤어요" : `방금 ${nm}이 이 떡을 고쳤어요`;
    $("#cf-when").textContent = `${ago(c.at)} · ${nm}`;
    $("#cf-th1").textContent = `${nm}이 저장한 값`; $("#cf-r-s").textContent = `${nm}이 고친 내용으로`;
    const rows = [];
    /* 저장하는 모든 칸을 비교: 이름·종류·설명 / 단위마다 가격·메모·최소·순서 / 배지 전부 / 사진(장수·순서·대표) / 영상(주소·대표) / 떡 안내 */
    const add = (k, a, b) => { a = a == null ? "" : String(a); b = b == null ? "" : String(b); if (a !== b) rows.push([k, a || "(비어 있음)", b || "(비어 있음)"]); };
    const cut = t => (t || "").length > 40 ? t.slice(0, 40) + "…" : (t || "");
    add("이름", cur.name, mine.name); add("종류", catName(cur.cat), catName(mine.cat));
    if ((cur.desc || "") !== (mine.desc || "")) rows.push(["설명", cut(cur.desc) || "(없음)", cut(mine.desc) || "(없음)"]);
    const labs = [...new Set([...cur.units.map(u => u.label), ...mine.units.map(u => u.label)])];
    labs.forEach(l => { const a = cur.units.find(u => u.label === l), b = mine.units.find(u => u.label === l);
      if (!a || !b) return add(`${l}`, a ? "있음" : "없음", b ? "있음" : "없음");
      add(`${l} 가격`, a.price == null ? "문의" : won(a.price) + "원", b.price == null ? "문의" : won(b.price) + "원");
      add(`${l} 메모`, a.note, b.note); add(`${l} 최소 수량`, a.min || 1, b.min || 1); });
    add("단위 순서", cur.units.map(u => u.label).join(" · "), mine.units.map(u => u.label).join(" · "));
    const onoff = v => v ? "켜짐" : "꺼짐", cb = cur.badges, mb = mine.badges;
    add("신메뉴", onoff(cb.new), onoff(mb.new)); add("이달의 떡", onoff(inMonth(cur.id)), onoff(mb.month)); add("당일 구매 가능", onoff(cb.today), onoff(mb.today));
    add("예약 필요", cb.reserve ? `${cb.reserve}일 전` : "꺼짐", mb.reserve ? `${mb.reserve}일 전` : "꺼짐");
    add("제철", cb.season && cb.season.on ? `${cb.season.from}~${cb.season.to}월` : "꺼짐", mb.season.on ? `${mb.season.from}~${mb.season.to}월` : "꺼짐");
    add("오늘 품절", onoff(cb.soldout === S.today), onoff(mb.soldout)); add("바로 결제", onoff(cb.pay), onoff(mb.pay)); add("숨기기", onoff(cb.hidden), onoff(mb.hidden));
    add("하루 최대", cb.dailyMax || 0, mb.dailyMax || 0);
    const ci = cur.imgs.map(p => p.src), mi = mine.imgs.map(p => p.src);
    add("사진 장수", ci.length + "장", mi.length + "장");
    if (ci.length === mi.length && ci.join() !== mi.join()) rows.push(["사진", ci[0] !== mi[0] ? "대표 사진 다름" : "사진·순서 다름", ci[0] !== mi[0] ? "대표 사진 다름" : "사진·순서 다름"]);
    const vk = v => (v.kind === "upload" ? "올린 영상 " + (v.src || "").split("/").pop().slice(-8) : (v.url || "")) + (v.main ? " (대표)" : "");
    add("영상", cur.videos.map(vk).join(", ") || "없음", mine.videos.map(vk).join(", ") || "없음");
    add("떡 안내", cur.guide.own ? "따로 적음" : "기본 문구", mine.guide.own ? "따로 적음" : "기본 문구");
    if (cur.guide.own && mine.guide.own) [["feat", "안내: 특징"], ["keep", "안내: 보관"], ["eat", "안내: 먹는 법"]].forEach(([k, n]) => { if ((cur.guide[k] || "") !== (mine.guide[k] || "")) rows.push([n, cut(cur.guide[k]), cut(mine.guide[k])]); });
    $("#cf-rows").innerHTML = rows.length ? rows.map(r => `<tr><th>${esc(r[0])}</th><td>${esc(r[1])}</td><td class="mine">${esc(r[2])}</td></tr>`).join("")
      : `<tr><td colspan="3">보이는 내용은 같아요. 어느 쪽을 골라도 됩니다.</td></tr>`;
    $("#cf-dim").classList.add("on"); $("#cf-reload").focus();
  }
  $("#cf-reload").addEventListener("click", async () => {
    $("#cf-dim").classList.remove("on"); if (!pending) return;
    await refresh(false); load(pending.cur.id, false, true); pending = null;
    toast("새로 불러왔어요. 다시 고칠 것이 있으면 고친 뒤 저장해 주세요.");
  });
  $("#cf-force").addEventListener("click", async () => {
    $("#cf-dim").classList.remove("on"); if (!pending) return;
    const p = pending; pending = null;
    await save({ ver: p.cur.ver });
  });

  /* 미리보기 · 지우기 */
  $("#pv").addEventListener("click", async () => {
    const w = window.open("about:blank", "_blank");
    try {
      const r = await API.preview(E.id, collect());
      try { localStorage.setItem("hsw-preview", JSON.stringify({ t: Date.now(), item: r.item })); } catch (_) {}
      if (w) w.location.href = "./?preview=1#" + encodeURIComponent(r.item.id); else location.href = "./?preview=1#" + encodeURIComponent(r.item.id);
    } catch (e) { if (w) w.close(); toast(e.message); }
  });
  $("#del-item").addEventListener("click", async () => {
    if (!E.id) return;
    const it = item(E.id);
    if (!confirm(`‘${it.name}’을(를) 지울까요?\n손님 화면에서 사라지고, 목록의 [지운 떡]에서 되살릴 수 있어요.`)) return;
    try { await API.deleteItem(E.id); toast("지웠어요. [지운 떡]에서 되살릴 수 있어요."); E = null; $("#edit").classList.add("empty"); $("#e-title").textContent = "떡을 골라 주세요"; $("#saved").textContent = ""; document.body.classList.remove("editing"); await refresh(false); }
    catch (e) { toast(e.message); }
  });

  /* ================= 주문 ================= */
  let oseg = "new";
  const PAYCLS = { test_paid: "p-ok", wait: "p-wait", ready: "p-wait", test_refunded: "p-off", none: "p-off" };
  const ST = { new: "s-new", ing: "s-ing", done: "s-done", cancel: "s-cancel" };
  function smsConfirm(o) {
    const body = `[허성원명가] ${o.name}님, 주문(${o.no})이 확정됐어요. ${dayLabel(o.day)} ${o.time} · ${o.howLabel}. 주문 확인: ${location.origin}/o/${o.token}`;
    return `sms:${o.tel}?&body=${encodeURIComponent(body)}`;
  }
  function drawOrders() {
    const list = ORDERS.filter(o => oseg === "done" ? (o.status === "done" || o.status === "cancel") : o.status === oseg);
    const n = s => ORDERS.filter(o => o.status === s).length;
    $("#oc-new").textContent = n("new") || ""; $("#oc-ing").textContent = n("ing") || "";
    $("#os-new").textContent = n("new");
    $("#os-today").textContent = ORDERS.filter(o => o.day === S.today && (o.status === "new" || o.status === "ing")).length;
    const t = new Date(S.today + "T00:00:00"), mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    const wk = ORDERS.filter(o => o.pay.status === "test_paid" && new Date(o.at) >= mon).reduce((a, o) => a + o.total, 0);
    $("#os-week").textContent = won(wk) + "원";
    $("#orders").innerHTML = list.length ? list.map(o => {
      const btns = o.status === "new" ? `<button class="btn fill" data-act="confirm" data-no="${esc(o.no)}">확정</button>${o.pay.status === "wait" ? `<button class="btn line" data-act="paid" data-no="${esc(o.no)}">입금 확인</button>` : ""}<a class="btn line" href="tel:${esc(o.tel)}">전화</a><button class="btn line" data-act="cancel" data-no="${esc(o.no)}">취소·환불</button>`
        : o.status === "ing" ? `<button class="btn fill" data-act="done" data-no="${esc(o.no)}">전달 완료</button><a class="btn line" href="${esc(smsConfirm(o))}">확정 문자</a>${o.pay.status === "wait" ? `<button class="btn line" data-act="paid" data-no="${esc(o.no)}">입금 확인</button>` : ""}<a class="btn line" href="tel:${esc(o.tel)}">전화</a><button class="btn line" data-act="cancel" data-no="${esc(o.no)}">취소·환불</button>` : "";
      return `<li class="${ST[o.status]}">
        <header><b>${esc(dayLabel(o.day))} ${esc(o.time)}</b><span class="chips2"><i class="${PAYCLS[o.pay.status] || ""}">${esc(o.payLabel)}</i><em>${esc(o.statusLabel)}</em></span></header>
        <p class="who">${esc(o.name)} · ${esc(o.howLabel)} <small>${esc(o.no)}</small></p>
        <ul>${o.items.map(i => `<li><span>${esc(i.name)} ${esc(i.unit)}</span><b>× ${i.qty}</b></li>`).join("")}</ul>
        ${o.cancelReq && (o.status === "new" || o.status === "ing") ? `<p class="creq">손님이 취소를 요청했어요 · ${esc(md(o.cancelReq.at))} · [취소·환불]로 처리해 주세요</p>` : ""}
        ${o.addr ? `<p class="memo"><b>받는 곳</b>${esc(o.addr)}</p>` : ""}
        ${o.req ? `<p class="memo"><b>손님 요청</b>${esc(o.req)}</p>` : ""}
        <footer><span>${esc(o.methodLabel)} · ${esc(o.tel.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3"))}</span><strong>${won(o.total)}원</strong></footer>
        <p class="ohist">${o.history.map(h => `<span>${whoChip(h.by)}${esc(md(h.at))} ${esc(h.act)}</span>`).join("")}</p>
        ${btns ? `<div class="oact">${btns}</div>` : ""}</li>`;
    }).join("") : `<li class="empty">${oseg === "new" ? "새 주문이 없어요." : oseg === "ing" ? "준비 중인 주문이 없어요." : "끝난 주문이 없어요."}</li>`;
  }
  $("#oseg").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; oseg = b.dataset.s; $$("#oseg button").forEach(x => x.classList.toggle("on", x === b)); drawOrders(); });
  $("#orders").addEventListener("click", async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const o = ORDERS.find(x => x.no === b.dataset.no), act = b.dataset.act;
    if (act === "cancel" && !confirm(`${o.name}님 주문(${o.no})을 취소할까요?${o.pay.status === "test_paid" ? "\n시험 결제라 실제 환불은 일어나지 않아요." : ""}`)) return;
    if (act === "done" && !confirm("전달 완료로 바꿀까요?")) return;
    b.disabled = true;
    try {
      const r = await API.orderAct(o.no, act); S.counts = r.counts; paintCounts();
      await pollOrders();
      toast({ confirm: "확정했어요. [준비 중]의 ‘확정 문자’로 손님에게 문자를 보낼 수 있어요.", done: "전달 완료로 바꿨어요.", cancel: "취소했어요.", paid: "입금 확인으로 바꿨어요." }[act]);
    } catch (err) { toast(err.message); b.disabled = false; await pollOrders(); }
  });
  async function pollOrders() {
    if (S && S.orderFeature === false) return;
    try {
      const r = await API.orders(); ORDERS = r.orders; S.counts = r.counts; paintCounts();
      const n = ORDERS.filter(o => o.status === "new").length;
      if (lastNew >= 0 && n > lastNew) toast(`새 주문이 들어왔어요 (${n - lastNew}건)`, 4000);
      lastNew = n;
      drawOrders();
    } catch (_) { /* 잠깐 끊겨도 다음 번에 다시 */ }
  }
  let timers = [];
  function startPolling() {
    stopPolling(); lastNew = -1; pollOrders();
    timers.push(setInterval(() => { if (document.visibilityState === "visible") pollOrders(); }, 8000));
    timers.push(setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try { const r = await API.me(); S.others = r.others; S.counts = r.counts; paintMe(); paintCounts(); }
      catch (e) { if (e.status === 401) showLogin("다시 들어와 주세요. (로그인이 끝났어요)"); }
    }, 30000));
  }
  function stopPolling() { timers.forEach(clearInterval); timers = []; }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S && !document.body.classList.contains("locked")) pollOrders(); });

  /* 결제 켜고 끄기 (주문 탭 띠 + 설정의 큰 스위치가 같이 움직임) */
  function paintCfg() {
    const P = S.settings.pay;
    $$(".sw[data-cfg]").forEach(sw => { const k = sw.dataset.cfg; sw.classList.toggle("on", k === "pay" ? P.on : !!P.methods[k]); sw.setAttribute("aria-checked", sw.classList.contains("on")); });
    $$(".sw[data-pick]").forEach(sw => { sw.classList.toggle("on", !!P.pickup[sw.dataset.pick]); sw.setAttribute("aria-checked", sw.classList.contains("on")); });
    const none = P.on && !Object.values(P.methods).some(Boolean);
    $("#master").classList.toggle("off", !P.on || none); $("#paybar").classList.toggle("off", !P.on || none);
    $("#master-t").textContent = none ? "켜짐 · 그런데 받을 결제 수단이 없어 손님 화면에는 ‘문의하기’만 보입니다" : P.on ? "켜짐 · 손님이 페이지에서 바로 예약·결제(시험)할 수 있습니다" : "꺼짐 · 손님 화면에는 ‘문의하기’만 보입니다";
    $("#paybar-t").textContent = none ? "결제 수단 없음 · 문의만 받는 중" : P.on ? "온라인 결제 받는 중 (시험 결제)" : "온라인 결제 쉬는 중 (문의만 받음)";
  }
  document.addEventListener("click", async e => {
    const sw = e.target.closest(".sw[data-cfg], .sw[data-pick]"); if (!sw || !S) return;
    const P = S.settings.pay, body = {};
    if (sw.dataset.cfg === "pay") body.pay = { on: !P.on };
    else if (sw.dataset.cfg) body.pay = { methods: { ...P.methods, [sw.dataset.cfg]: !P.methods[sw.dataset.cfg] } };
    else body.pay = { pickup: { ...P.pickup, [sw.dataset.pick]: !P.pickup[sw.dataset.pick] } };
    sw.classList.toggle("on");
    try {
      const r = await API.saveSettings(body); S.settings = r.settings; paintCfg();
      toast(sw.dataset.cfg === "pay" ? (S.settings.pay.on ? "온라인 결제를 켰어요. 손님 화면에 바로 반영됩니다." : "온라인 결제를 껐어요. 손님 화면에는 문의하기만 보입니다.") : "바꿨어요. 손님 화면에 반영됩니다.");
    } catch (err) { paintCfg(); toast("저장하지 못해 원래대로 돌렸어요. " + err.message); }
  });

  /* ================= 이달의 떡 · 소식 ================= */
  let MW = null;
  function drawMonth() {
    MW = clone(S.month);
    $("#m-from").value = MW.from; $("#m-to").value = MW.to;
    paintSlots();
  }
  function paintSlots() {
    const opts = sel => S.items.filter(d => !d.deleted).map(d => `<option value="${esc(d.id)}" ${d.id === sel ? "selected" : ""}>${esc(d.name)}</option>`).join("");
    $("#slots").innerHTML = MW.slots.map((s, i) => {
      const it = item(s.id); if (!it) return "";
      const hasV = (it.videos || []).length > 0, v = hasV ? (it.videos.find(x => x.main) || it.videos[0]) : null;
      return `<article class="slot" data-i="${i}"><span class="no">${i + 1}</span><div class="sph">${thumb(it)}</div>
        <div class="sbody"><b>${esc(it.name)}</b><small>${minP(it)}${it.badges.hidden ? " · 숨김 상태" : ""}</small><label>한 줄 문구<input data-copy="${i}" value="${esc(s.copy)}" maxlength="20" placeholder="예: 포슬포슬 햇밤이 가득"></label>
          <div class="mmain"><span>메인으로 보여 줄 것</span><div class="seg2"><button class="${s.main !== "video" ? "on" : ""}" data-main="photo" data-i="${i}">사진</button><button class="${s.main === "video" ? "on" : ""}" data-main="video" data-i="${i}" ${hasV ? "" : "disabled"}>영상</button></div>
          <small>${!v ? "이 떡에는 아직 영상이 없어요 (떡 수정에서 넣을 수 있어요)" : v.kind === "upload" ? "직접 올린 영상 · 소리 없이 자동 반복" : "링크 영상(릴스·쇼츠)은 자동 재생이 안 돼 사진 + ▶ 로 보여요"}</small></div>
          <select data-swap="${i}" hidden aria-label="다른 떡으로 바꾸기">${opts(s.id)}</select></div>
        <div class="sact"><button class="btn line" data-swapbtn="${i}">떡 바꾸기</button><button class="del" data-delslot="${i}" aria-label="빼기">×</button></div></article>`;
    }).join("") + (MW.slots.length < 3 ? `<article class="slot add"><b>+ 떡 더하기</b><select id="slot-add" aria-label="이달의 떡 더하기"><option value="">떡 고르기</option>${opts("")}</select></article>` : "")
      + `<p class="help">최대 3개까지 · 기간이 지나면 손님 화면에서 자동으로 내려가요 · 저장을 눌러야 반영돼요</p>`;
  }
  $("#slots").addEventListener("click", e => {
    const m = e.target.closest("[data-main]"); if (m && !m.disabled) { MW.slots[+m.dataset.i].main = m.dataset.main; return paintSlots(); }
    const sb = e.target.closest("[data-swapbtn]"); if (sb) { const s = $(`[data-swap="${sb.dataset.swapbtn}"]`); s.hidden = !s.hidden; if (!s.hidden) s.focus(); return; }
    const d = e.target.closest("[data-delslot]"); if (d) { MW.slots.splice(+d.dataset.delslot, 1); return paintSlots(); }
  });
  $("#slots").addEventListener("input", e => { const c = e.target.closest("[data-copy]"); if (c) MW.slots[+c.dataset.copy].copy = c.value; });
  $("#slots").addEventListener("change", e => {
    const s = e.target.closest("[data-swap]");
    if (s) { if (MW.slots.some((x, k) => x.id === s.value && k !== +s.dataset.swap)) { toast("이미 고른 떡이에요."); return paintSlots(); } MW.slots[+s.dataset.swap] = { id: s.value, copy: "", main: "photo" }; return paintSlots(); }
    if (e.target.id === "slot-add" && e.target.value) { if (MW.slots.some(x => x.id === e.target.value)) { toast("이미 고른 떡이에요."); return paintSlots(); } MW.slots.push({ id: e.target.value, copy: "", main: "photo" }); paintSlots(); }
  });
  $("#m-save").addEventListener("click", async () => {
    MW.from = $("#m-from").value; MW.to = $("#m-to").value;
    try { const r = await API.saveMonth(MW); S.month = r.month; toast("이달의 떡을 저장했어요. 손님 화면에 바로 반영됩니다."); await refresh(); }
    catch (e) { toast(e.message); }
  });

  let NA = { id: null, media: null };
  const NT = { gif: "GIF", video: "영상", photo: "사진" };
  function drawNews() {
    $("#newslist").innerHTML = S.news.length ? S.news.map(n => {
      const it = n.item && item(n.item), m = n.media;
      const past = n.until && S.today >= n.until;
      return `<li class="${n.on && !past ? "" : "off"}" data-nid="${esc(n.id)}"><span class="th">${!m ? '<span class="noimg">사진<br>없음</span>' : m.kind === "video" ? `<video src="${esc(m.src)}" muted preload="metadata"></video>` : `<img src="${esc(m.src)}" alt="">`}</span>
        <div class="nm"><b>${esc(n.title)}</b><small>${esc(md(n.at).slice(0, 5))} 올림${n.until ? ` · ${esc(n.until.slice(5).replace("-", "."))} 내림${past ? "(지남)" : ""}` : ""}${it ? ` · ${esc(it.name)}와 연결` : ""} · ${esc(NAME[n.by] || "")}</small><button class="btn line nedit" data-nedit="${esc(n.id)}">고치기</button></div>
        <i class="tg t-${!m || m.kind === "photo" ? "today" : "new"}">${m ? NT[m.kind] : "글"}</i><button class="sw ${n.on ? "on" : ""}" role="switch" aria-checked="${n.on}" data-news="${esc(n.id)}" aria-label="손님 화면에 보이기"></button><button class="del" data-ndel="${esc(n.id)}" aria-label="소식 삭제">×</button></li>`;
    }).join("") : `<li class="empty">올린 소식이 없어요.</li>`;
  }
  function paintNA() {
    const m = NA.media, box = $("#na-media");
    box.hidden = !m;
    if (m) box.innerHTML = `<span class="th">${m.kind === "video" ? `<video src="${esc(m.src)}" muted autoplay loop playsinline></video>` : `<img src="${esc(m.src)}" alt="">`}</span><span>${NT[m.kind]} 골랐어요</span><button class="del" id="na-mdel" aria-label="사진·영상 빼기">×</button>`;
    $("#na-title").textContent = NA.id ? "소식 고치기" : "+ 소식 올리기";
    $("#na-save").textContent = NA.id ? "고친 내용 저장" : "소식 올리기";
    $("#na-cancel").hidden = !NA.id;
  }
  function resetNA() { NA = { id: null, media: null }; $("#na-t").value = ""; $("#na-x").value = ""; $("#news-link").value = ""; $("#na-until").value = ""; paintNA(); }
  $("#newsadd").addEventListener("click", e => { if (e.target.closest("#na-mdel")) { NA.media = null; paintNA(); } });
  $("#na-img").addEventListener("click", () => $("#f-na-img").click());
  $("#na-vid").addEventListener("click", () => $("#f-na-vid").click());
  onPick($("#f-na-img"), "photo", r => { NA.media = { kind: r.kind === "gif" ? "gif" : "photo", src: r.src }; paintNA(); });
  onPick($("#f-na-vid"), "video", r => { NA.media = { kind: "video", src: r.src }; paintNA(); });
  $("#na-cancel").addEventListener("click", resetNA);
  $("#na-save").addEventListener("click", async () => {
    const body = { title: $("#na-t").value.trim(), text: $("#na-x").value.trim(), media: NA.media, item: $("#news-link").value, until: $("#na-until").value };
    if (!body.title) { $("#na-t").focus(); return toast("제목을 적어 주세요."); }
    try { NA.id ? await API.saveNews(NA.id, body) : await API.addNews(body); toast(NA.id ? "소식을 고쳤어요." : "소식을 올렸어요. 손님 화면에 바로 나와요."); resetNA(); await refresh(); }
    catch (e) { toast(e.message); }
  });
  $("#newslist").addEventListener("click", async e => {
    const sw = e.target.closest("[data-news]");
    if (sw) { const on = !sw.classList.contains("on"); try { await API.saveNews(sw.dataset.news, { on }); toast(on ? "손님 화면에 보여요." : "손님 화면에서 내렸어요."); await refresh(); } catch (err) { toast(err.message); } return; }
    const d = e.target.closest("[data-ndel]");
    if (d) { if (!confirm("이 소식을 지울까요? 되살릴 수 없어요. (잠깐 내리려면 스위치를 끄세요)")) return; try { await API.deleteNews(d.dataset.ndel); toast("소식을 지웠어요."); await refresh(); } catch (err) { toast(err.message); } return; }
    const ed = e.target.closest("[data-nedit]");
    if (ed) { const n = S.news.find(x => x.id === ed.dataset.nedit); NA = { id: n.id, media: n.media ? clone(n.media) : null }; $("#na-t").value = n.title; $("#na-x").value = n.text; $("#news-link").value = n.item || ""; $("#na-until").value = n.until || ""; paintNA(); $("#newsadd").scrollIntoView({ block: "start", behavior: "smooth" }); }
  });

  /* ================= 가격표 보관함 ================= */
  const BOARDS = [["설기류_1", "설기류"], ["찹쌀떡류_1", "찹쌀떡류"], ["시루맵쌀가루류", "시루·맵쌀·가루"], ["송편모찌류", "송편·모찌"], ["세트밥종류", "세트·밥"]];
  $("#boards").innerHTML = BOARDS.map(([f, n]) => { const src = "assets/board/" + encodeURIComponent(f) + ".jpg"; return `<article class="board"><div class="bimg"><img src="${src}" alt="${esc(n)} 가격표" loading="lazy"></div>
    <div class="binfo"><b>${esc(n)}</b><small>A3 · 2026.11.09 만든 이미지</small></div><div class="bact"><a class="btn line" href="${src}" target="_blank" rel="noopener">크게 보기</a><a class="btn line" href="${src}" download="${esc(f)}.jpg">내려받기</a><button class="btn fill" data-share="${src}" data-name="${esc(f)}.jpg">문자에 붙이기</button></div></article>`; }).join("");
  $("#boards").addEventListener("click", async e => {
    const b = e.target.closest("[data-share]"); if (!b) return;
    try {
      const blob = await (await fetch(b.dataset.share)).blob(), file = new File([blob], b.dataset.name, { type: "image/jpeg" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: "허성원명가 가격표" });
      else toast("이 기기에서는 바로 붙일 수 없어요. [내려받기] 뒤 문자에 사진으로 붙여 주세요.", 4000);
    } catch (err) { if (err && err.name !== "AbortError") toast("붙이지 못했어요. [내려받기]를 써 주세요."); }
  });

  /* ================= 반영할 일 · 변경 이력 ================= */
  let logf = "all";
  const CHN = [["naver", "네이버 플레이스"], ["kakao", "카카오맵"], ["a3", "A3 가격표"]];
  function drawTodo() {
    const showAll = $("#todo-all").checked;
    const ch = S.changes.slice().reverse().filter(c => (logf === "all" || c.by === logf) && (showAll || !Object.values(c.checks).every(Boolean)));
    const left = S.changes.filter(c => !Object.values(c.checks).every(Boolean));
    $("#todo-n").textContent = `반영할 가격 ${left.length}건`;
    const txt = "[허성원명가 가격 반영할 것]\n" + left.map(c => `${c.itemName} ${c.unit}: ${c.from == null ? "새로" : won(c.from)} → ${c.to == null ? "삭제" : won(c.to) + "원"} (${CHN.filter(([k]) => !c.checks[k]).map(x => x[1]).join(", ")})`).join("\n");
    $("#todo-sms").href = "sms:?&body=" + encodeURIComponent(txt.slice(0, 1500));
    $("#changes").innerHTML = ch.length ? ch.map(c => `<li class="${Object.values(c.checks).every(Boolean) ? "alldone" : ""}"><div class="cinfo"><b>${esc(c.itemName)}</b><small>${esc(c.unit)} · ${esc(md(c.at).slice(0, 5))} · ${esc(NAME[c.by] || c.by)} 변경</small></div>
      <p class="cprice">${c.from == null ? "<s>새로</s>" : `<s>${won(c.from)}</s>`} → <b>${c.to == null ? "줄 삭제" : won(c.to) + "원"}</b></p>
      <div class="cch">${CHN.map(([k, n]) => `<button class="ck${c.checks[k] ? " on" : ""}" data-cid="${c.id}" data-ch="${k}" aria-pressed="${!!c.checks[k]}">${n}</button>`).join("")}</div></li>`).join("")
      : `<li class="empty">${showAll ? "바뀐 가격이 없어요." : "반영할 가격이 없어요. 다 옮겨 적었어요."}</li>`;
    const log = S.log.slice().reverse().filter(l => logf === "all" || l.by === logf);
    $("#log").innerHTML = log.length ? log.map(l => { const it = l.item && item(l.item); return `<li><time>${esc(md(l.at))}</time><p>${it ? `<b>${esc(it.name)}</b> ` : ""}${esc(l.text)}</p>${whoChip(l.by)}</li>`; }).join("") : `<li class="empty">기록이 없어요.</li>`;
  }
  $("#todo-all").addEventListener("change", drawTodo);
  $("#logf").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; logf = b.dataset.f; $$("#logf button").forEach(x => x.classList.toggle("on", x === b)); drawTodo(); });
  $("#changes").addEventListener("click", async e => {
    const b = e.target.closest(".ck"); if (!b) return;
    const on = !b.classList.contains("on"); b.classList.toggle("on", on);
    try { const r = await API.checkChange(b.dataset.cid, b.dataset.ch, on); const c = S.changes.find(x => String(x.id) === b.dataset.cid); if (c) Object.assign(c, r.change); S.counts = r.counts; paintCounts(); drawTodo(); }
    catch (err) { b.classList.toggle("on", !on); toast(err.message); }
  });

  /* ================= 설정 ================= */
  function drawSettings() {
    const cnt = id => S.items.filter(d => d.cat === id && !d.deleted).length;
    $("#catlist").innerHTML = S.cats.map(c => `<li data-cid="${esc(c.id)}"><span class="drag">≡</span><input value="${esc(c.name)}" maxlength="16" aria-label="종류 이름"><small>${cnt(c.id)}가지</small><button class="del" aria-label="종류 빼기">×</button></li>`).join("");
    paintCfg();
    const P = S.settings.pay;
    $("#p-cutd").value = P.cutoffDays; $("#p-cuth").value = P.cutoffHour; $("#p-deadline-t").textContent = "지금: 온라인 주문은 " + (P.deadline || ""); $("#p-times").value = (P.times || []).join(", "); $("#p-cdays").value = P.cancelDays; $("#p-refund").value = P.refund || "";
    const st = S.settings.store;
    ["tel", "hours", "band", "insta", "priceDate", "owner", "bizNo", "mailOrderNo", "addr", "map1", "map2"].forEach(k => { $("#s-" + k).value = st[k] || ""; });
    $("#people").innerHTML = S.people.map(p => `<li><i class="av w-${p.user}">${AV[p.user]}</i><div><b>${esc(p.name)}${p.user === "d" ? " (바르마케팅)" : ""}</b><small>모든 기능 · 비밀번호 ${p.pinChangedAt ? esc(ago(p.pinChangedAt)) + " 바꿈" : "설정됨"}</small></div><button class="btn line" data-pin="${p.user}">비밀번호 바꾸기</button></li>`).join("");
    $("#testpay").hidden = S.payMode !== "test";
  }
  function fillGuideCat() { if (!S) return; const c = catGuide($("#gc-cat").value); $("#gc-feat").value = c.feat || ""; $("#gc-keep").value = c.keep || ""; $("#gc-eat").value = c.eat || ""; }
  $("#gc-cat").addEventListener("change", fillGuideCat);
  $("#gc-save").addEventListener("click", async () => {
    const cid = $("#gc-cat").value;
    try { const r = await API.saveSettings({ guideCat: { [cid]: { feat: $("#gc-feat").value, keep: $("#gc-keep").value, eat: $("#gc-eat").value } } }); S.settings = r.settings; toast(`‘${catName(cid)}’ 기본 문구를 저장했어요.`); await refresh(); }
    catch (e) { toast(e.message); }
  });
  draggable($("#catlist"), () => toast("순서를 바꿨어요. [종류 저장]을 눌러야 반영돼요."));
  $("#catlist").addEventListener("click", e => { const d = e.target.closest(".del"); if (!d) return; const li = d.closest("li"), n = +((li.querySelector("small") || {}).textContent || "0").replace(/\D/g, ""); if (n) return toast("떡이 들어 있는 종류는 뺄 수 없어요. 떡의 종류를 먼저 옮겨 주세요."); li.remove(); });
  $("#cat-add").addEventListener("click", () => { $("#catlist").insertAdjacentHTML("beforeend", `<li><span class="drag">≡</span><input value="" maxlength="16" placeholder="새 종류 이름" aria-label="종류 이름"><small>0가지</small><button class="del" aria-label="종류 빼기">×</button></li>`); $("#catlist").lastElementChild.querySelector("input").focus(); });
  $("#cat-save").addEventListener("click", async () => {
    const cats = $$("#catlist li").map(li => ({ id: li.dataset.cid || null, name: $("input", li).value.trim() }));
    if (cats.some(c => !c.name)) return toast("종류 이름을 적어 주세요.");
    try { await API.saveCats(cats); toast("종류를 저장했어요. 손님 화면 탭도 이 순서로 바뀌어요."); await refresh(); }
    catch (e) { toast(e.message); }
  });
  let bulkN = null, bulkLines = 0;
  const bulkAmt = () => { const t = $("#bulk-amt").value.replace(/[^\d-]/g, ""); return /^-?\d+$/.test(t) ? Number(t) : NaN; };
  $("#bulk-amt").addEventListener("input", () => { bulkN = null; $("#bulk-go").hidden = true; $("#bulk-list").hidden = true; });
  $("#bulk-cat").addEventListener("change", () => { bulkN = null; $("#bulk-go").hidden = true; $("#bulk-list").hidden = true; });
  $("#bulk-pv").addEventListener("click", async () => {
    const a = bulkAmt(); if (!a) return toast("올릴 금액을 숫자로 적어 주세요. 예) +2,000 또는 -1,000");
    try {
      const r = await API.bulkPrice($("#bulk-cat").value, a, false);
      bulkN = r.sig; bulkLines = r.lines;
      $("#bulk-help").innerHTML = `${esc(catName($("#bulk-cat").value))} ${r.items}가지 · 단위 ${r.lines}줄이 바뀝니다.${r.preview[0] ? ` 예) ${esc(r.preview[0].name)} ${esc(r.preview[0].unit)} ${won(r.preview[0].from)} → <b>${won(r.preview[0].to)}원</b>` : ""}`;
      $("#bulk-list").innerHTML = r.preview.map(p => `<li><span>${esc(p.name)} · ${esc(p.unit)}</span><span>${won(p.from)} → <b>${won(p.to)}</b></span></li>`).join("");
      $("#bulk-list").hidden = !r.lines; $("#bulk-go").hidden = !r.lines;
      $("#bulk-go").textContent = `이대로 ${r.lines}줄 적용 (${a > 0 ? "+" : ""}${won(a)}원)`;
    } catch (e) { toast(e.message); }
  });
  $("#bulk-go").addEventListener("click", async () => {
    if (bulkN == null) return;
    if (!confirm(`${catName($("#bulk-cat").value)} 가격 ${bulkLines}줄을 바꿀까요? 되돌리려면 반대로 다시 적용해야 해요.`)) return;
    try { const r = await API.bulkPrice($("#bulk-cat").value, bulkAmt(), true, bulkN); toast(`${r.applied}줄 바꿨어요. ‘반영할 일’에 올라갔어요.`); bulkN = null; $("#bulk-go").hidden = true; $("#bulk-list").hidden = true; await refresh(false); }
    catch (e) { toast(e.message); }
  });
  $("#p-save").addEventListener("click", async () => {
    const times = $("#p-times").value.split(",").map(s => s.trim()).filter(Boolean);
    try { const r = await API.saveSettings({ pay: { cutoffDays: $("#p-cutd").value, cutoffHour: $("#p-cuth").value, times, cancelDays: $("#p-cdays").value, refund: $("#p-refund").value } }); S.settings = r.settings; drawSettings(); toast("저장했어요. 손님 주문서에 바로 반영됩니다."); }
    catch (e) { toast(e.message); }
  });
  $("#s-save").addEventListener("click", async () => {
    const store = {}; ["tel", "hours", "band", "insta", "priceDate", "owner", "bizNo", "mailOrderNo", "addr", "map1", "map2"].forEach(k => { store[k] = $("#s-" + k).value; });
    try { const r = await API.saveSettings({ store }); S.settings = r.settings; toast("가게 정보를 저장했어요."); await refresh(); }
    catch (e) { toast(e.message); }
  });
  $("#install").addEventListener("click", () => toast("아이폰: 사파리 아래 [공유] → [홈 화면에 추가] · 안드로이드: 크롬 ⋮ 메뉴 → [홈 화면에 추가]", 6000));
  $("#logout").addEventListener("click", async () => { if (!confirm("이 기기에서 나갈까요?")) return; try { await API.logout(); } catch (_) {} showLogin("나갔어요."); });

  /* 비밀번호 바꾸기 */
  let pinTarget = null;
  $("#people").addEventListener("click", e => { const b = e.target.closest("[data-pin]"); if (!b) return; pinTarget = b.dataset.pin; $("#pin-title").textContent = `${NAME[pinTarget]} 비밀번호 바꾸기`; ["#pin-mine", "#pin-new", "#pin-new2"].forEach(s => { $(s).value = ""; }); $("#pin-dim").classList.add("on"); $("#pin-mine").focus(); });
  $("#pin-x").addEventListener("click", () => $("#pin-dim").classList.remove("on"));
  $("#pin-go").addEventListener("click", async () => {
    const a = $("#pin-mine").value, b = $("#pin-new").value, c = $("#pin-new2").value;
    if (!/^\d{4}$/.test(a) || !/^\d{4}$/.test(b)) return toast("비밀번호는 숫자 4자리예요.");
    if (b !== c) return toast("새 비밀번호 두 칸이 달라요.");
    try { await API.changePin(pinTarget, a, b); $("#pin-dim").classList.remove("on"); toast(`${NAME[pinTarget]} 비밀번호를 바꿨어요.`); await refresh(); }
    catch (e) { toast(e.message); }
  });

  /* 사람 바꾸기 (다른 사람으로 들어오기) */
  let pick = "s", typed = "";
  const paintPick = () => { $$(".who-pick button").forEach(b => b.classList.toggle("on", b.dataset.u === pick)); $("#who-hint").textContent = NAME[pick] + " 비밀번호 4자리"; $$("#who-dim .pin-dots i").forEach((d, i) => d.classList.toggle("on", i < typed.length)); };
  function openWho() { pick = ME === "s" ? "d" : "s"; typed = ""; $("#who-msg").textContent = ""; paintPick(); $("#who-dim").classList.add("on"); }
  $("#me").addEventListener("click", openWho); $("#me2").addEventListener("click", openWho);
  $("#who-x").addEventListener("click", () => $("#who-dim").classList.remove("on"));
  $("#who-dim").addEventListener("click", async e => {
    if (e.target.id === "who-dim") return $("#who-dim").classList.remove("on");
    const u = e.target.closest(".who-pick button"); if (u) { pick = u.dataset.u; typed = ""; $("#who-msg").textContent = ""; return paintPick(); }
    const k = e.target.closest("#who-pad button"); if (!k) return;
    const t = k.textContent.trim();
    typed = t === "←" ? typed.slice(0, -1) : typed.length < 4 ? typed + t : typed; paintPick();
    if (typed.length === 4) {
      if (isDirty() && !confirm("저장하지 않은 내용이 있어요. 그래도 사람을 바꿀까요?")) { typed = ""; return paintPick(); }
      const ok = await tryLogin(pick, typed, $("#who-msg")); typed = ""; paintPick();
      if (ok) { $("#who-dim").classList.remove("on"); E = null; $("#edit").classList.add("empty"); boot(); }
    }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { $("#who-dim").classList.remove("on"); $("#pin-dim").classList.remove("on"); } });

  /* 처음 열 때: 이미 들어와 있으면 바로, 아니면 로그인 화면 */
  $("#edit").classList.add("empty");
  API.me().then(() => boot()).catch(() => showLogin());
})();
