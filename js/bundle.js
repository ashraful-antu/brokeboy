(() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __esm = (fn, res) => function __init() {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // js/store.js
  function uid(prefix = "id") {
    const r = crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(2)) : [Math.random() * 1e9, Date.now()];
    return `${prefix}_${Date.now().toString(36)}${Array.from(r).map((n) => n.toString(36)).join("")}`.slice(0, 24);
  }
  function freshData() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    return {
      schema: SCHEMA_VERSION,
      meta: { createdAt: now, updatedAt: now, deviceId: uid("dev") },
      settings: {
        name: "",
        currency: "BDT",
        numberStyle: "lakh",
        digits: "en",
        theme: "dark",
        language: "en",
        monthlyBudget: 0,
        budgetStartDay: 1,
        jokes: true,
        hideAmounts: false,
        onboarded: false,
        warn80: true,
        warn100: true,
        remindRecurring: true,
        remindTuition: true,
        remindLoans: true,
        lock: { enabled: false, pin: null, bio: null, after: 1 },
        drive: {},
        hideOnOpen: false,
        notify: false
      },
      accounts: [],
      transactions: [],
      categories: [
        ...DEFAULT_EXPENSE_CATS.map(([id, name, icon2, color]) => ({ id, kind: "expense", name, icon: icon2, color, system: id === "fees" })),
        ...DEFAULT_INCOME_CATS.map(([id, name, icon2, color]) => ({ id, kind: "income", name, icon: icon2, color }))
      ],
      favourites: [],
      loans: [],
      students: [],
      goals: [],
      budgets: {},
      recurring: [],
      events: []
    };
  }
  function migrate(d) {
    const base = freshData();
    for (const k of Object.keys(base)) if (d[k] === void 0) d[k] = base[k];
    d.settings = { ...base.settings, ...d.settings };
    d.meta = { ...base.meta, ...d.meta };
    d.schema = SCHEMA_VERSION;
    return d;
  }
  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch (e) {
    }
    if (raw) {
      try {
        state.data = migrate(JSON.parse(raw));
        return;
      } catch (e) {
        console.warn("BrokeBoy: saved data unreadable, starting fresh", e);
      }
    }
    state.data = freshData();
  }
  function saveNow() {
    clearTimeout(saveTimer);
    try {
      localStorage.setItem(KEY, JSON.stringify(state.data));
      return true;
    } catch (e) {
      console.warn("BrokeBoy: could not save", e);
      return false;
    }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 150);
  }
  function subscribe(fn) {
    state.listeners.add(fn);
    return () => state.listeners.delete(fn);
  }
  function emit() {
    for (const fn of state.listeners) fn(state.data);
  }
  function commit(mutator, { undo = null } = {}) {
    const before = undo ? JSON.stringify(state.data) : null;
    mutator(state.data);
    state.data.meta.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    state.lastUndo = undo ? { label: undo, snapshot: before } : state.lastUndo;
    scheduleSave();
    emit();
  }
  function undoLast() {
    if (!state.lastUndo) return false;
    state.data = migrate(JSON.parse(state.lastUndo.snapshot));
    state.lastUndo = null;
    saveNow();
    emit();
    return true;
  }
  function replaceAll(data) {
    state.data = migrate(data);
    saveNow();
    emit();
  }
  function pickColor(name) {
    const k = name.trim().toLowerCase();
    if (KNOWN_COLORS[k]) return KNOWN_COLORS[k];
    const used = new Set(state.data.accounts.map((a) => a.color));
    return PALETTE.find((c) => !used.has(c)) || PALETTE[state.data.accounts.length % PALETTE.length];
  }
  function isCredit(a) {
    return a.type === "card" && a.cardKind === "credit";
  }
  function balanceOf(accountId) {
    const a = state.data.accounts.find((x) => x.id === accountId);
    if (!a) return 0;
    let bal = a.opening || 0;
    for (const t of state.data.transactions) {
      if (t.kind === "transfer") {
        if (t.accountId === accountId) bal -= t.amount;
        if (t.toAccountId === accountId) bal += t.amount;
      } else if (t.accountId === accountId) {
        bal += MONEY_IN.has(t.kind) ? t.amount : -t.amount;
      }
    }
    return bal;
  }
  function activeAccounts() {
    return state.data.accounts.filter((a) => !a.archived);
  }
  function totals() {
    let assets = 0, cardOwed = 0;
    for (const a of activeAccounts()) {
      const b = balanceOf(a.id);
      if (isCredit(a)) {
        if (b < 0) cardOwed += -b;
        else assets += b;
      } else assets += b;
    }
    return { assets, cardOwed };
  }
  function accountTxns(accountId, limit = 20) {
    return state.data.transactions.filter((t) => t.accountId === accountId || t.toAccountId === accountId).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)).slice(0, limit);
  }
  function category(id) {
    return state.data.categories.find((c) => c.id === id);
  }
  function account(id) {
    return state.data.accounts.find((a) => a.id === id);
  }
  function sortTxns(list) {
    return list.slice().sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  }
  function categoriesByUse(kind) {
    const cutoff = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
    const count = {};
    for (const t of state.data.transactions) if (t.kind === kind && t.date >= cutoff) count[t.categoryId] = (count[t.categoryId] || 0) + 1;
    return state.data.categories.filter((c) => c.kind === kind && !c.system && !c.hidden).map((c, i) => ({ c, n: count[c.id] || 0, i })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.c);
  }
  function addMonthsClamped(iso, months, day) {
    const [y, m] = iso.split("-").map(Number);
    const target = new Date(y, m - 1 + months, 1);
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day, last));
    const mm = String(target.getMonth() + 1).padStart(2, "0"), dd = String(target.getDate()).padStart(2, "0");
    return `${target.getFullYear()}-${mm}-${dd}`;
  }
  function nextMonthly(iso, day) {
    return addMonthsClamped(iso, 1, day);
  }
  function processRecurring(todayIso) {
    let added = 0;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const due = state.data.recurring.filter((r) => r.active && r.nextDate && r.nextDate <= todayIso);
    if (!due.length) return 0;
    commit((d) => {
      for (const r of d.recurring) {
        if (!r.active) continue;
        let guard = 0;
        while (r.nextDate && r.nextDate <= todayIso && guard++ < 24) {
          if (d.accounts.some((a) => a.id === r.accountId)) {
            d.transactions.push({
              id: uid("txn"),
              kind: r.kind,
              amount: r.amount,
              accountId: r.accountId,
              categoryId: r.categoryId,
              note: r.note,
              date: r.nextDate,
              tags: r.tags || [],
              createdAt: now,
              updatedAt: now,
              meta: { recurringId: r.id }
            });
            added++;
          }
          r.nextDate = nextMonthly(r.nextDate, r.day);
        }
      }
    });
    return added;
  }
  var KEY, SCHEMA_VERSION, state, DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS, saveTimer, ACCOUNT_TYPES, PALETTE, KNOWN_COLORS, MONEY_IN;
  var init_store = __esm({
    "js/store.js"() {
      KEY = "brokeboy.data.v1";
      SCHEMA_VERSION = 1;
      state = { data: null, listeners: /* @__PURE__ */ new Set(), lastUndo: null };
      DEFAULT_EXPENSE_CATS = [
        ["food", "Food", "food", "#C6F432"],
        ["groceries", "Groceries", "cart", "#86EFAC"],
        ["transport", "Transport", "bus", "#FB923C"],
        ["rent", "Rent", "home", "#60A5FA"],
        ["bills", "Bills", "bolt", "#FACC15"],
        ["internet", "Mobile & Internet", "wifi", "#A78BFA"],
        ["shopping", "Shopping", "bag", "#F472B6"],
        ["health", "Health", "heart", "#F87171"],
        ["education", "Education", "book", "#38BDF8"],
        ["fun", "Fun", "fun", "#FDBA74"],
        ["family", "Family", "users", "#5EEAD4"],
        ["gifts", "Gifts", "gift", "#E879F9"],
        ["personal", "Personal care", "heart", "#FDA4AF"],
        ["travel", "Travel", "bus", "#67E8F9"],
        ["charity", "Charity", "heart", "#BEF264"],
        ["other", "Other", "dots", "#9AA0AA"],
        ["fees", "Fees & charges", "coin", "#CBD5E1"]
      ];
      DEFAULT_INCOME_CATS = [
        ["salary", "Salary", "wallet", "#4ADE80"],
        ["tuition", "Tuition", "cap", "#4ADE80"],
        ["freelance", "Freelance", "doc", "#34D399"],
        ["business", "Business", "bag", "#2DD4BF"],
        ["gift_in", "Gift", "gift", "#A3E635"],
        ["other_in", "Other income", "coin", "#86EFAC"]
      ];
      saveTimer = null;
      ACCOUNT_TYPES = {
        cash: { label: "Cash", icon: "wallet", hint: "Wallet or cash at home" },
        mfs: { label: "Mobile financial service", icon: "phone", hint: "bKash, Nagad, Rocket, Upay\u2026" },
        bank: { label: "Bank account", icon: "bank", hint: "Savings or current account" },
        card: { label: "Card", icon: "card", hint: "Credit, debit or prepaid" }
      };
      PALETTE = ["#60A5FA", "#F472B6", "#FB923C", "#A78BFA", "#5EEAD4", "#FACC15", "#F87171", "#38BDF8", "#86EFAC", "#E879F9", "#C6F432", "#FDBA74"];
      KNOWN_COLORS = { bkash: "#F472B6", nagad: "#FB923C", rocket: "#A78BFA", upay: "#FACC15", wallet: "#C6F432", "cash at home": "#C6F432" };
      MONEY_IN = /* @__PURE__ */ new Set(["income", "lend_back", "borrow_in"]);
    }
  });

  // js/icons.js
  function icon(name, size = 20, sw = 2) {
    const p = P[name] || P.dots;
    return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }
  function iconBox(name, color, size = 40) {
    return `<span class="ibox" style="--c:${color};width:${size}px;height:${size}px">${icon(name, Math.round(size * 0.48))}</span>`;
  }
  var P;
  var init_icons = __esm({
    "js/icons.js"() {
      P = {
        food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9"/>',
        bus: '<rect x="4" y="3" width="16" height="14" rx="3"/><path d="M4 11h16M8 21v-4M16 21v-4"/>',
        bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
        home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
        bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
        wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0"/><path d="M12 20h.01"/>',
        phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
        bank: '<path d="M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18"/>',
        wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
        card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
        cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
        heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
        book: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6M20 4v14h-6"/>',
        cart: '<path d="M3 4h2l2 12h11l2-8H7"/><circle cx="9" cy="20" r="1"/><circle cx="17" cy="20" r="1"/>',
        fun: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
        users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6M21 20c0-2-1-4-3-4.5"/>',
        gift: '<rect x="4" y="9" width="16" height="12"/><path d="M2 9h20M12 9v12"/><path d="M12 9c-1-3-5-4-5-1.5S12 9 12 9s5 0 5-1.5S13 6 12 9z"/>',
        cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
        doc: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
        target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12h.01"/>',
        pie: '<path d="M12 3v9h9a9 9 0 1 1-9-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
        repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
        gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
        eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
        eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
        check: '<path d="M5 12l5 5 9-11"/>',
        flame: '<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-4-2 2-2 5-2 8 0 4 3 7 7 7z"/>',
        mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
        chat: '<path d="M4 20l1.5-4A8 8 0 1 1 9 19.5z"/>',
        split: '<path d="M12 3v7M12 10l-6 7M12 10l6 7M4 21h4M16 21h4"/>',
        tag: '<path d="M3 3h8l10 10-8 8L3 11z"/><path d="M7.5 7.5h.01"/>',
        cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3"/>',
        trend: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
        swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
        dots: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
        close: '<path d="M6 6l12 12M18 6L6 18"/>',
        back: '<path d="M15 18l-6-6 6-6"/>',
        chevron: '<path d="M9 6l6 6-6 6"/>',
        down: '<path d="M6 9l6 6 6-6"/>',
        archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>',
        trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
        edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
        coin: '<circle cx="12" cy="12" r="9"/><path d="M9 9h5a2 2 0 0 1 0 4H9M9 13h6M11 7v10"/>',
        dash: '<path d="M5 12h14"/>'
      };
    }
  });

  // js/ui.js
  var ui_exports = {};
  __export(ui_exports, {
    $: () => $,
    $$: () => $$,
    applyPrivacy: () => applyPrivacy,
    closeTopSheet: () => closeTopSheet,
    emptyState: () => emptyState,
    esc: () => esc,
    field: () => field,
    openSheet: () => openSheet,
    toast: () => toast,
    toggleHTML: () => toggleHTML,
    vibrate: () => vibrate
  });
  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }
  function vibrate(ms = 12) {
    try {
      if (navigator.vibrate) navigator.vibrate(ms);
    } catch (e) {
    }
  }
  function openSheet({ title, body, onMount, className = "" }) {
    var _a;
    const host = document.getElementById("sheets");
    (_a = document.getElementById("toast")) == null ? void 0 : _a.classList.remove("show");
    const wrap2 = document.createElement("div");
    wrap2.className = "sheet-wrap";
    wrap2.innerHTML = `
    <div class="sheet-backdrop" data-close></div>
    <section class="sheet ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grip" aria-hidden="true"></div>
      <header class="sheet-head"><h2>${esc(title)}</h2><button class="link-btn" data-close>Cancel</button></header>
      <div class="sheet-body">${body}</div>
    </section>`;
    host.appendChild(wrap2);
    const prevFocus = document.activeElement;
    const api2 = {
      el: wrap2.querySelector(".sheet"),
      close() {
        wrap2.classList.add("closing");
        setTimeout(() => wrap2.remove(), 180);
        sheetStack = sheetStack.filter((s) => s !== api2);
        if (prevFocus && prevFocus.focus) prevFocus.focus();
      },
      setBody(html) {
        wrap2.querySelector(".sheet-body").innerHTML = html;
      }
    };
    wrap2.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) api2.close();
    });
    sheetStack.push(api2);
    requestAnimationFrame(() => {
      wrap2.classList.add("open");
      const first = wrap2.querySelector("[autofocus], input, select, button:not([data-close])");
      if (first) first.focus({ preventScroll: true });
    });
    if (onMount) onMount(api2);
    return api2;
  }
  function closeTopSheet() {
    const s = sheetStack[sheetStack.length - 1];
    if (s) {
      s.close();
      return true;
    }
    return false;
  }
  function toast(message, { undo = false, ms = 3500 } = {}) {
    const el = document.getElementById("toast");
    el.innerHTML = `<span>${esc(message)}</span>${undo ? '<button class="toast-undo" type="button">UNDO</button>' : ""}`;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), undo ? 5e3 : ms);
    const btn = el.querySelector(".toast-undo");
    if (btn) btn.onclick = () => {
      undoLast();
      el.classList.remove("show");
      vibrate(8);
    };
  }
  function toggleHTML(name, on, label) {
    return `<label class="toggle-row"><span>${esc(label)}</span><input type="checkbox" class="toggle" name="${esc(name)}" ${on ? "checked" : ""}></label>`;
  }
  function field({ label, name, value = "", type = "text", placeholder = "", inputmode = "", hint = "", attrs = "" }) {
    return `<label class="field"><span class="field-label">${esc(label)}</span>
    <input class="input" name="${esc(name)}" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${inputmode ? `inputmode="${inputmode}"` : ""} ${attrs} autocomplete="off">
    ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ""}</label>`;
  }
  function emptyState(iconName, title, text, actionHTML = "") {
    return `<div class="empty">${icon(iconName, 34, 1.6)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHTML}</div>`;
  }
  function applyPrivacy() {
    document.body.classList.toggle("hide-amounts", !!state.data.settings.hideAmounts);
  }
  var $, $$, sheetStack, toastTimer;
  var init_ui = __esm({
    "js/ui.js"() {
      init_icons();
      init_store();
      $ = (sel, root = document) => root.querySelector(sel);
      $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
      sheetStack = [];
      toastTimer = null;
    }
  });

  // js/files.js
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        if (!("indexedDB" in window)) return reject(new Error("No IndexedDB"));
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore("files");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction("files", mode);
      const store = t.objectStore("files");
      const req = fn(store);
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
    });
  }
  async function compressImage(file, maxSide = 1400, quality = 0.72) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = url;
      });
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      return await new Promise((res) => canvas.toBlob((b) => res(b || file), "image/jpeg", quality));
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  var DB_NAME, dbPromise, putFile, getFile;
  var init_files = __esm({
    "js/files.js"() {
      DB_NAME = "brokeboy-files";
      dbPromise = null;
      putFile = (id, blob) => tx("readwrite", (s) => s.put(blob, id));
      getFile = (id) => tx("readonly", (s) => s.get(id));
    }
  });

  // js/crypto.js
  function b64(buf) {
    const bytes = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return btoa(s);
  }
  function unb64(str) {
    const s = atob(str);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function randomBytes(n) {
    return crypto.getRandomValues(new Uint8Array(n));
  }
  async function pbkdf2Bits(pin, salt, iterations = 15e4) {
    const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits", "deriveKey"]);
    return { base, bits: await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, 256) };
  }
  async function hashPin(pin, saltB64 = null) {
    const salt = saltB64 ? unb64(saltB64) : randomBytes(16);
    const { bits } = await pbkdf2Bits(pin, salt);
    return { salt: b64(salt), hash: b64(bits) };
  }
  async function checkPin(pin, rec) {
    if (!(rec == null ? void 0 : rec.hash)) return false;
    const { hash } = await hashPin(pin, rec.salt);
    return hash === rec.hash;
  }
  async function deriveKey(pin, saltB64) {
    const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations: 2e5 }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function encryptJSON(obj, key, saltB64) {
    const iv = randomBytes(12);
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj)));
    return { brokeboy: 1, encrypted: true, salt: saltB64, iv: b64(iv), data: b64(data) };
  }
  async function decryptJSON(wrapped, key) {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(wrapped.iv) }, key, unb64(wrapped.data));
    return JSON.parse(dec.decode(plain));
  }
  var enc, dec;
  var init_crypto = __esm({
    "js/crypto.js"() {
      enc = new TextEncoder();
      dec = new TextDecoder();
    }
  });

  // js/config.js
  var GOOGLE_CLIENT_ID;
  var init_config = __esm({
    "js/config.js"() {
      GOOGLE_CLIENT_ID = "";
    }
  });

  // js/drive.js
  var drive_exports = {};
  __export(drive_exports, {
    clientId: () => clientId,
    connect: () => connect,
    disconnect: () => disconnect,
    driveSettings: () => driveSettings,
    forgetKey: () => forgetKey,
    hasToken: () => hasToken,
    initDrive: () => initDrive,
    isConnected: () => isConnected,
    merge3: () => merge3,
    reauthForReset: () => reauthForReset,
    restoreFromDrive: () => restoreFromDrive,
    setKeyFromPin: () => setKeyFromPin,
    setPinPrompt: () => setPinPrompt,
    sync: () => sync,
    syncNow: () => syncNow
  });
  function setStatus(status, message = "") {
    sync.status = status;
    sync.message = message;
    for (const fn of sync.listeners) fn(sync);
  }
  function driveSettings() {
    return state.data.settings.drive || {};
  }
  function clientId() {
    return (driveSettings().clientId || GOOGLE_CLIENT_ID || "").trim();
  }
  function isConnected() {
    return !!driveSettings().connected;
  }
  function hasToken() {
    return !!token && Date.now() < tokenExp - 6e4;
  }
  function patchDrive(p) {
    commit((d) => {
      d.settings.drive = { ...d.settings.drive || {}, ...p };
    });
  }
  function loadGis() {
    var _a, _b;
    if ((_b = (_a = window.google) == null ? void 0 : _a.accounts) == null ? void 0 : _b.oauth2) return Promise.resolve();
    if (gisPromise) return gisPromise;
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => {
        var _a2, _b2;
        return ((_b2 = (_a2 = window.google) == null ? void 0 : _a2.accounts) == null ? void 0 : _b2.oauth2) ? resolve() : reject(new Error("Google sign-in did not load"));
      };
      s.onerror = () => {
        gisPromise = null;
        reject(new Error("Could not reach Google. Check your internet, or lower Brave Shields for this site."));
      };
      document.head.appendChild(s);
    });
    return gisPromise;
  }
  function requestToken(prompt = "") {
    return new Promise((resolve, reject) => {
      const id = clientId();
      if (!id) return reject(new Error("Add your Google Client ID in Settings first."));
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: id,
        scope: SCOPE,
        callback: (resp) => {
          if (resp.error) return reject(new Error(resp.error_description || resp.error));
          token = resp.access_token;
          tokenExp = Date.now() + (Number(resp.expires_in) || 3600) * 1e3;
          resolve(token);
        },
        error_callback: (err) => reject(new Error((err == null ? void 0 : err.type) === "popup_closed" ? "Sign-in was closed." : (err == null ? void 0 : err.type) === "popup_failed_to_open" ? "The sign-in popup was blocked. Allow popups (or lower Brave Shields) for this site." : (err == null ? void 0 : err.message) || "Sign-in failed."))
      });
      const hint = driveSettings().email;
      tokenClient.requestAccessToken({ prompt, ...hint ? { login_hint: hint } : {} });
    });
  }
  async function api(path, opts = {}, raw = false) {
    const res = await fetch(path.startsWith("http") ? path : API + path, { ...opts, headers: { Authorization: `Bearer ${token}`, ...opts.headers || {} } });
    if (res.status === 401 || res.status === 403 && /insufficient|auth/i.test(await res.clone().text())) {
      token = null;
      const e = new Error("Google sign-in expired");
      e.auth = true;
      throw e;
    }
    if (!res.ok) {
      const e = new Error(`Drive error ${res.status}`);
      e.status = res.status;
      throw e;
    }
    return raw ? res : res.json();
  }
  function multipart(metadata, body, contentType) {
    const boundary = "bb" + Math.random().toString(36).slice(2);
    const head = `--${boundary}\r
Content-Type: application/json; charset=UTF-8\r
\r
${JSON.stringify(metadata)}\r
--${boundary}\r
Content-Type: ${contentType}\r
\r
`;
    const tail = `\r
--${boundary}--`;
    return { body: new Blob([head, body, tail]), type: `multipart/related; boundary=${boundary}` };
  }
  async function findOrCreateFolder(name, parent = null) {
    var _a;
    const q = `name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parent ? ` and '${parent}' in parents` : ""}`;
    const r = await api(`/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&spaces=drive`);
    if ((_a = r.files) == null ? void 0 : _a.length) return r.files[0].id;
    const c = await api("/drive/v3/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", ...parent ? { parents: [parent] } : {} }) });
    return c.id;
  }
  async function findDataFile() {
    var _a;
    const q = `name='${FILE_NAME}' and trashed=false`;
    const r = await api(`/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&spaces=drive`);
    return ((_a = r.files) == null ? void 0 : _a[0]) || null;
  }
  async function download(id) {
    const res = await api(`/drive/v3/files/${id}?alt=media`, {}, true);
    return res.json();
  }
  async function upload(content, id = null) {
    const json = JSON.stringify(content);
    if (id) {
      const m2 = multipart({}, json, "application/json");
      return api(`/upload/drive/v3/files/${id}?uploadType=multipart&fields=id,modifiedTime`, { method: "PATCH", headers: { "Content-Type": m2.type }, body: m2.body });
    }
    const folder = await findOrCreateFolder("BrokeBoy");
    patchDrive({ folderId: folder });
    const m = multipart({ name: FILE_NAME, parents: [folder], mimeType: "application/json" }, json, "application/json");
    return api("/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime", { method: "POST", headers: { "Content-Type": m.type }, body: m.body });
  }
  function stable(v) {
    if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
    return JSON.stringify(v);
  }
  function mergeArr(base = [], L = [], R = []) {
    const B = new Map(base.map((x) => [x.id, x])), Lm = new Map(L.map((x) => [x.id, x])), Rm = new Map(R.map((x) => [x.id, x]));
    const out = [];
    const ids = [...L.map((x) => x.id), ...R.map((x) => x.id).filter((id) => !Lm.has(id))];
    for (const id of ids) {
      const b = B.get(id), l = Lm.get(id), r = Rm.get(id);
      if (l && r) out.push(eq(l, r) ? l : eq(l, b) ? r : eq(r, b) ? l : newer(l, r));
      else if (l) {
        if (!b || !eq(l, b)) out.push(l);
      } else if (r) {
        if (!b || !eq(r, b)) out.push(r);
      }
    }
    return out;
  }
  function mergeObj(base = {}, L = {}, R = {}, skip = []) {
    const out = {};
    for (const k of /* @__PURE__ */ new Set([...Object.keys(L), ...Object.keys(R)])) {
      if (skip.includes(k)) {
        if (k in L) out[k] = L[k];
        continue;
      }
      const b = base[k], l = L[k], r = R[k];
      const v = eq(l, r) ? l : eq(l, b) ? r : l;
      if (v !== void 0) out[k] = v;
    }
    return out;
  }
  function merge3(base, local, remote) {
    var _a, _b;
    base = base || {};
    const out = { ...local };
    for (const c of COLLECTIONS) out[c] = mergeArr(base[c], local[c], remote[c]);
    out.budgets = mergeObj(base.budgets, local.budgets, remote.budgets);
    out.settings = mergeObj(base.settings, local.settings, remote.settings, LOCAL_SETTINGS);
    out.meta = { ...local.meta, updatedAt: [(_a = local.meta) == null ? void 0 : _a.updatedAt, (_b = remote.meta) == null ? void 0 : _b.updatedAt].filter(Boolean).sort().pop() };
    return out;
  }
  function forUpload(d) {
    const copy = JSON.parse(JSON.stringify(d));
    for (const k of LOCAL_SETTINGS) delete copy.settings[k];
    return copy;
  }
  function loadBase() {
    try {
      return JSON.parse(localStorage.getItem(BASE_KEY) || "null");
    } catch (e) {
      return null;
    }
  }
  function saveBase(d) {
    try {
      localStorage.setItem(BASE_KEY, JSON.stringify(forUpload(d)));
    } catch (e) {
    }
  }
  async function setKeyFromPin(pin) {
    if (!pin) return;
    let salt = driveSettings().encSalt;
    if (!salt) {
      salt = b64(randomBytes(16));
      patchDrive({ encSalt: salt });
    }
    driveKey = await deriveKey(pin, salt);
    try {
      await putFile("__drivekey", driveKey);
    } catch (e) {
    }
  }
  async function getKey() {
    if (driveKey) return driveKey;
    try {
      driveKey = await getFile("__drivekey");
    } catch (e) {
      driveKey = null;
    }
    return driveKey || null;
  }
  function forgetKey() {
    driveKey = null;
    putFile("__drivekey", null).catch(() => {
    });
  }
  function setPinPrompt(fn) {
    pinPrompt = fn;
  }
  async function unwrap(remote) {
    if (!remote || !remote.encrypted) return remote;
    let key = await getKey();
    if (key) {
      try {
        return await decryptJSON(remote, key);
      } catch (e2) {
        key = null;
      }
    }
    for (let tries = 0; tries < 3 && pinPrompt; tries++) {
      const pin = await pinPrompt(tries ? "Wrong PIN. Enter the PIN you used when you turned on encryption:" : "Your Drive copy is encrypted. Enter the PIN you used when you turned on encryption:");
      if (!pin) break;
      try {
        const k = await deriveKey(pin, remote.salt);
        const data = await decryptJSON(remote, k);
        driveKey = k;
        patchDrive({ encSalt: remote.salt, encrypt: true });
        putFile("__drivekey", k).catch(() => {
        });
        return data;
      } catch (e2) {
      }
    }
    const e = new Error("Your Drive copy is encrypted and needs your PIN.");
    e.needsPin = true;
    throw e;
  }
  async function wrap(data) {
    if (!driveSettings().encrypt) return { brokeboy: 1, encrypted: false, ...data };
    const key = await getKey();
    if (!key) {
      const e = new Error("Unlock with your PIN to sync the encrypted copy.");
      e.needsPin = true;
      throw e;
    }
    return encryptJSON(data, key, driveSettings().encSalt);
  }
  async function connect() {
    setStatus("syncing", "Signing in\u2026");
    try {
      await loadGis();
      await requestToken(driveSettings().email ? "" : "consent");
      const info = await api("https://www.googleapis.com/oauth2/v3/userinfo");
      patchDrive({ connected: true, email: info.email || "" });
      await syncNow({ interactive: true, first: true });
      return true;
    } catch (e) {
      setStatus(isConnected() ? "error" : "off", e.message);
      throw e;
    }
  }
  async function syncNow({ interactive = false, first = false } = {}) {
    if (running) return running;
    running = (async () => {
      try {
        if (!isConnected()) {
          setStatus("off");
          return false;
        }
        if (!hasToken()) {
          if (!interactive) {
            setStatus("signin", "Tap to sync with Google Drive");
            return false;
          }
          await loadGis();
          await requestToken("");
        }
        setStatus("syncing", "Syncing\u2026");
        let file = driveSettings().fileId ? { id: driveSettings().fileId } : await findDataFile();
        let remote = null;
        if (file) {
          try {
            remote = await unwrap(await download(file.id));
          } catch (e) {
            if (e.status === 404) {
              file = await findDataFile();
              remote = file ? await unwrap(await download(file.id)) : null;
            } else throw e;
          }
        }
        const local = state.data;
        const empty = !local.accounts.length && !local.transactions.length && !local.students.length && !local.loans.length;
        const base = empty ? forUpload(local) : first ? null : loadBase();
        let merged = local;
        if (remote && remote.accounts) {
          delete remote.brokeboy;
          delete remote.encrypted;
          merged = merge3(base, local, remote);
          if (!eq(forUpload(merged), forUpload(local))) {
            applying = true;
            replaceAll({ ...merged, settings: { ...merged.settings, ...pick(local.settings, LOCAL_SETTINGS) } });
            applying = false;
          }
        }
        const res = await upload(await wrap(forUpload(state.data)), (file == null ? void 0 : file.id) || null);
        saveBase(state.data);
        applying = true;
        patchDrive({ fileId: res.id, lastSync: (/* @__PURE__ */ new Date()).toISOString() });
        applying = false;
        syncReceipts().catch(() => {
        });
        setStatus("idle", "Synced");
        return true;
      } catch (e) {
        applying = false;
        if (e.auth) setStatus("signin", "Sign in again to sync");
        else if (e.needsPin) setStatus("error", e.message);
        else setStatus("error", e.message || "Sync failed");
        if (interactive) throw e;
        return false;
      } finally {
        running = null;
      }
    })();
    return running;
  }
  function pick(o, keys) {
    const r = {};
    for (const k of keys) if (o && k in o) r[k] = o[k];
    return r;
  }
  async function syncReceipts() {
    const map = { ...driveSettings().receipts || {} };
    const ids = Array.from(new Set(state.data.transactions.map((t) => t.receiptId).filter(Boolean)));
    let folder = driveSettings().receiptFolder;
    let changed = false, n = 0;
    for (const id of ids) {
      if (n >= 10) break;
      if (!map[id]) {
        const blob = await getFile(id).catch(() => null);
        if (!blob) continue;
        if (!folder) {
          folder = await findOrCreateFolder("Receipts", driveSettings().folderId || await findOrCreateFolder("BrokeBoy"));
          changed = true;
        }
        const m = multipart({ name: `${id}.jpg`, parents: [folder], mimeType: "image/jpeg" }, blob, "image/jpeg");
        const r = await api("/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", headers: { "Content-Type": m.type }, body: m.body });
        map[id] = r.id;
        changed = true;
        n++;
      } else if (!await getFile(id).catch(() => null)) {
        const res = await api(`/drive/v3/files/${map[id]}?alt=media`, {}, true);
        await putFile(id, await res.blob());
        n++;
      }
    }
    if (changed) {
      applying = true;
      patchDrive({ receipts: map, receiptFolder: folder });
      applying = false;
      saveBase(state.data);
    }
  }
  async function restoreFromDrive() {
    return syncNow({ interactive: true, first: true });
  }
  function disconnect() {
    var _a, _b;
    try {
      if (token && ((_b = (_a = window.google) == null ? void 0 : _a.accounts) == null ? void 0 : _b.oauth2)) window.google.accounts.oauth2.revoke(token, () => {
      });
    } catch (e) {
    }
    token = null;
    tokenExp = 0;
    patchDrive({ connected: false, fileId: null, lastSync: null });
    try {
      localStorage.removeItem(BASE_KEY);
    } catch (e) {
    }
    setStatus("off");
  }
  async function reauthForReset() {
    try {
      await loadGis();
      await requestToken("select_account");
      const info = await api("https://www.googleapis.com/oauth2/v3/userinfo");
      return !!info.email && info.email === driveSettings().email;
    } catch (e) {
      return false;
    }
  }
  function initDrive() {
    if (isConnected()) setStatus(hasToken() ? "idle" : "signin", hasToken() ? "" : "Tap to sync with Google Drive");
    subscribe(() => {
      if (applying || !isConnected()) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (hasToken()) syncNow();
        else setStatus("signin", "Not synced yet. Tap to sync.");
      }, 4e3);
    });
    window.addEventListener("online", () => {
      if (isConnected() && hasToken()) syncNow();
    });
  }
  var SCOPE, API, FILE_NAME, BASE_KEY, COLLECTIONS, LOCAL_SETTINGS, token, tokenExp, tokenClient, gisPromise, driveKey, applying, timer, running, sync, eq, newer, pinPrompt;
  var init_drive = __esm({
    "js/drive.js"() {
      init_store();
      init_crypto();
      init_files();
      init_config();
      SCOPE = "https://www.googleapis.com/auth/drive.file openid email";
      API = "https://www.googleapis.com";
      FILE_NAME = "brokeboy-data.json";
      BASE_KEY = "brokeboy.base.v1";
      COLLECTIONS = ["accounts", "transactions", "categories", "favourites", "loans", "students", "goals", "recurring", "events"];
      LOCAL_SETTINGS = ["lock", "drive", "hideAmounts", "lastAccountId", "lastRecurringReminder", "theme", "hideOnOpen", "notify"];
      token = null;
      tokenExp = 0;
      tokenClient = null;
      gisPromise = null;
      driveKey = null;
      applying = false;
      timer = null;
      running = null;
      sync = { status: "off", message: "", listeners: /* @__PURE__ */ new Set() };
      eq = (a, b) => stable(a) === stable(b);
      newer = (a, b) => ((a == null ? void 0 : a.updatedAt) || (a == null ? void 0 : a.createdAt) || "") >= ((b == null ? void 0 : b.updatedAt) || (b == null ? void 0 : b.createdAt) || "") ? a : b;
      pinPrompt = null;
    }
  });

  // js/app.js
  init_store();

  // js/format.js
  init_store();
  var BN_DIGITS = "\u09E6\u09E7\u09E8\u09E9\u09EA\u09EB\u09EC\u09ED\u09EE\u09EF";
  function toBnDigits(str) {
    return String(str).replace(/[0-9]/g, (d) => BN_DIGITS[d]);
  }
  function fromBnDigits(str) {
    return String(str).replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
  }
  function digits(str) {
    var _a, _b;
    return ((_b = (_a = state.data) == null ? void 0 : _a.settings) == null ? void 0 : _b.digits) === "bn" ? toBnDigits(str) : str;
  }
  function group(intStr) {
    var _a, _b;
    const style = ((_b = (_a = state.data) == null ? void 0 : _a.settings) == null ? void 0 : _b.numberStyle) || "lakh";
    if (style === "intl") return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (intStr.length <= 3) return intStr;
    const last3 = intStr.slice(-3);
    const rest = intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    return rest + "," + last3;
  }
  function num(paisa, { decimals = "auto" } = {}) {
    const neg = paisa < 0;
    const abs = Math.abs(Math.round(paisa));
    const whole = Math.floor(abs / 100);
    const frac = abs % 100;
    let out = group(String(whole));
    if (decimals === "always" || decimals === "auto" && frac !== 0) {
      out += "." + String(frac).padStart(2, "0");
    }
    return digits((neg ? "\u2212" : "") + out);
  }
  function money(paisa, { sign = false, cls = "" } = {}) {
    const neg = paisa < 0;
    const n = num(Math.abs(paisa));
    const pre = sign ? neg ? "\u2212" : "+" : neg ? "\u2212" : "";
    return `<span class="money ${cls}">${pre}<span class="tk">\u09F3</span>${n}</span>`;
  }
  function parseMoney(text) {
    if (text == null) return NaN;
    const clean = fromBnDigits(String(text)).replace(/[,\s৳]/g, "").replace("tk", "");
    if (clean === "" || !/^-?\d*(\.\d{0,2})?$/.test(clean)) return NaN;
    const val = Number(clean);
    if (!isFinite(val)) return NaN;
    return Math.round(val * 100);
  }
  function todayISO() {
    const d = /* @__PURE__ */ new Date();
    return localISO(d);
  }
  function localISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  function parseISO(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function shortDate(iso) {
    const d = parseISO(iso);
    const t = parseISO(todayISO());
    const diff = Math.round((t - d) / 864e5);
    if (diff === 0) return "Today";
    if (diff === 1) return "Yesterday";
    const s = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
    return digits(d.getFullYear() === t.getFullYear() ? s : `${s} ${d.getFullYear()}`);
  }
  function longDate(iso) {
    const d = parseISO(iso);
    return digits(`${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`);
  }

  // js/app.js
  init_icons();
  init_ui();

  // js/sections/accounts.js
  init_store();
  init_icons();
  init_ui();

  // js/data/banks.js
  var MERGED = "Now part of Sammilito Islami Bank";
  var BANKS = [
    // State-owned
    { name: "Sonali Bank PLC", aka: ["sonali"] },
    { name: "Janata Bank PLC", aka: ["janata"] },
    { name: "Agrani Bank PLC", aka: ["agrani"] },
    { name: "Rupali Bank PLC", aka: ["rupali"] },
    { name: "BASIC Bank Limited", aka: ["basic"] },
    { name: "Bangladesh Development Bank PLC", aka: ["bdbl"] },
    { name: "Sammilito Islami Bank PLC", aka: ["sammilito", "sommilito", "united islami", "exim", "first security", "fsibl", "global islami", "social islami", "sibl", "union bank"] },
    // Specialised
    { name: "Bangladesh Krishi Bank", aka: ["bkb", "krishi"] },
    { name: "Rajshahi Krishi Unnayan Bank", aka: ["rakub"] },
    { name: "Probashi Kallyan Bank", aka: ["probashi", "expatriate"] },
    // Private conventional
    { name: "AB Bank PLC", aka: ["arab bangladesh"] },
    { name: "Bangladesh Commerce Bank Limited", aka: ["bcbl"] },
    { name: "Bank Asia PLC", aka: [] },
    { name: "Bengal Commercial Bank PLC", aka: ["bengal bank"] },
    { name: "BRAC Bank PLC", aka: ["brac"] },
    { name: "Citizens Bank PLC", aka: [] },
    { name: "City Bank PLC", aka: ["the city bank", "citybank"] },
    { name: "Community Bank Bangladesh PLC", aka: [] },
    { name: "Dhaka Bank PLC", aka: [] },
    { name: "Dutch-Bangla Bank PLC", aka: ["dbbl", "dutch bangla"] },
    { name: "Eastern Bank PLC", aka: ["ebl"] },
    { name: "IFIC Bank PLC", aka: ["ific"] },
    { name: "Jamuna Bank PLC", aka: [] },
    { name: "Meghna Bank PLC", aka: [] },
    { name: "Mercantile Bank PLC", aka: ["mbl"] },
    { name: "Midland Bank PLC", aka: [] },
    { name: "Modhumoti Bank PLC", aka: ["madhumati"] },
    { name: "Mutual Trust Bank PLC", aka: ["mtb"] },
    { name: "National Bank PLC", aka: ["nbl"] },
    { name: "National Credit & Commerce Bank PLC", aka: ["ncc", "nccbl"] },
    { name: "NRB Bank PLC", aka: [] },
    { name: "NRBC Bank PLC", aka: ["nrb commercial"] },
    { name: "ONE Bank PLC", aka: ["one bank"] },
    { name: "Padma Bank PLC", aka: ["farmers bank"] },
    { name: "Prime Bank PLC", aka: [] },
    { name: "Pubali Bank PLC", aka: [] },
    { name: "SBAC Bank PLC", aka: ["south bangla agriculture"] },
    { name: "Shimanto Bank PLC", aka: [] },
    { name: "Southeast Bank PLC", aka: [] },
    { name: "The Premier Bank PLC", aka: ["premier"] },
    { name: "Trust Bank PLC", aka: [] },
    { name: "United Commercial Bank PLC", aka: ["ucb"] },
    { name: "Uttara Bank PLC", aka: [] },
    // Private Islamic
    { name: "Islami Bank Bangladesh PLC", aka: ["ibbl", "islami bank"] },
    { name: "Al-Arafah Islami Bank PLC", aka: ["al arafah", "aibl"] },
    { name: "Shahjalal Islami Bank PLC", aka: ["sjibl"] },
    { name: "ICB Islamic Bank PLC", aka: ["icb"] },
    { name: "Standard Bank PLC", aka: [] },
    // Merged into Sammilito (kept so old names still find something)
    { name: "EXIM Bank", aka: ["export import"], note: MERGED, merged: true },
    { name: "First Security Islami Bank", aka: [], note: MERGED, merged: true },
    { name: "Global Islami Bank", aka: [], note: MERGED, merged: true },
    { name: "Social Islami Bank", aka: [], note: MERGED, merged: true },
    { name: "Union Bank", aka: [], note: MERGED, merged: true },
    // Foreign banks in Bangladesh
    { name: "Standard Chartered Bank", aka: ["scb", "stanchart"], note: "Foreign bank" },
    { name: "HSBC", aka: ["hongkong"], note: "Foreign bank" },
    { name: "Citibank N.A.", aka: ["citi"], note: "Foreign bank" },
    { name: "State Bank of India", aka: ["sbi"], note: "Foreign bank" },
    { name: "Woori Bank", aka: [], note: "Foreign bank" },
    { name: "Commercial Bank of Ceylon", aka: ["ceylon"], note: "Foreign bank" },
    { name: "Habib Bank Limited", aka: ["hbl"], note: "Foreign bank" },
    { name: "National Bank of Pakistan", aka: ["nbp"], note: "Foreign bank" }
  ];
  var MFS = [
    { name: "bKash", aka: ["bikash", "bkash"] },
    { name: "Nagad", aka: ["nogod"] },
    { name: "Rocket", aka: ["dbbl mobile", "dutch bangla mobile"] },
    { name: "Upay", aka: ["ucb upay"] },
    { name: "tap", aka: ["trust axiata", "tap pay"] },
    { name: "mCash", aka: ["islami bank mcash"] },
    { name: "OK Wallet", aka: ["one bank wallet"] },
    { name: "SureCash", aka: [] },
    { name: "CellFin", aka: ["islami bank app"], note: "Islami Bank wallet app" }
  ];
  var CASH = [
    { name: "Wallet", aka: ["cash", "pocket"] },
    { name: "Cash at home", aka: ["home", "savings box"] }
  ];
  function suggest(list, query, limit = 6) {
    const q = query.trim().toLowerCase();
    if (!q) return list.filter((b) => !b.merged).slice(0, limit);
    const scored = [];
    for (const b of list) {
      const n = b.name.toLowerCase();
      let score = -1;
      if (n.startsWith(q)) score = 3;
      else if (n.split(/[\s-]+/).some((w) => w.startsWith(q))) score = 2;
      else if (n.includes(q)) score = 1;
      if (b.aka.some((a) => a.startsWith(q) || a.includes(" " + q))) score = Math.max(score, 2);
      else if (b.aka.some((a) => a.includes(q))) score = Math.max(score, 1);
      if (score >= 0) scored.push({ b, score: score - (b.merged ? 0.5 : 0) });
    }
    scored.sort((a, z) => z.score - a.score || a.b.name.localeCompare(z.b.name));
    return scored.slice(0, limit).map((s) => s.b);
  }

  // js/sections/accounts.js
  var showArchived = false;
  function render(root) {
    const accts = activeAccounts();
    const archived = state.data.accounts.filter((a) => a.archived);
    const { assets, cardOwed } = totals();
    if (!state.data.accounts.length) {
      root.innerHTML = `
      <header class="page-head"><h1>Accounts</h1></header>
      ${emptyState(
        "wallet",
        "No accounts yet",
        "Add your cash, bKash, Nagad, bank accounts and cards. BrokeBoy keeps their balances up to date as you add expenses and income.",
        '<button class="btn primary" data-action="add">Add your first account</button>'
      )}`;
      bind(root);
      return;
    }
    const positives = accts.filter((a) => !isCredit(a)).map((a) => ({ a, b: Math.max(0, balanceOf(a.id)) })).filter((x) => x.b > 0);
    const sum = positives.reduce((s, x) => s + x.b, 0) || 1;
    const stack = positives.map((x) => `<span style="width:${(x.b / sum * 100).toFixed(2)}%;background:${x.a.color}" title="${esc(x.a.name)}"></span>`).join("");
    const groups = [
      ["CASH &amp; MOBILE BANKING", accts.filter((a) => a.type === "cash" || a.type === "mfs")],
      ["BANKS", accts.filter((a) => a.type === "bank")],
      ["CARDS", accts.filter((a) => a.type === "card")]
    ].filter(([, list]) => list.length);
    root.innerHTML = `
    <header class="page-head"><h1>Accounts</h1><button class="pill-btn" data-action="add">${icon("plus", 16)} Add</button></header>
    <section class="card hero-total">
      <span class="muted">Total balance</span>
      <span class="big-amount amt">${money(assets)}</span>
      ${stack ? `<div class="stack-bar" aria-hidden="true">${stack}</div>` : ""}
      ${cardOwed ? `<span class="small red">Owed on cards: <span class="amt">${money(cardOwed)}</span></span>` : ""}
    </section>
    ${accts.length > 1 ? `<button class="btn soft wide" data-action="transfer">${icon("swap", 18)} Transfer between accounts</button>` : ""}
    ${groups.map(([label, list]) => `
      <h2 class="section-label">${label}</h2>
      <div class="card list">${list.map(rowHTML).join("")}</div>`).join("")}
    ${archived.length ? `
      <button class="link-btn center" data-action="toggle-archived">${showArchived ? "Hide" : "Show"} archived accounts (${archived.length})</button>
      ${showArchived ? `<div class="card list dim">${archived.map(rowHTML).join("")}</div>` : ""}` : ""}
    <div class="bottom-space"></div>`;
    bind(root);
  }
  function subtitle(a) {
    const bits = [];
    if (a.nickname) bits.push(esc(a.nickname));
    if (a.type === "card") bits.push(a.cardKind === "credit" ? "Credit" : a.cardKind === "debit" ? "Debit" : "Prepaid");
    if (a.last4) bits.push("\u2022\u2022" + esc(a.last4));
    if (a.type === "card" && a.cardKind === "credit" && a.dueDay) bits.push(`bill due on the ${ordinal(a.dueDay)}`);
    if (!bits.length) bits.push(ACCOUNT_TYPES[a.type].label);
    if (a.archived) bits.push("archived");
    return bits.join(" \xB7 ");
  }
  function rowHTML(a) {
    const b = balanceOf(a.id);
    let right;
    if (isCredit(a)) {
      right = b < 0 ? `<span class="red strong amt">Owe ${money(-b)}</span>` : `<span class="strong amt">${money(b)}</span>`;
    } else {
      right = `<span class="strong amt ${b < 0 ? "red" : ""}">${money(b)}</span>`;
    }
    let extra = "";
    if (isCredit(a) && a.limit) {
      const used = Math.min(100, Math.max(0, -b / a.limit * 100));
      extra = `<div class="row-extra"><div class="bar"><span style="width:${used.toFixed(1)}%;background:var(--red)"></span></div>
      <span class="small muted">${Math.round(used)}% of <span class="amt">${money(a.limit)}</span> limit used${payoffLine(-b)}</span></div>`;
    }
    return `<button class="row" data-action="open" data-id="${esc(a.id)}">
      <span class="row-main">${iconBox(ACCOUNT_TYPES[a.type].icon, a.color)}<span class="row-text"><span class="row-title">${esc(a.name)}</span><span class="row-sub">${subtitle(a)}</span></span></span>
      ${right}
    </button>${extra ? `<div class="row-after">${extra}</div>` : ""}`;
  }
  function payoffLine(owed) {
    if (owed <= 0) return "";
    const monthly = Math.max(5e4, Math.ceil(owed / 4 / 5e4) * 5e4);
    const months = Math.ceil(owed / monthly);
    return ` \xB7 pay <span class="amt">${money(monthly)}</span>/month to clear in ${months} month${months > 1 ? "s" : ""}`;
  }
  function ordinal(n) {
    const s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function bind(root) {
    root.onclick = (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const act = btn.dataset.action;
      if (act === "add") openAccountForm();
      else if (act === "transfer") openTransfer();
      else if (act === "open") openDetail(btn.dataset.id);
      else if (act === "toggle-archived") {
        showArchived = !showArchived;
        render(root);
      }
    };
  }
  function openAccountForm(existing = null) {
    const draft = existing ? { ...existing } : { type: null, cardKind: "credit" };
    const sheet = openSheet({ title: existing ? "Edit account" : "Add account", body: "", onMount: (s) => paint2(s) });
    function paint2(s) {
      const t = draft.type;
      const typeBtn = `
      <div class="field"><span class="field-label">Type</span>
        <button type="button" class="select ${t ? "" : "placeholder"}" data-act="types" aria-haspopup="listbox" aria-expanded="${draft.openTypes ? "true" : "false"}" ${existing ? "disabled" : ""}>
          <span>${t ? ACCOUNT_TYPES[t].label : "Choose a type"}</span>${existing ? "" : icon("down", 18)}
        </button>
        ${draft.openTypes ? `<div class="options" role="listbox">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `
          <button type="button" role="option" class="option ${k === t ? "sel" : ""}" data-type="${k}" aria-selected="${k === t}">
            ${iconBox(v.icon, k === "cash" ? "#C6F432" : k === "mfs" ? "#F472B6" : k === "bank" ? "#60A5FA" : "#A78BFA", 38)}
            <span class="row-text"><span class="row-title">${v.label}</span><span class="row-sub">${v.hint}</span></span>
          </button>`).join("")}</div>` : ""}
      </div>`;
      if (!t || draft.openTypes) {
        s.setBody(`${existing ? "" : '<p class="muted small">Step 1 \xB7 What kind of account?</p>'}${typeBtn}
        <button class="btn soft wide" disabled>Next</button>`);
        wire(s);
        return;
      }
      const nameLabel = { bank: "Bank name", mfs: "Service", card: "Card issuer (bank)", cash: "Name" }[t];
      const namePh = { bank: "Start typing, e.g. Dutch", mfs: "bKash, Nagad, Rocket\u2026", card: "e.g. City Bank", cash: "Wallet" }[t];
      const credit = t === "card" && draft.cardKind === "credit";
      s.setBody(`
      <form class="stack" novalidate>
        ${typeBtn}
        <div class="field ac-wrap"><span class="field-label">${nameLabel}</span>
          <input class="input" name="name" value="${esc(draft.name || "")}" placeholder="${namePh}" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ac-list" required>
          <div class="options ac" id="ac-list" role="listbox" hidden></div>
          ${t === "mfs" || t === "cash" ? `<div class="chips">${(t === "mfs" ? ["bKash", "Nagad", "Rocket", "Upay"] : ["Wallet", "Cash at home"]).map((n) => `<button type="button" class="chip" data-quick="${n}">${n}</button>`).join("")}</div>` : ""}
        </div>
        ${t === "card" ? `
          <div class="field"><span class="field-label">Card type</span>
            <div class="seg" role="radiogroup">${["credit", "debit", "prepaid"].map((k) => `<button type="button" role="radio" aria-checked="${draft.cardKind === k}" class="${draft.cardKind === k ? "on" : ""}" data-kind="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div>
            ${draft.cardKind === "debit" ? '<span class="field-hint">Tip: spending on a debit card comes out of your bank account, so you can also just pick that bank account when you add expenses.</span>' : ""}
          </div>` : ""}
        <div class="grid2">
          ${field({ label: "Nickname (optional)", name: "nickname", value: draft.nickname || "", placeholder: t === "bank" ? "Savings" : t === "mfs" ? "Personal" : "" })}
          ${t !== "cash" ? field({ label: t === "mfs" ? "Last 4 of number" : "Last 4 digits", name: "last4", value: draft.last4 || "", placeholder: "\u2022\u2022\u2022\u2022", inputmode: "numeric", attrs: 'maxlength="4"' }) : "<span></span>"}
        </div>
        ${credit ? `
          <div class="grid2">
            ${field({ label: "Amount owed now", name: "owed", value: existing ? Math.max(0, -(existing.opening || 0)) / 100 || "" : "", placeholder: "0", inputmode: "decimal" })}
            ${field({ label: "Credit limit", name: "limit", value: draft.limit ? draft.limit / 100 : "", placeholder: "optional", inputmode: "decimal" })}
          </div>
          ${field({ label: "Bill due day (1\u201331)", name: "dueDay", value: draft.dueDay || "", placeholder: "e.g. 5", inputmode: "numeric", attrs: 'maxlength="2"' })}` : field({
        label: existing ? "Starting balance" : "Balance right now",
        name: "opening",
        value: existing ? (existing.opening || 0) / 100 : "",
        placeholder: "0",
        inputmode: "decimal",
        hint: existing ? "The balance this account had when you added it. Changing it shifts the current balance by the same amount." : ""
      })}
        ${t === "mfs" ? field({ label: "Cash-out fee % (optional)", name: "feePct", value: draft.feePct ?? "", placeholder: "Check your app, e.g. 1.85", inputmode: "decimal", hint: "Used to add the fee automatically when you cash out." }) : ""}
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">${existing ? "Save changes" : "Save account"}</button>
      </form>`);
      wire(s);
      setupAutocomplete(s, t);
    }
    function wire(s) {
      const el = s.el;
      el.onclick = (e) => {
        var _a;
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.act === "types") {
          readForm(el);
          draft.openTypes = !draft.openTypes;
          paint2(s);
        } else if (b.dataset.type) {
          readForm(el);
          draft.type = b.dataset.type;
          draft.openTypes = false;
          paint2(s);
          setTimeout(() => {
            var _a2;
            const a = document.activeElement;
            if (!a || a === document.body || a.tagName === "BUTTON") (_a2 = el.querySelector("[name=name]")) == null ? void 0 : _a2.focus();
          }, 30);
        } else if (b.dataset.kind) {
          readForm(el);
          draft.cardKind = b.dataset.kind;
          paint2(s);
        } else if (b.dataset.quick) {
          const i = el.querySelector("[name=name]");
          i.value = b.dataset.quick;
          (_a = el.querySelector("[name=nickname]")) == null ? void 0 : _a.focus();
        }
      };
      const form = el.querySelector("form");
      if (form) form.onsubmit = (e) => {
        e.preventDefault();
        save(s);
      };
    }
    function readForm(el) {
      const f = el.querySelector("form");
      if (!f) return;
      for (const k of ["name", "nickname", "last4", "feePct"]) if (f[k]) draft[k] = f[k].value;
      if (f.limit) draft.limit = parseMoney(f.limit.value) || 0;
      if (f.dueDay) draft.dueDay = parseInt(f.dueDay.value, 10) || "";
    }
    function save(s) {
      const f = s.el.querySelector("form");
      const err = s.el.querySelector(".form-error");
      const fail = (msg, input) => {
        err.textContent = msg;
        err.hidden = false;
        if (input) input.focus();
        vibrate(30);
      };
      const name = f.name.value.trim();
      if (!name) return fail("Please enter a name.", f.name);
      const last4 = f.last4 ? f.last4.value.trim() : "";
      if (last4 && !/^\d{4}$/.test(last4)) return fail("Last 4 digits should be exactly 4 numbers.", f.last4);
      const credit = draft.type === "card" && draft.cardKind === "credit";
      let opening = 0, limit = 0, dueDay = null;
      if (credit) {
        const owed = f.owed.value.trim() ? parseMoney(f.owed.value) : 0;
        if (isNaN(owed) || owed < 0) return fail("Amount owed should be a number like 12300.", f.owed);
        opening = -owed;
        limit = f.limit.value.trim() ? parseMoney(f.limit.value) : 0;
        if (isNaN(limit) || limit < 0) return fail("Credit limit should be a number.", f.limit);
        dueDay = f.dueDay.value.trim() ? parseInt(f.dueDay.value, 10) : null;
        if (dueDay !== null && (isNaN(dueDay) || dueDay < 1 || dueDay > 31)) return fail("Bill due day should be between 1 and 31.", f.dueDay);
      } else {
        opening = f.opening.value.trim() ? parseMoney(f.opening.value) : 0;
        if (isNaN(opening)) return fail("Balance should be a number like 8500.", f.opening);
      }
      let feePct = null;
      if (f.feePct && f.feePct.value.trim()) {
        feePct = Number(f.feePct.value.replace(",", "."));
        if (isNaN(feePct) || feePct < 0 || feePct > 20) return fail("Cash-out fee % should be between 0 and 20.", f.feePct);
      }
      const nickname = f.nickname.value.trim();
      if (existing) {
        commit((d) => {
          const a = d.accounts.find((x) => x.id === existing.id);
          Object.assign(a, { name, nickname, last4, opening, cardKind: draft.cardKind, limit, dueDay, feePct });
        });
        toast("Account updated");
      } else {
        commit((d) => d.accounts.push({
          id: uid("acc"),
          type: draft.type,
          name,
          nickname,
          last4,
          opening,
          cardKind: draft.type === "card" ? draft.cardKind : null,
          limit,
          dueDay,
          feePct,
          color: pickColor(name),
          archived: false,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        }));
        toast(`${name} added`);
      }
      vibrate();
      s.close();
    }
  }
  function setupAutocomplete(s, type) {
    const input = s.el.querySelector("[name=name]");
    const list = s.el.querySelector("#ac-list");
    const source = type === "mfs" ? MFS : type === "cash" ? CASH : BANKS;
    let items = [], active = -1;
    const hl = (name, q) => {
      const i = q ? name.toLowerCase().indexOf(q.toLowerCase()) : -1;
      if (i < 0) return esc(name);
      return esc(name.slice(0, i)) + "<b>" + esc(name.slice(i, i + q.length)) + "</b>" + esc(name.slice(i + q.length));
    };
    function show() {
      const q = input.value;
      items = suggest(source, q, 6);
      const typed = q.trim();
      const exact = items.some((b) => b.name.toLowerCase() === typed.toLowerCase());
      if (!typed) {
        list.hidden = true;
        input.setAttribute("aria-expanded", "false");
        return;
      }
      list.innerHTML = items.map((b, i) => `<button type="button" role="option" id="ac-${i}" class="option ac-opt ${i === active ? "sel" : ""}" data-i="${i}">
        <span class="row-text"><span class="row-title">${hl(b.name, typed)}</span>${b.note ? `<span class="row-sub">${esc(b.note)}</span>` : ""}</span></button>`).join("") + (typed && !exact ? `<button type="button" class="option ac-opt muted" data-custom="1">Not listed? Use \u201C${esc(typed)}\u201D</button>` : "");
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }
    function pick2(b) {
      input.value = (b.merged ? "Sammilito Islami Bank PLC" : b.name).replace(/\s+(PLC|Limited)$/, "");
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      if (b.merged) toast(`${b.name} is now part of Sammilito Islami Bank`);
      const next = s.el.querySelector("[name=nickname]");
      if (next) next.focus();
    }
    input.addEventListener("input", () => {
      active = -1;
      show();
    });
    input.addEventListener("focus", () => {
      if (input.value.trim()) show();
    });
    input.addEventListener("keydown", (e) => {
      if (list.hidden) return;
      if (e.key === "ArrowDown") {
        active = Math.min(items.length - 1, active + 1);
        show();
        e.preventDefault();
      } else if (e.key === "ArrowUp") {
        active = Math.max(0, active - 1);
        show();
        e.preventDefault();
      } else if (e.key === "Enter" && active >= 0) {
        pick2(items[active]);
        e.preventDefault();
      } else if (e.key === "Escape") {
        list.hidden = true;
      }
    });
    input.addEventListener("blur", () => setTimeout(() => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
    }, 150));
    list.addEventListener("mousedown", (e) => e.preventDefault());
    list.addEventListener("click", (e) => {
      var _a;
      const b = e.target.closest(".ac-opt");
      if (!b) return;
      if (b.dataset.custom) {
        list.hidden = true;
        (_a = s.el.querySelector("[name=nickname]")) == null ? void 0 : _a.focus();
        return;
      }
      pick2(items[Number(b.dataset.i)]);
    });
  }
  function openDetail(id) {
    const a = account(id);
    if (!a) return;
    const b = balanceOf(id);
    const txns = accountTxns(id, 15);
    const hasTxns = state.data.transactions.some((t) => t.accountId === id || t.toAccountId === id);
    const credit = isCredit(a);
    const s = openSheet({
      title: a.name,
      body: `
      <div class="detail-top">${iconBox(ACCOUNT_TYPES[a.type].icon, a.color, 48)}
        <div class="stack-tight"><span class="muted small">${subtitle(a)}</span>
        <span class="big-amount amt ${b < 0 ? "red" : ""}">${credit && b < 0 ? "Owe " + money(-b) : money(b)}</span></div></div>
      <div class="btn-row">
        <button class="btn soft" data-act="edit">${icon("edit", 16)} Edit</button>
        ${activeAccounts().length > 1 && !a.archived ? `<button class="btn soft" data-act="transfer">${icon("swap", 16)} ${credit ? "Pay bill" : "Transfer"}</button>` : ""}
      </div>
      <h3 class="section-label">RECENT</h3>
      ${txns.length ? `<div class="card list">${txns.map((t) => txnRow(t, id)).join("")}</div>` : '<p class="muted small">No transactions yet. Expenses and income you add with the + button will show up here.</p>'}
      <div class="btn-row">
        <button class="btn ghost" data-act="archive">${icon("archive", 16)} ${a.archived ? "Unarchive" : "Archive"}</button>
        ${!hasTxns ? `<button class="btn ghost red" data-act="delete">${icon("trash", 16)} Delete</button>` : ""}
      </div>
      ${hasTxns && !a.archived ? '<p class="muted small center">Archive hides a closed account but keeps its history.</p>' : ""}`
    });
    s.el.onclick = (e) => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === "edit") {
        s.close();
        setTimeout(() => openAccountForm(a), 190);
      } else if (act === "transfer") {
        s.close();
        setTimeout(() => openTransfer(credit ? null : id, credit ? id : null), 190);
      } else if (act === "archive") {
        commit((d) => {
          d.accounts.find((x) => x.id === id).archived = !a.archived;
        }, { undo: "archive" });
        s.close();
        toast(a.archived ? `${a.name} is back` : `${a.name} archived`, { undo: true });
      } else if (act === "delete") {
        commit((d) => {
          d.accounts = d.accounts.filter((x) => x.id !== id);
        }, { undo: "delete account" });
        s.close();
        toast(`Deleted ${a.name}`, { undo: true });
      }
    };
  }
  function txnRow(t, perspectiveId) {
    let title, sub, amt;
    if (t.kind === "transfer") {
      const out = t.accountId === perspectiveId;
      const other = account(out ? t.toAccountId : t.accountId);
      title = out ? `To ${other ? other.name : "deleted account"}` : `From ${other ? other.name : "deleted account"}`;
      sub = "Transfer";
      amt = money(out ? -t.amount : t.amount, { sign: true, cls: out ? "red" : "green" });
    } else {
      const c = category(t.categoryId);
      title = t.note || (c ? c.name : t.kind === "income" ? "Income" : "Expense");
      sub = c ? c.name : "";
      amt = money(t.kind === "income" ? t.amount : -t.amount, { sign: true, cls: t.kind === "income" ? "green" : "red" });
    }
    return `<div class="row static"><span class="row-main"><span class="row-text"><span class="row-title">${esc(title)}</span><span class="row-sub">${esc(sub)}${sub ? " \xB7 " : ""}${shortDate(t.date)}</span></span></span><span class="strong amt">${amt}</span></div>`;
  }
  function openTransfer(fromId = null, toId = null) {
    var _a, _b, _c;
    const accts = activeAccounts();
    const first = fromId || ((_a = accts.find((a) => !isCredit(a))) == null ? void 0 : _a.id) || ((_b = accts[0]) == null ? void 0 : _b.id);
    const second = toId || ((_c = accts.find((a) => a.id !== first)) == null ? void 0 : _c.id);
    const opts = (sel) => accts.map((a) => `<option value="${esc(a.id)}" ${a.id === sel ? "selected" : ""}>${esc(a.name)}${a.nickname ? " \xB7 " + esc(a.nickname) : ""}</option>`).join("");
    const s = openSheet({
      title: "Transfer",
      body: `
      <form class="stack" novalidate>
        <div class="grid2">
          <label class="field"><span class="field-label">From</span><select class="input" name="from">${opts(first)}</select></label>
          <label class="field"><span class="field-label">To</span><select class="input" name="to">${opts(second)}</select></label>
        </div>
        <span class="small muted" data-bal></span>
        ${field({ label: "Amount", name: "amount", placeholder: "0", inputmode: "decimal", attrs: "autofocus" })}
        <div class="fee-box" hidden>
          <label class="toggle-row"><span>Add cash-out fee as an expense</span><input type="checkbox" class="toggle" name="addFee" checked></label>
          <div class="grid2">
            ${field({ label: "Fee %", name: "feePct", placeholder: "e.g. 1.85", inputmode: "decimal" })}
            ${field({ label: "Fee amount", name: "fee", placeholder: "0", inputmode: "decimal" })}
          </div>
          <span class="field-hint">The fee % is remembered for this account.</span>
        </div>
        <div class="grid2">
          ${field({ label: "Date", name: "date", type: "date", value: todayISO() })}
          ${field({ label: "Note (optional)", name: "note", placeholder: "" })}
        </div>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Save transfer</button>
      </form>`
    });
    const f = s.el.querySelector("form");
    const feeBox = s.el.querySelector(".fee-box");
    let feeTouched = false;
    function refresh() {
      const from = account(f.from.value), to = account(f.to.value);
      const balEl = s.el.querySelector("[data-bal]");
      const fb = balanceOf(from.id);
      balEl.innerHTML = `${esc(from.name)} has <span class="amt">${money(fb)}</span>${isCredit(to) ? " \xB7 this pays your card bill" : ""}`;
      const isCashOut = from.type === "mfs" && (to.type === "cash" || to.type === "bank");
      feeBox.hidden = !isCashOut;
      if (isCashOut) {
        if (!f.feePct.value && from.feePct != null) f.feePct.value = from.feePct;
        if (!feeTouched) calcFee();
      }
    }
    function calcFee() {
      const amt = parseMoney(f.amount.value);
      const pct = Number(String(f.feePct.value).replace(",", "."));
      f.fee.value = !isNaN(amt) && amt > 0 && pct > 0 ? (Math.round(amt * pct / 100) / 100).toFixed(2).replace(/\.00$/, "") : "";
    }
    f.from.onchange = () => {
      feeTouched = false;
      f.feePct.value = "";
      refresh();
    };
    f.to.onchange = refresh;
    f.amount.oninput = () => {
      if (!feeTouched) calcFee();
    };
    f.feePct.oninput = () => {
      feeTouched = false;
      calcFee();
    };
    f.fee.oninput = () => {
      feeTouched = true;
    };
    refresh();
    f.onsubmit = (e) => {
      e.preventDefault();
      const err = s.el.querySelector(".form-error");
      const fail = (m, i) => {
        err.textContent = m;
        err.hidden = false;
        i == null ? void 0 : i.focus();
        vibrate(30);
      };
      const from = f.from.value, to = f.to.value;
      if (from === to) return fail("Pick two different accounts.", f.to);
      const amount = parseMoney(f.amount.value);
      if (isNaN(amount) || amount <= 0) return fail("Enter an amount, like 2000.", f.amount);
      if (!f.date.value) return fail("Pick a date.", f.date);
      let fee = 0, feePct = null;
      if (!feeBox.hidden && f.addFee.checked) {
        fee = f.fee.value.trim() ? parseMoney(f.fee.value) : 0;
        if (isNaN(fee) || fee < 0) return fail("Fee should be a number.", f.fee);
        if (f.feePct.value.trim()) feePct = Number(f.feePct.value.replace(",", "."));
        if (feePct !== null && (isNaN(feePct) || feePct < 0 || feePct > 20)) return fail("Fee % should be between 0 and 20.", f.feePct);
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const tid = uid("txn");
      commit((d) => {
        d.transactions.push({ id: tid, kind: "transfer", amount, accountId: from, toAccountId: to, note: f.note.value.trim(), date: f.date.value, tags: [], createdAt: now, updatedAt: now });
        if (fee > 0) d.transactions.push({ id: uid("txn"), kind: "expense", amount: fee, accountId: from, categoryId: "fees", note: `Cash-out fee (${account(from).name})`, date: f.date.value, tags: [], createdAt: now, updatedAt: now, meta: { feeFor: tid } });
        if (feePct !== null) d.accounts.find((a) => a.id === from).feePct = feePct;
      }, { undo: "transfer" });
      vibrate();
      s.close();
      toast(fee > 0 ? `Transferred ${num(amount)} + ${num(fee)} fee` : `Transferred ${num(amount)}`, { undo: true });
    };
  }

  // js/sections/history.js
  init_store();
  init_icons();
  init_ui();

  // js/sections/add.js
  init_store();
  init_icons();
  init_ui();

  // js/parse.js
  init_store();
  var KEYWORDS = {
    food: ["lunch", "dinner", "breakfast", "nasta", "kacchi", "biryani", "tehari", "tea", "cha", "coffee", "snack", "snacks", "restaurant", "food", "burger", "pizza", "fuchka", "khabar", "iftar", "sehri"],
    groceries: ["grocery", "groceries", "bazar", "bazaar", "shwapno", "meena", "rice", "chal", "vegetables", "sobji", "fish", "mach", "meat", "egg", "dim", "milk"],
    transport: ["rickshaw", "riksha", "bus", "uber", "pathao", "obhai", "cng", "train", "metro", "taxi", "fuel", "petrol", "octane", "fare", "bike", "launch"],
    rent: ["rent", "bhara", "house"],
    bills: ["electricity", "current", "desco", "dpdc", "gas", "water", "wasa", "bill", "bills"],
    internet: ["internet", "wifi", "data", "recharge", "flexiload", "mb", "gp", "robi", "banglalink", "teletalk", "mobile"],
    shopping: ["shoes", "shoe", "clothes", "shirt", "pant", "panjabi", "daraz", "shopping", "dress", "bag", "watch"],
    health: ["medicine", "oshud", "doctor", "pharmacy", "hospital", "clinic", "test", "dentist"],
    education: ["book", "books", "course", "exam", "stationery", "pen", "khata", "coaching", "school", "college", "university"],
    fun: ["movie", "cinema", "game", "games", "netflix", "spotify", "concert", "hangout", "adda"],
    family: ["family", "ammu", "abbu", "amma", "abba", "bhai", "apu", "home"],
    gifts: ["gift", "gifts", "present", "birthday", "wedding"],
    personal: ["haircut", "salon", "parlour", "shave", "cosmetics"],
    travel: ["trip", "tour", "hotel", "flight", "resort", "cox", "sylhet"],
    charity: ["zakat", "donation", "sadaqah", "sadka", "charity", "fitra"],
    salary: ["salary", "beton", "paycheck"],
    tuition: ["tuition", "tutor", "teaching"],
    freelance: ["freelance", "fiverr", "upwork", "client", "project"],
    gift_in: ["eidi", "salami"]
  };
  var INCOME_WORDS = /* @__PURE__ */ new Set(["salary", "got", "received", "receive", "income", "earned", "earn", "paid me", "eidi", "salami", "refund", "bonus"]);
  function readAmount(tok) {
    let t = fromBnDigits(tok.toLowerCase()).replace(/^৳/, "").replace(/(tk|taka|৳)$/, "").replace(/,/g, "");
    let mult = 1;
    if (/^\d+(\.\d+)?k$/.test(t)) {
      mult = 1e3;
      t = t.slice(0, -1);
    }
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    const v = Math.round(Number(t) * mult * 100);
    return v > 0 ? v : null;
  }
  function matchAccount(tok) {
    const t = tok.toLowerCase();
    if (t.length < 2) return null;
    const accts = activeAccounts();
    let hit = accts.find((a) => a.name.toLowerCase() === t || (a.nickname || "").toLowerCase() === t);
    if (!hit) hit = accts.find((a) => a.name.toLowerCase().startsWith(t) && t.length >= 2);
    if (!hit && (t === "cash" || t === "nogod")) hit = accts.find((a) => a.type === "cash") || (t === "nogod" ? accts.find((a) => /nagad/i.test(a.name)) : null);
    if (!hit) {
      const inst = [...BANKS, ...MFS].find((b) => b.aka.includes(t));
      if (inst) hit = accts.find((a) => a.name.toLowerCase().startsWith(inst.name.toLowerCase().split(" ")[0].toLowerCase()));
    }
    return hit || null;
  }
  function learnedCategory(word, kind) {
    const counts = {};
    for (const t of state.data.transactions) {
      if (t.kind !== kind || !t.note || !t.categoryId) continue;
      if (t.note.toLowerCase().split(/\s+/).includes(word)) counts[t.categoryId] = (counts[t.categoryId] || 0) + 1;
    }
    let best = null, n = 0;
    for (const [k, v] of Object.entries(counts)) if (v > n) {
      best = k;
      n = v;
    }
    return best;
  }
  function parseQuick(text) {
    const out = { amount: null, accountId: null, categoryId: null, kind: null, date: null, tags: [], note: "" };
    if (!text || !text.trim()) return out;
    const tokens = text.trim().split(/\s+/);
    const noteWords = [];
    for (const raw of tokens) {
      const tok = raw.replace(/[.,!?]+$/, "");
      const low = tok.toLowerCase();
      if (low.startsWith("#") && low.length > 1) {
        out.tags.push(low.slice(1));
        continue;
      }
      if (out.amount === null) {
        const a = readAmount(tok);
        if (a !== null) {
          out.amount = a;
          continue;
        }
      }
      if (low === "today") {
        out.date = todayISO();
        continue;
      }
      if (low === "yesterday" || low === "kal") {
        const d = /* @__PURE__ */ new Date();
        d.setDate(d.getDate() - 1);
        out.date = localISO(d);
        continue;
      }
      if (["from", "via", "by", "with", "in", "on", "diye", "theke"].includes(low)) continue;
      if (!out.accountId) {
        const acc = matchAccount(low);
        if (acc) {
          out.accountId = acc.id;
          continue;
        }
      }
      if (INCOME_WORDS.has(low)) out.kind = "income";
      noteWords.push(tok);
    }
    if (!out.kind) out.kind = "expense";
    const cats = state.data.categories.filter((c) => c.kind === out.kind);
    for (const w of noteWords.map((x) => x.toLowerCase())) {
      const learned = learnedCategory(w, out.kind);
      if (learned) {
        out.categoryId = learned;
        break;
      }
      const byName = cats.find((c) => c.name.toLowerCase() === w || c.name.toLowerCase().startsWith(w + " "));
      if (byName) {
        out.categoryId = byName.id;
        break;
      }
      const kw = Object.entries(KEYWORDS).find(([id, words]) => words.includes(w) && cats.some((c) => c.id === id));
      if (kw) {
        out.categoryId = kw[0];
        break;
      }
    }
    const note = noteWords.join(" ");
    out.note = note ? note[0].toUpperCase() + note.slice(1) : "";
    return out;
  }

  // js/sections/add.js
  init_files();

  // js/stats.js
  init_store();
  function periodFor(iso = todayISO(), offset = 0) {
    const startDay = Math.min(28, Math.max(1, state.data.settings.budgetStartDay || 1));
    const d = parseISO(iso);
    let y = d.getFullYear(), m = d.getMonth();
    if (d.getDate() < startDay) m -= 1;
    m += offset;
    const start = new Date(y, m, startDay);
    const end = new Date(y, m + 1, startDay - 1);
    return { start: localISO(start), end: localISO(end), label: periodLabel(start, end, startDay) };
  }
  function periodLabel(start, end, startDay) {
    const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    if (startDay === 1) return `${M[start.getMonth()]} ${start.getFullYear()}`;
    return `${start.getDate()} ${M[start.getMonth()]} \u2013 ${end.getDate()} ${M[end.getMonth()]}`;
  }
  function daysLeft(p) {
    return Math.max(0, Math.round((parseISO(p.end) - parseISO(todayISO())) / 864e5));
  }
  function inPeriod(t, p) {
    return t.date >= p.start && t.date <= p.end;
  }
  function totalsFor(p) {
    let income = 0, expense = 0;
    const byCat = {};
    for (const t of state.data.transactions) {
      if (!inPeriod(t, p)) continue;
      if (t.kind === "income") income += t.amount;
      else if (t.kind === "expense") {
        expense += t.amount;
        byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
      }
    }
    const cats = Object.entries(byCat).map(([id, amount]) => ({ id, amount, cat: category(id) })).sort((a, b) => b.amount - a.amount);
    return { income, expense, left: income - expense, cats };
  }
  function dailySpending(p) {
    const days = [];
    const s = parseISO(p.start), e = parseISO(p.end);
    const map = {};
    for (const t of state.data.transactions) if (t.kind === "expense" && inPeriod(t, p)) map[t.date] = (map[t.date] || 0) + t.amount;
    for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
      const iso = localISO(d);
      days.push({ date: iso, amount: map[iso] || 0 });
    }
    return days;
  }
  function spentByDay(y, m) {
    const map = {};
    const pre = `${y}-${String(m + 1).padStart(2, "0")}-`;
    for (const t of state.data.transactions) if (t.kind === "expense" && t.date.startsWith(pre)) map[t.date] = (map[t.date] || 0) + t.amount;
    return map;
  }
  function categoryBudgets(p) {
    const { cats } = totalsFor(p);
    const spent = Object.fromEntries(cats.map((c) => [c.id, c.amount]));
    return Object.entries(state.data.budgets || {}).filter(([, v]) => v > 0).map(([id, limit]) => {
      const s = spent[id] || 0;
      return { id, cat: category(id), limit, spent: s, pct: limit ? s / limit * 100 : 0 };
    }).filter((b) => b.cat).sort((a, b) => b.pct - a.pct);
  }
  function budgetWarnings(p) {
    const st = state.data.settings;
    return categoryBudgets(p).filter((b) => b.pct >= 100 && st.warn100 !== false || b.pct >= 80 && st.warn80 !== false);
  }
  function eventSpent(ev) {
    const tag = (ev.tag || "").toLowerCase();
    return state.data.transactions.filter((t) => t.kind === "expense" && tag && (t.tags || []).includes(tag)).reduce((a, t) => a + t.amount, 0);
  }
  function loanRemainingAt(l, iso) {
    if (l.date > iso) return 0;
    if (l.settled && l.settledOn && l.settledOn <= iso) return 0;
    const repaid2 = (l.events || []).filter((e) => e.type === "repay" && e.date <= iso).reduce((a, e) => a + e.amount, 0);
    return Math.max(0, l.amount - repaid2);
  }
  function netWorthAt(iso) {
    let total = 0;
    for (const a of state.data.accounts) {
      const created = (a.createdAt || "").slice(0, 10) || "0000-00-00";
      if (created > iso) continue;
      let bal = a.opening || 0;
      for (const t of state.data.transactions) {
        if (t.date > iso) continue;
        if (t.kind === "transfer") {
          if (t.accountId === a.id) bal -= t.amount;
          if (t.toAccountId === a.id) bal += t.amount;
        } else if (t.accountId === a.id) bal += ["income", "lend_back", "borrow_in"].includes(t.kind) ? t.amount : -t.amount;
      }
      total += bal;
    }
    for (const l of state.data.loans) total += (l.direction === "lent" ? 1 : -1) * loanRemainingAt(l, iso);
    return total;
  }
  function netWorthNow() {
    let total = 0;
    for (const a of activeAccounts()) total += balanceOf(a.id);
    for (const a of state.data.accounts.filter((x) => x.archived)) total += balanceOf(a.id);
    for (const l of state.data.loans) total += (l.direction === "lent" ? 1 : -1) * loanRemainingAt(l, todayISO());
    return total;
  }
  function netWorthSeries(months = 6) {
    const t = parseISO(todayISO());
    const pts = [];
    const starts = [...state.data.accounts.map((a) => (a.createdAt || "").slice(0, 10)), ...state.data.transactions.map((x) => x.date)].filter(Boolean).sort();
    const since = starts[0] || todayISO();
    for (let i = months - 1; i >= 1; i--) {
      const end = new Date(t.getFullYear(), t.getMonth() - i + 1, 0);
      if (localISO(end) < since) continue;
      pts.push({ date: localISO(end), value: netWorthAt(localISO(end)) });
    }
    pts.push({ date: todayISO(), value: netWorthNow() });
    return pts;
  }
  function streaks() {
    const today = todayISO();
    const yearStart = today.slice(0, 4) + "-01-01";
    const firstDate = state.data.transactions.reduce((m, t) => t.date < m ? t.date : m, today);
    const from = firstDate > yearStart ? firstDate : yearStart;
    const spendDays = {};
    for (const t of state.data.transactions) {
      if (t.kind !== "expense" || t.date < from) continue;
      (spendDays[t.categoryId] ||= /* @__PURE__ */ new Set()).add(t.date);
    }
    const out = [];
    for (const id of ["shopping", "fun", "food"]) {
      if (!category(id) || !spendDays[id]) continue;
      const set = spendDays[id];
      let cur = 0;
      for (let d = parseISO(today); localISO(d) >= from; d.setDate(d.getDate() - 1)) {
        if (set.has(localISO(d))) break;
        cur++;
      }
      let best = 0, run = 0;
      for (let d = parseISO(from); localISO(d) <= today; d.setDate(d.getDate() + 1)) {
        if (set.has(localISO(d))) run = 0;
        else {
          run++;
          best = Math.max(best, run);
        }
      }
      out.push({ id, cat: category(id), current: cur, best });
    }
    return out.sort((a, b) => b.current - a.current);
  }
  function accountsTotal() {
    let assets = 0;
    for (const a of activeAccounts()) {
      const b = balanceOf(a.id);
      if (!(isCredit(a) && b < 0)) assets += b;
    }
    return assets;
  }

  // js/sections/add.js
  var CURRENCIES = ["BDT", "USD", "EUR", "GBP", "INR", "SAR", "AED", "MYR", "SGD", "THB", "CAD", "AUD"];
  var ICON_CHOICES = ["food", "cart", "bus", "home", "bolt", "wifi", "bag", "heart", "book", "fun", "users", "gift", "cap", "coin", "doc", "phone", "card", "target"];
  var NEW_CAT_COLORS = ["#5EEAD4", "#FDBA74", "#93C5FD", "#F9A8D4", "#BEF264", "#C4B5FD", "#FCD34D", "#67E8F9"];
  var TITLE = { expense: "Add expense", income: "Add income" };
  function openAdd({ editId = null, kind = "expense", preset = null } = {}) {
    var _a, _b, _c, _d, _e, _f, _g;
    const accts = activeAccounts();
    const existing = editId ? state.data.transactions.find((t) => t.id === editId) : null;
    if (existing && existing.kind !== "expense" && existing.kind !== "income") return openOtherKind(existing);
    if (!accts.length && !existing) {
      const s2 = openSheet({
        title: "Add an account first",
        body: `<p class="muted">BrokeBoy needs to know where money comes from: cash, bKash, a bank\u2026 You can add more later.</p>
        <button class="btn primary wide" data-act="cash">${icon("wallet", 18)} Start with a Cash wallet</button>
        <button class="btn soft wide" data-act="acct">Add a different account</button>`
      });
      s2.el.onclick = (e) => {
        const b = e.target.closest("[data-act]");
        if (!b) return;
        if (b.dataset.act === "cash") {
          commit((d) => d.accounts.push({ id: uid("acc"), type: "cash", name: "Wallet", nickname: "", last4: "", opening: 0, cardKind: null, limit: 0, dueDay: null, feePct: null, color: "#C6F432", archived: false, createdAt: (/* @__PURE__ */ new Date()).toISOString() }));
          s2.close();
          setTimeout(() => openAdd({ kind }), 200);
        } else {
          s2.close();
          setTimeout(() => openAccountForm(), 200);
        }
      };
      return;
    }
    const lastAcct = state.data.settings.lastAccountId && account(state.data.settings.lastAccountId) && !account(state.data.settings.lastAccountId).archived ? state.data.settings.lastAccountId : ((_a = accts.find((a) => a.type === "cash")) == null ? void 0 : _a.id) || ((_b = accts[0]) == null ? void 0 : _b.id);
    const f = existing ? {
      kind: existing.kind,
      amountText: ((_c = existing.meta) == null ? void 0 : _c.fx) ? String(existing.meta.fx.amount / 100) : String(existing.amount / 100),
      currency: ((_e = (_d = existing.meta) == null ? void 0 : _d.fx) == null ? void 0 : _e.currency) || "BDT",
      rate: ((_g = (_f = existing.meta) == null ? void 0 : _f.fx) == null ? void 0 : _g.rate) || "",
      categoryId: existing.categoryId,
      accountId: existing.accountId,
      date: existing.date,
      note: existing.note || "",
      tags: [...existing.tags || []],
      receiptId: existing.receiptId || null,
      newReceipt: null,
      panel: null,
      moreCats: false
    } : {
      kind,
      amountText: "",
      currency: "BDT",
      rate: "",
      categoryId: null,
      accountId: lastAcct,
      date: todayISO(),
      note: "",
      tags: [],
      receiptId: null,
      newReceipt: null,
      panel: null,
      moreCats: false,
      split: { names: "", theyOwe: "" },
      repeat: false,
      fav: false
    };
    const touched = /* @__PURE__ */ new Set();
    if (preset) Object.assign(f, preset);
    const s = openSheet({ title: existing ? "Edit " + existing.kind : TITLE[f.kind], body: "", className: "add-sheet" });
    s.setBody(`
    <form class="stack" novalidate>
      ${existing ? "" : `
      <div class="field"><span class="field-label">Type it like a message</span>
        <div class="quick"><input class="input" name="quick" placeholder="lunch 150 bkash" autocomplete="off" enterkeyhint="done" aria-describedby="quick-hint"><span class="quick-mic" title="Tip: use your keyboard\u2019s mic to speak">${icon("mic", 18)}</span></div>
        <div class="chips parsed" data-parsed aria-live="polite"></div>
        <span class="field-hint" id="quick-hint">Tip: tap the mic on your keyboard and say \u201Crickshaw sixty taka\u201D.</span>
      </div>`}
      ${existing ? "" : `<div class="seg kind-seg" role="radiogroup" aria-label="Type">
        <button type="button" data-kind="expense" role="radio">Expense</button>
        <button type="button" data-kind="income" role="radio">Income</button>
        <button type="button" data-kind="transfer" role="radio">Transfer</button></div>`}
      <div class="amount-row">
        <button type="button" class="cur-btn" data-act="cur" aria-label="Currency">${esc(f.currency)} ${icon("down", 14)}</button>
        <input class="amount-input" name="amount" inputmode="decimal" placeholder="0" value="${esc(f.amountText)}" aria-label="Amount" autocomplete="off">
      </div>
      <div class="cur-list chips" data-curlist hidden>${CURRENCIES.map((c) => `<button type="button" class="chip" data-cur="${c}">${c}</button>`).join("")}</div>
      <div class="fx" data-fx hidden></div>
      <div data-favs></div>
      <div class="field"><span class="field-label">Category</span><div class="cat-grid" data-cats></div></div>
      <div data-newcat hidden></div>
      <div class="grid2">
        <label class="field"><span class="field-label" data-acct-label>${f.kind === "income" ? "Received in" : "Paid from"}</span>
          <select class="input" name="account">${accountOptions(f.accountId, existing)}</select></label>
        <label class="field"><span class="field-label">Date</span><input class="input" type="date" name="date" value="${esc(f.date)}" max="${addDaysISO(400)}"></label>
      </div>
      <label class="field"><span class="field-label">Note (optional)</span><input class="input" name="note" value="${esc(f.note)}" placeholder="${f.kind === "income" ? "e.g. December salary" : "e.g. Kacchi with friends"}" autocomplete="off"></label>
      <div class="extras">
        <button type="button" class="extra" data-panel="tags">${icon("tag", 17)}<span>Tags</span></button>
        ${existing ? "" : `<button type="button" class="extra" data-panel="split" data-expense-only>${icon("split", 17)}<span>Split</span></button>`}
        <button type="button" class="extra" data-panel="receipt">${icon("cam", 17)}<span>Receipt</span></button>
        ${existing ? "" : `<button type="button" class="extra" data-panel="repeat">${icon("repeat", 17)}<span>Repeat</span></button>`}
      </div>
      <div data-panelbox></div>
      ${existing ? "" : '<label class="toggle-row"><span>Save as a quick-add button</span><input type="checkbox" class="toggle" name="fav"></label>'}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit" data-save>Save</button>
      ${existing ? `<button type="button" class="btn ghost red wide" data-act="delete">${icon("trash", 16)} Delete</button>` : ""}
    </form>`);
    const el = s.el;
    const form = el.querySelector("form");
    const $2 = (sel) => el.querySelector(sel);
    function paintKind() {
      el.querySelectorAll("[data-kind]").forEach((b) => {
        const on = b.dataset.kind === f.kind;
        b.classList.toggle("on", on);
        b.setAttribute("aria-checked", on);
      });
      el.querySelector(".sheet-head h2").textContent = existing ? "Edit " + f.kind : TITLE[f.kind];
      $2("[data-acct-label]").textContent = f.kind === "income" ? "Received in" : "Paid from";
      $2("[data-save]").textContent = existing ? "Save changes" : f.kind === "income" ? "Save income" : "Save expense";
      el.querySelectorAll("[data-expense-only]").forEach((b) => {
        b.hidden = f.kind !== "expense";
      });
      if (f.kind !== "expense" && f.panel === "split") f.panel = null;
      form.note.placeholder = f.kind === "income" ? "e.g. December salary" : "e.g. Kacchi with friends";
    }
    function paintCats() {
      const list = categoriesByUse(f.kind);
      if (f.categoryId && !list.some((c) => c.id === f.categoryId)) {
        const c = category(f.categoryId);
        if (c && c.kind === f.kind) list.unshift(c);
      }
      const shown = f.moreCats ? list : list.slice(0, 8);
      if (!f.moreCats && f.categoryId && !shown.some((c) => c.id === f.categoryId)) {
        shown.pop();
        shown.unshift(category(f.categoryId));
      }
      $2("[data-cats]").innerHTML = shown.map((c) => `
      <button type="button" class="cat ${c.id === f.categoryId ? "sel" : ""}" data-cat="${esc(c.id)}" aria-pressed="${c.id === f.categoryId}">
        ${iconBox(c.icon, c.color, 44)}<span>${esc(c.name.replace("Mobile & Internet", "Internet"))}</span></button>`).join("") + (list.length > 8 ? `<button type="button" class="cat more" data-act="morecats">${iconBox(f.moreCats ? "back" : "dots", "#9AA0AA", 44)}<span>${f.moreCats ? "Fewer" : `All ${list.length}`}</span></button>` : "") + `<button type="button" class="cat more" data-act="newcat">${iconBox("plus", "#9AA0AA", 44)}<span>New</span></button>`;
    }
    function paintFavs() {
      const favs = state.data.favourites.filter((x) => x.kind === f.kind);
      $2("[data-favs]").innerHTML = favs.length && !existing ? `<div class="field"><span class="field-label">Quick add</span><div class="chips fav-row">${favs.map((x) => `
      <button type="button" class="chip fav" data-fav="${esc(x.id)}">${esc(x.label)} <span class="amt">${num(x.amount)}</span></button>`).join("")}
      <button type="button" class="chip ghost-chip" data-act="editfavs" aria-label="Remove quick-add buttons">${icon("edit", 14)}</button></div></div>` : "";
    }
    function paintFx() {
      var _a2;
      const box = $2("[data-fx]");
      if (f.currency === "BDT") {
        box.hidden = true;
        return;
      }
      const saved2 = (_a2 = state.data.settings.fxRates) == null ? void 0 : _a2[f.currency];
      if (!f.rate && saved2) f.rate = String(saved2);
      const orig = parseMoney(form.amount.value);
      const rate = Number(String(f.rate).replace(",", "."));
      const bdt = !isNaN(orig) && rate > 0 ? Math.round(orig * rate) : null;
      box.hidden = false;
      box.innerHTML = `<label class="fx-row">1 ${esc(f.currency)} = <input class="input fx-rate" name="rate" inputmode="decimal" value="${esc(f.rate)}" placeholder="rate"> \u09F3</label>
      <span class="small muted">${bdt !== null ? `Saved as <span class="amt">${money(bdt)}</span>` : "Enter today\u2019s rate to convert to taka."}</span>`;
      box.querySelector("[name=rate]").oninput = (e) => {
        f.rate = e.target.value;
        const r = Number(f.rate.replace(",", "."));
        const o = parseMoney(form.amount.value);
        box.querySelector(".small").innerHTML = !isNaN(o) && r > 0 ? `Saved as <span class="amt">${money(Math.round(o * r))}</span>` : "Enter today\u2019s rate to convert to taka.";
      };
    }
    function paintPanel() {
      el.querySelectorAll("[data-panel]").forEach((b) => {
        var _a2;
        return b.classList.toggle("on", b.dataset.panel === f.panel || b.dataset.panel === "tags" && f.tags.length || b.dataset.panel === "receipt" && (f.receiptId || f.newReceipt) || b.dataset.panel === "repeat" && f.repeat || b.dataset.panel === "split" && ((_a2 = f.split) == null ? void 0 : _a2.names));
      });
      const box = $2("[data-panelbox]");
      if (!f.panel) {
        box.innerHTML = "";
        return;
      }
      if (f.panel === "tags") {
        box.innerHTML = `<div class="panel"><label class="field"><span class="field-label">Tags (separate with spaces)</span>
        <input class="input" name="tags" value="${esc(f.tags.map((t) => "#" + t).join(" "))}" placeholder="#eid #friday" autocomplete="off"></label>
        <span class="field-hint">Tags let you track one event across categories, like a trip or Eid.</span></div>`;
        box.querySelector("[name=tags]").oninput = (e) => {
          f.tags = readTags(e.target.value);
        };
      } else if (f.panel === "split") {
        box.innerHTML = `<div class="panel stack">
        <label class="field"><span class="field-label">Split with (names, separated by commas)</span>
          <input class="input" name="splitNames" value="${esc(f.split.names)}" placeholder="Sakib, Nabil" autocomplete="off"></label>
        <div data-splitinfo class="small muted"></div>
        <span class="field-hint">You pay the full amount. Your share counts as spending, and each person\u2019s share is added to Lend &amp; borrow as money they owe you.</span></div>`;
        const upd = () => {
          f.split.names = box.querySelector("[name=splitNames]").value;
          const names = splitNames(f.split.names);
          const total = parseMoney(form.amount.value);
          const info = box.querySelector("[data-splitinfo]");
          if (!names.length || isNaN(total) || total <= 0) {
            info.textContent = names.length ? "Enter the total amount above." : "";
            return;
          }
          const shares = equalShares(total, names.length + 1);
          info.innerHTML = `Split equally between ${names.length + 1}: you <span class="amt">${money(shares[0])}</span>, ${names.map((n, i) => `${esc(n)} <span class="amt">${money(shares[i + 1])}</span>`).join(", ")}`;
          paintPanelButtons();
        };
        box.querySelector("[name=splitNames]").oninput = upd;
        form.amount.addEventListener("input", upd);
        upd();
      } else if (f.panel === "receipt") {
        box.innerHTML = `<div class="panel stack"><div class="receipt-row">
        <div class="receipt-thumb" data-thumb>${icon("cam", 22)}</div>
        <div class="stack-tight"><label class="btn soft"><input type="file" accept="image/*" capture="environment" name="receipt" hidden> ${f.receiptId || f.newReceipt ? "Replace photo" : "Take or choose photo"}</label>
        ${f.receiptId || f.newReceipt ? '<button type="button" class="link-btn red" data-act="rmreceipt">Remove photo</button>' : ""}</div></div>
        <span class="field-hint">Photos are kept on this phone. Google Drive backup comes with sync.</span></div>`;
        showThumb();
        box.querySelector("[name=receipt]").onchange = async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          try {
            f.newReceipt = await compressImage(file);
          } catch (err) {
            f.newReceipt = file;
          }
          paintPanel();
        };
      } else if (f.panel === "repeat") {
        const day = parseISO(form.date.value || todayISO()).getDate();
        box.innerHTML = `<div class="panel stack"><label class="toggle-row"><span>Repeat every month on day ${day}</span><input type="checkbox" class="toggle" name="repeat" ${f.repeat ? "checked" : ""}></label>
        <span class="field-hint">BrokeBoy adds it automatically each month, like rent or an internet bill. Manage repeats in Insights \u2192 Recurring.</span></div>`;
        box.querySelector("[name=repeat]").onchange = (e) => {
          f.repeat = e.target.checked;
          paintPanelButtons();
        };
      }
    }
    function paintPanelButtons() {
      el.querySelectorAll("[data-panel]").forEach((b) => {
        var _a2;
        return b.classList.toggle("on", b.dataset.panel === f.panel || b.dataset.panel === "tags" && f.tags.length || b.dataset.panel === "receipt" && (f.receiptId || f.newReceipt) || b.dataset.panel === "repeat" && f.repeat || b.dataset.panel === "split" && splitNames(((_a2 = f.split) == null ? void 0 : _a2.names) || "").length);
      });
    }
    async function showThumb() {
      const t = $2("[data-thumb]");
      if (!t) return;
      let blob = f.newReceipt;
      if (!blob && f.receiptId) {
        try {
          blob = await getFile(f.receiptId);
        } catch (e) {
          blob = null;
        }
      }
      if (blob) {
        const url = URL.createObjectURL(blob);
        t.innerHTML = `<img src="${url}" alt="Receipt photo">`;
      }
    }
    paintKind();
    paintCats();
    paintFavs();
    paintFx();
    paintPanel();
    const quick = form.quick;
    if (quick) {
      quick.addEventListener("input", () => {
        var _a2;
        const p = parseQuick(quick.value);
        const chips = [];
        if (p.kind && p.kind !== f.kind && p.kind === "income") {
          f.kind = "income";
          f.categoryId = null;
          paintKind();
          paintFavs();
        }
        if (p.amount !== null && !touched.has("amount")) {
          form.amount.value = num(p.amount).replace(/,/g, "");
          f.amountText = form.amount.value;
          chips.push(`<span class="chip on">${money(p.amount)}</span>`);
          paintFx();
        }
        if (p.categoryId && !touched.has("cat")) {
          f.categoryId = p.categoryId;
          paintCats();
          chips.unshift(`<span class="chip on">${esc(((_a2 = category(p.categoryId)) == null ? void 0 : _a2.name) || "")}</span>`);
        }
        if (p.accountId && !touched.has("account")) {
          form.account.value = p.accountId;
          f.accountId = p.accountId;
          chips.push(`<span class="chip on">${esc(account(p.accountId).name)}</span>`);
        }
        if (p.date && !touched.has("date")) {
          form.date.value = p.date;
          chips.push(`<span class="chip on">${p.date === todayISO() ? "Today" : "Yesterday"}</span>`);
        }
        if (p.tags.length) {
          f.tags = Array.from(/* @__PURE__ */ new Set([...p.tags]));
          chips.push(...p.tags.map((t) => `<span class="chip on">#${esc(t)}</span>`));
          paintPanelButtons();
        }
        if (!touched.has("note")) form.note.value = p.note;
        $2("[data-parsed]").innerHTML = chips.join("");
      });
      quick.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          form.requestSubmit();
        }
      });
    }
    form.amount.addEventListener("input", () => {
      touched.add("amount");
      paintFx();
    });
    form.note.addEventListener("input", () => touched.add("note"));
    form.account.addEventListener("change", () => {
      touched.add("account");
      f.accountId = form.account.value;
    });
    form.date.addEventListener("change", () => {
      touched.add("date");
      if (f.panel === "repeat") paintPanel();
    });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || !el.contains(b)) return;
      if (b.dataset.kind) {
        if (b.dataset.kind === "transfer") {
          s.close();
          setTimeout(() => openTransfer(), 200);
          return;
        }
        if (b.dataset.kind !== f.kind) {
          f.kind = b.dataset.kind;
          f.categoryId = null;
          f.moreCats = false;
          paintKind();
          paintCats();
          paintFavs();
          paintPanel();
        }
      } else if (b.dataset.cat) {
        f.categoryId = b.dataset.cat;
        touched.add("cat");
        paintCats();
        vibrate(6);
      } else if (b.dataset.act === "morecats") {
        f.moreCats = !f.moreCats;
        paintCats();
      } else if (b.dataset.act === "newcat") openNewCat();
      else if (b.dataset.act === "cur") {
        const l = $2("[data-curlist]");
        l.hidden = !l.hidden;
      } else if (b.dataset.cur) {
        f.currency = b.dataset.cur;
        f.rate = "";
        $2("[data-curlist]").hidden = true;
        $2("[data-act=cur]").innerHTML = `${esc(f.currency)} ${icon("down", 14)}`;
        paintFx();
      } else if (b.dataset.panel) {
        f.panel = f.panel === b.dataset.panel ? null : b.dataset.panel;
        paintPanel();
      } else if (b.dataset.act === "rmreceipt") {
        f.receiptId = null;
        f.newReceipt = null;
        paintPanel();
      } else if (b.dataset.fav) applyFav(b.dataset.fav);
      else if (b.dataset.act === "editfavs") manageFavs2();
      else if (b.dataset.act === "delete") {
        commit((d) => {
          d.transactions = d.transactions.filter((t) => t.id !== existing.id);
        }, { undo: "delete" });
        s.close();
        vibrate();
        toast("Deleted", { undo: true });
      }
    });
    function applyFav(id) {
      const x = state.data.favourites.find((v) => v.id === id);
      if (!x) return;
      form.amount.value = String(x.amount / 100);
      touched.add("amount");
      if (x.categoryId) {
        f.categoryId = x.categoryId;
        paintCats();
      }
      if (x.accountId && account(x.accountId) && !account(x.accountId).archived) {
        form.account.value = x.accountId;
        f.accountId = x.accountId;
      }
      form.note.value = x.note || "";
      touched.add("note");
      vibrate(6);
      $2("[data-save]").focus();
    }
    function manageFavs2() {
      const box = $2("[data-favs]");
      const favs = state.data.favourites.filter((x) => x.kind === f.kind);
      box.innerHTML = `<div class="field"><span class="field-label">Tap to remove a quick-add button</span><div class="chips">${favs.map((x) => `
      <button type="button" class="chip fav removing" data-rmfav="${esc(x.id)}">${esc(x.label)} ${icon("close", 13)}</button>`).join("")}
      <button type="button" class="chip" data-act="donefavs">Done</button></div></div>`;
      box.onclick = (e) => {
        const r = e.target.closest("[data-rmfav]");
        if (r) {
          commit((d) => {
            d.favourites = d.favourites.filter((v) => v.id !== r.dataset.rmfav);
          });
          manageFavs2();
          return;
        }
        if (e.target.closest("[data-act=donefavs]")) {
          box.onclick = null;
          paintFavs();
        }
      };
    }
    function openNewCat() {
      const box = $2("[data-newcat]");
      let chosen = "coin";
      box.hidden = false;
      box.innerHTML = `<div class="panel stack"><label class="field"><span class="field-label">New ${f.kind} category</span>
      <input class="input" name="catname" placeholder="e.g. Gym" autocomplete="off" maxlength="24"></label>
      <div class="icon-pick">${ICON_CHOICES.map((i) => `<button type="button" class="ip ${i === chosen ? "sel" : ""}" data-ic="${i}" aria-label="${i}">${icon(i, 20)}</button>`).join("")}</div>
      <div class="btn-row"><button type="button" class="btn soft" data-nc="cancel">Cancel</button><button type="button" class="btn primary" data-nc="add">Add category</button></div></div>`;
      box.querySelector("[name=catname]").focus();
      box.onclick = (e) => {
        const ic = e.target.closest("[data-ic]");
        if (ic) {
          chosen = ic.dataset.ic;
          box.querySelectorAll(".ip").forEach((x) => x.classList.toggle("sel", x === ic));
          return;
        }
        const nc = e.target.closest("[data-nc]");
        if (!nc) return;
        if (nc.dataset.nc === "add") {
          const name = box.querySelector("[name=catname]").value.trim();
          if (!name) {
            box.querySelector("[name=catname]").focus();
            return;
          }
          if (state.data.categories.some((c) => c.kind === f.kind && c.name.toLowerCase() === name.toLowerCase())) {
            toast("That category already exists");
            return;
          }
          const id = uid("cat");
          const used = state.data.categories.filter((c) => c.custom).length;
          commit((d) => d.categories.push({ id, kind: f.kind, name, icon: chosen, color: NEW_CAT_COLORS[used % NEW_CAT_COLORS.length], custom: true }));
          f.categoryId = id;
          f.moreCats = true;
          touched.add("cat");
        }
        box.hidden = true;
        box.innerHTML = "";
        box.onclick = null;
        paintCats();
      };
    }
    form.onsubmit = async (e) => {
      e.preventDefault();
      const err = $2(".form-error");
      const fail = (m, input) => {
        err.textContent = m;
        err.hidden = false;
        if (input) input.focus();
        vibrate(30);
      };
      err.hidden = true;
      let amount = parseMoney(form.amount.value);
      if (isNaN(amount) || amount <= 0) return fail("Enter an amount, like 150.", form.amount);
      let fx = null;
      if (f.currency !== "BDT") {
        const rate = Number(String(f.rate).replace(",", "."));
        if (!(rate > 0)) return fail(`Enter the ${f.currency} to taka rate.`, el.querySelector("[name=rate]"));
        fx = { currency: f.currency, amount, rate };
        amount = Math.round(amount * rate);
      }
      if (!f.categoryId) return fail("Pick a category.", el.querySelector(".cat"));
      const accountId = form.account.value;
      if (!accountId) return fail("Pick an account.", form.account);
      const date = form.date.value;
      if (!date) return fail("Pick a date.", form.date);
      const note = form.note.value.trim();
      const names = !existing && f.kind === "expense" ? splitNames(f.split.names) : [];
      let receiptId = f.receiptId;
      if (f.newReceipt) {
        receiptId = uid("rcp");
        try {
          await putFile(receiptId, f.newReceipt);
        } catch (er) {
          receiptId = f.receiptId;
          toast("Could not save the photo on this device");
        }
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const cat = category(f.categoryId);
      if (existing) {
        commit((d) => {
          const t = d.transactions.find((x) => x.id === existing.id);
          Object.assign(t, { amount, categoryId: f.categoryId, accountId, date, note, tags: f.tags, receiptId, updatedAt: now });
          t.meta = { ...t.meta || {} };
          if (fx) t.meta.fx = fx;
          else delete t.meta.fx;
          if (fx) d.settings.fxRates = { ...d.settings.fxRates || {}, [fx.currency]: fx.rate };
        }, { undo: "edit" });
        s.close();
        vibrate();
        toast("Changes saved", { undo: true });
        return;
      }
      const id = uid("txn");
      const shares = names.length ? equalShares(amount, names.length + 1) : [amount];
      commit((d) => {
        const meta = {};
        if (fx) {
          meta.fx = fx;
          d.settings.fxRates = { ...d.settings.fxRates || {}, [fx.currency]: fx.rate };
        }
        if (names.length) meta.split = { total: amount, people: names };
        let recurringId = null;
        if (f.repeat) {
          const day = parseISO(date).getDate();
          recurringId = uid("rec");
          d.recurring.push({ id: recurringId, kind: f.kind, amount: shares[0], accountId, categoryId: f.categoryId, note: note || cat.name, tags: f.tags, day, nextDate: nextMonthly(date, day), active: true, createdAt: now });
          meta.recurringId = recurringId;
        }
        d.transactions.push({ id, kind: f.kind, amount: shares[0], accountId, categoryId: f.categoryId, note, date, tags: f.tags, receiptId, createdAt: now, updatedAt: now, meta });
        names.forEach((person, i) => {
          const loanId = uid("loan");
          const txnId = uid("txn");
          d.loans.push({ id: loanId, direction: "lent", person, phone: "", amount: shares[i + 1], date, dueDate: null, note: `Split: ${note || cat.name}`, accountId, events: [], settled: false, createdAt: now, meta: { splitOf: id, txnId } });
          d.transactions.push({ id: txnId, kind: "lend_out", amount: shares[i + 1], accountId, categoryId: null, note: `${person}\u2019s share: ${note || cat.name}`, date, tags: f.tags, createdAt: now, updatedAt: now, meta: { loanId, splitOf: id } });
        });
        if (form.fav && form.fav.checked) {
          d.favourites.push({ id: uid("fav"), kind: f.kind, label: (note || cat.name).slice(0, 18), amount: fx ? amount : shares[0] + (names.length ? amount - shares[0] : 0), categoryId: f.categoryId, accountId, note });
        }
        d.settings.lastAccountId = accountId;
      }, { undo: "add" });
      vibrate();
      s.close();
      const acc = account(accountId);
      let low = acc && !isCredit(acc) && balanceOf(accountId) < 0 ? ` \xB7 ${acc.name} is now below zero` : "";
      if (f.kind === "expense" && inPeriodNow(date)) {
        const b = categoryBudgets(periodFor()).find((x) => x.id === f.categoryId);
        const st = state.data.settings;
        if (b && (b.pct >= 100 && st.warn100 !== false || b.pct >= 80 && st.warn80 !== false)) low = ` \xB7 \u26A0 ${b.cat.name} at ${Math.round(b.pct)}% of budget`;
      }
      toast(`Saved ${f.kind === "income" ? "+" : ""}\u09F3${num(amount)} \xB7 ${cat.name}${names.length ? ` \xB7 ${names.length} ${names.length > 1 ? "people owe" : "person owes"} you` : ""}${low}`, { undo: true });
    };
  }
  function openOtherKind(t) {
    const isTransfer = t.kind === "transfer";
    const from = account(t.accountId), to = account(t.toAccountId);
    const label = { transfer: "Transfer", lend_out: "Money lent", lend_back: "Repayment received", borrow_in: "Money borrowed", borrow_back: "Repayment made" }[t.kind] || "Entry";
    const s = openSheet({
      title: label,
      body: `<div class="card list">
        ${isTransfer ? `<div class="row static"><span class="muted">From</span><span>${esc((from == null ? void 0 : from.name) || "Deleted account")}</span></div>
        <div class="row static"><span class="muted">To</span><span>${esc((to == null ? void 0 : to.name) || "Deleted account")}</span></div>` : `<div class="row static"><span class="muted">Account</span><span>${esc((from == null ? void 0 : from.name) || "Deleted account")}</span></div>`}
        <div class="row static"><span class="muted">Amount</span><span class="strong amt">${money(t.amount)}</span></div>
        <div class="row static"><span class="muted">Date</span><span>${esc(t.date)}</span></div>
        ${t.note ? `<div class="row static"><span class="muted">Note</span><span>${esc(t.note)}</span></div>` : ""}
      </div>
      ${isTransfer ? `<p class="muted small">To change a transfer, delete it and add it again.</p>
        <button class="btn ghost red wide" data-act="del">${icon("trash", 16)} Delete transfer</button>` : '<p class="muted small">Loan entries are managed in the Lend tab.</p>'}`
    });
    s.el.onclick = (e) => {
      if (!e.target.closest("[data-act=del]")) return;
      commit((d) => {
        d.transactions = d.transactions.filter((x) => {
          var _a;
          return x.id !== t.id && ((_a = x.meta) == null ? void 0 : _a.feeFor) !== t.id;
        });
      }, { undo: "delete transfer" });
      s.close();
      toast("Transfer deleted", { undo: true });
    };
  }
  function accountOptions(sel, existing) {
    const list = state.data.accounts.filter((a) => !a.archived || existing && a.id === sel);
    return list.map((a) => `<option value="${esc(a.id)}" ${a.id === sel ? "selected" : ""}>${esc(a.name)}${a.nickname ? " \xB7 " + esc(a.nickname) : ""}</option>`).join("");
  }
  function readTags(v) {
    return Array.from(new Set(v.split(/[\s,]+/).map((x) => x.replace(/^#+/, "").toLowerCase()).filter(Boolean))).slice(0, 10);
  }
  function splitNames(v) {
    return (v || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 12);
  }
  function equalShares(total, n) {
    const base = Math.floor(total / n);
    const shares = Array(n).fill(base);
    shares[0] += total - base * n;
    return shares;
  }
  function addDaysISO(days) {
    const d = /* @__PURE__ */ new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }
  function inPeriodNow(iso) {
    const p = periodFor();
    return iso >= p.start && iso <= p.end;
  }

  // js/sections/history.js
  var view = { q: "", kind: "all", range: "month" };
  var KIND_LABEL = { lend_out: "Lent", lend_back: "Repaid to you", borrow_in: "Borrowed", borrow_back: "You repaid" };
  function render2(root) {
    root.innerHTML = `
    <header class="page-head"><a class="link-btn back" href="#/summary">${icon("back", 18)} Summary</a></header>
    <h1 class="title">All transactions</h1>
    <label class="search">${icon("search", 18)}<input class="input" type="search" name="q" placeholder="Search \u201Ckacchi\u201D, \u201CbKash\u201D, #eid, 500\u2026" value="${esc(view.q)}" autocomplete="off" aria-label="Search transactions"></label>
    <div class="chips filter-row" role="group" aria-label="Filter">
      ${[["all", "All"], ["expense", "Expenses"], ["income", "Income"], ["transfer", "Transfers"], ["loan", "Loans"]].map(([k, l]) => `<button type="button" class="chip ${view.kind === k ? "chip-on" : ""}" data-kind="${k}" aria-pressed="${view.kind === k}">${l}</button>`).join("")}
    </div>
    <label class="field range"><select class="input" name="range" aria-label="Time period">
      ${[["month", "This month"], ["last", "Last month"], ["3m", "Last 3 months"], ["year", "This year"], ["all", "All time"]].map(([k, l]) => `<option value="${k}" ${view.range === k ? "selected" : ""}>${l}</option>`).join("")}
    </select></label>
    <div data-results></div>
    <div class="bottom-space"></div>`;
    const results = root.querySelector("[data-results]");
    paint(results);
    root.querySelector("[name=q]").addEventListener("input", (e) => {
      view.q = e.target.value;
      paint(results);
    });
    root.querySelector("[name=range]").addEventListener("change", (e) => {
      view.range = e.target.value;
      paint(results);
    });
    root.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => {
      view.kind = b.dataset.kind;
      root.querySelectorAll("[data-kind]").forEach((x) => {
        const on = x === b;
        x.classList.toggle("chip-on", on);
        x.setAttribute("aria-pressed", on);
      });
      paint(results);
    }));
    results.addEventListener("click", (e) => {
      const del = e.target.closest("[data-del]");
      if (del) {
        deleteTxn(del.dataset.del);
        return;
      }
      const row2 = e.target.closest("[data-open]");
      if (row2 && !row2.closest(".swiped")) openAdd({ editId: row2.dataset.open });
      else if (row2) row2.closest(".swipe").classList.remove("swiped");
    });
    enableSwipe(results);
  }
  function inRange(date) {
    const t = parseISO(todayISO());
    const y = t.getFullYear(), m = t.getMonth();
    const startOf = (yy, mm) => localISO(new Date(yy, mm, 1));
    switch (view.range) {
      case "month":
        return date >= startOf(y, m);
      case "last":
        return date >= startOf(y, m - 1) && date < startOf(y, m);
      case "3m":
        return date >= startOf(y, m - 2);
      case "year":
        return date >= `${y}-01-01`;
      default:
        return true;
    }
  }
  function matches(t) {
    if (view.kind === "expense" && t.kind !== "expense") return false;
    if (view.kind === "income" && t.kind !== "income") return false;
    if (view.kind === "transfer" && t.kind !== "transfer") return false;
    if (view.kind === "loan" && !KIND_LABEL[t.kind]) return false;
    if (!inRange(t.date)) return false;
    const q = view.q.trim().toLowerCase();
    if (!q) return true;
    const c = category(t.categoryId), a = account(t.accountId), b = account(t.toAccountId);
    const hay = [t.note, c == null ? void 0 : c.name, a == null ? void 0 : a.name, a == null ? void 0 : a.nickname, b == null ? void 0 : b.name, ...(t.tags || []).map((x) => "#" + x), String(t.amount / 100), KIND_LABEL[t.kind]].filter(Boolean).join(" ").toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w.replace(/,/g, "")));
  }
  function paint(box) {
    const list = sortTxns(state.data.transactions.filter(matches));
    if (!state.data.transactions.length) {
      box.innerHTML = emptyState("doc", "Nothing here yet", "Tap the + button to add your first expense or income.");
      return;
    }
    if (!list.length) {
      box.innerHTML = emptyState("search", "No matches", "Try another word, or a different time period.");
      return;
    }
    let spent = 0, earned = 0;
    for (const t of list) {
      if (t.kind === "expense") spent += t.amount;
      else if (t.kind === "income") earned += t.amount;
    }
    const groups = [];
    for (const t of list) {
      const g = groups[groups.length - 1];
      if (g && g.date === t.date) g.items.push(t);
      else groups.push({ date: t.date, items: [t] });
    }
    box.innerHTML = `
    <div class="totals-line"><span>${list.length} ${list.length === 1 ? "entry" : "entries"}</span>
      ${spent ? `<span class="red">Spent <span class="amt">${money(spent)}</span></span>` : ""}
      ${earned ? `<span class="green">Earned <span class="amt">${money(earned)}</span></span>` : ""}</div>
    ${groups.slice(0, 120).map((g) => `
      <h2 class="section-label">${dayLabel(g.date)}</h2>
      <div class="card list">${g.items.map(rowHTML2).join("")}</div>`).join("")}
    ${groups.length > 120 ? '<p class="muted small center">Showing the latest 120 days. Narrow the search to see older entries.</p>' : ""}`;
  }
  function dayLabel(iso) {
    const t = todayISO();
    if (iso === t) return "TODAY";
    const y = /* @__PURE__ */ new Date();
    y.setDate(y.getDate() - 1);
    if (iso === localISO(y)) return "YESTERDAY";
    return longDate(iso).toUpperCase();
  }
  function rowHTML2(t) {
    var _a, _b, _c, _d;
    const a = account(t.accountId);
    let ib, title, sub, amt;
    if (t.kind === "transfer") {
      const b = account(t.toAccountId);
      ib = iconBox("swap", "#9AA0AA");
      title = t.note || "Transfer";
      sub = `${esc((a == null ? void 0 : a.name) || "?")} \u2192 ${esc((b == null ? void 0 : b.name) || "?")}`;
      amt = money(t.amount);
    } else if (KIND_LABEL[t.kind]) {
      const inflow = t.kind === "lend_back" || t.kind === "borrow_in";
      ib = iconBox("users", "#5EEAD4");
      title = t.note || KIND_LABEL[t.kind];
      sub = `${KIND_LABEL[t.kind]} \xB7 ${esc((a == null ? void 0 : a.name) || "?")}`;
      amt = money(inflow ? t.amount : -t.amount, { sign: true, cls: inflow ? "green" : "" });
    } else {
      const c = category(t.categoryId);
      ib = iconBox((c == null ? void 0 : c.icon) || "dots", (c == null ? void 0 : c.color) || "#9AA0AA");
      title = t.note || (c == null ? void 0 : c.name) || (t.kind === "income" ? "Income" : "Expense");
      const bits = [esc((c == null ? void 0 : c.name) || ""), esc((a == null ? void 0 : a.name) || "?")];
      if ((_a = t.meta) == null ? void 0 : _a.fx) bits.push(`${esc(t.meta.fx.currency)} ${(t.meta.fx.amount / 100).toLocaleString("en")}`);
      if ((_b = t.meta) == null ? void 0 : _b.split) bits.push(`split with ${t.meta.split.people.length}`);
      if ((_c = t.tags) == null ? void 0 : _c.length) bits.push(t.tags.map((x) => "#" + esc(x)).join(" "));
      sub = bits.filter(Boolean).join(" \xB7 ");
      amt = money(t.kind === "income" ? t.amount : -t.amount, { sign: t.kind === "income", cls: t.kind === "income" ? "green" : "red" });
    }
    const extras = `${t.receiptId ? `<span class="tiny-ico" title="Has receipt">${icon("cam", 13)}</span>` : ""}${((_d = t.meta) == null ? void 0 : _d.recurringId) ? `<span class="tiny-ico" title="Repeats monthly">${icon("repeat", 13)}</span>` : ""}`;
    return `<div class="swipe">
      <button type="button" class="swipe-del" data-del="${esc(t.id)}" aria-label="Delete ${esc(title)}">Delete</button>
      <button type="button" class="row swipe-fg" data-open="${esc(t.id)}">
        <span class="row-main">${ib}<span class="row-text"><span class="row-title">${esc(title)}</span><span class="row-sub">${sub}</span></span></span>
        <span class="row-right"><span class="strong amt">${amt}</span>${extras ? `<span class="row-icons">${extras}</span>` : ""}</span>
      </button></div>`;
  }
  function deleteTxn(id) {
    var _a;
    const t = state.data.transactions.find((x) => x.id === id);
    if (!t) return;
    if (KIND_LABEL[t.kind]) {
      toast("Loan entries are managed in the Lend tab");
      return;
    }
    const label = t.note || ((_a = category(t.categoryId)) == null ? void 0 : _a.name) || "entry";
    commit((d) => {
      d.transactions = d.transactions.filter((x) => {
        var _a2;
        return x.id !== id && ((_a2 = x.meta) == null ? void 0 : _a2.feeFor) !== id;
      });
    }, { undo: "delete" });
    vibrate();
    toast(`Deleted \u201C${label}\u201D`, { undo: true });
  }
  function enableSwipe(box) {
    let startX = 0, startY = 0, cur = null, dx = 0, locked2 = null;
    box.addEventListener("touchstart", (e) => {
      const fg = e.target.closest(".swipe-fg");
      box.querySelectorAll(".swiped").forEach((s) => {
        if (!fg || s !== fg.parentElement) s.classList.remove("swiped");
      });
      if (!fg) return;
      cur = fg;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dx = 0;
      locked2 = null;
    }, { passive: true });
    box.addEventListener("touchmove", (e) => {
      if (!cur) return;
      const mx = e.touches[0].clientX - startX, my = e.touches[0].clientY - startY;
      if (locked2 === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) locked2 = Math.abs(mx) > Math.abs(my) ? "x" : "y";
      if (locked2 !== "x") return;
      const base = cur.parentElement.classList.contains("swiped") ? -88 : 0;
      dx = Math.max(-120, Math.min(0, base + mx));
      cur.style.transition = "none";
      cur.style.transform = `translateX(${dx}px)`;
    }, { passive: true });
    box.addEventListener("touchend", () => {
      if (!cur) return;
      cur.style.transition = "";
      cur.style.transform = "";
      if (locked2 === "x") cur.parentElement.classList.toggle("swiped", dx < -50);
      cur = null;
    });
  }

  // js/sections/tuition.js
  init_store();
  init_icons();
  init_ui();
  var WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
  var COLORS = ["#60A5FA", "#F472B6", "#5EEAD4", "#FB923C", "#A78BFA", "#FACC15", "#86EFAC", "#F87171", "#38BDF8", "#E879F9"];
  var PAY_TYPES = {
    classes: { label: "After a number of classes", hint: "e.g. 12 classes = \u09F35,000" },
    monthly: { label: "Monthly on a date", hint: "e.g. \u09F34,500 on the 25th" },
    perclass: { label: "Per class", hint: "e.g. \u09F3400 for each class" },
    flexible: { label: "Flexible / no fixed rule", hint: "Just count classes; type the amount when paid" }
  };
  var showArchived2 = false;
  var calMonth = null;
  function paidInCycle(s) {
    return (s.cycle.payments || []).reduce((a, p) => a + p.amount, 0);
  }
  function monthlyDueDate(s) {
    if (s.cycle.dueDate) return s.cycle.dueDate;
    const st = parseISO(s.cycle.start);
    const day = s.payDay || 1;
    const clamp = (y, m) => Math.min(day, new Date(y, m + 1, 0).getDate());
    let d = new Date(st.getFullYear(), st.getMonth(), clamp(st.getFullYear(), st.getMonth()));
    if (d <= st) d = new Date(st.getFullYear(), st.getMonth() + 1, clamp(st.getFullYear(), st.getMonth() + 1));
    return localISO(d);
  }
  function statusOf(s) {
    const n = s.cycle.classes.length;
    const paid = paidInCycle(s);
    const today = todayISO();
    const r = { n, paid, owed: 0, total: null, due: false, label: "", tone: "muted", progress: null, line: "" };
    if (s.payType === "classes") {
      const count = s.classCount || 12;
      r.total = s.amount;
      r.progress = Math.min(1, n / count);
      if (n >= count) {
        r.due = true;
        r.owed = Math.max(0, s.amount - paid);
        r.label = n > count ? `Due \xB7 ${n - count} extra` : "Payment due";
        r.tone = "amber";
      } else if (count - n <= 2) {
        r.label = "Due soon";
        r.tone = "amber";
      } else r.label = `${count - n} to go`;
      r.line = `Paid after ${count} classes \xB7 ${money(s.amount)} \xB7 ${n >= count ? "ready to collect" : `${count - n} more to go`}`;
    } else if (s.payType === "monthly") {
      const dd = monthlyDueDate(s);
      r.total = s.amount;
      r.dueDate = dd;
      const days = Math.round((parseISO(dd) - parseISO(today)) / 864e5);
      const span = Math.max(1, Math.round((parseISO(dd) - parseISO(s.cycle.start)) / 864e5));
      r.progress = Math.min(1, Math.max(0, 1 - days / span));
      if (days <= 0) {
        r.due = true;
        r.owed = Math.max(0, s.amount - paid);
        r.label = days === 0 ? "Due today" : `Overdue ${-days}d`;
        r.tone = days === 0 ? "amber" : "red";
      } else if (days <= 3) {
        r.label = `Due in ${days}d`;
        r.tone = "amber";
      } else r.label = `Due ${shortDate(dd)}`;
      r.line = `Paid monthly on the ${ordinal2(s.payDay)} \xB7 ${money(s.amount)} \xB7 ${n} class${n === 1 ? "" : "es"} so far`;
    } else if (s.payType === "perclass") {
      const earned = n * (s.rate || 0);
      r.total = earned;
      r.owed = Math.max(0, earned - paid);
      r.due = r.owed > 0;
      r.label = r.owed > 0 ? `${money(r.owed)} owed` : "All paid";
      r.tone = r.owed > 0 ? "amber" : "green";
      r.line = `${money(s.rate || 0)} per class \xB7 ${n} class${n === 1 ? "" : "es"} = ${money(earned)}`;
    } else {
      r.label = `${n} class${n === 1 ? "" : "es"}`;
      r.line = `Flexible \xB7 ${n} class${n === 1 ? "" : "es"} this month${paid ? ` \xB7 ${money(paid)} received` : ""}`;
    }
    if (paid && s.payType !== "flexible" && !r.due) r.line += ` \xB7 ${money(paid)} paid early`;
    return r;
  }
  function ordinal2(n) {
    const s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function students(archived = false) {
    return state.data.students.filter((s) => !!s.archived === archived);
  }
  function student(id) {
    return state.data.students.find((s) => s.id === id);
  }
  function initial(name) {
    return esc((name.trim()[0] || "?").toUpperCase());
  }
  function avatar(s, size = 40) {
    return `<span class="avatar" style="--c:${s.color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${initial(s.name)}</span>`;
  }
  function tuitionIncome(fromIso, toIso) {
    return state.data.transactions.filter((t) => {
      var _a;
      return t.kind === "income" && ((_a = t.meta) == null ? void 0 : _a.studentId) && t.date >= fromIso && t.date <= toIso;
    }).reduce((a, t) => a + t.amount, 0);
  }
  function tuitionSummary() {
    const t = parseISO(todayISO());
    const monthStart = localISO(new Date(t.getFullYear(), t.getMonth(), 1));
    const monthEnd = localISO(new Date(t.getFullYear(), t.getMonth() + 1, 0));
    const received = tuitionIncome(monthStart, monthEnd);
    let due = 0, dueCount = 0;
    for (const s of students(false)) {
      const st = statusOf(s);
      let add = 0;
      if (s.payType === "monthly") {
        if (st.dueDate <= monthEnd) add = Math.max(0, s.amount - st.paid);
      } else if (s.payType === "classes") {
        if (st.due) add = st.owed;
      } else add = st.owed;
      due += add;
      if (add > 0) dueCount++;
    }
    return { received, due, dueCount, count: students(false).length };
  }
  function render3(root) {
    const list = students(false);
    const archived = students(true);
    if (!state.data.students.length) {
      root.innerHTML = `<header class="page-head"><h1>Tuition</h1></header>
      ${emptyState("cap", "No students yet", "Add a student to count classes, see when payment is due, and record payments as income.", '<button class="btn primary" data-act="add">Add your first student</button>')}`;
      root.onclick = (e) => {
        if (e.target.closest("[data-act=add]")) openStudentForm();
      };
      return;
    }
    const t = parseISO(todayISO());
    const { received, due } = tuitionSummary();
    const todayWd = t.getDay();
    const todays = list.filter((s) => (s.days || []).includes(todayWd));
    root.innerHTML = `
    <header class="page-head"><h1>Tuition</h1><button class="pill-btn" data-act="add">${icon("plus", 16)} Student</button></header>
    <section class="tu-sum">
      <div><span>Expected</span><strong class="amt">${money(received + due)}</strong></div>
      <div><span>Received</span><strong class="amt green">${money(received)}</strong></div>
      <div><span>Still due</span><strong class="amt amber">${money(due)}</strong></div>
      <p class="small">${MONTHS[t.getMonth()]} so far \xB7 due counts payments ready to collect this month</p>
    </section>
    ${todays.length ? `<h2 class="section-label">TODAY \xB7 ${esc(WD[todayWd].toUpperCase())} ${digits(t.getDate())} ${MONTHS[t.getMonth()].toUpperCase()}</h2>
      <div class="card list">${todays.map((s) => {
      const done = s.cycle.classes.includes(todayISO());
      return `<div class="row static"><span class="row-main">${avatar(s, 36)}<span class="row-text"><span class="row-title">${esc(s.name)}${s.time ? ` \xB7 ${esc(fmtTime(s.time))}` : ""}</span><span class="row-sub">${esc([s.className, s.subject].filter(Boolean).join(" \xB7 ") || "Class today")}</span></span></span>
          <button class="mark-btn ${done ? "done" : ""}" data-mark="${esc(s.id)}" aria-pressed="${done}">${icon("check", 16, 2.6)}${done ? "Done" : "Taught"}</button></div>`;
    }).join("")}</div>` : ""}
    <h2 class="section-label">STUDENTS</h2>
    ${list.length ? list.map(cardHTML).join("") : '<p class="muted small">All students are archived.</p>'}
    ${archived.length ? `<button class="link-btn center" data-act="arch">${showArchived2 ? "Hide" : "Show"} archived students (${archived.length})</button>
      ${showArchived2 ? `<div class="dim">${archived.map(cardHTML).join("")}</div>` : ""}` : ""}
    <div class="bottom-space"></div>`;
    root.onclick = (e) => {
      const m = e.target.closest("[data-mark]");
      if (m) {
        e.preventDefault();
        toggleClass(m.dataset.mark, todayISO());
        return;
      }
      const a = e.target.closest("[data-act]");
      if ((a == null ? void 0 : a.dataset.act) === "add") openStudentForm();
      else if ((a == null ? void 0 : a.dataset.act) === "arch") {
        showArchived2 = !showArchived2;
        render3(root);
      }
    };
  }
  function cardHTML(s) {
    const st = statusOf(s);
    let prog = "";
    if (s.payType === "classes") {
      const count = s.classCount || 12;
      prog = count <= 30 ? `<div class="dots" aria-label="${st.n} of ${count} classes">${Array.from({ length: count }, (_, i) => `<span class="${i < st.n ? "on" : ""}"></span>`).join("")}</div>` : `<div class="bar"><span style="width:${st.progress * 100}%;background:${s.color}"></span></div>`;
    } else if (s.payType === "monthly") {
      prog = `<div class="bar"><span style="width:${(st.progress * 100).toFixed(0)}%;background:${s.color}"></span></div>`;
    }
    return `<a class="card stu" href="#/student/${esc(s.id)}">
    <div class="stu-top"><span class="row-main">${avatar(s)}<span class="row-text"><span class="row-title">${esc(s.name)}</span><span class="row-sub">${esc([s.className, s.subject].filter(Boolean).join(" \xB7 ") || daysText(s))}</span></span></span>
      <span class="pill tone-${st.tone}">${st.label}</span></div>
    ${prog}
    <span class="small muted">${st.line}</span></a>`;
  }
  function daysText(s) {
    const d = WEEK_ORDER.filter((w) => (s.days || []).includes(w)).map((w) => WD[w]);
    return d.length ? d.join(", ") : "No fixed days";
  }
  function fmtTime(t) {
    const [h, m] = t.split(":").map(Number);
    if (isNaN(h)) return t;
    return digits(`${(h + 11) % 12 + 1}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`);
  }
  function toggleClass(id, iso) {
    const s = student(id);
    if (!s) return;
    const closed = (s.history || []).some((h) => h.classes.includes(iso));
    if (closed) {
      toast("That class is in a month that\u2019s already paid");
      return;
    }
    const had = s.cycle.classes.includes(iso);
    commit((d) => {
      const x = d.students.find((v) => v.id === id);
      if (had) x.cycle.classes = x.cycle.classes.filter((c) => c !== iso);
      else {
        x.cycle.classes.push(iso);
        x.cycle.classes.sort();
        if (iso < x.cycle.start) x.cycle.start = iso;
      }
    }, { undo: "class" });
    vibrate(had ? 6 : 14);
    const st = statusOf(student(id));
    if (had) toast(`Removed class on ${shortDate(iso)}`, { undo: true });
    else if (s.payType === "classes" && st.n === (s.classCount || 12)) toast(`${s.name}: ${st.n} classes done. Payment is due!`, { undo: true });
    else toast(`Class marked for ${s.name} \xB7 ${st.n} this month`, { undo: true });
  }
  function renderStudent(root, id) {
    const s = student(id);
    if (!s) {
      root.innerHTML = `<header class="page-head"><a class="link-btn back" href="#/tuition">${icon("back", 18)} Tuition</a></header>${emptyState("cap", "Student not found", "They may have been deleted.")}`;
      return;
    }
    const st = statusOf(s);
    if (!calMonth || calMonth.id !== id) {
      const t = parseISO(todayISO());
      calMonth = { id, y: t.getFullYear(), m: t.getMonth() };
    }
    const count = s.classCount || 12;
    const payments = s.cycle.payments || [];
    const phone = waNumber(s.phone);
    let big;
    if (s.payType === "classes") big = `<div class="big-count"><strong>${digits(st.n)}</strong><span>of ${digits(count)} classes</span></div>${count <= 30 ? `<div class="dots big">${Array.from({ length: count }, (_, i) => `<span class="${i < st.n ? "on" : ""}"></span>`).join("")}</div>` : ""}`;
    else big = `<div class="big-count"><strong>${digits(st.n)}</strong><span>class${st.n === 1 ? "" : "es"} this month</span></div>`;
    let dueText;
    if (s.payType === "classes") dueText = st.due ? `<span class="amber">${money(st.owed)} is due now.</span>` : `Then ${money(s.amount)} is due.`;
    else if (s.payType === "monthly") dueText = `${money(s.amount)} ${st.due ? `<span class="${st.tone}">was due ${shortDate(st.dueDate)}</span>` : `due on ${longDate(st.dueDate)}`}.`;
    else if (s.payType === "perclass") dueText = `${money(st.total)} earned \xB7 ${st.owed ? `<span class="amber">${money(st.owed)} not paid yet</span>` : "all paid"}.`;
    else dueText = "Type the amount when they pay.";
    root.innerHTML = `
    <header class="page-head"><a class="link-btn back" href="#/tuition">${icon("back", 18)} Tuition</a><button class="link-btn" data-act="edit">Edit</button></header>
    <div class="stu-head">${avatar(s, 54)}<div class="stack-tight"><h1 class="title">${esc(s.name)}</h1><span class="muted small">${esc([s.className, s.subject, daysText(s), s.time ? fmtTime(s.time) : ""].filter(Boolean).join(" \xB7 "))}</span></div></div>
    <section class="card cyc">
      <div class="cyc-top"><span class="muted small">This month \xB7 since ${shortDate(s.cycle.start)}</span><span class="pill tone-${st.tone}">${st.label}</span></div>
      ${big}
      <span class="small muted">${dueText}${paidInCycle(s) ? ` ${money(paidInCycle(s))} received so far.` : ""} <span class="muted">${PAY_TYPES[s.payType].label}.</span></span>
    </section>
    <section class="card calcard">${calendarHTML(s)}</section>
    <div class="btn-row">
      <button class="btn soft" data-act="today">${icon("check", 16)} ${s.cycle.classes.includes(todayISO()) ? "Unmark today" : "Mark today"}</button>
      <button class="btn primary" data-act="pay">Payment received</button>
    </div>
    ${phone && (st.due || st.owed) ? `<a class="btn wa wide" href="https://wa.me/${phone}?text=${encodeURIComponent(reminderText(s, st))}" target="_blank" rel="noopener">${icon("chat", 17)} Remind on WhatsApp</a>` : ""}
    ${payments.length ? `<h2 class="section-label">PAID SO FAR THIS MONTH</h2><div class="card list">${payments.map((p) => {
      var _a;
      return `<div class="row static"><span class="row-text"><span class="row-title">${shortDate(p.date)}</span><span class="row-sub">${esc(((_a = account(p.accountId)) == null ? void 0 : _a.name) || "")}</span></span><span class="strong amt green">${money(p.amount)}</span></div>`;
    }).join("")}</div>` : ""}
    <h2 class="section-label">PAST MONTHS</h2>
    ${(s.history || []).length ? `<div class="card list">${s.history.slice().reverse().map((h, i) => `
      <details class="hist">
        <summary class="row"><span class="row-main"><span class="ibox" style="--c:#4ADE80;width:36px;height:36px">${icon("check", 18)}</span><span class="row-text"><span class="row-title">${shortDate(h.start)} \u2013 ${shortDate(h.end)} \xB7 ${digits(h.classes.length)} classes</span><span class="row-sub">${h.paid ? `Paid ${shortDate(h.paidOn)}${h.accountName ? " \xB7 " + esc(h.accountName) : ""}` : "Closed without payment"}${h.writtenOff ? ` \xB7 ${money(h.writtenOff)} written off` : ""}</span></span></span><span class="strong amt">${money(h.paid)}</span></summary>
        <div class="hist-dates">${h.classes.map((c) => `<span>${shortDate(c)}</span>`).join("") || '<span class="muted">No classes recorded</span>'}</div>
      </details>`).join("")}</div>` : '<p class="muted small">When a month is paid, its class dates and payment are saved here.</p>'}
    <div class="btn-row">
      <button class="btn ghost" data-act="archive">${icon("archive", 16)} ${s.archived ? "Unarchive" : "Archive"}</button>
      ${!(s.history || []).length && !payments.length ? `<button class="btn ghost red" data-act="delete">${icon("trash", 16)} Delete</button>` : ""}
    </div>
    <div class="bottom-space"></div>`;
    root.onclick = (e) => {
      const day = e.target.closest("[data-day]");
      if (day) {
        toggleClass(id, day.dataset.day);
        return;
      }
      const nav = e.target.closest("[data-cal]");
      if (nav) {
        const d = new Date(calMonth.y, calMonth.m + Number(nav.dataset.cal), 1);
        calMonth = { id, y: d.getFullYear(), m: d.getMonth() };
        root.querySelector(".calcard").innerHTML = calendarHTML(s);
        return;
      }
      const a = e.target.closest("[data-act]");
      if (!a) return;
      const act = a.dataset.act;
      if (act === "edit") openStudentForm(s);
      else if (act === "today") toggleClass(id, todayISO());
      else if (act === "pay") openPayment(s);
      else if (act === "archive") {
        commit((d) => {
          d.students.find((v) => v.id === id).archived = !s.archived;
        }, { undo: "archive" });
        toast(s.archived ? `${s.name} is back` : `${s.name} archived`, { undo: true });
      } else if (act === "delete") {
        commit((d) => {
          d.students = d.students.filter((v) => v.id !== id);
        }, { undo: "delete" });
        location.hash = "#/tuition";
        toast(`Deleted ${s.name}`, { undo: true });
      }
    };
  }
  function calendarHTML(s) {
    const { y, m } = calMonth;
    const first = new Date(y, m, 1);
    const daysIn = new Date(y, m + 1, 0).getDate();
    const offset = WEEK_ORDER.indexOf(first.getDay());
    const today = todayISO();
    const cur = new Set(s.cycle.classes);
    const past = new Set((s.history || []).flatMap((h) => h.classes));
    let cells = WEEK_ORDER.map((w) => `<span class="cal-h">${WD[w].slice(0, 2)}</span>`).join("") + "<span></span>".repeat(offset);
    for (let d = 1; d <= daysIn; d++) {
      const iso = localISO(new Date(y, m, d));
      const wd = new Date(y, m, d).getDay();
      const cls = cur.has(iso) ? "on" : past.has(iso) ? "past" : "";
      const sched = (s.days || []).includes(wd) && !cls ? "sched" : "";
      const fut = iso > today;
      cells += `<button type="button" class="cal-d ${cls} ${sched} ${iso === today ? "today" : ""}" data-day="${iso}" ${fut ? "disabled" : ""} aria-pressed="${cur.has(iso)}" aria-label="${longDate(iso)}${cur.has(iso) ? ", taught" : past.has(iso) ? ", paid month" : ""}">${digits(d)}</button>`;
    }
    return `<div class="cal-top"><button type="button" class="icon-btn sm" data-cal="-1" aria-label="Previous month">${icon("back", 16)}</button>
      <span class="strong">${MONTHS[m]} ${digits(y)}</span>
      <button type="button" class="icon-btn sm" data-cal="1" aria-label="Next month" ${y * 12 + m >= parseISO(today).getFullYear() * 12 + parseISO(today).getMonth() ? "disabled" : ""}>${icon("chevron", 16)}</button></div>
    <div class="cal-grid">${cells}</div>
    <div class="cal-legend small muted"><span><i class="lg on"></i>taught</span><span><i class="lg past"></i>paid month</span><span><i class="lg sched"></i>usual day</span><span>Tap a date to add or remove a class</span></div>`;
  }
  function waNumber(p) {
    if (!p) return "";
    let n = String(p).replace(/[^\d]/g, "");
    if (n.startsWith("01") && n.length === 11) n = "88" + n;
    else if (n.startsWith("1") && n.length === 10) n = "880" + n;
    return n.length >= 11 ? n : "";
  }
  function reminderText(s, st) {
    const amt = st.owed ? `\u09F3${num(st.owed)}` : "";
    return `Assalamu alaikum. This is a gentle reminder that ${s.name}'s tuition fee${amt ? ` of ${amt}` : ""} is due (${st.n} classes this month). Thank you!`;
  }
  function openPayment(s) {
    const st = statusOf(s);
    const remaining2 = s.payType === "flexible" ? 0 : s.payType === "perclass" ? st.owed : Math.max(0, (s.amount || 0) - st.paid);
    const accts = activeAccounts();
    if (!accts.length) {
      toast("Add an account first (Accounts tab)");
      return;
    }
    const defAcct = s.accountId && account(s.accountId) && !account(s.accountId).archived ? s.accountId : accts[0].id;
    const sheet = openSheet({
      title: `Payment from ${s.name}`,
      body: `
      <form class="stack" novalidate>
        <div class="amount-row"><input class="amount-input" name="amount" inputmode="decimal" placeholder="0" value="${remaining2 ? remaining2 / 100 : ""}" aria-label="Amount received" autofocus></div>
        <p class="small muted center">${s.payType === "flexible" ? `${st.n} classes this month \xB7 type what they paid` : `${digits(st.n)} classes \xB7 ${remaining2 ? `${money(remaining2)} expected` : "nothing owed right now"}`}</p>
        <div class="grid2">
          <label class="field"><span class="field-label">Received in</span><select class="input" name="account">${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === defAcct ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>
          ${field({ label: "Date", name: "date", type: "date", value: todayISO() })}
        </div>
        <div class="partial" hidden>
          <span class="small">That\u2019s less than expected. What about the rest?</span>
          <label class="radio"><input type="radio" name="rest" value="keep" checked> Keep this month open, the rest is still due</label>
          <label class="radio"><input type="radio" name="rest" value="writeoff"> Close the month and write off the rest</label>
        </div>
        <div class="effects">
          <span>${icon("check", 16)} <span data-e1></span></span>
          <span data-close-effects>${icon("check", 16)} Saves this month\u2019s ${digits(st.n)} class dates to history</span>
          <span data-close-effects2>${icon("check", 16)} Starts a fresh month for ${esc(s.name)}</span>
        </div>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Confirm payment</button>
      </form>`
    });
    const f = sheet.el.querySelector("form");
    const partialBox = sheet.el.querySelector(".partial");
    function willClose() {
      const amt = parseMoney(f.amount.value);
      if (s.payType === "flexible") return true;
      if (isNaN(amt)) return true;
      if (s.payType === "monthly" || s.payType === "classes" || s.payType === "perclass") {
        if (amt >= remaining2) return true;
        return f.rest.value === "writeoff";
      }
      return true;
    }
    function refresh() {
      const amt = parseMoney(f.amount.value);
      const isPartial = s.payType !== "flexible" && remaining2 > 0 && !isNaN(amt) && amt > 0 && amt < remaining2;
      partialBox.hidden = !isPartial;
      const acc = account(f.account.value);
      sheet.el.querySelector("[data-e1]").innerHTML = `Adds ${!isNaN(amt) && amt > 0 ? money(amt) : "it"} as Tuition income in ${esc((acc == null ? void 0 : acc.name) || "")}`;
      const close = willClose();
      sheet.el.querySelector("[data-close-effects]").hidden = !close;
      sheet.el.querySelector("[data-close-effects2]").hidden = !close;
    }
    f.amount.oninput = refresh;
    f.account.onchange = refresh;
    partialBox.addEventListener("change", refresh);
    refresh();
    f.onsubmit = (e) => {
      e.preventDefault();
      const err = sheet.el.querySelector(".form-error");
      const amt = parseMoney(f.amount.value);
      if (isNaN(amt) || amt <= 0) {
        err.textContent = "Enter the amount you received.";
        err.hidden = false;
        f.amount.focus();
        vibrate(30);
        return;
      }
      if (!f.date.value) {
        err.textContent = "Pick a date.";
        err.hidden = false;
        return;
      }
      const close = willClose();
      const date = f.date.value, accountId = f.account.value;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const txnId = uid("txn");
      commit((d) => {
        var _a;
        const x = d.students.find((v) => v.id === s.id);
        d.transactions.push({ id: txnId, kind: "income", amount: amt, accountId, categoryId: "tuition", note: `${x.name} \xB7 tuition`, date, tags: [], createdAt: now, updatedAt: now, meta: { studentId: x.id } });
        x.cycle.payments = [...x.cycle.payments || [], { id: uid("pay"), amount: amt, date, accountId, txnId }];
        if (close) {
          const paid = x.cycle.payments.reduce((a, p) => a + p.amount, 0);
          const expected = x.payType === "flexible" ? paid : x.payType === "perclass" ? x.cycle.classes.length * (x.rate || 0) : x.amount;
          x.history = [...x.history || [], {
            id: uid("mon"),
            start: x.cycle.start,
            end: date,
            classes: x.cycle.classes.slice(),
            paid,
            expected,
            writtenOff: Math.max(0, expected - paid),
            paidOn: date,
            accountName: ((_a = account(accountId)) == null ? void 0 : _a.name) || "",
            payments: x.cycle.payments,
            rule: { payType: x.payType, amount: x.amount, classCount: x.classCount, rate: x.rate, payDay: x.payDay }
          }];
          const later = x.cycle.classes.filter((c) => c > date);
          x.history[x.history.length - 1].classes = x.cycle.classes.filter((c) => c <= date);
          const next = { start: date, classes: later, payments: [] };
          if (x.payType === "monthly") next.dueDate = nextMonthly(monthlyDueDate(x), x.payDay);
          x.cycle = next;
        }
      }, { undo: "payment" });
      vibrate(20);
      sheet.close();
      toast(close ? `\u09F3${num(amt)} received \xB7 new month started for ${s.name}` : `\u09F3${num(amt)} received \xB7 rest still due`, { undo: true });
    };
  }
  function openStudentForm(existing = null) {
    var _a, _b;
    const accts = activeAccounts();
    const d0 = existing || { payType: "classes", classCount: 12, days: [], accountId: ((_a = accts.find((a) => a.type === "mfs")) == null ? void 0 : _a.id) || ((_b = accts[0]) == null ? void 0 : _b.id) || "" };
    const draft = { payType: d0.payType, days: [...d0.days || []] };
    const sheet = openSheet({
      title: existing ? `Edit ${existing.name}` : "Add student",
      body: `
      <form class="stack" novalidate>
        ${field({ label: "Name", name: "name", value: d0.name || "", placeholder: "e.g. Arif", attrs: 'autofocus maxlength="40"' })}
        <div class="grid2">
          ${field({ label: "Class (optional)", name: "className", value: d0.className || "", placeholder: "Class 8" })}
          ${field({ label: "Subject (optional)", name: "subject", value: d0.subject || "", placeholder: "Math & Science" })}
        </div>
        <div class="field"><span class="field-label">Teaching days</span>
          <div class="day-pick" role="group" aria-label="Teaching days">${WEEK_ORDER.map((w) => `<button type="button" class="dp ${draft.days.includes(w) ? "on" : ""}" data-wd="${w}" aria-pressed="${draft.days.includes(w)}">${WD[w].slice(0, 2)}</button>`).join("")}</div></div>
        ${field({ label: "Usual time (optional)", name: "time", type: "time", value: d0.time || "" })}
        <div class="field"><span class="field-label">How do they pay?</span>
          <div class="pay-types" role="radiogroup">${Object.entries(PAY_TYPES).map(([k, v]) => `
            <button type="button" role="radio" class="pt ${draft.payType === k ? "on" : ""}" data-pt="${k}" aria-checked="${draft.payType === k}"><span class="pt-dot"></span><span class="row-text"><span class="row-title">${v.label}</span><span class="row-sub">${v.hint}</span></span></button>`).join("")}</div></div>
        <div data-ptfields></div>
        <label class="field"><span class="field-label">Usually paid into</span><select class="input" name="accountId"><option value="">Ask each time</option>${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === d0.accountId ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>
        ${field({ label: "Guardian\u2019s phone (optional)", name: "phone", value: d0.phone || "", placeholder: "01XXXXXXXXX", inputmode: "tel", hint: "For WhatsApp payment reminders." })}
        ${existing ? '<p class="small muted">Changing how they pay applies to the current month. Past months keep what was recorded.</p>' : field({ label: "This month started on", name: "start", type: "date", value: todayISO(), hint: "After saving, tap dates on the calendar to add classes you\u2019ve already taught." })}
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">${existing ? "Save changes" : "Add student"}</button>
      </form>`
    });
    const el = sheet.el;
    const f = el.querySelector("form");
    function paintPt() {
      const box = el.querySelector("[data-ptfields]");
      const t = draft.payType;
      if (t === "classes") box.innerHTML = `<div class="grid2">${field({ label: "Number of classes", name: "classCount", value: d0.classCount || 12, inputmode: "numeric", attrs: 'maxlength="3"' })}${field({ label: "Amount", name: "amount", value: d0.amount ? d0.amount / 100 : "", placeholder: "5000", inputmode: "decimal" })}</div>`;
      else if (t === "monthly") box.innerHTML = `<div class="grid2">${field({ label: "Amount per month", name: "amount", value: d0.amount ? d0.amount / 100 : "", placeholder: "4500", inputmode: "decimal" })}${field({ label: "Pay day (1\u201331)", name: "payDay", value: d0.payDay || "", placeholder: "25", inputmode: "numeric", attrs: 'maxlength="2"' })}</div>`;
      else if (t === "perclass") box.innerHTML = field({ label: "Amount per class", name: "rate", value: d0.rate ? d0.rate / 100 : "", placeholder: "400", inputmode: "decimal" });
      else box.innerHTML = '<p class="small muted">No fixed amount. BrokeBoy counts classes, and you type what they paid each time. Paying closes the month.</p>';
    }
    paintPt();
    el.addEventListener("click", (e) => {
      const wd = e.target.closest("[data-wd]");
      if (wd) {
        const n = Number(wd.dataset.wd);
        draft.days = draft.days.includes(n) ? draft.days.filter((x) => x !== n) : [...draft.days, n];
        wd.classList.toggle("on");
        wd.setAttribute("aria-pressed", draft.days.includes(n));
        return;
      }
      const pt = e.target.closest("[data-pt]");
      if (pt) {
        draft.payType = pt.dataset.pt;
        el.querySelectorAll("[data-pt]").forEach((b) => {
          const on = b === pt;
          b.classList.toggle("on", on);
          b.setAttribute("aria-checked", on);
        });
        paintPt();
      }
    });
    f.onsubmit = (e) => {
      e.preventDefault();
      const err = el.querySelector(".form-error");
      const fail = (m, i) => {
        err.textContent = m;
        err.hidden = false;
        i == null ? void 0 : i.focus();
        vibrate(30);
      };
      const name = f.name.value.trim();
      if (!name) return fail("Please enter the student\u2019s name.", f.name);
      const rec = { name, className: f.className.value.trim(), subject: f.subject.value.trim(), days: draft.days.sort(), time: f.time.value, payType: draft.payType, accountId: f.accountId.value, phone: f.phone.value.trim() };
      if (rec.phone && !waNumber(rec.phone)) return fail("Phone should look like 01XXXXXXXXX.", f.phone);
      if (draft.payType === "classes") {
        const c = parseInt(f.classCount.value, 10);
        if (!(c >= 1 && c <= 200)) return fail("Number of classes should be between 1 and 200.", f.classCount);
        const a = parseMoney(f.amount.value);
        if (isNaN(a) || a <= 0) return fail("Enter the amount for those classes.", f.amount);
        Object.assign(rec, { classCount: c, amount: a });
      } else if (draft.payType === "monthly") {
        const a = parseMoney(f.amount.value);
        if (isNaN(a) || a <= 0) return fail("Enter the monthly amount.", f.amount);
        const pd = parseInt(f.payDay.value, 10);
        if (!(pd >= 1 && pd <= 31)) return fail("Pay day should be between 1 and 31.", f.payDay);
        Object.assign(rec, { amount: a, payDay: pd });
      } else if (draft.payType === "perclass") {
        const r = parseMoney(f.rate.value);
        if (isNaN(r) || r <= 0) return fail("Enter the amount per class.", f.rate);
        rec.rate = r;
      }
      if (existing) {
        commit((d) => {
          const x = d.students.find((v) => v.id === existing.id);
          const dueChanged = rec.payType !== x.payType || rec.payDay !== x.payDay;
          Object.assign(x, rec);
          if (dueChanged) delete x.cycle.dueDate;
        }, { undo: "edit student" });
        toast("Student updated", { undo: true });
      } else {
        const start = f.start.value || todayISO();
        const id = uid("stu");
        commit((d) => d.students.push({ id, ...rec, color: COLORS[d.students.length % COLORS.length], archived: false, createdAt: (/* @__PURE__ */ new Date()).toISOString(), cycle: { start, classes: [], payments: [] }, history: [] }));
        toast(`${name} added`);
        sheet.close();
        location.hash = `#/student/${id}`;
        return;
      }
      vibrate();
      sheet.close();
    };
  }

  // js/sections/lend.js
  init_store();
  init_icons();
  init_ui();
  var COLORS2 = ["#60A5FA", "#FB923C", "#5EEAD4", "#A78BFA", "#F472B6", "#FACC15", "#86EFAC", "#38BDF8"];
  var view2 = "open";
  function repaid(l) {
    return (l.events || []).filter((e) => e.type === "repay").reduce((a, e) => a + e.amount, 0);
  }
  function remaining(l) {
    return l.settled ? 0 : Math.max(0, l.amount - repaid(l));
  }
  function isOverdue(l) {
    return !l.settled && l.dueDate && l.dueDate < todayISO() && remaining(l) > 0;
  }
  function daysBetween(a, b) {
    return Math.round((parseISO(b) - parseISO(a)) / 864e5);
  }
  function colorFor(name) {
    let h = 0;
    for (const c of name.toLowerCase()) h = h * 31 + c.charCodeAt(0) >>> 0;
    return COLORS2[h % COLORS2.length];
  }
  function avatar2(name, size = 40) {
    return `<span class="avatar" style="--c:${colorFor(name)};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${esc((name.trim()[0] || "?").toUpperCase())}</span>`;
  }
  function loans() {
    return state.data.loans;
  }
  function people() {
    const map = /* @__PURE__ */ new Map();
    for (const l of loans()) {
      const k = l.person.trim().toLowerCase();
      if (!map.has(k)) map.set(k, { name: l.person.trim(), owesMe: 0, iOwe: 0, count: 0, phone: "" });
      const p = map.get(k);
      p.count++;
      if (l.phone) p.phone = l.phone;
      if (l.direction === "lent") p.owesMe += remaining(l);
      else p.iOwe += remaining(l);
    }
    return [...map.values()].sort((a, b) => b.owesMe + b.iOwe - (a.owesMe + a.iOwe) || a.name.localeCompare(b.name));
  }
  function loanTotals() {
    let owesMe = 0, iOwe = 0;
    for (const l of loans()) {
      if (l.direction === "lent") owesMe += remaining(l);
      else iOwe += remaining(l);
    }
    return { owesMe, iOwe };
  }
  function waNumber2(p) {
    if (!p) return "";
    let n = String(p).replace(/[^\d]/g, "");
    if (n.startsWith("01") && n.length === 11) n = "88" + n;
    else if (n.startsWith("1") && n.length === 10) n = "880" + n;
    return n.length >= 11 ? n : "";
  }
  function waLink(l) {
    const text = `Hi ${l.person.split(" ")[0]}! Just a friendly reminder about the \u09F3${num(remaining(l))} from ${shortDate(l.date)}${l.note && !l.note.startsWith("Split:") ? ` (${l.note})` : l.note ? ` (${l.note.replace(/^Split:\s*/, "")})` : ""}. No rush, whenever you can. Thanks!`;
    const n = waNumber2(l.phone);
    return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
  }
  function render4(root) {
    const all = loans();
    if (!all.length) {
      root.innerHTML = `<header class="page-head"><h1>Lend &amp; borrow</h1></header>
      ${emptyState("swap", "No loans yet", "Track money you lend to friends or borrow from family. Bills you split in the + form show up here too.", '<div class="btn-row"><button class="btn primary" data-new="lent">I lent money</button><button class="btn soft" data-new="borrowed">I borrowed</button></div>')}`;
      root.onclick = (e) => {
        const b = e.target.closest("[data-new]");
        if (b) openLoanForm({ direction: b.dataset.new });
      };
      return;
    }
    const { owesMe, iOwe } = loanTotals();
    const overdue = all.filter(isOverdue);
    const open = all.filter((l) => !l.settled && remaining(l) > 0);
    const settled = all.filter((l) => l.settled || remaining(l) === 0);
    if (view2 === "overdue" && !overdue.length) view2 = "open";
    let body = "";
    if (view2 === "people") {
      const ps = people();
      body = `<div class="card list">${ps.map((p) => {
        const net = p.owesMe - p.iOwe;
        return `<button class="row" data-person="${esc(p.name)}"><span class="row-main">${avatar2(p.name)}<span class="row-text"><span class="row-title">${esc(p.name)}</span><span class="row-sub">${p.count} loan${p.count > 1 ? "s" : ""}${p.owesMe && p.iOwe ? ` \xB7 owes you ${money(p.owesMe)}, you owe ${money(p.iOwe)}` : ""}</span></span></span>
        <span class="strong amt ${net > 0 ? "green" : net < 0 ? "red" : "muted"}">${net === 0 ? "Even" : (net > 0 ? "Owes you " : "You owe ") + money(Math.abs(net))}</span></button>`;
      }).join("")}</div>`;
    } else {
      const list = view2 === "settled" ? settled : view2 === "overdue" ? overdue : open;
      const sortFn = (a, b) => isOverdue(b) - isOverdue(a) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || b.date.localeCompare(a.date);
      const lent = list.filter((l) => l.direction === "lent").sort(sortFn);
      const borrowed = list.filter((l) => l.direction === "borrowed").sort(sortFn);
      if (!list.length) body = `<p class="muted center small">${view2 === "settled" ? "Nothing settled yet." : "All clear. Nobody owes anybody."}</p>`;
      if (lent.length) body += `<h2 class="section-label green">THEY OWE ME</h2>${lent.map(loanCard).join("")}`;
      if (borrowed.length) body += `<h2 class="section-label red">I OWE THEM</h2>${borrowed.map(loanCard).join("")}`;
    }
    root.innerHTML = `
    <header class="page-head"><h1>Lend &amp; borrow</h1><button class="pill-btn" data-act="new">${icon("plus", 16)} New</button></header>
    <div class="grid2">
      <div class="owe-card in"><span>\u2193 They owe me</span><strong class="amt">${money(owesMe)}</strong></div>
      <div class="owe-card out"><span>\u2191 I owe them</span><strong class="amt">${money(iOwe)}</strong></div>
    </div>
    <div class="chips filter-row" role="group" aria-label="Show">
      ${[["open", `Open${open.length ? " \xB7 " + open.length : ""}`], ...overdue.length ? [["overdue", `Overdue \xB7 ${overdue.length}`]] : [], ["settled", "Settled"], ["people", "People"]].map(([k, l]) => `<button type="button" class="chip ${view2 === k ? "chip-on" : ""} ${k === "overdue" ? "warn" : ""}" data-view="${k}" aria-pressed="${view2 === k}">${l}</button>`).join("")}
    </div>
    ${body}
    <div class="bottom-space"></div>`;
    root.onclick = (e) => {
      const v = e.target.closest("[data-view]");
      if (v) {
        view2 = v.dataset.view;
        render4(root);
        return;
      }
      if (e.target.closest("[data-act=new]")) {
        openLoanForm({});
        return;
      }
      const rp = e.target.closest("[data-repay]");
      if (rp) {
        openRepay(rp.dataset.repay);
        return;
      }
      const st = e.target.closest("[data-settle]");
      if (st) {
        openSettle(st.dataset.settle);
        return;
      }
      if (e.target.closest("a.wa-btn")) return;
      const p = e.target.closest("[data-person]");
      if (p) {
        openPerson(p.dataset.person);
        return;
      }
      const c = e.target.closest("[data-loan]");
      if (c) openLoan(c.dataset.loan);
    };
    root.onkeydown = (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-loan]")) {
        e.preventDefault();
        openLoan(e.target.dataset.loan);
      }
    };
  }
  function loanCard(l) {
    var _a;
    const rem = remaining(l), paid = repaid(l);
    const od = isOverdue(l);
    const lent = l.direction === "lent";
    let meta = `${lent ? "Lent" : "Borrowed"} ${shortDate(l.date)}`;
    if (l.settled) meta = paid >= l.amount ? `Paid back${l.settledOn ? " " + shortDate(l.settledOn) : ""}` : `Settled${l.settledOn ? " " + shortDate(l.settledOn) : ""} \xB7 ${money(l.amount - paid)} let go`;
    else if (od) meta = `\u26A0 Overdue by ${daysBetween(l.dueDate, todayISO())} day${daysBetween(l.dueDate, todayISO()) > 1 ? "s" : ""}`;
    else if (l.dueDate) {
      const d = daysBetween(todayISO(), l.dueDate);
      meta += ` \xB7 due ${d === 0 ? "today" : d === 1 ? "tomorrow" : shortDate(l.dueDate)}`;
    }
    if (((_a = l.meta) == null ? void 0 : _a.splitOf) && !l.settled) meta += " \xB7 split bill";
    const amountHTML = paid && !l.settled ? `${money(rem)}<span class="muted small"> / ${num(l.amount)}</span>` : money(l.settled ? l.amount : rem);
    const showWa = lent && !l.settled && rem > 0;
    return `<div class="card loan ${od ? "overdue" : ""} ${l.settled ? "done" : ""}" data-loan="${esc(l.id)}" role="button" tabindex="0" aria-label="${esc(l.person)}, ${lent ? "owes you" : "you owe"} ${num(rem)} taka">
    <div class="loan-top"><span class="row-main">${avatar2(l.person)}<span class="row-text"><span class="row-title">${esc(l.person)}</span><span class="row-sub ${od ? "amber" : ""}">${meta}</span></span></span>
      <span class="strong amt loan-amt">${amountHTML}</span></div>
    ${l.note && !l.settled ? `<span class="small muted note-line">${esc(l.note)}</span>` : ""}
    ${paid && !l.settled ? `<div class="bar"><span style="width:${Math.min(100, paid / l.amount * 100).toFixed(1)}%;background:${lent ? "var(--green)" : "var(--red)"}"></span></div>` : ""}
    ${!l.settled ? `<div class="btn-row sm">
      <button type="button" class="sbtn" data-repay="${esc(l.id)}">${lent ? "Got it back" : "I paid back"}</button>
      ${showWa ? `<a class="sbtn wa-btn" href="${waLink(l)}" target="_blank" rel="noopener">${icon("chat", 15)} Remind</a>` : ""}
      <button type="button" class="sbtn" data-settle="${esc(l.id)}">Settle</button></div>` : ""}
  </div>`;
  }
  function openLoanForm({ direction = "lent", existing = null, person = "" }) {
    var _a;
    const accts = activeAccounts();
    const d0 = existing || { direction, person, date: todayISO(), accountId: state.data.settings.lastAccountId && account(state.data.settings.lastAccountId) ? state.data.settings.lastAccountId : ((_a = accts[0]) == null ? void 0 : _a.id) || "" };
    let dir = d0.direction;
    const knownPeople = people().map((p) => p.name);
    const sheet = openSheet({
      title: existing ? "Edit loan" : "New loan",
      body: `
      <form class="stack" novalidate>
        ${existing ? "" : `<div class="seg" role="radiogroup"><button type="button" data-dir="lent" role="radio">I lent money</button><button type="button" data-dir="borrowed" role="radio">I borrowed</button></div>`}
        <div class="field"><span class="field-label" data-plabel>${dir === "lent" ? "Who did you lend to?" : "Who did you borrow from?"}</span>
          <input class="input" name="person" value="${esc(d0.person || "")}" placeholder="Name" list="people-list" autocomplete="off" maxlength="40" ${existing ? "" : "autofocus"}>
          <datalist id="people-list">${knownPeople.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
        </div>
        ${knownPeople.length && !existing ? `<div class="chips">${knownPeople.slice(0, 6).map((n) => `<button type="button" class="chip" data-pick="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}
        <div class="amount-row"><input class="amount-input" name="amount" inputmode="decimal" placeholder="0" value="${existing ? existing.amount / 100 : ""}" aria-label="Amount"></div>
        ${existing && repaid(existing) ? '<p class="small muted center">Some has already been repaid, so the amount can\u2019t go below that.</p>' : ""}
        <div class="grid2">
          ${existing ? "" : `<label class="field"><span class="field-label" data-alabel>${dir === "lent" ? "Paid from" : "Received in"}</span><select class="input" name="account">
            <option value="">Just track it (no account)</option>${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === d0.accountId ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>`}
          ${existing ? "" : field({ label: "Date", name: "date", type: "date", value: d0.date })}
        </div>
        <div class="grid2">
          ${field({ label: "Due date (optional)", name: "dueDate", type: "date", value: d0.dueDate || "" })}
          ${field({ label: "Phone (optional)", name: "phone", value: d0.phone || "", placeholder: "01XXXXXXXXX", inputmode: "tel" })}
        </div>
        ${field({ label: "Note (optional)", name: "note", value: d0.note || "", placeholder: "e.g. For his bike repair" })}
        <span class="field-hint">${existing ? "" : "Pick an account and BrokeBoy updates its balance. Loans aren\u2019t counted as spending or income."}</span>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">${existing ? "Save changes" : "Save loan"}</button>
        ${existing ? `<button type="button" class="btn ghost red wide" data-act="delete">${icon("trash", 16)} Delete loan</button>` : ""}
      </form>`
    });
    const el = sheet.el, f = el.querySelector("form");
    const paintDir = () => {
      el.querySelectorAll("[data-dir]").forEach((b) => {
        const on = b.dataset.dir === dir;
        b.classList.toggle("on", on);
        b.setAttribute("aria-checked", on);
      });
      const pl = el.querySelector("[data-plabel]");
      if (pl) pl.textContent = dir === "lent" ? "Who did you lend to?" : "Who did you borrow from?";
      const al = el.querySelector("[data-alabel]");
      if (al) al.textContent = dir === "lent" ? "Paid from" : "Received in";
    };
    paintDir();
    const fillPhone = () => {
      const p = people().find((x) => x.name.toLowerCase() === f.person.value.trim().toLowerCase());
      if ((p == null ? void 0 : p.phone) && !f.phone.value) f.phone.value = p.phone;
    };
    f.person.addEventListener("change", fillPhone);
    el.addEventListener("click", (e) => {
      var _a2;
      const b = e.target.closest("[data-dir]");
      if (b) {
        dir = b.dataset.dir;
        paintDir();
        return;
      }
      const pk = e.target.closest("[data-pick]");
      if (pk) {
        f.person.value = pk.dataset.pick;
        fillPhone();
        f.amount.focus();
        return;
      }
      if (e.target.closest("[data-act=delete]")) {
        const ids = new Set([(_a2 = existing.meta) == null ? void 0 : _a2.txnId, ...(existing.events || []).map((x) => x.txnId)].filter(Boolean));
        commit((d) => {
          d.loans = d.loans.filter((x) => x.id !== existing.id);
          d.transactions = d.transactions.filter((t) => {
            var _a3;
            return !ids.has(t.id) && ((_a3 = t.meta) == null ? void 0 : _a3.loanId) !== existing.id;
          });
        }, { undo: "delete loan" });
        sheet.close();
        toast(`Deleted loan with ${existing.person}`, { undo: true });
      }
    });
    f.onsubmit = (e) => {
      e.preventDefault();
      const err = el.querySelector(".form-error");
      const fail = (m, i) => {
        err.textContent = m;
        err.hidden = false;
        i == null ? void 0 : i.focus();
        vibrate(30);
      };
      const person2 = f.person.value.trim();
      if (!person2) return fail("Enter a name.", f.person);
      const amount = parseMoney(f.amount.value);
      if (isNaN(amount) || amount <= 0) return fail("Enter an amount, like 2000.", f.amount);
      if (existing && amount < repaid(existing)) return fail(`Already ${num(repaid(existing))} repaid, so the amount can\u2019t be less than that.`, f.amount);
      const phone = f.phone.value.trim();
      if (phone && !waNumber2(phone)) return fail("Phone should look like 01XXXXXXXXX.", f.phone);
      const dueDate = f.dueDate.value || null;
      const note = f.note.value.trim();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      if (existing) {
        commit((d) => {
          const l = d.loans.find((x) => x.id === existing.id);
          Object.assign(l, { person: person2, amount, dueDate, phone, note });
          const t = d.transactions.find((x) => {
            var _a2;
            return x.id === ((_a2 = l.meta) == null ? void 0 : _a2.txnId);
          });
          if (t) {
            t.amount = amount;
            t.note = loanNote(l);
            t.updatedAt = now;
          }
          if (repaid(l) >= l.amount && !l.settled) {
            l.settled = true;
            l.settledOn = todayISO();
          }
        }, { undo: "edit loan" });
        sheet.close();
        toast("Loan updated", { undo: true });
        return;
      }
      const date = f.date.value || todayISO();
      if (dueDate && dueDate < date) return fail("Due date can\u2019t be before the loan date.", f.dueDate);
      const accountId = f.account.value || null;
      const loanId = uid("loan");
      commit((d) => {
        const l = { id: loanId, direction: dir, person: person2, phone, amount, date, dueDate, note, accountId, events: [], settled: false, createdAt: now, meta: {} };
        if (accountId) {
          const txnId = uid("txn");
          l.meta.txnId = txnId;
          d.transactions.push({ id: txnId, kind: dir === "lent" ? "lend_out" : "borrow_in", amount, accountId, categoryId: null, note: loanNote(l), date, tags: [], createdAt: now, updatedAt: now, meta: { loanId } });
          d.settings.lastAccountId = accountId;
        }
        d.loans.push(l);
      }, { undo: "new loan" });
      vibrate();
      sheet.close();
      toast(dir === "lent" ? `${person2} owes you \u09F3${num(amount)}` : `You owe ${person2} \u09F3${num(amount)}`, { undo: true });
    };
  }
  function loanNote(l) {
    return `${l.direction === "lent" ? "Lent to" : "Borrowed from"} ${l.person}${l.note ? " \xB7 " + l.note : ""}`;
  }
  function openRepay(id) {
    var _a;
    const l = loans().find((x) => x.id === id);
    if (!l) return;
    const lent = l.direction === "lent";
    const rem = remaining(l);
    const accts = activeAccounts();
    const def = l.accountId && account(l.accountId) && !account(l.accountId).archived ? l.accountId : ((_a = accts[0]) == null ? void 0 : _a.id) || "";
    const sheet = openSheet({
      title: lent ? `${l.person} paid you back` : `You paid ${l.person} back`,
      body: `
      <form class="stack" novalidate>
        <div class="amount-row"><input class="amount-input" name="amount" inputmode="decimal" value="${rem / 100}" aria-label="Amount" autofocus></div>
        <p class="small muted center">${money(rem)} ${lent ? "still owed to you" : "still to pay"}${repaid(l) ? ` \xB7 ${money(repaid(l))} repaid so far` : ""}</p>
        <div class="grid2">
          <label class="field"><span class="field-label">${lent ? "Received in" : "Paid from"}</span><select class="input" name="account"><option value="">Just track it (no account)</option>${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === def ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>
          ${field({ label: "Date", name: "date", type: "date", value: todayISO() })}
        </div>
        <p class="small muted" data-after></p>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Save repayment</button>
      </form>`
    });
    const f = sheet.el.querySelector("form");
    const after = () => {
      const a = parseMoney(f.amount.value);
      sheet.el.querySelector("[data-after]").innerHTML = isNaN(a) || a <= 0 ? "" : a >= rem ? `${icon("check", 14)} This settles the loan.` : `${money(rem - a)} will still be ${lent ? "owed to you" : "left to pay"}.`;
    };
    f.amount.oninput = after;
    after();
    f.onsubmit = (e) => {
      e.preventDefault();
      const err = sheet.el.querySelector(".form-error");
      const a = parseMoney(f.amount.value);
      if (isNaN(a) || a <= 0) {
        err.textContent = "Enter an amount.";
        err.hidden = false;
        vibrate(30);
        return;
      }
      if (a > rem) {
        err.textContent = `That\u2019s more than the \u09F3${num(rem)} left.`;
        err.hidden = false;
        vibrate(30);
        return;
      }
      const date = f.date.value || todayISO();
      const accountId = f.account.value || null;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      commit((d) => {
        const x = d.loans.find((v) => v.id === id);
        const ev = { id: uid("ev"), type: "repay", amount: a, date, accountId, txnId: null };
        if (accountId) {
          ev.txnId = uid("txn");
          d.transactions.push({ id: ev.txnId, kind: lent ? "lend_back" : "borrow_back", amount: a, accountId, categoryId: null, note: lent ? `${x.person} paid back` : `Paid back ${x.person}`, date, tags: [], createdAt: now, updatedAt: now, meta: { loanId: id } });
        }
        x.events = [...x.events || [], ev];
        if (repaid(x) >= x.amount) {
          x.settled = true;
          x.settledOn = date;
        }
      }, { undo: "repayment" });
      vibrate(20);
      sheet.close();
      toast(a >= rem ? `All settled with ${l.person}` : `Saved \u09F3${num(a)} \xB7 \u09F3${num(rem - a)} left`, { undo: true });
    };
  }
  function openSettle(id) {
    const l = loans().find((x) => x.id === id);
    if (!l) return;
    const rem = remaining(l);
    const lent = l.direction === "lent";
    const sheet = openSheet({
      title: `Settle with ${l.person}?`,
      body: `<p class="muted">${money(rem)} is still ${lent ? "owed to you" : "unpaid"}. Choose what happened:</p>
      <button class="btn primary wide" data-s="paid">${lent ? "They paid it all back" : "I paid it all back"}</button>
      <button class="btn soft wide" data-s="forgive">${lent ? "Let it go (forgive the rest)" : "They said no need to pay"}</button>`
    });
    sheet.el.onclick = (e) => {
      const b = e.target.closest("[data-s]");
      if (!b) return;
      sheet.close();
      if (b.dataset.s === "paid") {
        setTimeout(() => openRepay(id), 200);
        return;
      }
      commit((d) => {
        const x = d.loans.find((v) => v.id === id);
        x.settled = true;
        x.settledOn = todayISO();
        x.events = [...x.events || [], { id: uid("ev"), type: "writeoff", amount: rem, date: todayISO() }];
      }, { undo: "settle" });
      toast(`Settled with ${l.person}`, { undo: true });
    };
  }
  function openLoan(id) {
    const l = loans().find((x) => x.id === id);
    if (!l) return;
    const lent = l.direction === "lent";
    const events = [{ type: "start", amount: l.amount, date: l.date, accountId: l.accountId }, ...l.events || []];
    const sheet = openSheet({
      title: `${lent ? "Lent to" : "Borrowed from"} ${l.person}`,
      body: `
      <div class="detail-top">${avatar2(l.person, 48)}<div class="stack-tight"><span class="muted small">${l.settled ? "Settled" : lent ? "Owes you" : "You owe"}</span><span class="big-amount amt">${money(l.settled ? l.amount : remaining(l))}</span></div></div>
      ${l.note ? `<p class="muted small">${esc(l.note)}</p>` : ""}
      <h3 class="section-label">TIMELINE</h3>
      <div class="card list">${events.map((ev) => `<div class="row static"><span class="row-text"><span class="row-title">${ev.type === "start" ? lent ? "Lent" : "Borrowed" : ev.type === "repay" ? lent ? "Paid back to you" : "You paid back" : "Rest let go"}</span>
        <span class="row-sub">${longDate(ev.date)}${ev.accountId && account(ev.accountId) ? " \xB7 " + esc(account(ev.accountId).name) : ""}</span></span><span class="strong amt">${money(ev.amount)}</span></div>`).join("")}
        ${l.dueDate ? `<div class="row static"><span class="row-text"><span class="row-title">Due date</span><span class="row-sub">${longDate(l.dueDate)}</span></span>${isOverdue(l) ? '<span class="pill tone-amber">Overdue</span>' : ""}</div>` : ""}</div>
      <div class="btn-row"><button class="btn soft" data-act="edit">${icon("edit", 16)} Edit</button>${l.settled ? '<button class="btn soft" data-act="reopen">Reopen</button>' : ""}</div>`
    });
    sheet.el.onclick = (e) => {
      const a = e.target.closest("[data-act]");
      if (!a) return;
      if (a.dataset.act === "edit") {
        sheet.close();
        setTimeout(() => openLoanForm({ existing: l }), 200);
      } else if (a.dataset.act === "reopen") {
        commit((d) => {
          const x = d.loans.find((v) => v.id === id);
          x.settled = false;
          x.settledOn = null;
          x.events = (x.events || []).filter((ev) => ev.type !== "writeoff");
        }, { undo: "reopen" });
        sheet.close();
        toast("Loan reopened", { undo: true });
      }
    };
  }
  function openPerson(name) {
    const list = loans().filter((l) => l.person.trim().toLowerCase() === name.toLowerCase()).sort((a, b) => b.date.localeCompare(a.date));
    const p = people().find((x) => x.name.toLowerCase() === name.toLowerCase());
    const net = p.owesMe - p.iOwe;
    const sheet = openSheet({
      title: name,
      body: `
      <div class="detail-top">${avatar2(name, 48)}<div class="stack-tight"><span class="muted small">${net > 0 ? "Owes you" : net < 0 ? "You owe" : "All even"}</span><span class="big-amount amt ${net > 0 ? "green" : net < 0 ? "red" : ""}">${money(Math.abs(net))}</span></div></div>
      <div class="btn-row"><button class="btn soft" data-new="lent">Lend more</button><button class="btn soft" data-new="borrowed">Borrow</button></div>
      <h3 class="section-label">ALL LOANS</h3>
      <div class="card list">${list.map((l) => `<button class="row" data-open="${esc(l.id)}"><span class="row-text"><span class="row-title">${l.direction === "lent" ? "You lent" : "You borrowed"} ${money(l.amount)}</span>
        <span class="row-sub">${shortDate(l.date)}${l.note ? " \xB7 " + esc(l.note) : ""}</span></span><span class="small ${l.settled ? "muted" : l.direction === "lent" ? "green" : "red"}">${l.settled ? "Settled" : money(remaining(l)) + " left"}</span></button>`).join("")}</div>`
    });
    sheet.el.onclick = (e) => {
      const n = e.target.closest("[data-new]");
      if (n) {
        sheet.close();
        setTimeout(() => openLoanForm({ direction: n.dataset.new, person: name }), 200);
        return;
      }
      const o = e.target.closest("[data-open]");
      if (o) {
        sheet.close();
        setTimeout(() => openLoan(o.dataset.open), 200);
      }
    };
  }

  // js/sections/summary.js
  init_store();
  init_icons();
  init_ui();
  init_drive();
  init_store();
  var OTHER = "#9AA0AA";
  function greeting() {
    const h = (/* @__PURE__ */ new Date()).getHours();
    const name = state.data.settings.name ? `, ${state.data.settings.name.split(" ")[0]}` : "";
    return (h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening") + name;
  }
  function quip(t, p, budget) {
    if (!state.data.settings.jokes) return "";
    const left = daysLeft(p);
    const pct = budget ? t.expense / budget * 100 : null;
    if (!t.expense && !t.income) return "Fresh month. Clean slate. Don\u2019t blow it.";
    if (pct !== null && pct >= 100) return "Over budget. The wallet has filed a complaint.";
    if (pct !== null && pct >= 85) return `${left} days to go and the budget is sweating.`;
    if (pct !== null && pct < 50 && left < 12) return "Under budget this month. Who are you?";
    if (t.left < 0) return "Spending more than earning. Bold strategy.";
    if (left <= 3) return `New month in ${left} day${left === 1 ? "" : "s"}. Hang in there.`;
    return `${left} days left in this budget month.`;
  }
  function donut(cats, total) {
    if (!total) return "";
    const top = cats.slice(0, 3);
    const rest = total - top.reduce((a, c) => a + c.amount, 0);
    const parts = [...top.map((c) => {
      var _a, _b;
      return { name: ((_a = c.cat) == null ? void 0 : _a.name) || "Other", color: ((_b = c.cat) == null ? void 0 : _b.color) || OTHER, amount: c.amount };
    }), ...rest > 0 ? [{ name: "Everything else", color: OTHER, amount: rest }] : []];
    let off = 25;
    const circ = parts.map((p) => {
      const len = p.amount / total * 100;
      const seg = `<circle cx="21" cy="21" r="15.9155" fill="none" stroke="${p.color}" stroke-width="5" stroke-dasharray="${Math.max(0, len - 0.6).toFixed(2)} ${(100 - len + 0.6).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"></circle>`;
      off = (off - len + 100) % 100;
      return seg;
    }).join("");
    const k = total >= 1e5 * 100 ? (total / 100 / 1e5).toFixed(1) + "L" : total >= 1e3 * 100 ? (total / 100 / 1e3).toFixed(1) + "k" : String(Math.round(total / 100));
    return `<section class="card donut-card">
    <div class="donut"><svg viewBox="0 0 42 42" role="img" aria-label="Spending by category"><circle cx="21" cy="21" r="15.9155" fill="none" stroke="#22262D" stroke-width="5"></circle>${circ}</svg>
      <div class="donut-mid"><span>spent</span><strong class="amt">${k}</strong></div></div>
    <div class="legend">${parts.map((p) => `<div><span class="lg-name"><i style="background:${p.color}"></i>${esc(p.name)}</span><span class="amt">${money(p.amount)}</span></div>`).join("")}</div>
  </section>`;
  }
  function reminders() {
    const s = state.data.settings;
    const out = [];
    const today = todayISO();
    const plus = (n) => {
      const d = parseISO(today);
      d.setDate(d.getDate() + n);
      return localISO(d);
    };
    if (s.remindTuition !== false) for (const st of state.data.students.filter((x) => !x.archived)) {
      const r = statusOf(st);
      if (r.due && (r.owed > 0 || st.payType === "flexible")) out.push({ icon: "cap", color: "#4ADE80", text: `${st.name}\u2019s tuition is due${r.owed ? ": " + money(r.owed) : ""}`, href: `#/student/${st.id}` });
    }
    if (s.remindLoans !== false) for (const l of state.data.loans) {
      if (l.settled || !l.dueDate || remaining(l) <= 0) continue;
      if (l.dueDate < today) out.push({ icon: "swap", color: "#FBBF24", text: l.direction === "lent" ? `${l.person} is late paying back ${money(remaining(l))}` : `You\u2019re late paying ${l.person} back ${money(remaining(l))}`, href: "#/lend" });
      else if (l.dueDate <= plus(2)) out.push({ icon: "swap", color: "#FBBF24", text: l.direction === "lent" ? `${l.person} should pay you back ${money(remaining(l))} soon` : `Pay ${l.person} back ${money(remaining(l))} by ${l.dueDate === today ? "today" : "soon"}`, href: "#/lend" });
    }
    if (s.remindRecurring !== false) for (const r of state.data.recurring.filter((x) => x.active && x.nextDate === plus(1))) out.push({ icon: "repeat", color: "#A78BFA", text: `Tomorrow: ${r.note} ${money(r.amount)} will be added`, href: "#/recurring" });
    for (const a of state.data.accounts.filter((x) => !x.archived && isCredit(x) && x.dueDay)) {
      const b = balanceOf(a.id);
      if (b >= 0) continue;
      for (let i = 0; i <= 3; i++) if (parseISO(plus(i)).getDate() === a.dueDay) {
        out.push({ icon: "card", color: "#FF7A7A", text: `${a.name} card bill ${money(-b)} is due ${i === 0 ? "today" : i === 1 ? "tomorrow" : `in ${i} days`}`, href: "#/accounts" });
        break;
      }
    }
    return out;
  }
  function syncChip() {
    if (!isConnected()) return "";
    const st = sync.status;
    if (st === "syncing") return '<span class="sync-chip">Syncing\u2026</span>';
    if (st === "error") return `<button class="sync-chip err" data-act="sync" title="${esc(sync.message)}">Sync problem</button>`;
    if (st === "signin") return '<button class="sync-chip warn" data-act="sync">Tap to sync</button>';
    return '<span class="sync-chip ok">\u25CF Synced</span>';
  }
  function render5(root) {
    const s = state.data.settings;
    const p = periodFor();
    const t = totalsFor(p);
    const budget = s.monthlyBudget || 0;
    const hasAnything = state.data.accounts.length || state.data.transactions.length;
    const hideBtn = `<button class="icon-btn" data-act="hide" aria-label="${s.hideAmounts ? "Show amounts" : "Hide amounts"}" aria-pressed="${!!s.hideAmounts}">${icon(s.hideAmounts ? "eyeoff" : "eye", 18)}</button>`;
    const head = `<header class="page-head"><div class="stack-tight"><span class="muted small">${esc(greeting())}</span><span class="brand">Broke<span>Boy</span></span></div>
    <div class="head-btns">${hideBtn}<a class="icon-btn" href="#/settings" aria-label="Settings">${icon("gear", 18)}</a></div></header>`;
    if (!hasAnything) {
      root.innerHTML = head + emptyState("wallet", "Welcome to BrokeBoy", "Start by adding where your money lives: cash, bKash, a bank. Then tap + to add what you spend.", '<a class="btn primary" href="#/accounts">Add your accounts</a>');
      bind2(root);
      return;
    }
    const tu = tuitionSummary();
    const lt = loanTotals();
    const warns = budgetWarnings(p);
    const recent = sortTxns(state.data.transactions).slice(0, 4);
    const q = quip(t, p, budget);
    root.innerHTML = `${head}
    <section class="hero">
      <div class="hero-top"><span>Left this month</span>${syncChip() || `<span class="small">${esc(p.label)}</span>`}</div>
      <span class="hero-amt amt ${t.left < 0 ? "neg" : ""}">${money(t.left)}</span>
      <div class="hero-io"><span class="green">\u2191 In <span class="amt">${money(t.income)}</span></span><span class="red">\u2193 Out <span class="amt">${money(t.expense)}</span></span></div>
      ${q ? `<span class="hero-quip">${esc(q)}</span>` : ""}
    </section>
    ${(() => {
      const r = reminders();
      return r.length ? `<section class="card heads"><span class="section-label">HEADS UP</span>${r.slice(0, 3).map((x) => `<a class="head-row" href="${x.href}">${iconBox(x.icon, x.color, 30)}<span>${x.text}</span></a>`).join("")}${r.length > 3 ? `<span class="small muted">+${r.length - 3} more</span>` : ""}</section>` : "";
    })()}
    <div class="grid2">
      <a class="card stat" href="#/accounts"><span>All accounts</span><strong class="amt">${money(accountsTotal())}</strong></a>
      ${tu.count ? `<a class="card stat" href="#/tuition"><span>Tuition still due</span><strong class="amt ${tu.due ? "green" : ""}">${money(tu.due)}</strong></a>` : `<a class="card stat" href="#/lend"><span>${lt.owesMe >= lt.iOwe ? "Owed to you" : "You owe"}</span><strong class="amt ${lt.owesMe >= lt.iOwe ? "green" : "red"}">${money(Math.abs(lt.owesMe - lt.iOwe))}</strong></a>`}
    </div>
    ${budget ? `<a class="card budget-card" href="#/budgets">
      <div class="bc-top"><span class="strong">Monthly budget</span><span class="muted"><span class="amt">${money(t.expense)}</span> / <span class="amt">${money(budget)}</span></span></div>
      <div class="bar thick"><span style="width:${Math.min(100, t.expense / budget * 100).toFixed(1)}%;background:${t.expense >= budget ? "var(--red)" : t.expense >= budget * 0.8 ? "var(--amber)" : "var(--lime)"}"></span></div>
      ${warns.length ? `<span class="small ${warns[0].pct >= 100 ? "red" : "amber"}">\u26A0 ${esc(warns[0].cat.name)} is at ${Math.round(warns[0].pct)}% of its budget${warns.length > 1 ? ` \xB7 ${warns.length - 1} more` : ""}</span>` : `<span class="small muted">${Math.round(t.expense / budget * 100)}% used \xB7 ${daysLeft(p)} days left</span>`}
    </a>` : `<a class="card budget-card set" href="#/budgets"><span class="strong">Set a monthly budget</span><span class="small muted">Get warnings before you overspend \u203A</span></a>`}
    ${donut(t.cats, t.expense)}
    ${lt.owesMe || lt.iOwe ? tu.count ? `<a class="card mini-row" href="#/lend"><span>${icon("swap", 18)} ${lt.owesMe ? `People owe you <span class="amt green">${money(lt.owesMe)}</span>` : ""}${lt.owesMe && lt.iOwe ? " \xB7 " : ""}${lt.iOwe ? `you owe <span class="amt red">${money(lt.iOwe)}</span>` : ""}</span><span class="muted">\u203A</span></a>` : "" : ""}
    <div class="page-head"><h2 class="section-label">RECENT</h2><a class="link-btn" href="#/history">See all \u203A</a></div>
    ${recent.length ? `<div class="card list">${recent.map(rowHTML3).join("")}</div>` : '<p class="muted small">Nothing yet. Tap + to add your first expense.</p>'}
    <div class="bottom-space"></div>`;
    bind2(root);
  }
  function rowHTML3(t) {
    const c = category(t.categoryId), a = account(t.accountId);
    const isIn = ["income", "lend_back", "borrow_in"].includes(t.kind);
    const amt = t.kind === "transfer" ? money(t.amount) : money(isIn ? t.amount : -t.amount, { sign: isIn, cls: isIn ? "green" : t.kind === "expense" ? "red" : "" });
    const ib = iconBox(t.kind === "transfer" ? "swap" : (c == null ? void 0 : c.icon) || "users", (c == null ? void 0 : c.color) || (t.kind === "transfer" ? OTHER : "#5EEAD4"));
    return `<a class="row" href="#/history"><span class="row-main">${ib}<span class="row-text"><span class="row-title">${esc(t.note || (c == null ? void 0 : c.name) || (t.kind === "transfer" ? "Transfer" : "Entry"))}</span><span class="row-sub">${esc((a == null ? void 0 : a.name) || "")} \xB7 ${shortDate(t.date)}</span></span></span><span class="strong amt">${amt}</span></a>`;
  }
  function bind2(root) {
    root.onclick = (e) => {
      if (e.target.closest("[data-act=hide]")) commit((d) => {
        d.settings.hideAmounts = !d.settings.hideAmounts;
      });
      if (e.target.closest("[data-act=sync]")) syncNow({ interactive: true }).catch((er) => Promise.resolve().then(() => (init_ui(), ui_exports)).then((u) => u.toast(er.message)));
    };
  }

  // js/sections/insights.js
  init_store();
  init_icons();
  init_ui();
  var TILES = [
    ["Calendar", "calendar", "cal", "#60A5FA"],
    ["Report", "report", "doc", "#C6F432"],
    ["Budgets", "budgets", "pie", "#FBBF24"],
    ["Goals", "goals", "target", "#F472B6"],
    ["Recurring", "recurring", "repeat", "#A78BFA"],
    ["Search", "history", "search", "#5EEAD4"]
  ];
  function back(label = "Insights", href = "#/insights") {
    return `<header class="page-head"><a class="link-btn back" href="${href}">${icon("back", 18)} ${label}</a></header>`;
  }
  function render6(root) {
    const p = periodFor();
    const days = dailySpending(p).filter((d) => d.date <= todayISO());
    const max = Math.max(1, ...days.map((d) => d.amount));
    const total = days.reduce((a, d) => a + d.amount, 0);
    const biggest = days.reduce((m, d) => d.amount > ((m == null ? void 0 : m.amount) || 0) ? d : m, null);
    const series = netWorthSeries(6);
    const nw = series[series.length - 1].value;
    const first = series[0].value;
    const st = streaks().filter((x) => x.current >= 2)[0];
    root.innerHTML = `
    <header class="page-head"><h1>Insights</h1><span class="small muted">${esc(p.label)}</span></header>
    <div class="tiles">${TILES.map(([l, r, i, c]) => `<a class="card tile" href="#/${r}">${iconBox(i, c, 36)}<span>${l}</span></a>`).join("")}</div>
    <section class="card pad">
      <div class="bc-top"><span class="strong">Daily spending</span><span class="small muted">avg <span class="amt">${money(Math.round(total / Math.max(1, days.length) / 100) * 100)}</span>/day</span></div>
      ${total ? `<div class="bars" role="img" aria-label="Daily spending this month">${days.map((d) => `<span title="${d.date}: ${num(d.amount)}" style="height:${Math.max(3, d.amount / max * 100).toFixed(1)}%;background:${d === biggest ? "var(--red)" : d.date === todayISO() ? "var(--lime)" : "#3A3F4A"}"></span>`).join("")}</div>
        <span class="small muted">Biggest day: ${longDate(biggest.date)}, <span class="amt">${money(biggest.amount)}</span></span>` : '<p class="small muted">No spending yet this month.</p>'}
    </section>
    <section class="card pad">
      <div class="bc-top"><span class="strong">Net worth</span>${series.length > 1 && nw !== first ? `<span class="small ${nw >= first ? "green" : "red"}">${nw >= first ? "\u2191" : "\u2193"} <span class="amt">${money(Math.abs(nw - first))}</span> since ${MONTHS[parseISO(series[0].date).getMonth()]}</span>` : ""}</div>
      <span class="big-amount amt ${nw < 0 ? "red" : ""}" style="font-size:26px">${money(nw)}</span>
      ${sparkline(series.map((s) => s.value))}
      <span class="small muted">Accounts \u2212 card dues + money owed to you \u2212 money you owe${series.length < 2 ? ". The chart fills in as months go by." : ""}</span>
    </section>
    ${st ? `<section class="card mini-row static">${iconBox("flame", "#FB923C")}<div class="stack-tight"><span class="strong">${st.current}-day no-${esc(st.cat.name)} streak</span><span class="small muted">Your best this year is ${st.best} day${st.best === 1 ? "" : "s"}</span></div></section>` : ""}
    <div class="bottom-space"></div>`;
  }
  function sparkline(vals) {
    if (vals.length < 2) return "";
    const min = Math.min(...vals), max = Math.max(...vals);
    const span = max - min || 1;
    const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 280).toFixed(1)},${(56 - (v - min) / span * 50).toFixed(1)}`).join(" ");
    return `<svg class="spark" viewBox="0 0 280 60" preserveAspectRatio="none" role="img" aria-label="Net worth over the last 6 months"><polyline points="${pts}" fill="none" stroke="var(--lime)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></polyline></svg>`;
  }
  var cal = null;
  function renderCalendar(root) {
    const t = parseISO(todayISO());
    if (!cal) cal = { y: t.getFullYear(), m: t.getMonth(), sel: todayISO() };
    const { y, m } = cal;
    const map = spentByDay(y, m);
    const vals = Object.values(map);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const first = new Date(y, m, 1);
    const offset = [6, 0, 1, 2, 3, 4, 5].indexOf(first.getDay());
    const daysIn = new Date(y, m + 1, 0).getDate();
    const heat = (v) => !v ? "" : v >= avg * 2 ? "h3" : v >= avg * 1.25 ? "h2" : v >= avg * 0.6 ? "h1" : "h0";
    const fmtK = (v) => v >= 1e5 ? (v / 1e5).toFixed(v >= 1e6 ? 0 : 1) + "k" : String(Math.round(v / 100));
    let cells = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => `<span class="cal-h">${d}</span>`).join("") + "<span></span>".repeat(offset);
    for (let d = 1; d <= daysIn; d++) {
      const iso = localISO(new Date(y, m, d));
      const v = map[iso] || 0;
      cells += `<button type="button" class="hc ${heat(v)} ${iso === cal.sel ? "sel" : ""} ${iso > todayISO() ? "fut" : ""}" data-d="${iso}" aria-pressed="${iso === cal.sel}" aria-label="${longDate(iso)}: ${v ? num(v) + " taka" : "no spending"}"><span>${digits(d)}</span>${v ? `<small>${digits(fmtK(v))}</small>` : ""}</button>`;
    }
    const dayTx = sortTxns(state.data.transactions.filter((x) => x.date === cal.sel && x.kind !== "transfer"));
    const daySpent = dayTx.filter((x) => x.kind === "expense").reduce((a, x) => a + x.amount, 0);
    const monthTotal = vals.reduce((a, b) => a + b, 0);
    const isNow = y === t.getFullYear() && m === t.getMonth();
    root.innerHTML = `${back()}
    <div class="page-head"><h1 class="title">${MONTHS[m]} ${digits(y)}</h1>
      <div class="head-btns"><button class="icon-btn" data-nav="-1" aria-label="Previous month">${icon("back", 16)}</button><button class="icon-btn" data-nav="1" aria-label="Next month" ${isNow ? "disabled" : ""}>${icon("chevron", 16)}</button></div></div>
    <span class="small muted">Spent <span class="amt">${money(monthTotal)}</span> this month${vals.length ? ` \xB7 average day <span class="amt">${money(Math.round(avg / 100) * 100)}</span>` : ""}</span>
    <div class="heat-grid">${cells}</div>
    <div class="cal-legend small muted"><span><i class="lg h1"></i>normal</span><span><i class="lg h2"></i>above average</span><span><i class="lg h3"></i>2\xD7 average</span></div>
    <div class="bc-top"><span class="strong">${longDate(cal.sel)}</span>${daySpent ? `<span class="red strong amt">${money(daySpent)}</span>` : ""}</div>
    ${dayTx.length ? `<div class="card list">${dayTx.map((x) => {
      const c = category(x.categoryId), a = account(x.accountId);
      const isIn = ["income", "lend_back", "borrow_in"].includes(x.kind);
      return `<button class="row" data-edit="${esc(x.id)}"><span class="row-main">${iconBox((c == null ? void 0 : c.icon) || "users", (c == null ? void 0 : c.color) || "#5EEAD4")}<span class="row-text"><span class="row-title">${esc(x.note || (c == null ? void 0 : c.name) || "Entry")}</span><span class="row-sub">${esc((c == null ? void 0 : c.name) || "")}${c ? " \xB7 " : ""}${esc((a == null ? void 0 : a.name) || "")}</span></span></span><span class="strong amt">${money(isIn ? x.amount : -x.amount, { sign: isIn, cls: isIn ? "green" : x.kind === "expense" ? "red" : "" })}</span></button>`;
    }).join("")}</div>` : '<p class="small muted">Nothing on this day.</p>'}
    <div class="bottom-space"></div>`;
    root.onclick = (e) => {
      const d = e.target.closest("[data-d]");
      if (d) {
        cal.sel = d.dataset.d;
        renderCalendar(root);
        return;
      }
      const n = e.target.closest("[data-nav]");
      if (n && !n.disabled) {
        const nd = new Date(cal.y, cal.m + Number(n.dataset.nav), 1);
        cal = { y: nd.getFullYear(), m: nd.getMonth(), sel: localISO(nd) };
        renderCalendar(root);
        return;
      }
      const ed = e.target.closest("[data-edit]");
      if (ed) openAdd({ editId: ed.dataset.edit });
    };
  }
  var repOffset = 0;
  function renderReport(root) {
    const p = periodFor(todayISO(), repOffset);
    const prev = periodFor(todayISO(), repOffset - 1);
    const t = totalsFor(p), pt = totalsFor(prev);
    const isCurrent = repOffset === 0;
    const change = pt.expense ? Math.round((t.expense - pt.expense) / pt.expense * 100) : null;
    const lines = whatChanged(p, t, pt);
    const catIds = Array.from(/* @__PURE__ */ new Set([...t.cats.slice(0, 5).map((c) => c.id), ...pt.cats.slice(0, 3).map((c) => c.id)])).slice(0, 6);
    const amt = (list, id) => {
      var _a;
      return ((_a = list.cats.find((c) => c.id === id)) == null ? void 0 : _a.amount) || 0;
    };
    const max = Math.max(1, ...catIds.flatMap((id) => [amt(t, id), amt(pt, id)]));
    root.innerHTML = `${back()}
    <div class="page-head"><h1 class="title">${isCurrent ? "This month" : esc(p.label)}</h1>
      <div class="head-btns"><button class="icon-btn" data-nav="-1" aria-label="Previous month">${icon("back", 16)}</button><button class="icon-btn" data-nav="1" aria-label="Next month" ${isCurrent ? "disabled" : ""}>${icon("chevron", 16)}</button></div></div>
    <span class="small muted">${esc(p.label)}${isCurrent ? " \xB7 so far" : ""}</span>
    <div class="grid2">
      <div class="card stat"><span>Spent</span><strong class="amt">${money(t.expense)}</strong>${change !== null ? `<span class="small ${change > 0 ? "red" : "green"}">${change > 0 ? "\u2191" : "\u2193"} ${Math.abs(change)}% vs ${esc(prev.label)}</span>` : ""}</div>
      <div class="card stat"><span>${t.left >= 0 ? "Saved" : "Overspent"}</span><strong class="amt ${t.left >= 0 ? "green" : "red"}">${money(Math.abs(t.left))}</strong>${t.income ? `<span class="small muted">${Math.round(Math.abs(t.left) / t.income * 100)}% of income</span>` : ""}</div>
    </div>
    <h2 class="section-label">WHAT CHANGED</h2>
    <section class="card pad changes">${lines.length ? lines.map((l) => `<p class="${l.tone || ""}">${l.html}</p>`).join("") : '<p class="muted">Add a few weeks of spending to see what changed.</p>'}</section>
    ${catIds.length ? `<div class="bc-top"><h2 class="section-label">${esc(prev.label).toUpperCase()} VS ${esc(p.label).toUpperCase()}</h2></div>
    <section class="card pad cmp">${catIds.map((id) => {
      var _a;
      const a = amt(pt, id), b = amt(t, id);
      const ch = a ? Math.round((b - a) / a * 100) : null;
      return `<div class="cmp-row"><div class="bc-top"><span>${esc(((_a = category(id)) == null ? void 0 : _a.name) || "Other")}</span><span class="small strong ${ch === null ? "muted" : ch > 0 ? "red" : ch < 0 ? "green" : "muted"}">${ch === null ? "new" : ch === 0 ? "same" : (ch > 0 ? "\u2191 " : "\u2193 ") + Math.abs(ch) + "%"}</span></div>
        <div class="cmp-bar prev" style="width:${(a / max * 100).toFixed(1)}%"></div><div class="cmp-bar" style="width:${(b / max * 100).toFixed(1)}%"></div></div>`;
    }).join("")}<div class="cal-legend small muted"><span><i class="lg" style="background:#3A3F4A"></i>${esc(prev.label)}</span><span><i class="lg" style="background:var(--lime)"></i>${esc(p.label)}</span></div></section>` : ""}
    <button class="btn primary wide" data-act="share">${icon("doc", 18)} Share summary image</button>
    <div class="bottom-space"></div>`;
    root.onclick = async (e) => {
      const n = e.target.closest("[data-nav]");
      if (n && !n.disabled) {
        repOffset += Number(n.dataset.nav);
        renderReport(root);
        return;
      }
      if (e.target.closest("[data-act=share]")) shareImage(p, t, lines);
    };
  }
  function whatChanged(p, t, pt) {
    var _a, _b, _c, _d;
    const out = [];
    const prevMap = Object.fromEntries(pt.cats.map((c) => [c.id, c.amount]));
    const changes = t.cats.map((c) => ({ ...c, prev: prevMap[c.id] || 0 })).filter((c) => c.prev > 0).map((c) => ({ ...c, pct: Math.round((c.amount - c.prev) / c.prev * 100) }));
    const up = changes.filter((c) => c.pct >= 10).sort((a, b) => b.amount - b.prev - (a.amount - a.prev))[0];
    const down = changes.filter((c) => c.pct <= -10).sort((a, b) => a.amount - a.prev - (b.amount - b.prev))[0];
    if (up) out.push({ html: `${esc((_a = up.cat) == null ? void 0 : _a.name)} is up ${up.pct}%: <span class="amt">${money(up.amount - up.prev)}</span> more than last month.` });
    const big = state.data.transactions.filter((x) => x.kind === "expense" && x.date >= p.start && x.date <= p.end).sort((a, b) => b.amount - a.amount)[0];
    if (big && t.expense && big.amount >= t.expense * 0.15) out.push({ html: `Biggest spend: ${esc(big.note || ((_b = category(big.categoryId)) == null ? void 0 : _b.name) || "an expense")}, <span class="amt">${money(big.amount)}</span> on ${longDate(big.date)}.` });
    const tuition = state.data.transactions.filter((x) => {
      var _a2;
      return x.kind === "income" && ((_a2 = x.meta) == null ? void 0 : _a2.studentId) && x.date >= p.start && x.date <= p.end;
    }).reduce((a, x) => a + x.amount, 0);
    if (tuition) out.push({ html: `Tuition brought in <span class="amt">${money(tuition)}</span>.` });
    if (t.cats[0] && !up) out.push({ html: `Most went on ${esc(((_c = t.cats[0].cat) == null ? void 0 : _c.name) || "Other")}: <span class="amt">${money(t.cats[0].amount)}</span> (${Math.round(t.cats[0].amount / t.expense * 100)}%).` });
    if (down) out.push({ html: `${esc((_d = down.cat) == null ? void 0 : _d.name)} is down ${Math.abs(down.pct)}%. Nice.`, tone: "green" });
    if (t.income && t.left > 0 && t.left / t.income >= 0.2) out.push({ html: `You kept ${Math.round(t.left / t.income * 100)}% of what came in. Keep it up.`, tone: "green" });
    return out.slice(0, 5);
  }
  async function shareImage(p, t, lines) {
    var _a, _b, _c;
    const W = 1080, H = 1350;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    try {
      await ((_a = document.fonts) == null ? void 0 : _a.ready);
    } catch (e) {
    }
    const F = (w, s) => `${w} ${s}px 'Space Grotesk', 'Hind Siliguri', Inter, sans-serif`;
    const I = (w, s) => `${w} ${s}px Inter, 'Hind Siliguri', sans-serif`;
    g.fillStyle = "#0D0F12";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#C6F432";
    g.beginPath();
    g.roundRect(72, 72, 96, 96, 26);
    g.fill();
    g.fillStyle = "#0F1115";
    g.font = F(700, 44);
    g.textAlign = "center";
    g.fillText("BB", 120, 136);
    g.textAlign = "left";
    g.fillStyle = "#F2F3F5";
    g.font = F(700, 52);
    g.fillText("BrokeBoy", 196, 118);
    g.fillStyle = "#9AA0AA";
    g.font = I(500, 32);
    g.fillText(p.label, 196, 160);
    const tk = (v) => "\u09F3" + num(v);
    g.fillStyle = "#9AA0AA";
    g.font = I(500, 34);
    g.fillText("Spent", 72, 290);
    g.fillStyle = "#F2F3F5";
    g.font = F(700, 110);
    g.fillText(tk(t.expense), 72, 400);
    g.fillStyle = "#9AA0AA";
    g.font = I(500, 34);
    g.fillText(t.left >= 0 ? "Saved" : "Overspent", 72, 490);
    g.fillStyle = t.left >= 0 ? "#4ADE80" : "#FF7A7A";
    g.font = F(700, 72);
    g.fillText(tk(Math.abs(t.left)), 72, 570);
    let y = 680;
    g.fillStyle = "#9AA0AA";
    g.font = I(600, 28);
    g.fillText("WHERE IT WENT", 72, y);
    y += 40;
    const top = t.cats.slice(0, 5);
    const max = Math.max(1, ...top.map((x) => x.amount));
    for (const x of top) {
      g.fillStyle = "#F2F3F5";
      g.font = I(500, 34);
      g.fillText(((_b = x.cat) == null ? void 0 : _b.name) || "Other", 72, y + 34);
      g.textAlign = "right";
      g.fillText(tk(x.amount), W - 72, y + 34);
      g.textAlign = "left";
      g.fillStyle = "#262A33";
      g.beginPath();
      g.roundRect(72, y + 54, W - 144, 16, 8);
      g.fill();
      g.fillStyle = ((_c = x.cat) == null ? void 0 : _c.color) || "#9AA0AA";
      g.beginPath();
      g.roundRect(72, y + 54, Math.max(16, (W - 144) * x.amount / max), 16, 8);
      g.fill();
      y += 106;
    }
    g.fillStyle = "#6B7280";
    g.font = I(500, 26);
    g.fillText("Made with BrokeBoy", 72, H - 72);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const file = new File([blob], `BrokeBoy ${p.label.replace(/[^\w\s-]/g, "")}.png`, { type: "image/png" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "My BrokeBoy month" });
        return;
      }
    } catch (e) {
      if (e.name === "AbortError") return;
    }
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast("Image saved to your downloads");
    } catch (e) {
      toast("Sharing isn\u2019t available here");
    }
  }

  // js/sections/plans.js
  init_store();
  init_icons();
  init_ui();
  function back2() {
    return `<header class="page-head"><a class="link-btn back" href="#/insights">${icon("back", 18)} Insights</a></header>`;
  }
  function tone(pct) {
    return pct >= 100 ? "var(--red)" : pct >= 80 ? "var(--amber)" : "var(--green)";
  }
  function toneText(pct) {
    return pct >= 100 ? pct > 100 ? "Over budget" : "Budget used up" : pct >= 80 ? "Close to the limit" : "On track";
  }
  function ordinal3(n) {
    const s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function amountSheet({ title, label, value = "", hint = "", extra = "", onSave, onRemove = null, removeLabel = "Remove" }) {
    var _a;
    const sh = openSheet({
      title,
      body: `<form class="stack" novalidate>
      ${field({ label, name: "amount", value: value ? value / 100 : "", placeholder: "0", inputmode: "decimal", attrs: "autofocus", hint })}
      ${extra}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit">Save</button>
      ${onRemove ? `<button type="button" class="btn ghost red wide" data-rm>${removeLabel}</button>` : ""}</form>`
    });
    const f = sh.el.querySelector("form");
    f.onsubmit = (e) => {
      e.preventDefault();
      const a = parseMoney(f.amount.value);
      const err = sh.el.querySelector(".form-error");
      if (isNaN(a) || a <= 0) {
        err.textContent = "Enter an amount, like 5000.";
        err.hidden = false;
        vibrate(30);
        return;
      }
      if (onSave(a, f, err) !== false) sh.close();
    };
    (_a = sh.el.querySelector("[data-rm]")) == null ? void 0 : _a.addEventListener("click", () => {
      onRemove();
      sh.close();
    });
    return sh;
  }
  function renderBudgets(root) {
    const s = state.data.settings;
    const p = periodFor();
    const t = totalsFor(p);
    const cb = categoryBudgets(p);
    const events = state.data.events || [];
    const overall = s.monthlyBudget || 0;
    const pct = overall ? t.expense / overall * 100 : 0;
    root.innerHTML = `${back2()}
    <h1 class="title">Budgets</h1>
    <span class="small muted">Budget month: ${esc(p.label)} \xB7 ${daysLeft(p)} days left</span>
    <section class="card pad">
      <div class="bc-top"><span class="strong">Monthly budget</span><button class="link-btn" data-act="overall">${overall ? "Edit" : "Set"}</button></div>
      ${overall ? `<div class="bc-top"><span class="big-amount amt" style="font-size:24px">${money(t.expense)}</span><span class="muted">of <span class="amt">${money(overall)}</span></span></div>
        <div class="bar thick"><span style="width:${Math.min(100, pct).toFixed(1)}%;background:${tone(pct)}"></span></div>
        <span class="small" style="color:${tone(pct)}">${toneText(pct)} \xB7 ${overall > t.expense ? `<span class="amt">${money(overall - t.expense)}</span> left, about <span class="amt">${money(Math.floor((overall - t.expense) / Math.max(1, daysLeft(p) + 1)))}</span> a day` : `<span class="amt">${money(t.expense - overall)}</span> over`}</span>` : '<p class="small muted">Set one number for the whole month and BrokeBoy tracks how much is left each day.</p>'}
    </section>
    <label class="field"><span class="field-label">Budget month starts on</span>
      <select class="input" name="startDay">${Array.from({ length: 28 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === (s.budgetStartDay || 1) ? "selected" : ""}>${d === 1 ? "The 1st (calendar month)" : `The ${ordinal3(d)} (e.g. payday)`}</option>`).join("")}</select></label>
    ${events.length ? `<h2 class="section-label">EVENT BUDGETS</h2>${events.map((ev) => {
      const sp = eventSpent(ev), pc = ev.amount ? sp / ev.amount * 100 : 0;
      return `<button class="card event" data-ev="${esc(ev.id)}"><div class="bc-top"><span class="row-main">${iconBox("gift", "#E879F9", 36)}<span class="row-text"><span class="row-title">${esc(ev.name)}</span><span class="row-sub">Expenses tagged #${esc(ev.tag)}</span></span></span><span class="small"><span class="amt">${money(sp)}</span> / <span class="amt">${money(ev.amount)}</span></span></div>
        <div class="bar"><span style="width:${Math.min(100, pc).toFixed(1)}%;background:${tone(pc)}"></span></div></button>`;
    }).join("")}` : ""}
    <h2 class="section-label">BY CATEGORY</h2>
    ${cb.length ? `<div class="card list">${cb.map((b) => `<button class="row bud" data-cat="${esc(b.id)}">${iconBox(b.cat.icon, b.cat.color, 38)}
      <span class="bud-main"><span class="bc-top"><span class="row-title">${esc(b.cat.name)}</span><span><span class="amt strong">${money(b.spent)}</span> <span class="small muted">/ ${num(b.limit)}</span></span></span>
      <span class="bar"><span style="width:${Math.min(100, b.pct).toFixed(1)}%;background:${tone(b.pct)}"></span></span>
      <span class="small" style="color:${tone(b.pct)}">${toneText(b.pct)}${b.pct < 100 ? ` \xB7 <span class="amt">${money(b.limit - b.spent)}</span> left` : ""}</span></span></button>`).join("")}</div>` : '<p class="small muted">No category budgets yet. Add one for the things you overspend on, like Food or Shopping.</p>'}
    <div class="btn-row"><button class="btn ghost" data-act="addcat">${icon("plus", 16)} Category budget</button><button class="btn ghost" data-act="addev">${icon("gift", 16)} Event budget</button></div>
    <h2 class="section-label">WARN ME</h2>
    <div class="card list">
      <label class="row toggle-row"><span>When a category reaches 80%</span><input type="checkbox" class="toggle" name="warn80" ${s.warn80 !== false ? "checked" : ""}></label>
      <label class="row toggle-row"><span>When a category goes over 100%</span><input type="checkbox" class="toggle" name="warn100" ${s.warn100 !== false ? "checked" : ""}></label>
    </div>
    <div class="bottom-space"></div>`;
    root.querySelector("[name=startDay]").onchange = (e) => {
      commit((d) => {
        d.settings.budgetStartDay = Number(e.target.value);
      });
      toast("Budget month updated");
    };
    root.querySelector("[name=warn80]").onchange = (e) => commit((d) => {
      d.settings.warn80 = e.target.checked;
    });
    root.querySelector("[name=warn100]").onchange = (e) => commit((d) => {
      d.settings.warn100 = e.target.checked;
    });
    root.onclick = (e) => {
      const a = e.target.closest("[data-act]");
      if ((a == null ? void 0 : a.dataset.act) === "overall") amountSheet({
        title: "Monthly budget",
        label: "How much do you want to spend in a month?",
        value: overall,
        onSave: (v) => {
          commit((d) => {
            d.settings.monthlyBudget = v;
          });
          toast("Monthly budget saved");
        },
        onRemove: overall ? () => commit((d) => {
          d.settings.monthlyBudget = 0;
        }) : null,
        removeLabel: "Remove monthly budget"
      });
      else if ((a == null ? void 0 : a.dataset.act) === "addcat") pickCategory();
      else if ((a == null ? void 0 : a.dataset.act) === "addev") eventForm();
      const c = e.target.closest("[data-cat]");
      if (c) catBudget(c.dataset.cat);
      const ev = e.target.closest("[data-ev]");
      if (ev) eventForm(state.data.events.find((x) => x.id === ev.dataset.ev));
    };
  }
  function catBudget(id) {
    const c = category(id);
    const cur = state.data.budgets[id] || 0;
    amountSheet({
      title: `${c.name} budget`,
      label: "Monthly limit",
      value: cur,
      onSave: (v) => {
        commit((d) => {
          d.budgets = { ...d.budgets, [id]: v };
        });
        toast(`${c.name} budget set`);
      },
      onRemove: cur ? () => commit((d) => {
        const b = { ...d.budgets };
        delete b[id];
        d.budgets = b;
      }) : null,
      removeLabel: "Remove this budget"
    });
  }
  function pickCategory() {
    const avail = categoriesByUse("expense").filter((c) => !state.data.budgets[c.id]);
    const sh = openSheet({ title: "Budget a category", body: `<div class="cat-grid">${avail.map((c) => `<button type="button" class="cat" data-pick="${esc(c.id)}">${iconBox(c.icon, c.color, 44)}<span>${esc(c.name)}</span></button>`).join("")}</div>` });
    sh.el.onclick = (e) => {
      const b = e.target.closest("[data-pick]");
      if (b) {
        sh.close();
        setTimeout(() => catBudget(b.dataset.pick), 200);
      }
    };
  }
  function eventForm(ev = null) {
    var _a;
    const sh = openSheet({
      title: ev ? "Edit event budget" : "Event budget",
      body: `<form class="stack" novalidate>
      <p class="small muted">For Eid, a wedding, a trip\u2026 Tag expenses with the event\u2019s tag and they count here, whatever their category.</p>
      ${field({ label: "Name", name: "name", value: (ev == null ? void 0 : ev.name) || "", placeholder: "Eid shopping", attrs: 'autofocus maxlength="30"' })}
      <div class="grid2">${field({ label: "Tag", name: "tag", value: ev ? "#" + ev.tag : "", placeholder: "#eid" })}${field({ label: "Budget", name: "amount", value: ev ? ev.amount / 100 : "", placeholder: "15000", inputmode: "decimal" })}</div>
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit">Save</button>
      ${ev ? '<button type="button" class="btn ghost red wide" data-rm>Delete event budget</button>' : ""}</form>`
    });
    const f = sh.el.querySelector("form");
    f.name.addEventListener("input", () => {
      if (!ev && !f.tag.dataset.touched) f.tag.value = "#" + f.name.value.toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9\u0980-\u09ff]/g, "");
    });
    f.tag.addEventListener("input", () => {
      f.tag.dataset.touched = "1";
    });
    f.onsubmit = (e) => {
      e.preventDefault();
      const err = sh.el.querySelector(".form-error");
      const fail = (m, i) => {
        err.textContent = m;
        err.hidden = false;
        i == null ? void 0 : i.focus();
        vibrate(30);
      };
      const name = f.name.value.trim();
      if (!name) return fail("Give it a name.", f.name);
      const tag = f.tag.value.trim().replace(/^#+/, "").toLowerCase().split(/\s+/)[0];
      if (!tag) return fail("Add a tag, like #eid.", f.tag);
      const amount = parseMoney(f.amount.value);
      if (isNaN(amount) || amount <= 0) return fail("Enter the budget amount.", f.amount);
      commit((d) => {
        d.events = d.events || [];
        if (ev) Object.assign(d.events.find((x) => x.id === ev.id), { name, tag, amount });
        else d.events.push({ id: uid("evt"), name, tag, amount, createdAt: (/* @__PURE__ */ new Date()).toISOString() });
      });
      sh.close();
      toast(ev ? "Event budget updated" : `Tag expenses #${tag} to count them`);
    };
    (_a = sh.el.querySelector("[data-rm]")) == null ? void 0 : _a.addEventListener("click", () => {
      commit((d) => {
        d.events = d.events.filter((x) => x.id !== ev.id);
      }, { undo: "delete event" });
      sh.close();
      toast("Event budget deleted", { undo: true });
    });
  }
  var GOAL_ICONS = ["target", "card", "gift", "heart", "home", "bus", "book", "phone", "bag", "cap"];
  var GOAL_COLORS = ["#60A5FA", "#F472B6", "#4ADE80", "#FB923C", "#A78BFA", "#FACC15", "#5EEAD4"];
  function saved(g) {
    return (g.contributions || []).reduce((a, c) => a + c.amount, 0);
  }
  function monthsUntil(iso) {
    const t = parseISO(todayISO()), d = parseISO(iso);
    return Math.max(1, (d.getFullYear() - t.getFullYear()) * 12 + d.getMonth() - t.getMonth() + (d.getDate() >= t.getDate() ? 0 : 0));
  }
  function renderGoals(root) {
    const goals = state.data.goals;
    const total = goals.reduce((a, g) => a + saved(g), 0);
    root.innerHTML = `${back2()}
    <h1 class="title">Savings goals</h1>
    ${goals.length ? `<section class="card pad row-between"><span class="muted">Set aside for goals</span><span class="big-amount amt" style="font-size:22px">${money(total)}</span></section>
      <p class="small muted">Money stays in your accounts. Goals just show how much of it is set aside.</p>
      ${goals.map((g) => {
      const s = saved(g), pc = Math.min(100, s / g.target * 100);
      let meta = "No deadline";
      if (s >= g.target) meta = "Goal reached!";
      else if (g.deadline) {
        const m = monthsUntil(g.deadline);
        meta = `By ${shortDate(g.deadline)} \xB7 save <span class="amt">${money(Math.ceil((g.target - s) / m / 100) * 100)}</span>/month`;
      }
      return `<section class="card goal" data-goal="${esc(g.id)}">
          <div class="bc-top"><span class="row-main">${iconBox(g.icon, g.color, 36)}<span class="row-title">${esc(g.name)}</span></span><span class="small muted">${Math.floor(pc)}%</span></div>
          <div class="goal-amt"><span class="big-amount amt" style="font-size:22px">${money(s)}</span><span class="muted small">of <span class="amt">${money(g.target)}</span></span></div>
          <div class="bar thick"><span style="width:${pc.toFixed(1)}%;background:${g.color}"></span></div>
          <div class="bc-top"><span class="small ${s >= g.target ? "green" : "muted"}">${meta}</span><button class="sbtn grow-0" data-add="${esc(g.id)}">+ Add money</button></div>
        </section>`;
    }).join("")}` : emptyState("target", "No goals yet", "Saving for a laptop, Eid or an emergency fund? Set a goal and watch it fill up.")}
    <button class="btn ghost wide" data-act="new">${icon("plus", 16)} New goal</button>
    <div class="bottom-space"></div>`;
    root.onclick = (e) => {
      const add = e.target.closest("[data-add]");
      if (add) {
        addToGoal(add.dataset.add);
        return;
      }
      if (e.target.closest("[data-act=new]")) {
        goalForm();
        return;
      }
      const g = e.target.closest("[data-goal]");
      if (g) goalDetail(g.dataset.goal);
    };
  }
  function addToGoal(id, withdraw = false) {
    const g = state.data.goals.find((x) => x.id === id);
    amountSheet({
      title: withdraw ? `Take from ${g.name}` : `Add to ${g.name}`,
      label: withdraw ? "Amount to take out" : "Amount to set aside",
      hint: withdraw ? "" : `${num(Math.max(0, g.target - saved(g)))} to go.`,
      onSave: (v, f, err) => {
        if (withdraw && v > saved(g)) {
          err.textContent = `Only ${num(saved(g))} is set aside.`;
          err.hidden = false;
          return false;
        }
        commit((d) => {
          const x = d.goals.find((y) => y.id === id);
          x.contributions = [...x.contributions || [], { id: uid("gc"), amount: withdraw ? -v : v, date: todayISO() }];
        }, { undo: "goal" });
        const after = saved(state.data.goals.find((x) => x.id === id));
        toast(!withdraw && after >= g.target ? `${g.name} goal reached!` : withdraw ? `Took \u09F3${num(v)} from ${g.name}` : `Added \u09F3${num(v)} to ${g.name}`, { undo: true });
        vibrate(20);
      }
    });
  }
  function goalDetail(id) {
    const g = state.data.goals.find((x) => x.id === id);
    const sh = openSheet({
      title: g.name,
      body: `<div class="btn-row"><button class="btn primary" data-a="add">+ Add money</button><button class="btn soft" data-a="take">Take out</button></div>
      <h3 class="section-label">HISTORY</h3>
      ${(g.contributions || []).length ? `<div class="card list">${g.contributions.slice().reverse().map((c) => `<div class="row static"><span>${longDate(c.date)}</span><span class="amt strong ${c.amount < 0 ? "red" : "green"}">${money(c.amount, { sign: true })}</span></div>`).join("")}</div>` : '<p class="small muted">Nothing set aside yet.</p>'}
      <div class="btn-row"><button class="btn ghost" data-a="edit">${icon("edit", 16)} Edit</button><button class="btn ghost red" data-a="del">${icon("trash", 16)} Delete</button></div>`
    });
    sh.el.onclick = (e) => {
      const a = e.target.closest("[data-a]");
      if (!a) return;
      sh.close();
      setTimeout(() => {
        if (a.dataset.a === "add") addToGoal(id);
        else if (a.dataset.a === "take") addToGoal(id, true);
        else if (a.dataset.a === "edit") goalForm(g);
        else {
          commit((d) => {
            d.goals = d.goals.filter((x) => x.id !== id);
          }, { undo: "delete goal" });
          toast(`Deleted ${g.name}`, { undo: true });
        }
      }, 200);
    };
  }
  function goalForm(g = null) {
    let ic = (g == null ? void 0 : g.icon) || "target";
    const sh = openSheet({
      title: g ? "Edit goal" : "New goal",
      body: `<form class="stack" novalidate>
      ${field({ label: "What are you saving for?", name: "name", value: (g == null ? void 0 : g.name) || "", placeholder: "Laptop", attrs: 'autofocus maxlength="30"' })}
      <div class="grid2">${field({ label: "Target amount", name: "target", value: g ? g.target / 100 : "", placeholder: "60000", inputmode: "decimal" })}${field({ label: "By (optional)", name: "deadline", type: "date", value: (g == null ? void 0 : g.deadline) || "" })}</div>
      <div class="icon-pick">${GOAL_ICONS.map((i) => `<button type="button" class="ip ${i === ic ? "sel" : ""}" data-ic="${i}" aria-label="${i}">${icon(i, 20)}</button>`).join("")}</div>
      ${g ? "" : field({ label: "Already saved (optional)", name: "start", placeholder: "0", inputmode: "decimal" })}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit">${g ? "Save changes" : "Create goal"}</button></form>`
    });
    sh.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ic]");
      if (b) {
        ic = b.dataset.ic;
        sh.el.querySelectorAll(".ip").forEach((x) => x.classList.toggle("sel", x === b));
      }
    });
    const f = sh.el.querySelector("form");
    f.onsubmit = (e) => {
      e.preventDefault();
      const err = sh.el.querySelector(".form-error");
      const fail = (m, i) => {
        err.textContent = m;
        err.hidden = false;
        i == null ? void 0 : i.focus();
        vibrate(30);
      };
      const name = f.name.value.trim();
      if (!name) return fail("Name your goal.", f.name);
      const target = parseMoney(f.target.value);
      if (isNaN(target) || target <= 0) return fail("Enter a target amount.", f.target);
      const deadline = f.deadline.value || null;
      if (deadline && deadline <= todayISO()) return fail("Pick a date in the future.", f.deadline);
      const start = f.start && f.start.value.trim() ? parseMoney(f.start.value) : 0;
      if (isNaN(start) || start < 0) return fail("Already saved should be a number.", f.start);
      commit((d) => {
        if (g) Object.assign(d.goals.find((x) => x.id === g.id), { name, target, deadline, icon: ic });
        else d.goals.push({ id: uid("goal"), name, target, deadline, icon: ic, color: GOAL_COLORS[d.goals.length % GOAL_COLORS.length], contributions: start ? [{ id: uid("gc"), amount: start, date: todayISO() }] : [], createdAt: (/* @__PURE__ */ new Date()).toISOString() });
      });
      sh.close();
      toast(g ? "Goal updated" : `${name} goal created`);
    };
  }
  function renderRecurring(root) {
    var _a;
    const rec = state.data.recurring;
    const active = rec.filter((r) => r.active).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
    const next = active[0];
    const group2 = (kind) => rec.filter((r) => r.kind === kind);
    const rowHTML4 = (r) => {
      const c = category(r.categoryId), a = account(r.accountId);
      return `<div class="row rec ${r.active ? "" : "off"}"><button class="row-main plain" data-rec="${esc(r.id)}">${iconBox((c == null ? void 0 : c.icon) || "repeat", (c == null ? void 0 : c.color) || "#A78BFA", 38)}<span class="row-text"><span class="row-title">${esc(r.note || (c == null ? void 0 : c.name) || "Repeat")}</span>
      <span class="row-sub">${r.active ? `Monthly on the ${ordinal3(r.day)}` : "Paused"} \xB7 ${esc((a == null ? void 0 : a.name) || "deleted account")}</span></span></button>
      <span class="row-right"><span class="strong amt ${r.kind === "income" ? "green" : ""}">${money(r.amount, { sign: r.kind === "income" })}</span>
      <input type="checkbox" class="toggle sm" data-toggle="${esc(r.id)}" ${r.active ? "checked" : ""} aria-label="${r.active ? "Pause" : "Resume"} ${esc(r.note || "")}"></span></div>`;
    };
    root.innerHTML = `${back2()}
    <h1 class="title">Recurring</h1>
    <span class="small muted">Added automatically on their day each month.</span>
    ${next ? `<section class="card pad"><span class="small muted">Next up</span><span class="strong">${esc(next.note || ((_a = category(next.categoryId)) == null ? void 0 : _a.name) || "")} <span class="amt">${money(next.amount)}</span> on ${longDate(next.nextDate)}</span></section>` : ""}
    ${group2("expense").length ? `<h2 class="section-label">EXPENSES</h2><div class="card list">${group2("expense").map(rowHTML4).join("")}</div>` : ""}
    ${group2("income").length ? `<h2 class="section-label">INCOME</h2><div class="card list">${group2("income").map(rowHTML4).join("")}</div>` : ""}
    ${!rec.length ? emptyState("repeat", "Nothing repeating yet", "Add rent, internet, a mobile pack or salary once, and BrokeBoy adds it every month.") : ""}
    ${state.data.students.length ? `<a class="card mini-row tuition-note" href="#/tuition">${iconBox("cap", "#4ADE80", 36)}<span class="small">Tuition income is tracked class by class in the Tuition tab.</span></a>` : ""}
    <div class="card list"><label class="row toggle-row"><span>Remind me in the app before each one</span><input type="checkbox" class="toggle" name="remind" ${state.data.settings.remindRecurring !== false ? "checked" : ""}></label></div>
    <button class="btn ghost wide" data-act="new">${icon("plus", 16)} Add recurring entry</button>
    <div class="bottom-space"></div>`;
    root.querySelector("[name=remind]").onchange = (e) => commit((d) => {
      d.settings.remindRecurring = e.target.checked;
    });
    root.onclick = (e) => {
      const tg = e.target.closest("[data-toggle]");
      if (tg) {
        const id = tg.dataset.toggle;
        commit((d) => {
          const r2 = d.recurring.find((x) => x.id === id);
          r2.active = tg.checked;
          if (r2.active && r2.nextDate < todayISO()) r2.nextDate = firstOnOrAfter(todayISO(), r2.day);
        });
        return;
      }
      const r = e.target.closest("[data-rec]");
      if (r) recurringForm(state.data.recurring.find((x) => x.id === r.dataset.rec));
      if (e.target.closest("[data-act=new]")) recurringForm();
    };
  }
  function firstOnOrAfter(iso, day) {
    const d = parseISO(iso);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const cand = new Date(d.getFullYear(), d.getMonth(), Math.min(day, last));
    if (localISO(cand) >= iso) return localISO(cand);
    return nextMonthly(localISO(cand), day);
  }
  function recurringForm(r = null) {
    var _a;
    const accts = activeAccounts();
    if (!accts.length) {
      toast("Add an account first");
      return;
    }
    let kind = (r == null ? void 0 : r.kind) || "expense";
    const catOpts = (k, sel) => categoriesByUse(k).map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}</option>`).join("");
    const sh = openSheet({
      title: r ? "Edit recurring" : "New recurring",
      body: `<form class="stack" novalidate>
      ${r ? "" : '<div class="seg"><button type="button" data-k="expense">Expense</button><button type="button" data-k="income">Income</button></div>'}
      <div class="amount-row"><input class="amount-input" name="amount" inputmode="decimal" placeholder="0" value="${r ? r.amount / 100 : ""}" aria-label="Amount" autofocus></div>
      ${field({ label: "Name", name: "note", value: (r == null ? void 0 : r.note) || "", placeholder: "Home internet" })}
      <div class="grid2">
        <label class="field"><span class="field-label">Category</span><select class="input" name="cat">${catOpts(kind, r == null ? void 0 : r.categoryId)}</select></label>
        <label class="field"><span class="field-label">Account</span><select class="input" name="account">${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === (r == null ? void 0 : r.accountId) ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>
      </div>
      ${field({ label: "Day of the month (1\u201331)", name: "day", value: (r == null ? void 0 : r.day) || parseISO(todayISO()).getDate(), inputmode: "numeric", attrs: 'maxlength="2"', hint: "In shorter months it happens on the last day." })}
      <p class="small muted" data-first></p>
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit">${r ? "Save changes" : "Save"}</button>
      ${r ? `<button type="button" class="btn ghost red wide" data-rm>${icon("trash", 16)} Delete</button>` : ""}</form>`
    });
    const el = sh.el, f = el.querySelector("form");
    const paintK = () => el.querySelectorAll("[data-k]").forEach((b) => b.classList.toggle("on", b.dataset.k === kind));
    const firstLine = () => {
      const d = parseInt(f.day.value, 10);
      el.querySelector("[data-first]").textContent = d >= 1 && d <= 31 ? `${r ? "Next" : "First"} one: ${longDate(r && r.day === d ? r.nextDate : firstOnOrAfter(todayISO(), d))}` : "";
    };
    paintK();
    firstLine();
    f.day.oninput = firstLine;
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-k]");
      if (b) {
        kind = b.dataset.k;
        paintK();
        f.cat.innerHTML = catOpts(kind);
      }
    });
    (_a = el.querySelector("[data-rm]")) == null ? void 0 : _a.addEventListener("click", () => {
      commit((d) => {
        d.recurring = d.recurring.filter((x) => x.id !== r.id);
      }, { undo: "delete recurring" });
      sh.close();
      toast("Recurring entry deleted", { undo: true });
    });
    f.onsubmit = (e) => {
      var _a2;
      e.preventDefault();
      const err = el.querySelector(".form-error");
      const fail = (m, i) => {
        err.textContent = m;
        err.hidden = false;
        i == null ? void 0 : i.focus();
        vibrate(30);
      };
      const amount = parseMoney(f.amount.value);
      if (isNaN(amount) || amount <= 0) return fail("Enter an amount.", f.amount);
      const day = parseInt(f.day.value, 10);
      if (!(day >= 1 && day <= 31)) return fail("Day should be between 1 and 31.", f.day);
      const note = f.note.value.trim() || ((_a2 = category(f.cat.value)) == null ? void 0 : _a2.name) || "";
      commit((d) => {
        if (r) {
          const x = d.recurring.find((y) => y.id === r.id);
          const dayChanged = x.day !== day;
          Object.assign(x, { amount, note, categoryId: f.cat.value, accountId: f.account.value, day });
          if (dayChanged) x.nextDate = firstOnOrAfter(todayISO(), day);
        } else {
          d.recurring.push({ id: uid("rec"), kind, amount, accountId: f.account.value, categoryId: f.cat.value, note, tags: [], day, nextDate: firstOnOrAfter(todayISO(), day), active: true, createdAt: (/* @__PURE__ */ new Date()).toISOString() });
        }
      });
      sh.close();
      toast(r ? "Recurring entry updated" : `${note} will be added every month`);
    };
  }

  // js/sections/settings.js
  init_store();
  init_icons();
  init_ui();
  init_drive();

  // js/lock.js
  init_store();
  init_crypto();
  init_icons();
  init_ui();
  var locked = false;
  var hiddenAt = 0;
  var failures = 0;
  var coolUntil = 0;
  var listeners = [];
  function lockSettings() {
    return state.data.settings.lock || {};
  }
  function isLockEnabled() {
    var _a;
    return !!lockSettings().enabled && !!((_a = lockSettings().pin) == null ? void 0 : _a.hash);
  }
  function onUnlock(fn) {
    listeners.push(fn);
  }
  async function bioAvailable() {
    try {
      return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
    } catch (e) {
      return false;
    }
  }
  function initLock() {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (!isLockEnabled() || locked || !hiddenAt) return;
      const after = (lockSettings().after ?? 1) * 6e4;
      if (Date.now() - hiddenAt >= after) showLock();
    });
    if (isLockEnabled()) showLock();
  }
  function showLock() {
    var _a;
    if (locked) return;
    locked = true;
    const el = document.createElement("div");
    el.id = "lock";
    el.className = "lock";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "BrokeBoy is locked");
    const bio = !!lockSettings().bio;
    el.innerHTML = `
    <div class="lock-inner">
      <div class="lock-logo">BB</div>
      <p class="lock-msg" aria-live="polite">Enter your PIN</p>
      <div class="pin-dots" aria-hidden="true">${"<span></span>".repeat(4)}</div>
      <div class="keypad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", bio ? "bio" : "", "0", "del"].map((k) => k === "" ? "<span></span>" : k === "bio" ? `<button type="button" class="key bio" data-k="bio" aria-label="Unlock with fingerprint">${icon("lock", 24)}</button>` : k === "del" ? `<button type="button" class="key" data-k="del" aria-label="Delete">${icon("back", 22)}</button>` : `<button type="button" class="key" data-k="${k}">${k}</button>`).join("")}</div>
      <button type="button" class="link-btn" data-k="forgot">Forgot PIN?</button>
    </div>`;
    document.body.appendChild(el);
    (_a = document.querySelector(".app")) == null ? void 0 : _a.setAttribute("inert", "");
    let entry = "";
    const dots = el.querySelectorAll(".pin-dots span");
    const msg = el.querySelector(".lock-msg");
    const paint2 = () => dots.forEach((d, i) => d.classList.toggle("on", i < entry.length));
    const press = async (k) => {
      if (k === "forgot") return forgot();
      if (k === "bio") return tryBio();
      if (Date.now() < coolUntil) {
        msg.textContent = `Too many tries. Wait ${Math.ceil((coolUntil - Date.now()) / 1e3)}s`;
        return;
      }
      if (k === "del") {
        entry = entry.slice(0, -1);
        paint2();
        return;
      }
      if (entry.length >= 4) return;
      entry += k;
      paint2();
      vibrate(5);
      if (entry.length === 4) {
        const ok = await checkPin(entry, lockSettings().pin);
        if (ok) {
          failures = 0;
          unlock(entry);
        } else {
          failures++;
          if (failures >= 5) {
            coolUntil = Date.now() + 3e4;
            failures = 0;
          }
          el.querySelector(".pin-dots").classList.add("shake");
          vibrate(60);
          msg.textContent = Date.now() < coolUntil ? "Too many tries. Wait 30s" : "Wrong PIN, try again";
          setTimeout(() => {
            var _a2;
            (_a2 = el.querySelector(".pin-dots")) == null ? void 0 : _a2.classList.remove("shake");
            entry = "";
            paint2();
          }, 450);
        }
      }
    };
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-k]");
      if (b) press(b.dataset.k);
    });
    el._keys = (e) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
    };
    document.addEventListener("keydown", el._keys);
    if (bio) setTimeout(tryBio, 300);
    async function tryBio() {
      try {
        const id = lockSettings().bio;
        const cred = await navigator.credentials.get({ publicKey: { challenge: randomBytes(32), allowCredentials: [{ id: unb64(id), type: "public-key" }], userVerification: "required", timeout: 6e4 } });
        if (cred) unlock(null);
      } catch (e) {
        msg.textContent = "Use your PIN";
      }
    }
    function unlock(pin) {
      var _a2;
      locked = false;
      document.removeEventListener("keydown", el._keys);
      el.classList.add("out");
      setTimeout(() => el.remove(), 200);
      (_a2 = document.querySelector(".app")) == null ? void 0 : _a2.removeAttribute("inert");
      for (const fn of listeners) fn(pin);
    }
    function forgot() {
      var _a2;
      const driveOn = !!((_a2 = state.data.settings.drive) == null ? void 0 : _a2.connected);
      const sh = openSheet({
        title: "Forgot your PIN?",
        body: driveOn ? `<p class="muted">Sign in to the same Google account you sync with, and BrokeBoy will remove the PIN so you can set a new one.</p><button class="btn primary wide" data-f="google">Sign in with Google</button>` : `<p class="muted">Without Google Drive sync there\u2019s no way to check it\u2019s you. You can erase the data on this phone and start again${"<br>"}(a backup file or Drive copy can be imported afterwards).</p><button class="btn ghost red wide" data-f="erase">Erase this phone\u2019s data</button>`
      });
      sh.el.parentElement.style.zIndex = 200;
      sh.el.onclick = async (e) => {
        const b = e.target.closest("[data-f]");
        if (!b) return;
        if (b.dataset.f === "google") {
          const { reauthForReset: reauthForReset2 } = await Promise.resolve().then(() => (init_drive(), drive_exports));
          const ok = await reauthForReset2();
          if (ok) {
            commit((d) => {
              d.settings.lock = { ...d.settings.lock, enabled: false, pin: null, bio: null };
            });
            sh.close();
            unlock(null);
            toast("PIN removed. Set a new one in Settings.");
          } else toast("That wasn\u2019t the same Google account");
        } else {
          try {
            localStorage.clear();
          } catch (er) {
          }
          location.reload();
        }
      };
    }
  }
  function setupPinSheet({ change = false } = {}) {
    return new Promise((resolve) => {
      var _a;
      const sh = openSheet({
        title: change ? "Change PIN" : "Set a PIN",
        body: `<form class="stack" novalidate>
        <p class="muted small">4 digits. You\u2019ll enter it when opening BrokeBoy.</p>
        <label class="field"><span class="field-label">New PIN</span><input class="input pin-input" name="p1" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" autofocus></label>
        <label class="field"><span class="field-label">Type it again</span><input class="input pin-input" name="p2" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Save PIN</button></form>`
      });
      const f = sh.el.querySelector("form");
      f.onsubmit = async (e) => {
        e.preventDefault();
        const err = sh.el.querySelector(".form-error");
        const p1 = f.p1.value.trim(), p2 = f.p2.value.trim();
        if (!/^\d{4}$/.test(p1)) {
          err.textContent = "PIN must be exactly 4 numbers.";
          err.hidden = false;
          f.p1.focus();
          return;
        }
        if (p1 !== p2) {
          err.textContent = "The two PINs don\u2019t match.";
          err.hidden = false;
          f.p2.focus();
          return;
        }
        const pin = await hashPin(p1);
        commit((d) => {
          d.settings.lock = { after: 1, ...d.settings.lock || {}, enabled: true, pin };
        });
        saveNow();
        sh.close();
        toast(change ? "PIN changed" : "App lock is on");
        for (const fn of listeners) fn(p1);
        resolve(p1);
      };
      (_a = sh.el.querySelector("[data-close]")) == null ? void 0 : _a.addEventListener("click", () => resolve(null));
    });
  }
  async function enableBio() {
    try {
      const cred = await navigator.credentials.create({ publicKey: {
        rp: { name: "BrokeBoy" },
        user: { id: randomBytes(16), name: "brokeboy", displayName: state.data.settings.name || "BrokeBoy" },
        challenge: randomBytes(32),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        timeout: 6e4,
        attestation: "none"
      } });
      if (!cred) return false;
      commit((d) => {
        d.settings.lock = { ...d.settings.lock, bio: b64(cred.rawId) };
      });
      return true;
    } catch (e) {
      return false;
    }
  }
  function disableLock() {
    commit((d) => {
      d.settings.lock = { ...d.settings.lock || {}, enabled: false, pin: null, bio: null };
    });
  }

  // js/sections/settings.js
  init_crypto();

  // js/theme.js
  init_store();
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
  function currentTheme() {
    var _a, _b;
    const t = ((_b = (_a = state.data) == null ? void 0 : _a.settings) == null ? void 0 : _b.theme) || "dark";
    if (t === "system") return mq && mq.matches ? "light" : "dark";
    return t;
  }
  function applyTheme() {
    const t = currentTheme();
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector("meta[name=theme-color]");
    if (meta) meta.setAttribute("content", t === "light" ? "#F6F7F4" : "#0D0F12");
    const cs = document.querySelector("meta[name=color-scheme]");
    if (cs) cs.setAttribute("content", t);
  }
  if (mq && mq.addEventListener) mq.addEventListener("change", () => {
    var _a, _b;
    if (((_b = (_a = state.data) == null ? void 0 : _a.settings) == null ? void 0 : _b.theme) === "system") applyTheme();
  });

  // js/sections/settings.js
  var VERSION = "1.0.0";
  function row(label, value, attrs = "", cls = "") {
    return `<button class="row set-row ${cls}" ${attrs}><span>${label}</span><span class="muted">${value} ${icon("chevron", 16)}</span></button>`;
  }
  function link(label, value, href) {
    return `<a class="row set-row" href="${href}"><span>${label}</span><span class="muted">${value} ${icon("chevron", 16)}</span></a>`;
  }
  function tog(label, name, on, sub = "", disabled = false) {
    return `<label class="row toggle-row ${disabled ? "dis" : ""}"><span class="stack-tight"><span>${label}</span>${sub ? `<span class="small muted">${sub}</span>` : ""}</span><input type="checkbox" class="toggle" name="${name}" ${on ? "checked" : ""} ${disabled ? "disabled" : ""}></label>`;
  }
  function ago(iso) {
    if (!iso) return "never";
    const s = Math.round((Date.now() - new Date(iso)) / 1e3);
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  function render7(root) {
    const s = state.data.settings;
    const dr = driveSettings();
    const ls = lockSettings();
    const lockOn = isLockEnabled();
    const cid = clientId();
    const st = sync;
    const archived = state.data.accounts.filter((a) => a.archived).length;
    const custom = state.data.categories.filter((c) => c.custom).length;
    const statusLine = !dr.connected ? "" : st.status === "syncing" ? "Syncing\u2026" : st.status === "error" ? `<span class="red">${esc(st.message)}</span>` : st.status === "signin" ? `<span class="amber">${esc(st.message || "Tap Sync now to sign in again")}</span>` : `<span class="green">Synced ${ago(dr.lastSync)}</span>`;
    root.innerHTML = `
    <header class="page-head"><a class="link-btn back" href="#/summary">${icon("back", 18)} Summary</a></header>
    <h1 class="title">Settings</h1>

    <h2 class="section-label">GOOGLE DRIVE</h2>
    <section class="card pad">
      ${!cid ? `<p class="small muted">To sync with your Google Drive, BrokeBoy needs a Google Client ID for your site. It\u2019s a one-time setup.</p>
        <label class="field"><span class="field-label">Google Client ID</span><input class="input" name="clientId" placeholder="123456-abc.apps.googleusercontent.com" autocomplete="off" spellcheck="false"></label>
        <div class="btn-row"><button class="btn soft" data-act="howto">How do I get this?</button><button class="btn primary" data-act="saveid">Save</button></div>` : !dr.connected ? `<p class="small muted">Keep a copy of everything in your own Google Drive, so it survives a lost phone and works on any device.</p>
        <button class="btn primary wide" data-act="connect">${icon("doc", 18)} Sign in with Google</button>
        <button class="link-btn" data-act="editid">Change Client ID</button>` : `<div class="bc-top"><span class="stack-tight"><span class="strong">${esc(dr.email || "Connected")}</span><span class="small">${statusLine}</span></span><button class="link-btn" data-act="signout">Sign out</button></div>
        <div class="btn-row"><button class="btn primary" data-act="sync">${icon("repeat", 16)} Sync now</button><button class="btn soft" data-act="restore">Restore from Drive</button></div>
        <span class="small muted">File: My Drive \u203A BrokeBoy \u203A brokeboy-data.json</span>`}
    </section>
    ${dr.connected ? `<div class="card list">${tog("Encrypt my Drive file", "encrypt", !!dr.encrypt, lockOn ? "Locked with your app PIN. If you forget the PIN, the Drive copy can\u2019t be opened." : "Turn on the app lock (PIN) first.", !lockOn)}</div>` : ""}

    <h2 class="section-label">SECURITY</h2>
    <div class="card list">
      ${tog("App lock (PIN)", "lock", lockOn)}
      ${lockOn ? row("Change PIN", "", 'data-act="pin"') : ""}
      ${lockOn ? `<span data-bio-slot></span>` : ""}
      ${lockOn ? `<label class="row set-row"><span>Lock after</span><select class="mini-select" name="after">${[[0, "Immediately"], [1, "1 minute"], [5, "5 minutes"], [15, "15 minutes"]].map(([v, l]) => `<option value="${v}" ${(ls.after ?? 1) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}
      ${tog("Hide amounts when opening", "hideOnOpen", !!s.hideOnOpen, "Tap the eye on Summary to show them")}
    </div>

    <h2 class="section-label">LOOK</h2>
    <div class="card list">
      ${row("Your name", esc(s.name || "Add"), 'data-act="name"')}
      <label class="row set-row"><span>Theme</span><select class="mini-select" name="theme">${[["dark", "Dark"], ["light", "Light"], ["system", "Same as phone"]].map(([v, l]) => `<option value="${v}" ${(s.theme || "dark") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="row set-row"><span>Number style</span><select class="mini-select" name="numberStyle"><option value="lakh" ${s.numberStyle !== "intl" ? "selected" : ""}>1,00,000 (lakh)</option><option value="intl" ${s.numberStyle === "intl" ? "selected" : ""}>100,000</option></select></label>
      <label class="row set-row"><span>Digits</span><select class="mini-select" name="digits"><option value="en" ${s.digits !== "bn" ? "selected" : ""}>123</option><option value="bn" ${s.digits === "bn" ? "selected" : ""}>\u09E7\u09E8\u09E9 (Bangla)</option></select></label>
      ${tog("BrokeBoy jokes & tips", "jokes", s.jokes !== false)}
    </div>

    <h2 class="section-label">MONEY</h2>
    <div class="card list">
      ${link("Budgets", s.monthlyBudget ? money(s.monthlyBudget) : "Not set", "#/budgets")}
      ${link("Recurring entries", `${state.data.recurring.filter((r) => r.active).length} active`, "#/recurring")}
      ${link("Savings goals", `${state.data.goals.length}`, "#/goals")}
      ${row("Categories", `${state.data.categories.filter((c) => c.kind === "expense" && !c.hidden && !c.system).length} expense \xB7 ${state.data.categories.filter((c) => c.kind === "income" && !c.hidden).length} income`, 'data-act="cats"')}
      ${row("Quick-add buttons", `${state.data.favourites.length}`, 'data-act="favs"')}
      ${link("Archived accounts", `${archived}`, "#/accounts")}
    </div>

    <h2 class="section-label">REMINDERS</h2>
    <div class="card list">
      ${tog("Budget warnings", "warn80", s.warn80 !== false, "At 80% and when over budget")}
      ${tog("Bills & recurring", "remindRecurring", s.remindRecurring !== false, "The day before each one")}
      ${tog("Tuition payment due", "remindTuition", s.remindTuition !== false)}
      ${tog("Loan due dates", "remindLoans", s.remindLoans !== false)}
      ${"Notification" in window ? tog("Also as phone notifications", "notify", !!s.notify, "Shown when you open BrokeBoy. Works best when installed to your home screen.") : ""}
    </div>

    <h2 class="section-label">DATA</h2>
    <div class="card list">
      ${row("Export backup file", "", 'data-act="export"')}
      ${row("Export to Excel / CSV", "", 'data-act="csv"')}
      <label class="row set-row"><span>Import backup file</span><span class="muted">${icon("chevron", 16)}</span><input type="file" accept="application/json,.json" name="import" hidden></label>
      ${row('<span class="red">Reset all data</span>', "", 'data-act="reset"')}
    </div>
    <div class="card list">
      ${window.__bbInstall ? row("Install BrokeBoy on this phone", "", 'data-act="install"') : ""}
      <div class="row static"><span class="muted">BrokeBoy</span><span class="muted">v${VERSION} \xB7 ${digits(state.data.transactions.length)} entries</span></div>
    </div>
    <div class="bottom-space"></div>`;
    if (lockOn) bioAvailable().then((ok) => {
      const slot = root.querySelector("[data-bio-slot]");
      if (slot && ok) {
        slot.outerHTML = tog("Unlock with fingerprint", "bio", !!ls.bio);
        root.querySelector("[name=bio]").onchange = onBio;
      } else slot == null ? void 0 : slot.remove();
    });
    async function onBio(e) {
      if (e.target.checked) {
        const ok = await enableBio();
        if (!ok) {
          e.target.checked = false;
          toast("Fingerprint isn\u2019t available here. Your PIN still works.");
        } else toast("Fingerprint unlock is on");
      } else commit((d) => {
        d.settings.lock = { ...d.settings.lock, bio: null };
      });
    }
    const on = (name, fn) => {
      const el = root.querySelector(`[name=${name}]`);
      if (el) el.onchange = fn;
    };
    on("lock", async (e) => {
      if (e.target.checked) {
        const p = await setupPinSheet();
        if (!p) e.target.checked = false;
      } else {
        const ok = await askPin("Enter your PIN to turn off the lock");
        if (!ok) {
          e.target.checked = true;
          return;
        }
        if (dr.encrypt) commit((d) => {
          d.settings.drive = { ...d.settings.drive, encrypt: false };
        });
        disableLock();
        toast("App lock is off");
      }
    });
    on("after", (e) => commit((d) => {
      d.settings.lock = { ...d.settings.lock, after: Number(e.target.value) };
    }));
    on("hideOnOpen", (e) => commit((d) => {
      d.settings.hideOnOpen = e.target.checked;
    }));
    on("theme", (e) => {
      commit((d) => {
        d.settings.theme = e.target.value;
      });
      applyTheme();
    });
    on("numberStyle", (e) => commit((d) => {
      d.settings.numberStyle = e.target.value;
    }));
    on("digits", (e) => commit((d) => {
      d.settings.digits = e.target.value;
    }));
    on("jokes", (e) => commit((d) => {
      d.settings.jokes = e.target.checked;
    }));
    on("warn80", (e) => commit((d) => {
      d.settings.warn80 = e.target.checked;
      d.settings.warn100 = e.target.checked;
    }));
    on("remindRecurring", (e) => commit((d) => {
      d.settings.remindRecurring = e.target.checked;
    }));
    on("remindTuition", (e) => commit((d) => {
      d.settings.remindTuition = e.target.checked;
    }));
    on("remindLoans", (e) => commit((d) => {
      d.settings.remindLoans = e.target.checked;
    }));
    on("notify", async (e) => {
      if (e.target.checked) {
        let perm = Notification.permission;
        if (perm === "default") {
          try {
            perm = await Notification.requestPermission();
          } catch (er) {
            perm = "denied";
          }
        }
        if (perm !== "granted") {
          e.target.checked = false;
          toast("Notifications are blocked for this site in your browser settings");
          return;
        }
      }
      commit((d) => {
        d.settings.notify = e.target.checked;
      });
    });
    on("encrypt", async (e) => {
      if (e.target.checked) {
        const pin = await askPin("Enter your PIN to encrypt the Drive copy", true);
        if (!pin) {
          e.target.checked = false;
          return;
        }
        await setKeyFromPin(pin);
        commit((d) => {
          d.settings.drive = { ...d.settings.drive, encrypt: true };
        });
        toast("Drive copy will be encrypted");
      } else commit((d) => {
        d.settings.drive = { ...d.settings.drive, encrypt: false };
      });
      syncNow({ interactive: true }).catch((er) => toast(er.message));
    });
    on("import", (e) => importBackup(e.target.files[0]));
    root.onclick = async (e) => {
      const a = e.target.closest("[data-act]");
      if (!a) return;
      const act = a.dataset.act;
      try {
        if (act === "saveid") {
          const v = root.querySelector("[name=clientId]").value.trim();
          if (!/\.apps\.googleusercontent\.com$/.test(v)) {
            toast("That doesn\u2019t look like a Client ID. It ends in .apps.googleusercontent.com");
            return;
          }
          commit((d) => {
            d.settings.drive = { ...d.settings.drive || {}, clientId: v };
          });
          toast("Client ID saved. Now sign in with Google.");
        } else if (act === "editid") commit((d) => {
          d.settings.drive = { ...d.settings.drive || {}, clientId: "" };
        });
        else if (act === "howto") howTo();
        else if (act === "connect") {
          await connect();
          toast("Connected to Google Drive");
        } else if (act === "sync") {
          const ok = await syncNow({ interactive: true });
          if (ok) toast("Synced with Google Drive");
        } else if (act === "restore") {
          const ok = await restoreFromDrive();
          if (ok) toast("Drive copy merged in");
        } else if (act === "signout") {
          disconnect();
          toast("Signed out. Your data stays on this phone.");
        } else if (act === "pin") setupPinSheet({ change: true });
        else if (act === "name") editName();
        else if (act === "cats") manageCategories();
        else if (act === "favs") manageFavs();
        else if (act === "export") exportBackup();
        else if (act === "csv") exportCSV();
        else if (act === "reset") resetAll();
        else if (act === "install") {
          window.__bbInstall.prompt();
          window.__bbInstall = null;
        }
      } catch (err) {
        toast(err.message || "Something went wrong");
        render7(root);
      }
    };
  }
  function askPin(message, returnPin = false) {
    return new Promise((resolve) => {
      const sh = openSheet({ title: "Enter PIN", body: `<form class="stack" novalidate><p class="muted small">${esc(message)}</p>
      <input class="input pin-input" name="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="current-password" autofocus aria-label="PIN">
      <p class="form-error" role="alert" hidden></p><button class="btn primary wide" type="submit">OK</button></form>` });
      let done = false;
      const f = sh.el.querySelector("form");
      f.onsubmit = async (e) => {
        e.preventDefault();
        const ok = await checkPin(f.pin.value, lockSettings().pin);
        if (!ok) {
          const er = sh.el.querySelector(".form-error");
          er.textContent = "Wrong PIN.";
          er.hidden = false;
          vibrate(40);
          f.pin.value = "";
          return;
        }
        done = true;
        sh.close();
        resolve(returnPin ? f.pin.value : true);
      };
      sh.el.closest(".sheet-wrap").addEventListener("click", (e) => {
        if (e.target.closest("[data-close]") && !done) resolve(null);
      });
    });
  }
  function howTo() {
    openSheet({
      title: "Set up Google sign-in",
      body: `<ol class="howto">
      <li>On a computer, open <b>console.cloud.google.com</b> and create a project called <b>BrokeBoy</b>.</li>
      <li>Go to <b>APIs &amp; Services \u203A Library</b>, search <b>Google Drive API</b> and click <b>Enable</b>.</li>
      <li>Go to <b>OAuth consent screen</b> (also called Google Auth Platform). Choose <b>External</b>, fill in the app name and your email, and keep it in <b>Testing</b>. Under <b>Test users</b>, add your own Gmail.</li>
      <li>Go to <b>Credentials \u203A Create credentials \u203A OAuth client ID</b>. Type: <b>Web application</b>.</li>
      <li>Under <b>Authorized JavaScript origins</b>, add your site\u2019s address exactly, e.g. <b>https://brokeboy-yourname.netlify.app</b> (no slash at the end).</li>
      <li>Click <b>Create</b>, copy the <b>Client ID</b> (it ends in .apps.googleusercontent.com) and paste it here.</li>
    </ol>
    <p class="small muted">The Client ID isn\u2019t a password, it\u2019s safe to paste. While the app is in Testing mode, Google may ask you to sign in again about once a week.</p>
    <p class="small muted">This site\u2019s address: <b>${esc(location.origin)}</b></p>`
    });
  }
  function editName() {
    const sh = openSheet({ title: "Your name", body: `<form class="stack"><input class="input" name="n" value="${esc(state.data.settings.name || "")}" maxlength="30" autofocus placeholder="Rafi"><button class="btn primary wide">Save</button></form>` });
    sh.el.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      commit((d) => {
        d.settings.name = e.target.n.value.trim();
      });
      sh.close();
    };
  }
  function manageCategories() {
    const paint2 = (sh2) => {
      const cats = state.data.categories.filter((c) => !c.system);
      const used = new Set(state.data.transactions.map((t) => t.categoryId));
      const block = (kind) => cats.filter((c) => c.kind === kind).map((c) => `<div class="row static ${c.hidden ? "dimrow" : ""}"><span class="row-main">${iconBox(c.icon, c.color, 34)}<span class="row-title">${esc(c.name)}</span></span>
      <span class="row-acts"><button class="link-btn" data-ren="${esc(c.id)}">Rename</button>${c.custom && !used.has(c.id) ? `<button class="link-btn red" data-del="${esc(c.id)}">Delete</button>` : `<button class="link-btn" data-hide="${esc(c.id)}">${c.hidden ? "Show" : "Hide"}</button>`}</span></div>`).join("");
      sh2.setBody(`<p class="small muted">Hidden categories don\u2019t show in the + form but keep their history. New categories can be added from the + form.</p>
      <h3 class="section-label">EXPENSES</h3><div class="card list">${block("expense")}</div><h3 class="section-label">INCOME</h3><div class="card list">${block("income")}</div>`);
    };
    const sh = openSheet({ title: "Categories", body: "" });
    paint2(sh);
    sh.el.onclick = (e) => {
      const r = e.target.closest("[data-ren]"), h = e.target.closest("[data-hide]"), d = e.target.closest("[data-del]");
      if (h) {
        commit((x) => {
          const c = x.categories.find((y) => y.id === h.dataset.hide);
          c.hidden = !c.hidden;
        });
        paint2(sh);
      }
      if (d) {
        commit((x) => {
          x.categories = x.categories.filter((y) => y.id !== d.dataset.del);
        }, { undo: "delete cat" });
        paint2(sh);
      }
      if (r) {
        const c = category(r.dataset.ren);
        const row2 = r.closest(".row");
        row2.innerHTML = `<input class="input" value="${esc(c.name)}" maxlength="24" aria-label="New name"><button class="btn primary" style="min-height:44px;padding:8px 14px">Save</button>`;
        const inp = row2.querySelector("input");
        inp.focus();
        row2.querySelector("button").onclick = () => {
          const v = inp.value.trim();
          if (v) commit((x) => {
            x.categories.find((y) => y.id === c.id).name = v;
          });
          paint2(sh);
        };
      }
    };
  }
  function manageFavs() {
    const paint2 = (sh2) => sh2.setBody(state.data.favourites.length ? `<div class="card list">${state.data.favourites.map((f) => {
      var _a, _b;
      return `<div class="row static"><span class="row-text"><span class="row-title">${esc(f.label)}</span><span class="row-sub">${esc(((_a = category(f.categoryId)) == null ? void 0 : _a.name) || "")} \xB7 ${esc(((_b = account(f.accountId)) == null ? void 0 : _b.name) || "")}</span></span><span class="row-acts"><span class="amt">${money(f.amount)}</span><button class="link-btn red" data-rm="${esc(f.id)}">Remove</button></span></div>`;
    }).join("")}</div>` : '<p class="muted">No quick-add buttons yet. In the + form, tick \u201CSave as a quick-add button\u201D.</p>');
    const sh = openSheet({ title: "Quick-add buttons", body: "" });
    paint2(sh);
    sh.el.onclick = (e) => {
      const b = e.target.closest("[data-rm]");
      if (b) {
        commit((d) => {
          d.favourites = d.favourites.filter((x) => x.id !== b.dataset.rm);
        });
        paint2(sh);
      }
    };
  }
  function download2(name, blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
  }
  function exportBackup() {
    const copy = JSON.parse(JSON.stringify(state.data));
    delete copy.settings.lock;
    delete copy.settings.drive;
    download2(`BrokeBoy backup ${todayISO()}.json`, new Blob([JSON.stringify({ brokeboyBackup: 1, exportedAt: (/* @__PURE__ */ new Date()).toISOString(), data: copy }, null, 1)], { type: "application/json" }));
    toast("Backup file saved. Keep it somewhere safe.");
  }
  function exportCSV() {
    var _a, _b, _c;
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const kindLabel = { expense: "Expense", income: "Income", transfer: "Transfer", lend_out: "Lent", lend_back: "Repaid to you", borrow_in: "Borrowed", borrow_back: "You repaid" };
    const rows = [["Date", "Type", "Amount (BDT)", "Category", "Account", "To account", "Note", "Tags"]];
    for (const t of sortTxns(state.data.transactions).reverse()) {
      rows.push([t.date, kindLabel[t.kind] || t.kind, (t.amount / 100).toFixed(2), ((_a = category(t.categoryId)) == null ? void 0 : _a.name) || "", ((_b = account(t.accountId)) == null ? void 0 : _b.name) || "", ((_c = account(t.toAccountId)) == null ? void 0 : _c.name) || "", t.note || "", (t.tags || []).map((x) => "#" + x).join(" ")]);
    }
    download2(`BrokeBoy transactions ${todayISO()}.csv`, new Blob(["\uFEFF" + rows.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    toast("CSV saved. It opens in Excel or Google Sheets.");
  }
  async function importBackup(file) {
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (e) {
      toast("That file isn\u2019t a BrokeBoy backup");
      return;
    }
    const data = parsed.brokeboyBackup ? parsed.data : parsed;
    if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.transactions)) {
      toast("That file isn\u2019t a BrokeBoy backup");
      return;
    }
    const sh = openSheet({
      title: "Import backup?",
      body: `<p class="muted">The file has ${data.accounts.length} accounts and ${data.transactions.length} entries${parsed.exportedAt ? `, saved ${new Date(parsed.exportedAt).toLocaleDateString("en-GB")}` : ""}.</p>
      <button class="btn primary wide" data-i="merge">Add it to what\u2019s here</button>
      <button class="btn soft wide" data-i="replace">Replace everything on this phone</button>`
    });
    sh.el.onclick = async (e) => {
      const b = e.target.closest("[data-i]");
      if (!b) return;
      const keep = { lock: state.data.settings.lock, drive: state.data.settings.drive };
      let next;
      if (b.dataset.i === "replace") next = { ...data, settings: { ...data.settings, ...keep } };
      else next = merge3(null, state.data, data);
      const snapshot = JSON.stringify(state.data);
      replaceAll(next);
      state.lastUndo = { label: "import", snapshot };
      sh.close();
      toast("Backup imported", { undo: true });
    };
  }
  function resetAll() {
    const sh = openSheet({
      title: "Reset all data?",
      body: `<p class="muted">This deletes every account, entry, student and loan on this phone. ${isConnected() ? "Your Google Drive copy is not touched, but the next sync would empty it too, so you\u2019ll be signed out first." : ""}</p>
      <label class="field"><span class="field-label">Type RESET to confirm</span><input class="input" name="c" autocomplete="off" autocapitalize="characters"></label>
      <button class="btn ghost red wide" data-r>Delete everything</button>`
    });
    sh.el.querySelector("[data-r]").onclick = () => {
      if (sh.el.querySelector("[name=c]").value.trim().toUpperCase() !== "RESET") {
        toast("Type RESET to confirm");
        return;
      }
      if (isConnected()) disconnect();
      try {
        localStorage.removeItem("brokeboy.data.v1");
        localStorage.removeItem("brokeboy.base.v1");
      } catch (e) {
      }
      location.hash = "#/summary";
      location.reload();
    };
  }

  // js/sections/onboarding.js
  init_store();
  init_icons();
  init_ui();
  init_drive();
  var step = 1;
  var QUICK = [["cash", "Wallet", "wallet", "#C6F432", "Cash"], ["mfs", "bKash", "phone", "#F472B6"], ["mfs", "Nagad", "phone", "#FB923C"], ["mfs", "Rocket", "phone", "#A78BFA"], ["mfs", "Upay", "phone", "#FACC15"]];
  var picks = { Wallet: { on: true, bal: "" }, bKash: { on: true, bal: "" }, Nagad: { on: false, bal: "" }, Rocket: { on: false, bal: "" }, Upay: { on: false, bal: "" } };
  function needsOnboarding() {
    const d = state.data;
    if (d.settings.onboarded) return false;
    if (d.accounts.length || d.transactions.length) {
      d.settings.onboarded = true;
      return false;
    }
    return true;
  }
  function finish() {
    commit((d) => {
      d.settings.onboarded = true;
    });
    step = 1;
    location.hash = "#/summary";
  }
  function render8(root) {
    const bar = `<div class="ob-bar">${[1, 2, 3, 4].map((i) => `<span class="${i <= step ? "on" : ""}"></span>`).join("")}</div>`;
    const backBtn = step > 1 ? `<button class="link-btn back" data-ob="back">${icon("back", 18)} Back</button>` : "<span></span>";
    const s = state.data.settings;
    let body = "", actions = "";
    if (step === 1) {
      body = `<div class="ob-hero"><div class="lock-logo">BB</div><h1 class="ob-title">Broke<span>Boy</span></h1><p class="muted">Know where every taka goes: spending, tuition, loans and all your accounts. Everything stays on your phone, with an optional copy in your Google Drive.</p></div>
      <label class="field"><span class="field-label">What should we call you?</span><input class="input" name="name" value="${esc(s.name || "")}" placeholder="Your name" maxlength="30" autocomplete="given-name"></label>`;
      actions = `<button class="btn primary wide" data-ob="next">Get started</button><a class="link-btn center" href="#/settings" data-ob="restore">Already use BrokeBoy? Restore from Drive or a backup</a>`;
    } else if (step === 2) {
      const existing = state.data.accounts;
      body = `<span class="small muted">Step 2 of 4</span><h1 class="ob-title sm">Where does your money live?</h1>
      <p class="muted">Turn on what you use and type today\u2019s balance. You can change this any time.</p>
      <div class="card list">${QUICK.map(([type, name, ic, col, label]) => {
        const p = picks[name];
        const added = existing.some((a) => a.name.toLowerCase() === name.toLowerCase());
        return `<div class="row static ob-acc">${iconBox(ic, col)}<span class="row-title">${label || name}</span>
          ${added ? '<span class="small green">Added</span>' : `<input class="input bal" data-bal="${name}" inputmode="decimal" placeholder="\u09F3 0" value="${esc(p.bal)}" aria-label="${name} balance" ${p.on ? "" : "disabled"}>
          <input type="checkbox" class="toggle" data-on="${name}" ${p.on ? "checked" : ""} aria-label="Use ${name}">`}</div>`;
      }).join("")}
      ${existing.filter((a) => !QUICK.some((q) => q[1].toLowerCase() === a.name.toLowerCase())).map((a) => `<div class="row static">${iconBox(a.type === "bank" ? "bank" : a.type === "card" ? "card" : "phone", a.color)}<span class="row-title">${esc(a.name)}</span><span class="small green">Added</span></div>`).join("")}
      <button class="row ob-add" data-ob="bank">${iconBox("bank", "#60A5FA")}<span class="row-title muted">Add a bank or card\u2026</span></button></div>`;
      actions = `<button class="btn primary wide" data-ob="next">Continue</button>`;
    } else if (step === 3) {
      body = `<span class="small muted">Step 3 of 4</span><h1 class="ob-title sm">Set a monthly budget?</h1>
      <p class="muted">One number for the whole month. BrokeBoy warns you before you blow it. Optional.</p>
      <div class="amount-row"><input class="amount-input" name="budget" inputmode="decimal" placeholder="0" value="${s.monthlyBudget ? s.monthlyBudget / 100 : ""}" aria-label="Monthly budget"></div>
      <label class="field"><span class="field-label">My month starts on</span><select class="input" name="startDay">${Array.from({ length: 28 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === (s.budgetStartDay || 1) ? "selected" : ""}>${d === 1 ? "The 1st" : `The ${d}${d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : d === 21 ? "st" : "th"} (payday)`}</option>`).join("")}</select></label>`;
      actions = `<button class="btn primary wide" data-ob="next">Continue</button><button class="link-btn center" data-ob="skip">Skip for now</button>`;
    } else {
      const dr = driveSettings();
      body = `<span class="small muted">Step 4 of 4</span><h1 class="ob-title sm">Keep it safe</h1>
      <div class="card ob-card">${iconBox("lock", "#C6F432")}<div class="stack-tight"><span class="strong">App lock</span><span class="small muted">A 4-digit PIN (and fingerprint, if your phone has it) when opening BrokeBoy.</span></div>
        ${isLockEnabled() ? '<span class="small green">On</span>' : '<button class="sbtn grow-0" data-ob="pin">Set PIN</button>'}</div>
      <div class="card ob-card">${iconBox("doc", "#60A5FA")}<div class="stack-tight"><span class="strong">Google Drive backup</span><span class="small muted">${dr.connected ? esc(dr.email) : clientId() ? "Sync your data to your own Drive." : "Needs a one-time Google setup. You can do it later in Settings."}</span></div>
        ${dr.connected ? '<span class="small green">On</span>' : clientId() ? '<button class="sbtn grow-0" data-ob="google">Sign in</button>' : ""}</div>`;
      actions = `<button class="btn primary wide" data-ob="finish">Finish</button>`;
    }
    root.innerHTML = `<div class="ob"><div class="ob-top">${backBtn}${bar}</div><div class="ob-body">${body}</div><div class="ob-actions">${actions}</div></div>`;
    root.oninput = (e) => {
      const b = e.target.closest("[data-bal]");
      if (b) picks[b.dataset.bal].bal = b.value;
    };
    root.onchange = (e) => {
      const t = e.target.closest("[data-on]");
      if (t) {
        picks[t.dataset.on].on = t.checked;
        render8(root);
      }
    };
    root.onclick = async (e) => {
      const b = e.target.closest("[data-ob]");
      if (!b) return;
      const a = b.dataset.ob;
      if (a === "back") {
        step--;
        render8(root);
        return;
      }
      if (a === "restore") {
        commit((d) => {
          d.settings.onboarded = true;
        });
        return;
      }
      if (a === "bank") {
        openAccountForm();
        return;
      }
      if (a === "pin") {
        await setupPinSheet();
        render8(root);
        return;
      }
      if (a === "google") {
        try {
          await connect();
          toast("Connected to Google Drive");
        } catch (er) {
          toast(er.message);
        }
        render8(root);
        return;
      }
      if (a === "finish") {
        finish();
        return;
      }
      if (a === "skip") {
        step++;
        render8(root);
        return;
      }
      if (a === "next") {
        if (step === 1) {
          const n = root.querySelector("[name=name]").value.trim();
          commit((d) => {
            d.settings.name = n;
          });
        }
        if (step === 2) {
          for (const [name, p] of Object.entries(picks)) {
            if (p.bal && isNaN(parseMoney(p.bal))) {
              toast(`${name} balance should be a number`);
              return;
            }
          }
          commit((d) => {
            for (const [type, name] of QUICK) {
              const p = picks[name];
              if (!p.on || d.accounts.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
              d.accounts.push({ id: uid("acc"), type, name, nickname: "", last4: "", opening: p.bal ? parseMoney(p.bal) : 0, cardKind: null, limit: 0, dueDay: null, feePct: null, color: pickColor(name), archived: false, createdAt: (/* @__PURE__ */ new Date()).toISOString() });
            }
          });
          if (!state.data.accounts.length) {
            toast("Turn on at least one account");
            return;
          }
        }
        if (step === 3) {
          const v = root.querySelector("[name=budget]").value.trim();
          const amt = v ? parseMoney(v) : 0;
          if (isNaN(amt)) {
            toast("Budget should be a number");
            return;
          }
          commit((d) => {
            d.settings.monthlyBudget = amt;
            d.settings.budgetStartDay = Number(root.querySelector("[name=startDay]").value);
          });
        }
        step++;
        render8(root);
      }
    };
  }

  // js/app.js
  init_drive();
  init_ui();
  var TABS = [
    { key: "summary", label: "Summary", icon: "trend" },
    { key: "insights", label: "Insights", icon: "pie" },
    { key: "tuition", label: "Tuition", icon: "cap" },
    { key: "lend", label: "Lend", icon: "swap" },
    { key: "accounts", label: "Accounts", icon: "wallet" }
  ];
  var SECTIONS = {
    accounts: (root) => render(root),
    summary: (root) => render5(root),
    insights: (root) => render6(root),
    calendar: (root) => renderCalendar(root),
    report: (root) => renderReport(root),
    budgets: (root) => renderBudgets(root),
    goals: (root) => renderGoals(root),
    recurring: (root) => renderRecurring(root),
    settings: (root) => render7(root),
    welcome: (root) => render8(root),
    tuition: (root) => render3(root),
    student: (root, param) => renderStudent(root, param),
    lend: (root) => render4(root),
    history: (root) => render2(root)
  };
  var TAB_FOR = { history: "summary", student: "tuition", settings: "summary", calendar: "insights", report: "insights", budgets: "insights", goals: "insights", recurring: "insights" };
  function currentRoute() {
    const parts = location.hash.replace(/^#\/?/, "").split("/");
    return SECTIONS[parts[0]] ? parts[0] : "summary";
  }
  function routeParam() {
    return decodeURIComponent(location.hash.replace(/^#\/?/, "").split("/")[1] || "");
  }
  function renderNav(active) {
    const nav = document.getElementById("nav");
    nav.innerHTML = TABS.map((t) => `
    <a href="#/${t.key}" class="tab ${t.key === active ? "active" : ""}" ${t.key === active ? 'aria-current="page"' : ""}>
      <span class="tab-pill">${icon(t.icon, 22)}</span><span>${t.label}</span>
    </a>`).join("");
  }
  var lastRoute = null;
  function render9() {
    let route = currentRoute();
    if (route !== "welcome" && route !== "settings" && needsOnboarding()) {
      window.history.replaceState(null, "", "#/welcome");
      route = "welcome";
    }
    document.body.classList.toggle("ob-mode", route === "welcome");
    document.body.classList.toggle("no-fab", route === "settings");
    const key = route + "/" + routeParam();
    const main = document.getElementById("main");
    const keepScroll = key === lastRoute ? main.scrollTop : 0;
    SECTIONS[route](main, routeParam());
    renderNav(TAB_FOR[route] || route);
    applyPrivacy();
    main.scrollTop = keepScroll;
    if (key !== lastRoute) main.focus({ preventScroll: true });
    lastRoute = key;
  }
  function checkRecurring() {
    const n = processRecurring(todayISO());
    if (n) {
      toast(`Added ${n} repeating ${n === 1 ? "entry" : "entries"} for this month`);
      return;
    }
    const s = state.data.settings;
    if (s.remindRecurring === false || s.lastRecurringReminder === todayISO()) return;
    const t = /* @__PURE__ */ new Date();
    t.setDate(t.getDate() + 1);
    const tomorrow = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    const due = state.data.recurring.filter((r) => r.active && r.nextDate === tomorrow);
    if (!due.length) return;
    state.data.settings.lastRecurringReminder = todayISO();
    saveNow();
    setTimeout(() => toast(due.length === 1 ? `Tomorrow: ${due[0].note} (\u09F3${(due[0].amount / 100).toLocaleString("en-IN")}) will be added` : `Tomorrow: ${due.length} repeating entries will be added`, { ms: 6e3 }), 600);
  }
  function handleAddRoute() {
    if (location.hash.startsWith("#/add")) {
      window.history.replaceState(null, "", "#/summary");
      render9();
      setTimeout(() => openAdd(), 50);
      return true;
    }
    return false;
  }
  function promptPin(message) {
    return new Promise((resolve) => {
      const sh = openSheet({ title: "Enter PIN", body: `<form class="stack" novalidate><p class="muted small">${message}</p><input class="input pin-input" name="pin" type="password" inputmode="numeric" maxlength="4" autofocus aria-label="PIN"><button class="btn primary wide">Unlock</button></form>` });
      let done = false;
      sh.el.querySelector("form").onsubmit = (e) => {
        e.preventDefault();
        done = true;
        sh.close();
        resolve(e.target.pin.value);
      };
      sh.el.closest(".sheet-wrap").addEventListener("click", (e) => {
        if (e.target.closest("[data-close]") && !done) resolve(null);
      });
    });
  }
  async function notifyDigest() {
    var _a;
    const s = state.data.settings;
    if (!s.notify || !("Notification" in window) || Notification.permission !== "granted" || s.lastDigest === todayISO()) return;
    const items = reminders();
    if (!items.length) return;
    s.lastDigest = todayISO();
    saveNow();
    const text = items.slice(0, 3).map((x) => x.text.replace(/<[^>]+>/g, "")).join("\n");
    try {
      const reg = await ((_a = navigator.serviceWorker) == null ? void 0 : _a.getRegistration());
      if (reg) reg.showNotification("BrokeBoy", { body: text, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "digest" });
      else new Notification("BrokeBoy", { body: text, icon: "icons/icon-192.png" });
    } catch (e) {
    }
  }
  function init() {
    load();
    applyTheme();
    if (state.data.settings.hideOnOpen) state.data.settings.hideAmounts = true;
    onUnlock((pin) => {
      var _a;
      if (pin && ((_a = state.data.settings.drive) == null ? void 0 : _a.encrypt)) setKeyFromPin(pin);
    });
    setPinPrompt(promptPin);
    initDrive();
    sync.listeners.add(() => {
      const r = currentRoute();
      if (r === "settings" || r === "summary") render9();
    });
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      window.__bbInstall = e;
    });
    if (!handleAddRoute()) render9();
    checkRecurring();
    subscribe(() => render9());
    window.addEventListener("hashchange", () => {
      if (handleAddRoute()) return;
      closeTopSheet();
      render9();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeTopSheet();
    });
    document.getElementById("fab").addEventListener("click", () => openAdd());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") saveNow();
      else checkRecurring();
    });
    window.addEventListener("storage", (e) => {
      if (e.key && e.key.startsWith("brokeboy.data")) {
        load();
        render9();
      }
    });
    initLock();
    setTimeout(notifyDigest, 1500);
    if ("serviceWorker" in navigator && location.protocol === "https:") {
      navigator.serviceWorker.register("./sw.js").catch(() => {
      });
    }
    window.BrokeBoy = { state };
  }
  init();
})();
