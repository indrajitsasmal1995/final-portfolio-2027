/* Indrajit's agent: a small button at the bottom right of every page that opens a chat about
   his work. It answers only from his portfolio, case studies and resume, and shows how:
     1. it searches the corpus (assets/agent/corpus.json) here in the browser, with search.js,
        and shows what it found before anything is written,
     2. the server function (api/agent.js) writes the answer from those passages alone,
     3. every statement carries a numbered source that links to the exact section,
     4. a confidence band (High, Medium, Low) comes from checks on the answer, with the reasons.
   With no answer service (no key, or a local server without /api) it still shows the passages
   that match, as search results. The chat is kept for the visit (sessionStorage), so it is still
   there after following a source to another page. Styles: assets/agent/agent.css. */
(() => {
  "use strict";
  if (window.__agentChat) return;
  window.__agentChat = true;

  const V = "1";
  const CSS = "assets/agent/agent.css?v=" + V;
  const SEARCH = "assets/agent/search.js?v=" + V;
  const CORPUS = "assets/agent/corpus.json";
  const API = "/api/agent";
  const EMAIL = "indrajitsasmal32@gmail.com";
  const KEY = "agent.chat.v1";
  const WAIT_MS = 24000;
  const MAX_Q = 400;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const phone = () => matchMedia("(max-width: 600px)").matches;
  // Vercel serves pages without ".html"; a local server needs the file name
  const CLEAN = !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const PAGE = (location.pathname.split("/").pop() || "index").replace(/\.html$/, "") || "index";

  const STARTERS = {
    index: "What does Indrajit do today?",
    zbrain: "What did he design for ZBrain?",
    "ce-copilot": "What did CE CoPilot achieve?",
    "cash-app": "What did the cash app change?",
    "dhs-tutor": "What is DHS Tutor?",
    "design-system": "Why did he build a design system?",
  };
  const COMMON = ["What does Indrajit do today?", "What results has his work had?", "How does he design AI people can trust?", "Is he open to new roles?"];
  const starters = () => [...new Set([STARTERS[PAGE] || COMMON[0], ...COMMON])].slice(0, 4);

  const ICON = {
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    fresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.4 3.6a2 2 0 0 1 2.9 2.9L7.5 18.3 4 19l.7-3.5z"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 7v6"/><circle cx="12" cy="17" r=".6" fill="currentColor"/><circle cx="12" cy="12" r="9.5" stroke-width="2"/></svg>',
    dash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M7 12h10"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v11H4V10zM7 10l4-7a2.5 2.5 0 0 1 2.5 2.5V9h5.2a2 2 0 0 1 2 2.3l-1.3 8A2 2 0 0 1 17.4 21H7"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14V3h3v11zM17 14l-4 7a2.5 2.5 0 0 1-2.5-2.5V15H5.3a2 2 0 0 1-2-2.3l1.3-8A2 2 0 0 1 6.6 3H17"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M4 7l8 6 8-6"/></svg>',
    out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M8 7h9v9"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/></svg>',
  };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
  const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const say = (n) => words[n] || String(n);
  const secs = (ms) => (ms < 1000 ? "under a second" : (ms / 1000).toFixed(1) + "s");

  // ---------- saved chat ----------
  let state = { turns: [] };
  try { const s = JSON.parse(sessionStorage.getItem(KEY) || "null"); if (s && Array.isArray(s.turns)) state = s; } catch (e) {}
  const save = () => { try { state.turns = state.turns.slice(-12); sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };

  // ---------- the corpus, the search and whether answers are on ----------
  let idx = null, corpus = null, srcById = {}, ready = false, dataP = null;
  function loadScript(src) {
    return new Promise((res, rej) => {
      if (window.AgentSearch) return res();
      const s = document.createElement("script");
      s.src = src; s.async = true; s.onload = () => res(); s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  function ensureData() {
    if (!dataP) {
      dataP = (async () => {
        const health = await fetch(API, { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
        ready = !!health.ready;
        const [, c] = await Promise.all([loadScript(SEARCH), fetch(CORPUS + "?v=" + encodeURIComponent(health.version || V)).then((r) => r.json())]);
        corpus = c;
        srcById = Object.fromEntries(c.sources.map((s) => [s.id, s]));
        idx = window.AgentSearch.index(c);
      })().catch((e) => { dataP = null; throw e; });
    }
    return dataP;
  }

  // ---------- build the button and the panel ----------
  if (!document.querySelector('link[href^="assets/agent/agent.css"]')) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = CSS;
    document.head.appendChild(l);
  }
  const root = document.createElement("div");
  root.className = "ag-root";
  root.setAttribute("data-cursor-hide", "");
  root.innerHTML = `
    <button class="ag-launch" type="button" aria-expanded="false" aria-controls="ag-panel" aria-label="Ask my agent">
      <span class="ag-face" aria-hidden="true"></span><span class="ag-dot" aria-hidden="true"></span>
      <span class="ag-tip" aria-hidden="true">Ask my agent</span>
    </button>
    <section class="ag-panel" id="ag-panel" role="dialog" aria-label="Indrajit’s agent" data-lenis-prevent inert>
      <header class="ag-head">
        <span class="ag-avatar" aria-hidden="true"><span class="ag-face"></span><span class="ag-dot"></span></span>
        <div class="ag-who"><p class="ag-name">Indrajit’s agent</p><p class="ag-sub">Answers from his portfolio and resume</p></div>
        <button class="ag-icon ag-new" type="button" aria-label="New chat" title="New chat" hidden>${ICON.fresh}</button>
        <button class="ag-icon ag-close" type="button" aria-label="Close" title="Close">${ICON.close}</button>
      </header>
      <div class="ag-log"></div>
      <form class="ag-compose" novalidate>
        <div class="ag-field">
          <label class="ag-vh" for="ag-input">Your question</label>
          <textarea id="ag-input" rows="1" maxlength="${MAX_Q}" placeholder="Ask about his work or resume" autocomplete="off" enterkeyhint="send"></textarea>
          <button class="ag-send" type="submit" aria-label="Send" disabled>${ICON.send}</button>
        </div>
        <div class="ag-foot"><span>Answers come only from this site. Check the sources.</span><span class="ag-count" hidden></span></div>
      </form>
      <div class="ag-vh" aria-live="polite" data-role="status"></div>
    </section>`;
  document.body.appendChild(root);
  const $ = (s, el) => (el || root).querySelector(s);
  const launch = $(".ag-launch"), panel = $(".ag-panel"), log = $(".ag-log"), form = $(".ag-compose");
  const input = $("#ag-input"), send = $(".ag-send"), count = $(".ag-count"), status = $('[data-role="status"]'), btnNew = $(".ag-new");
  let busy = false, isOpen = false;

  // ---------- open and close ----------
  function lockPage(on) {
    if (!phone()) on = false;
    document.documentElement.style.overflow = on ? "hidden" : "";
    if (window.__lenis) on ? window.__lenis.stop() : window.__lenis.start();
  }
  function open() {
    if (isOpen) return;
    isOpen = true;
    root.classList.add("is-open");
    panel.inert = false;
    launch.setAttribute("aria-expanded", "true");
    launch.classList.remove("is-hint");
    lockPage(true);
    renderAll();
    setTimeout(() => input.focus({ preventScroll: true }), reduce ? 0 : 140);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.remove("is-open");
    panel.inert = true;
    launch.setAttribute("aria-expanded", "false");
    lockPage(false);
    launch.focus({ preventScroll: true });
  }
  launch.addEventListener("click", open);
  $(".ag-close").addEventListener("click", close);
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  btnNew.addEventListener("click", () => {
    if (busy) return;
    state.turns = [];
    save();
    rendered = false;
    renderAll();
    input.focus();
  });

  // Once a visit, the button says what it is; after following a source it offers the way back.
  const tip = $(".ag-tip");
  function hint(text, ms) {
    if (isOpen) return;
    tip.textContent = text;
    launch.classList.add("is-hint");
    setTimeout(() => { launch.classList.remove("is-hint"); setTimeout(() => { tip.textContent = "Ask my agent"; }, 400); }, ms);
  }
  try {
    if (sessionStorage.getItem("agent.back")) {
      sessionStorage.removeItem("agent.back");
      setTimeout(() => hint("Back to the chat", 4200), 900);
    } else if (!sessionStorage.getItem("agent.hinted")) {
      sessionStorage.setItem("agent.hinted", "1");
      setTimeout(() => hint("Ask my agent", 4200), 3500);
    }
  } catch (e) {}

  // ---------- writing a question ----------
  function fit() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 120) + "px";
    const n = input.value.length;
    count.hidden = n < MAX_Q - 80;
    count.textContent = n + " / " + MAX_Q;
    send.disabled = busy || !input.value.trim();
  }
  input.addEventListener("input", fit);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit")); }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value;
    if (!q.trim() || busy) return;
    input.value = "";
    fit();
    ask(q);
  });

  // ---------- drawing ----------
  let rendered = false;
  function renderAll() {
    btnNew.hidden = !state.turns.length;
    if (rendered) return;
    rendered = true;
    log.innerHTML = "";
    if (!state.turns.length) return log.appendChild(hello());
    // a chat from an earlier page: its sources need the corpus
    const note = document.createElement("p");
    note.className = "ag-note";
    note.textContent = "Loading the chat…";
    log.appendChild(note);
    ensureData().then(() => {
      log.innerHTML = "";
      state.turns.forEach((t) => log.appendChild(turnEl(t, false)));
      requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
    }).catch(() => { note.textContent = "The chat couldn’t load. Check your connection and try again."; rendered = false; });
  }

  function hello() {
    const n = corpus ? corpus.sources.filter((s) => s.kind === "Case study").length : 5;
    const el = document.createElement("div");
    el.className = "ag-hello";
    el.innerHTML = `
      <span class="ag-avatar" aria-hidden="true"><span class="ag-face"></span><span class="ag-dot"></span></span>
      <h2>Ask about Indrajit’s work</h2>
      <p>I’m his agent. I answer only from his portfolio, case studies and resume, show the source of every statement, and say how sure I am.</p>
      <ul class="ag-starters">${starters().map((q) => `<li><button type="button" class="ag-starter" data-ask="${esc(q)}"><span>${esc(q)}</span>${ICON.arrow}</button></li>`).join("")}</ul>
      <details class="ag-how-work"><summary>How I work ${ICON.chev.replace("<svg", '<svg width="12" height="12"')}</summary>
        <ol>
          <li>I search his homepage, ${say(n)} case studies and resume for passages that match your question.</li>
          <li>I write the answer from those passages only, with a source for every statement.</li>
          <li>I check each statement and number against its source, then rate my confidence High, Medium or Low, and say why.</li>
        </ol>
        <p style="margin:8px 0 0">I can still be wrong, so every source opens the exact section it came from.</p>
      </details>`;
    return el;
  }

  function passageMeta(id) {
    const p = idx && idx.byId.get(id);
    if (!p) return null;
    const s = srcById[p.src] || {};
    let text = p.text;
    if (p.section && text.startsWith(p.section + ".")) text = text.slice(p.section.length + 1).trim();
    text = text.replace(/^[^.]{0,140}\(continued[^)]*\)\.\s*/, "");
    const label = s.kind === "Case study" ? `Case study · <b>${esc(s.title)}</b>` : `<b>${esc(s.title)}</b>`;
    return { p, s, text, label, section: p.section || (p.src === "home" ? "Introduction" : s.title), plain: `${s.title}, ${p.section || "Introduction"}` };
  }
  function srcUrl(m) {
    if (m.s.kind === "Resume") return m.s.url;
    const f = m.s.url;
    const path = CLEAN ? (f === "index.html" ? "/" : "/" + f.replace(/\.html$/, "")) : f;
    return path + (m.p.anchor ? "#" + m.p.anchor : "");
  }

  // the steps, as data on the turn, so a saved chat shows the same steps
  function stepLi(s) {
    const li = document.createElement("li");
    li.className = "ag-step";
    li.dataset.state = s.state;
    li.dataset.key = s.key;
    const icon = s.state === "done" ? ICON.check : s.state === "warn" ? ICON.warn : s.state === "skip" ? ICON.dash : "";
    li.innerHTML = `<i aria-hidden="true">${icon}</i><span><b>${esc(s.text)}</b>${s.detail ? `<small>${esc(s.detail)}</small>` : ""}${s.tags && s.tags.length ? `<span class="ag-tags">${s.tags.map((t) => `<span class="ag-tag">${esc(t)}</span>`).join("")}</span>` : ""}</span>`;
    return li;
  }
  function stepsEl(turn, live) {
    const box = document.createElement("div");
    box.className = "ag-steps";
    const done = !live;
    box.innerHTML = `<button type="button" class="ag-steps-head" aria-expanded="${done ? "false" : "true"}" ${done ? "" : "disabled"}></button><ol ${done ? "hidden" : ""}></ol>`;
    const head = box.firstElementChild, list = box.lastElementChild;
    const setHead = (finished) => {
      head.innerHTML = finished
        ? `<span style="display:grid;place-items:center;width:16px;color:var(--ag-high)">${ICON.check.replace("<svg", '<svg width="14" height="14"')}</span><span>${turn.steps.length} steps · ${secs(turn.ms || 0)}</span>${ICON.chev.replace("<svg", '<svg class="ag-chev"')}`
        : `<span class="ag-head-spin" aria-hidden="true"></span><span>Working on it</span>`;
    };
    setHead(done);
    turn.steps.forEach((s) => list.appendChild(stepLi(s)));
    head.addEventListener("click", () => {
      const openNow = head.getAttribute("aria-expanded") !== "true";
      head.setAttribute("aria-expanded", String(openNow));
      list.hidden = !openNow;
    });
    const api = {
      el: box,
      add(key, st, text, detail, tags) {
        const s = { key, state: st, text, detail: detail || "", tags: tags || [] };
        turn.steps.push(s);
        list.appendChild(stepLi(s));
        follow();
      },
      set(key, st, text, detail, tags) {
        const s = turn.steps.find((x) => x.key === key);
        if (!s) return api.add(key, st, text, detail, tags);
        Object.assign(s, { state: st, text, detail: detail || "", tags: tags || [] });
        const old = list.querySelector(`[data-key="${key}"]`);
        const li = stepLi(s);
        li.style.animation = "none";
        old ? old.replaceWith(li) : list.appendChild(li);
      },
      finish() {
        setHead(true);
        head.disabled = false;
        head.setAttribute("aria-expanded", "false");
        list.hidden = true;
      },
    };
    return api;
  }

  function turnEl(turn, live) {
    const wrap = document.createElement("div");
    wrap.className = "ag-turn";
    wrap.style.cssText = "display:flex;flex-direction:column;gap:12px";
    const q = document.createElement("p");
    q.className = "ag-q";
    q.textContent = turn.q;
    const a = document.createElement("div");
    a.className = "ag-a";
    const steps = stepsEl(turn, live);
    a.appendChild(steps.el);
    wrap.append(q, a);
    wrap._steps = steps;
    wrap._a = a;
    if (!live) body(turn, a);
    return wrap;
  }

  // the answer, its confidence, its sources and what to do next
  function body(turn, a) {
    const r = turn.res;
    const hits = turn.hits || {};
    if (turn.mode === "answer" && r) {
      const cited = (r.cited || []).map(passageMeta).filter(Boolean);
      const text = document.createElement("div");
      text.className = "ag-text";
      text.innerHTML = answerHtml(r.answer, cited);
      a.appendChild(text);
      if (r.status === "off_topic") {
        a.appendChild(followups(starters().slice(0, 3)));
        return;
      }
      if (r.missing && (r.status === "partial" || r.status === "not_found")) {
        const n = document.createElement("p");
        n.className = "ag-note";
        n.innerHTML = `${ICON.info}<span><b style="color:var(--ag-ink);font-weight:600">Not in the sources:</b> ${esc(r.missing)}</span>`;
        a.appendChild(n);
      }
      if (r.confidence) a.appendChild(confEl(r.confidence));
      if (cited.length) a.appendChild(sourcesEl("Sources", cited, hits, (r.read || []).filter((id) => !r.cited.includes(id))));
      a.appendChild(actionsEl(turn));
      if (r.followups && r.followups.length) a.appendChild(followups(r.followups));
      return;
    }
    // search results only: answers are off, or the answer service failed
    const found = (turn.ids || []).slice(0, 3).map(passageMeta).filter(Boolean);
    const t = document.createElement("div");
    t.className = "ag-text";
    t.innerHTML = found.length
      ? `<p>${turn.mode === "search" ? "Written answers are switched off right now, so here is what his portfolio says that matches your question." : "Here is what his portfolio says that matches your question."} These are search results, not an answer, so they have no confidence score.</p>`
      : "<p>Nothing in his portfolio or resume matches that question.</p>";
    a.appendChild(t);
    if (found.length) a.appendChild(sourcesEl("Passages found", found, hits, []));
    if (turn.mode === "error") {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ag-retry";
      b.textContent = "Try again";
      b.dataset.ask = turn.q;
      a.appendChild(b);
    }
    a.appendChild(actionsEl(turn, true));
  }

  function answerHtml(text, cited) {
    const inline = (s) => esc(s).replace(/\s*\[(\d+)\]/g, (m, n) => {
      const c = cited[n - 1];
      return c ? `<button type="button" class="ag-cite" data-n="${n}" aria-label="Source ${n}: ${esc(c.plain)}" title="${esc(c.plain)}">${n}</button>` : "";
    });
    let html = "", list = false;
    String(text).split(/\n+/).map((l) => l.trim()).filter(Boolean).forEach((l) => {
      const bullet = /^[•·-]\s*/.test(l);
      const inner = inline(l.replace(/^[•·-]\s*/, ""));
      if (bullet) { if (!list) { html += "<ul>"; list = true; } html += `<li>${inner}</li>`; }
      else { if (list) { html += "</ul>"; list = false; } html += `<p>${inner}</p>`; }
    });
    return html + (list ? "</ul>" : "");
  }

  function confEl(c) {
    const el = document.createElement("div");
    el.className = "ag-conf";
    el.dataset.band = c.band;
    const fIcon = (f) => (f.ok ? ICON.check : ICON.warn);
    el.innerHTML = `
      <div class="ag-conf-row"><span class="ag-conf-label">Confidence</span><span class="ag-bars" aria-hidden="true"><span></span><span></span><span></span></span><span class="ag-band">${esc(c.band)}</span></div>
      <p class="ag-why">${esc(c.why)}</p>
      <details class="ag-how"><summary>How this is scored ${ICON.chev}</summary>
        <ul class="ag-factors">${(c.factors || []).map((f) => `<li class="${f.ok ? "is-ok" : "is-off"}"><i aria-hidden="true">${fIcon(f)}</i><span>${esc(f.label)}</span><em>${esc(f.value)}</em></li>`).join("")}</ul>
        <p>The band comes from checks on the answer, not from the model’s opinion of itself. It drops when a statement has no source, a number isn’t in the sources, or the sources cover only part of the question.</p>
      </details>`;
    return el;
  }

  function sourcesEl(title, metas, hits, unused) {
    const el = document.createElement("div");
    el.className = "ag-srcs";
    el.innerHTML = `<h3>${esc(title)}</h3><ol>${metas.map((m, i) => {
      const url = srcUrl(m);
      const resume = m.s.kind === "Resume";
      const here = !resume && m.s.id === (PAGE === "index" ? "home" : PAGE);
      const openLabel = resume ? "Open resume" : here ? "Go to section" : "Open section";
      return `<li class="ag-src" data-n="${i + 1}">
        <span class="ag-src-n" aria-hidden="true">${i + 1}</span>
        <div>
          <div class="ag-src-meta">${m.label}</div>
          <p class="ag-src-sec">${esc(m.section)}</p>
          <p class="ag-src-snip" data-full="${esc(m.text)}">${esc(window.AgentSearch.snippet(m.text, hits[m.p.id] || [], 260))}</p>
          <div class="ag-src-links">
            <a href="${esc(url)}" data-here="${here ? m.p.anchor || "" : ""}" ${here ? 'data-same="1"' : ""} ${resume ? 'target="_blank" rel="noopener"' : ""} data-src-link>${openLabel} ${ICON.out}</a>
            ${m.text.length > 260 ? `<button type="button" data-more aria-expanded="false">Read the passage</button>` : ""}
          </div>
        </div>
      </li>`;
    }).join("")}</ol>`;
    if (unused && unused.length) {
      const list = unused.map(passageMeta).filter(Boolean);
      if (list.length) {
        const d = document.createElement("details");
        d.className = "ag-unused";
        d.innerHTML = `<summary>Also read, not used (${list.length}) ${ICON.chev}</summary><ul>${list.map((m) => `<li>${esc(m.plain)}</li>`).join("")}</ul>`;
        el.appendChild(d);
      }
    }
    return el;
  }

  function actionsEl(turn, searchOnly) {
    const el = document.createElement("div");
    const r = turn.res || {};
    const mail = `mailto:${EMAIL}?subject=${encodeURIComponent("A question from your portfolio")}&body=${encodeURIComponent(`Hi Indrajit,\n\nI asked your portfolio agent: "${turn.q}"\n\n`)}`;
    el.className = "ag-actions";
    el.innerHTML = (searchOnly ? "" : `
      <button type="button" class="ag-icon" data-vote="up" aria-label="Helpful" title="Helpful" aria-pressed="${turn.fb === "up"}">${ICON.up}</button>
      <button type="button" class="ag-icon" data-vote="down" aria-label="Not helpful" title="Not helpful" aria-pressed="${turn.fb === "down"}">${ICON.down}</button>
      <button type="button" class="ag-icon" data-copy aria-label="Copy the answer with its sources" title="Copy">${ICON.copy}</button>`)
      + `<a class="ag-direct" href="${esc(mail)}">${ICON.mail} Ask Indrajit directly</a>`;
    el._turn = turn;
    if (r.status && turn.fb === "down" && turn.reason) el.dataset.done = "1";
    return el;
  }

  function followups(list) {
    const el = document.createElement("div");
    el.className = "ag-follow";
    el.innerHTML = list.map((q) => `<button type="button" data-ask="${esc(q)}">${esc(q)}</button>`).join("");
    return el;
  }

  function follow() {
    // keep the newest step in view while it works
    log.scrollTop = log.scrollHeight;
  }
  function showTurn(el) {
    // a long answer is read from its question down; a short one simply sits at the bottom
    const top = el.offsetTop - log.offsetTop - 12;
    const h = el.offsetHeight;
    log.scrollTo({ top: h > log.clientHeight ? top : log.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }

  // ---------- asking ----------
  function historyFor() {
    const h = [];
    state.turns.slice(0, -1).filter((t) => t.mode === "answer" && t.res && t.res.status !== "off_topic").slice(-3).forEach((t) => {
      h.push({ role: "user", text: t.q }, { role: "model", text: t.res.answer });
    });
    return h;
  }

  async function ask(raw) {
    const q = String(raw).replace(/\s+/g, " ").trim().slice(0, MAX_Q);
    if (!q || busy) return;
    busy = true;
    root.classList.add("is-busy");
    fit();
    if (!state.turns.length) log.innerHTML = "";
    rendered = true;
    const turn = { q, t: Date.now(), ids: [], hits: {}, steps: [], res: null, mode: null, ms: 0 };
    state.turns.push(turn);
    btnNew.hidden = false;
    const el = turnEl(turn, true);
    log.appendChild(el);
    follow();
    const steps = el._steps;
    const t0 = performance.now();
    status.textContent = "Working on it";

    steps.add("search", "run", "Searching his portfolio");
    try {
      await ensureData();
    } catch (e) {
      steps.set("search", "warn", "Couldn’t load his portfolio’s index", "Check your connection and try again.");
      turn.mode = "error";
      return done(turn, el, t0);
    }
    const prev = state.turns.length > 1 ? state.turns[state.turns.length - 2].q : null;
    const found = window.AgentSearch.search(idx, q, { prev });
    turn.ids = found.results.map((r) => r.id);
    found.results.forEach((r) => { if (r.hit && r.hit.length) turn.hits[r.id] = r.hit; });
    await wait(320);
    const nCase = corpus.sources.filter((s) => s.kind === "Case study").length;
    steps.set("search", "done", `Searched ${say(corpus.sources.length)} sources`, `${corpus.passages.length} passages from his homepage, ${say(nCase)} case studies and resume`);
    await wait(240);
    const bySrc = {};
    turn.ids.forEach((id) => { const p = idx.byId.get(id); const t = srcById[p.src].title; bySrc[t] = (bySrc[t] || 0) + 1; });
    const tags = Object.entries(bySrc).map(([t, n]) => (n > 1 ? `${t} ×${n}` : t));
    if (found.top === 0) steps.add("found", "warn", "Nothing matched closely", turn.ids.length ? "So it read his profile to see if that helps." : "", tags);
    else steps.add("found", "done", `Found ${say(turn.ids.length)} relevant passage${turn.ids.length === 1 ? "" : "s"}`, found.weak ? "Nothing matched closely, so it also read his profile." : "", tags);
    await wait(240);

    if (!ready) {
      steps.add("write", "skip", "Written answers are off right now", "Showing the passages instead.");
      turn.mode = "search";
      return done(turn, el, t0);
    }

    steps.add("write", "run", "Writing the answer from those passages only");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), WAIT_MS);
    let res, code = "";
    try {
      const r = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, ids: turn.ids, history: historyFor() }),
        signal: ctrl.signal,
      });
      res = await r.json().catch(() => null);
      if (!r.ok || !res || !res.answer) code = (res && res.error) || "upstream";
    } catch (e) {
      code = e && e.name === "AbortError" ? "timeout" : "network";
    } finally {
      clearTimeout(timer);
    }

    if (code) {
      const why = {
        busy: "The agent is busy right now.", "slow-down": "That’s a lot of questions in a minute. Try again shortly.",
        timeout: "It took too long to answer.", network: "Couldn’t reach the agent.", "not-configured": "Written answers are off right now.",
      }[code] || "Something went wrong writing the answer.";
      steps.set("write", "warn", "Couldn’t write an answer", why + (turn.ids.length ? " Showing the passages instead." : ""));
      turn.mode = code === "not-configured" ? "search" : "error";
      turn.err = code;
      return done(turn, el, t0);
    }

    turn.res = res;
    turn.mode = "answer";
    const model = res.meta && res.meta.model ? res.meta.model : "";
    const took = res.meta && res.meta.ms ? ", " + secs(res.meta.ms) : "";
    if (res.status === "off_topic") {
      steps.set("write", "done", "Not a question about his work", "So it didn’t answer from the passages.");
    } else {
      const nc = res.cited.length, nr = res.read.length;
      steps.set("write", "done", res.status === "not_found" ? "The passages don’t answer this" : `Wrote the answer from ${say(nc)} of ${say(nr)} passages`, (model ? model : "") + took);
      await wait(200);
      const c = res.checks || {};
      const parts = [`${c.cited} of ${c.statements} statement${c.statements === 1 ? "" : "s"} cite a source`];
      if (c.numbers) parts.push(`${c.numbersMatched} of ${c.numbers} number${c.numbers === 1 ? "" : "s"} found in the sources`);
      if (c.invalidCitations) parts.push(`${c.invalidCitations} citation${c.invalidCitations === 1 ? "" : "s"} to nothing removed`);
      const clean = c.statements > 0 && c.cited === c.statements && c.numbersMatched === c.numbers;
      steps.add("check", clean ? "done" : "warn", "Checked every statement against its source", parts.join(" · "));
      await wait(200);
      if (res.confidence) steps.add("score", "done", `Rated confidence ${res.confidence.band}`, "From the checks, not the model’s own opinion");
    }
    done(turn, el, t0);
  }

  function done(turn, el, t0) {
    turn.ms = Math.round(performance.now() - t0);
    el._steps.finish();
    body(turn, el._a);
    busy = false;
    root.classList.remove("is-busy");
    fit();
    save();
    const r = turn.res;
    status.textContent = turn.mode === "answer" && r
      ? (r.status === "off_topic" ? r.answer : `Answer ready. Confidence ${r.confidence ? r.confidence.band : "not rated"}.`)
      : "Search results ready.";
    requestAnimationFrame(() => showTurn(el));
  }

  // ---------- clicks inside the chat ----------
  function hot(scope, n, on) {
    scope.querySelectorAll(`.ag-src[data-n="${n}"], .ag-cite[data-n="${n}"]`).forEach((x) => x.classList.toggle("is-hot", on));
  }
  log.addEventListener("mouseover", (e) => {
    const c = e.target.closest(".ag-cite, .ag-src");
    if (c) hot(c.closest(".ag-a"), c.dataset.n, true);
  });
  log.addEventListener("mouseout", (e) => {
    const c = e.target.closest(".ag-cite, .ag-src");
    if (c && !c.contains(e.relatedTarget)) hot(c.closest(".ag-a"), c.dataset.n, false);
  });
  log.addEventListener("click", (e) => {
    const t = e.target;
    const askBtn = t.closest("[data-ask]");
    if (askBtn) { if (!busy) ask(askBtn.dataset.ask); return; }
    const cite = t.closest(".ag-cite");
    if (cite) {
      const scope = cite.closest(".ag-a");
      const card = scope.querySelector(`.ag-src[data-n="${cite.dataset.n}"]`);
      if (card) {
        card.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
        hot(scope, cite.dataset.n, true);
        setTimeout(() => hot(scope, cite.dataset.n, false), 1600);
      }
      return;
    }
    const more = t.closest("[data-more]");
    if (more) {
      const card = more.closest(".ag-src"), snip = card.querySelector(".ag-src-snip");
      const openNow = more.getAttribute("aria-expanded") !== "true";
      if (!snip.dataset.short) snip.dataset.short = snip.textContent;
      snip.textContent = openNow ? snip.dataset.full : snip.dataset.short;
      card.classList.toggle("is-open", openNow);
      more.setAttribute("aria-expanded", String(openNow));
      more.textContent = openNow ? "Show less" : "Read the passage";
      return;
    }
    const link = t.closest("[data-src-link]");
    if (link) {
      if (link.dataset.same) {
        e.preventDefault();
        const target = link.dataset.here ? document.getElementById(link.dataset.here) : null;
        if (phone()) close();
        if (target) window.__lenis ? window.__lenis.scrollTo(target, { offset: -90 }) : target.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
        else window.__lenis ? window.__lenis.scrollTo(0) : scrollTo({ top: 0, behavior: "smooth" });
      } else if (!link.target) {
        try { sessionStorage.setItem("agent.back", "1"); } catch (err) {}
      }
      return;
    }
    const vote = t.closest("[data-vote]");
    if (vote) {
      const bar = vote.closest(".ag-actions"), turn = bar._turn || turnOf(bar);
      if (!turn || turn.fb) return;
      turn.fb = vote.dataset.vote;
      bar.querySelectorAll("[data-vote]").forEach((b) => b.setAttribute("aria-pressed", String(b === vote)));
      if (turn.fb === "up") { sendFeedback(turn); flash(bar, "Thanks for the feedback."); }
      else {
        const why = document.createElement("div");
        why.className = "ag-why-down";
        why.innerHTML = `<span>What was wrong?</span>${["Not what I asked", "Something’s wrong", "Missing detail"].map((r) => `<button type="button" data-reason="${esc(r)}">${esc(r)}</button>`).join("")}`;
        bar.after(why);
      }
      save();
      return;
    }
    const reason = t.closest("[data-reason]");
    if (reason) {
      const row = reason.closest(".ag-why-down"), bar = row.previousElementSibling, turn = bar && (bar._turn || turnOf(bar));
      if (turn) { turn.reason = reason.dataset.reason; sendFeedback(turn); save(); }
      row.innerHTML = "<span>Thanks. That helps Indrajit improve the agent.</span>";
      return;
    }
    const copy = t.closest("[data-copy]");
    if (copy) {
      const bar = copy.closest(".ag-actions"), turn = bar._turn || turnOf(bar);
      if (!turn || !turn.res) return;
      const metas = (turn.res.cited || []).map(passageMeta).filter(Boolean);
      const text = turn.res.answer + (metas.length ? "\n\nSources\n" + metas.map((m, i) => `[${i + 1}] ${m.plain}: ${new URL(srcUrl(m), location.href).href}`).join("\n") : "");
      const ok = () => flash(bar, "Copied");
      navigator.clipboard && navigator.clipboard.writeText(text).then(ok, () => {});
    }
  });
  function turnOf(bar) {
    const turns = [...log.querySelectorAll(".ag-turn")];
    const i = turns.indexOf(bar.closest(".ag-turn"));
    return i >= 0 ? state.turns[i] : null;
  }
  function flash(bar, text) {
    let s = bar.querySelector(".ag-flash");
    if (!s) { s = document.createElement("span"); s.className = "ag-flash"; s.style.cssText = "font-size:12.5px;color:var(--ag-mute);margin-left:6px"; bar.insertBefore(s, bar.querySelector(".ag-direct")); }
    s.textContent = text;
    clearTimeout(s._t);
    s._t = setTimeout(() => { s.textContent = ""; }, 1800);
  }
  function sendFeedback(turn) {
    if (!ready || !turn.res) return;
    fetch(API, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feedback: { vote: turn.fb, reason: turn.reason || "", q: turn.q, status: turn.res.status, band: turn.res.confidence ? turn.res.confidence.band : "" } }),
    }).catch(() => {});
  }
})();
