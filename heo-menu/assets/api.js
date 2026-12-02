/* 데이터 층 (온라인판) — 화면은 GitHub Pages, 데이터·사진은 구글 Apps Script + 드라이브.
   화면 코드는 fetch 를 직접 쓰지 않고 이 파일의 API.* 함수만 부릅니다.
   로그인 표(token)는 이 기기 안(localStorage)에만 저장하고, 매 요청에 함께 보냅니다. */
(function () {
  const EXEC = "https://script.google.com/macros/s/AKfycbwn4bD2d3lwhpj3weCM8lamTK0DDyWeazWoo39szk1Sa1gtDAaOfhpYDiLyrpcRWTr1/exec";
  const TK = "hsw-token";
  const getT = () => { try { return localStorage.getItem(TK) || ""; } catch (_) { return ""; } };
  const setT = v => { try { v ? localStorage.setItem(TK, v) : localStorage.removeItem(TK); } catch (_) {} };

  async function req(method, path, body, opt = {}) {
    let res;
    try {
      res = await fetch(EXEC, {
        method: "POST", redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ m: method, p: path, b: body === undefined ? null : body, t: getT() }),
      });
    } catch (_) { const e = new Error("인터넷 연결을 확인해 주세요. (서버에 닿지 못했어요)"); e.status = 0; throw e; }
    let env = null;
    try { env = await res.json(); } catch (_) { env = null; }
    if (!env || typeof env.status !== "number") { const e = new Error("잠시 문제가 생겼어요. 다시 해 주세요."); e.status = 500; throw e; }
    const data = env.data;
    if (env.status < 200 || env.status >= 300) {
      const e = new Error((data && data.error) || "잠시 문제가 생겼어요. 다시 해 주세요.");
      e.status = env.status; e.data = data || {};
      if (env.status === 401) { setT(""); if (typeof API.onAuthLost === "function" && !opt.noAuthHook) API.onAuthLost(); }
      throw e;
    }
    return data;
  }

  /* 사진은 폰에서 긴 변 2000px JPEG 로 줄여서 올림 (구글 쪽 용량 제한 때문) */
  function shrink(file) {
    return new Promise(resolve => {
      if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type || "")) return resolve(file);
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => {
        const max = 2000, k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
        if (k === 1 && file.size < 3 * 1024 * 1024) { URL.revokeObjectURL(url); return resolve(file); }
        const c = document.createElement("canvas");
        c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(b => resolve(b ? new File([b], (file.name || "photo").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file), "image/jpeg", 0.88);
      };
      im.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      im.src = url;
    });
  }
  const b64 = file => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error("파일을 읽지 못했어요."));
    r.readAsDataURL(file);
  });

  /* 올리기 (onProgress 0~1: 준비 0.2 → 보내는 중 → 끝 1) */
  async function upload(file, onProgress) {
    const p = v => { try { onProgress && onProgress(v); } catch (_) {} };
    if (/^video\//.test(file.type || "") && file.size > 30 * 1024 * 1024) {
      throw new Error("영상이 너무 커요(30MB까지). 유튜브·인스타에 올린 뒤 ‘링크로 넣기’를 써 주세요.");
    }
    p(0.05);
    const f = await shrink(file); p(0.2);
    const data = await b64(f); p(0.4);
    let t = 0.4; const tick = setInterval(() => { t = Math.min(0.92, t + 0.04); p(t); }, 500);
    try { const r = await req("POST", "/admin/upload", { name: f.name || "file", type: f.type || "application/octet-stream", data }); p(1); return r; }
    finally { clearInterval(tick); }
  }

  const enc = encodeURIComponent;
  const API = {
    onAuthLost: null,
    /* 손님 */
    menu: () => req("GET", "/public/menu"),
    createOrder: o => req("POST", "/public/orders", o),
    payTest: (token, method) => req("POST", `/public/orders/${enc(token)}/pay`, { method, test: true }),
    order: token => req("GET", `/public/orders/${enc(token)}`),
    cancelOrder: token => req("POST", `/public/orders/${enc(token)}/cancel`, {}),
    /* 관리 */
    login: async (user, pin) => { const r = await req("POST", "/admin/login", { user, pin }, { noAuthHook: true }); if (r && r.token) setT(r.token); return r; },
    logout: async () => { try { return await req("POST", "/admin/logout", {}); } finally { setT(""); } },
    me: () => req("GET", "/admin/me", undefined, { noAuthHook: true }),
    state: () => req("GET", "/admin/state"),
    upload,
    preview: (id, data) => req("POST", "/admin/preview", { id, data }),
    addItem: data => req("POST", "/admin/items", { data }),
    saveItem: (id, ver, data) => req("PUT", `/admin/items/${enc(id)}`, { ver, data }),
    deleteItem: id => req("DELETE", `/admin/items/${enc(id)}`, {}),
    restoreItem: id => req("POST", `/admin/items/${enc(id)}/restore`, {}),
    orderItems: ids => req("POST", "/admin/items-order", { ids }),
    saveMonth: m => req("PUT", "/admin/month", m),
    addNews: n => req("POST", "/admin/news", n),
    saveNews: (id, n) => req("PUT", `/admin/news/${enc(id)}`, n),
    deleteNews: id => req("DELETE", `/admin/news/${enc(id)}`, {}),
    orders: () => req("GET", "/admin/orders"),
    orderAct: (no, act) => req("POST", `/admin/orders/${enc(no)}/act`, { act }),
    checkChange: (id, ch, on) => req("POST", `/admin/changes/${enc(id)}`, { ch, on }),
    saveSettings: s => req("PUT", "/admin/settings", s),
    saveCats: cats => req("PUT", "/admin/cats", { cats }),
    bulkPrice: (cat, amount, apply, expect) => req("POST", "/admin/bulk-price", { cat, amount, apply: !!apply, expect }),
    changePin: (target, mine, next) => req("POST", "/admin/pin", { target, mine, new: next }),
  };
  window.API = API;
})();

/* 직접 올린 영상은 구글 드라이브에 있어서 <video> 로는 안 나옴 → 같은 자리에 드라이브 재생 창(iframe)으로 바꿔 끼움 */
(function () {
  const fix = root => (root.querySelectorAll ? root.querySelectorAll('video[src*="drive.google.com/file/d/"]') : []).forEach(v => {
    const f = document.createElement("iframe");
    f.src = v.getAttribute("src"); f.className = v.className; f.title = v.getAttribute("aria-label") || "영상";
    f.allow = "autoplay; fullscreen"; f.setAttribute("allowfullscreen", ""); f.loading = "lazy";
    f.style.cssText = "width:100%;height:100%;border:0;display:block;aspect-ratio:9/16;background:#000";
    v.replaceWith(f);
  });
  const start = () => { fix(document); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && fix(n.parentNode || n)))).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
