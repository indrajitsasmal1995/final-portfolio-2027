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

  const V = "5";
  const CSS = "assets/agent/agent.css?v=3";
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

  // Small talk is answered here at once: no search, no sources, no confidence. Only a question about
  // his work goes to the passages.
  const norm = (q) => String(q).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim().replace(/\s*\b(please|pls)$/, "");
  const CHAT = [
    ["hello", /^(hi|hello|hey|hiya|yo|namaste|(hey|hello|hi) there|good (morning|afternoon|evening))( agent)?$/],
    ["thanks", /^((ok(ay)?|great|cool|perfect|awesome|nice) )?(thanks|thank you|thank you so much|thanks a lot|many thanks|thx|ty|cheers)( agent)?$/],
    ["ack", /^(ok|okay|k|cool|nice|great|perfect|awesome|got it|alright|fine|sure|wow|interesting|makes sense|good|i see|understood|noted)$/],
    ["bye", /^(bye|goodbye|good bye|see you|see ya|that's all|that's it|nothing else|no thanks|no thank you)$/],
    ["who", /^(who are you|what are you|what can you do|what do you do|how do you work|how does this work|what is this|are you (a bot|an ai|ai|human|real|indrajit)|is this (a bot|ai|indrajit)|are you chatgpt)$/],
    ["sure", /^(are you sure|is that (right|correct|true|accurate)|really|how sure are you|can i trust (this|that|it|you)|is this (right|correct|true|accurate))$/],
  ];
  const VOTE_FIX = /\b(by mistake|by accident|accidentally|mis ?clicked|wrong button)\b|\b(undo|remove|clear|take back|change|reset)\b.{0,24}\b(rating|vote|thumbs?|feedback)\b|\b(marked|rated|clicked|pressed|tapped|gave)\b.{0,24}\b(wrong|down|bad|not helpful|thumbs down)\b/;
  const WAS_RIGHT = /\b(was|is|it's) (correct|right|helpful|accurate|good|fine)\b|\bhelped\b/;
  function smallTalk(q) {
    const s = norm(q);
    if (VOTE_FIX.test(s)) return { kind: "vote", right: WAS_RIGHT.test(s) };
    if (s.split(" ").length > 7) return null;
    const hit = CHAT.find(([, re]) => re.test(s));
    return hit ? { kind: hit[0] } : null;
  }

  // What went wrong, in two parts: what happened, and what to do
  const ERRORS = {
    network: ["Couldn’t reach the agent.", "Check your connection, then try again."],
    timeout: ["The answer took too long.", "The model is slow right now. Try again in a moment."],
    busy: ["The agent is busy.", "Many people are asking at once. Try again in a minute."],
    "slow-down": ["That’s a lot of questions in a minute.", "Wait a moment, then try again."],
    index: ["Couldn’t load his portfolio.", "Check your connection, then try again."],
    upstream: ["Something went wrong writing the answer.", "Try again, or read the matching sections below."],
    off: ["Written answers are off right now.", "These parts of his portfolio match your question."],
  };
  const lowerFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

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
    none: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20M8 8.5l5 4M13 8.5l-5 4"/></svg>',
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

  // the steps, as data on the turn, so a saved chat shows the same steps. While it works, one line
  // says what it is doing; when it is done, "Worked for 2.4s" opens the full list.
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
    box.innerHTML = `<button type="button" class="ag-steps-head" aria-expanded="false"></button><ol hidden></ol>`;
    const head = box.firstElementChild, list = box.lastElementChild;
    let finished = !live;
    const draw = () => {
      head.disabled = !finished;
      if (finished) {
        const warn = turn.steps.some((s) => s.state === "warn");
        head.innerHTML = `${warn ? `<span class="ag-head-warn">${ICON.warn}</span>` : ""}<span>Worked for ${secs(turn.ms || 0)}</span>${ICON.chev.replace("<svg", '<svg class="ag-chev"')}`;
      } else {
        const now = [...turn.steps].reverse().find((s) => s.state === "run") || turn.steps[turn.steps.length - 1];
        head.innerHTML = `<span class="ag-head-spin" aria-hidden="true"></span><span class="ag-live">${esc(now ? now.text : "Starting")}</span>`;
      }
    };
    turn.steps.forEach((s) => list.appendChild(stepLi(s)));
    draw();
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
        draw();
        follow();
      },
      set(key, st, text, detail, tags) {
        const s = turn.steps.find((x) => x.key === key);
        if (!s) return api.add(key, st, text, detail, tags);
        Object.assign(s, { state: st, text, detail: detail || "", tags: tags || [] });
        const old = list.querySelector(`[data-key="${key}"]`);
        old ? old.replaceWith(stepLi(s)) : list.appendChild(stepLi(s));
        draw();
      },
      finish() { finished = true; draw(); },
    };
    return api;
  }

  function turnEl(turn, live) {
    const wrap = document.createElement("div");
    wrap.className = "ag-turn";
    const q = document.createElement("p");
    q.className = "ag-q";
    q.textContent = turn.q;
    const a = document.createElement("div");
    a.className = "ag-a";
    wrap._turn = turn;
    wrap.append(q, a);
    wrap._a = a;
    if (turn.mode === "chat") { body(turn, a); return wrap; }
    const steps = stepsEl(turn, live);
    a.appendChild(steps.el);
    wrap._steps = steps;
    if (!live) body(turn, a);
    return wrap;
  }

  // Each reply is one of these states:
  //   chat        small talk, answered here: one line, maybe a few questions to ask
  //   answered    the answer, its numbered sources, the confidence pill, next questions
  //   partial     the same, with one line on what the portfolio doesn't cover
  //   not_found   nothing in the portfolio answers it: said plainly, no pill, other questions to ask
  //   off_topic   not about his work: one line and the starter questions
  //   search      written answers are off: the passages that match
  //   error       the answer failed: what happened, Try again, and the passages that match
  function body(turn, a) {
    const r = turn.res;
    const hits = turn.hits || {};
    const add = (cls, html) => { const el = document.createElement("div"); el.className = cls; el.innerHTML = html; a.appendChild(el); return el; };
    if (turn.mode === "chat") {
      add("ag-text", `<p>${linkMail(turn.say)}</p>`);
      if (turn.chips && turn.chips.length) a.appendChild(chipsEl(turn.chips));
      return;
    }
    if (turn.mode === "answer" && r) {
      const cited = (r.cited || []).map(passageMeta).filter(Boolean);
      if (r.status === "off_topic") {
        add("ag-text", `<p>${esc(r.answer)}</p>`);
        a.appendChild(chipsEl(starters().slice(0, 3), "Try asking"));
        return;
      }
      if (r.status === "not_found") {
        const m = String(r.answer).match(/^(.+?[.!?])(\s+[\s\S]*)?$/) || [null, r.answer, ""];
        add("ag-empty", `<i aria-hidden="true">${ICON.none}</i><div><p class="ag-empty-t">${esc(m[1].replace(/\[\d+\]/g, ""))}</p><p class="ag-empty-s">I answer only from his portfolio, case studies and resume, so I won’t guess.</p></div>`);
        if (m[2] && m[2].trim() && cited.length) {
          add("ag-text", `<p class="ag-label">Closest it covers</p>${answerHtml(m[2].trim(), cited)}`);
          a.appendChild(sourcesEl(cited, hits));
        }
        mockNote(a, r);
        a.appendChild(footEl(turn));
        if (r.followups && r.followups.length) a.appendChild(chipsEl(r.followups, "Try asking"));
        return;
      }
      add("ag-text", answerHtml(r.answer, cited));
      if (r.status === "partial" && r.missing) add("ag-gap", `<b>Not covered:</b> ${esc(lowerFirst(r.missing))}`);
      if (cited.length) a.appendChild(sourcesEl(cited, hits));
      mockNote(a, r);
      a.appendChild(footEl(turn));
      if (r.followups && r.followups.length) a.appendChild(chipsEl(r.followups));
      return;
    }
    // no written answer: answers are off, or this one failed
    const found = (turn.ids || []).slice(0, 3).map(passageMeta).filter(Boolean);
    const off = turn.mode === "search";
    const e = off && !found.length ? ["Written answers are off right now.", "Nothing in his portfolio matches that question."] : ERRORS[turn.err] || ERRORS[off ? "off" : "upstream"];
    add("ag-alert" + (off ? " is-info" : ""), `<i aria-hidden="true">${off ? ICON.info : ICON.warn}</i><p><b>${esc(e[0])}</b> ${esc(e[1])}</p>`
      + (off ? "" : `<button type="button" class="ag-retry" data-retry>Try again</button>`));
    if (found.length) {
      if (!off) add("ag-label", "Meanwhile, these parts of his portfolio match");
      a.appendChild(sourcesEl(found, hits));
    }
  }
  function chipsEl(list, label) {
    const el = document.createElement("div");
    el.className = "ag-follow";
    el.innerHTML = (label ? `<span class="ag-label">${esc(label)}</span>` : "")
      + list.map((q) => `<button type="button" class="ag-chip" data-ask="${esc(q)}">${esc(q)}</button>`).join("");
    return el;
  }
  function mockNote(a, r) {
    if (!r.meta || r.meta.model !== "mock") return;
    const n = document.createElement("p");
    n.className = "ag-mock";
    n.textContent = "Local test: a stand-in reply, not written by the model.";
    a.appendChild(n);
  }
  const linkMail = (t) => esc(t).replace(esc(EMAIL), `<a class="ag-link" href="mailto:${EMAIL}">${EMAIL}</a>`);

  function answerHtml(text, cited) {
    const inline = (s) => esc(s).replace(/\s*\[(\d+)\]/g, (m, n) => {
      const c = cited[n - 1];
      return c ? `<button type="button" class="ag-cite" data-n="${n}" aria-label="Source ${n}: ${esc(c.plain)}">${n}</button>` : "";
    });
    let html = "", list = false;
    String(text).replace(/\s+•\s+/g, "\n• ").split(/\n+/).map((l) => l.trim()).filter(Boolean).forEach((l) => {
      const bullet = /^[•·-]\s*/.test(l);
      const inner = inline(l.replace(/^[•·-]\s*/, ""));
      if (bullet) { if (!list) { html += "<ul>"; list = true; } html += `<li>${inner}</li>`; }
      else { if (list) { html += "</ul>"; list = false; } html += `<p>${inner}</p>`; }
    });
    return html + (list ? "</ul>" : "");
  }

  // numbered source pills; one opens at a time, with the passage and a link to its section
  function sourcesEl(metas, hits) {
    const el = document.createElement("div");
    el.className = "ag-srcs";
    // the page's name, or its section when the page appears twice; only the section when every
    // source is from the same page
    const titles = metas.map((m) => m.s.title);
    const onePage = new Set(titles).size === 1 && metas.length > 1;
    const sec = (m) => (m.p.anchor === "top" || m.section.startsWith(m.s.title + ":") ? "Overview" : m.section);
    el.innerHTML = `<div class="ag-src-row">${metas.map((m, i) => {
      const twice = titles.filter((t) => t === m.s.title).length > 1;
      const label = onePage ? sec(m) : twice ? `${m.s.title} · ${sec(m)}` : m.s.title;
      return `<button type="button" class="ag-sp" data-n="${i + 1}" aria-expanded="false" title="${esc(m.plain)}"><span class="ag-sp-n">${i + 1}</span><span class="ag-sp-t">${esc(label)}</span></button>`;
    }).join("")}</div><div class="ag-src-open" hidden></div>`;
    el._metas = metas;
    el._hits = hits;
    return el;
  }
  function openSource(srcs, n, force) {
    const box = srcs.querySelector(".ag-src-open");
    const same = box.dataset.n === String(n) && !box.hidden;
    srcs.querySelectorAll(".ag-sp").forEach((b) => b.setAttribute("aria-expanded", "false"));
    if (same && !force) { box.hidden = true; box.dataset.n = ""; return; }
    const m = srcs._metas[n - 1];
    if (!m) return;
    const resume = m.s.kind === "Resume";
    const here = !resume && m.s.id === (PAGE === "index" ? "home" : PAGE);
    const label = resume ? "Open resume" : here ? "Go to section" : "Open section";
    box.innerHTML = `
      <div class="ag-src-meta">${m.label}</div>
      <p class="ag-src-sec">${esc(m.section)}</p>
      <p class="ag-src-snip">${esc(window.AgentSearch.snippet(m.text, srcs._hits[m.p.id] || [], 280))}</p>
      <a class="ag-textbtn" href="${esc(srcUrl(m))}" data-src-link ${here ? `data-same="1" data-here="${esc(m.p.anchor || "")}"` : ""} ${resume ? 'target="_blank" rel="noopener"' : ""}>${label} ${ICON.out}</a>`;
    box.dataset.n = String(n);
    box.hidden = false;
    const pill = srcs.querySelector(`.ag-sp[data-n="${n}"]`);
    if (pill) pill.setAttribute("aria-expanded", "true");
    box.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }

  let tipN = 0;
  function footEl(turn) {
    const r = turn.res || {};
    const c = r.confidence;
    const el = document.createElement("div");
    el.className = "ag-foot-row";
    const mail = `mailto:${EMAIL}?subject=${encodeURIComponent("A question from your portfolio")}&body=${encodeURIComponent(`Hi Indrajit,\n\nI asked your portfolio agent: "${turn.q}"\n\n`)}`;
    const id = "ag-tip-" + ++tipN;
    const checks = c && c.factors ? c.factors.filter((f) => f.key === "cited" || f.key === "numbers").map((f) => `${f.value} ${f.key === "cited" ? "statements cited" : "numbers matched"}`).join(" · ") : "";
    const none = r.status === "not_found";
    el.innerHTML = (c && !none ? `
      <span class="ag-pillwrap">
        <button type="button" class="ag-pill" data-band="${esc(c.band)}" aria-describedby="${id}" aria-label="Confidence ${esc(c.band)}"><span class="ag-bars" aria-hidden="true"><span></span><span></span><span></span></span>${esc(c.band)}</button>
        <span class="ag-tip2" role="tooltip" id="${id}"><b>${esc(c.band)} confidence.</b> ${esc(c.why)}${checks ? `<small>${esc(checks)}</small>` : ""}</span>
      </span>` : "")
      + (r.status === "not_found" || (c && c.band === "Low") ? `<a class="ag-textbtn ag-direct" href="${esc(mail)}">Ask Indrajit directly</a>` : "")
      + `<span class="ag-acts">
        <button type="button" class="ag-icon" data-vote="up" aria-label="Helpful" title="Helpful (click again to clear)" aria-pressed="${turn.fb === "up"}">${ICON.up}</button>
        <button type="button" class="ag-icon" data-vote="down" aria-label="Not helpful" title="Not helpful (click again to clear)" aria-pressed="${turn.fb === "down"}">${ICON.down}</button>
        ${none ? "" : `<button type="button" class="ag-icon" data-copy aria-label="Copy the answer with its sources" title="Copy">${ICON.copy}</button>`}
      </span>`;
    el._turn = turn;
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
    const talk = smallTalk(q);
    if (talk) return chatTurn(q, talk);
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
      turn.err = "index";
      return done(turn, el, t0);
    }
    const before = state.turns.slice(0, -1).reverse().find((t) => t.mode !== "chat");
    const prev = before ? before.q : null;
    const found = window.AgentSearch.search(idx, q, { prev });
    turn.ids = found.results.map((r) => r.id);
    found.results.forEach((r) => { if (r.hit && r.hit.length) turn.hits[r.id] = r.hit; });
    await wait(180);
    const nCase = corpus.sources.filter((s) => s.kind === "Case study").length;
    steps.set("search", "done", `Searched ${say(corpus.sources.length)} sources`, `${corpus.passages.length} passages from his homepage, ${say(nCase)} case studies and resume`);
    await wait(140);
    const bySrc = {};
    turn.ids.forEach((id) => { const p = idx.byId.get(id); const t = srcById[p.src].title; bySrc[t] = (bySrc[t] || 0) + 1; });
    const tags = Object.entries(bySrc).map(([t, n]) => (n > 1 ? `${t} ×${n}` : t));
    if (found.top === 0) steps.add("found", "warn", "Nothing matched closely", turn.ids.length ? "So it read his profile to see if that helps." : "", tags);
    else steps.add("found", "done", `Found ${say(turn.ids.length)} relevant passage${turn.ids.length === 1 ? "" : "s"}`, found.weak ? "Nothing matched closely, so it also read his profile." : "", tags);
    await wait(140);

    if (!ready) {
      steps.add("write", "skip", "Written answers are off right now", "Showing the passages instead.");
      turn.mode = "search";
      return done(turn, el, t0);
    }

    steps.add("write", "run", "Writing the answer from those passages only");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), WAIT_MS);
    let res, code = "";
    // a dropped connection gets one more try before the visitor hears about it
    for (let attempt = 0; attempt < 2; attempt++) {
      code = "";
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
      }
      if (code !== "network") break;
      await wait(700);
    }
    clearTimeout(timer);

    if (code) {
      const e = ERRORS[code === "not-configured" ? "off" : code] || ERRORS.upstream;
      steps.set("write", "warn", "Couldn’t write an answer", e[0] + (turn.ids.length ? " Showing the passages instead." : ""));
      turn.mode = code === "not-configured" ? "search" : "error";
      turn.err = code === "not-configured" ? "off" : ERRORS[code] ? code : "upstream";
      return done(turn, el, t0);
    }

    turn.res = res;
    turn.mode = "answer";
    const model = res.meta && res.meta.model ? ({ mock: "local stand-in, not the model", none: "in the case study’s own words, no model needed" })[res.meta.model] || res.meta.model : "";
    const took = res.meta && res.meta.ms ? ", " + secs(res.meta.ms) : "";
    if (res.status === "off_topic") {
      steps.set("write", "done", "Not a question about his work", "So it didn’t answer from the passages.");
    } else {
      const nc = res.cited.length, nr = res.read.length;
      steps.set("write", "done", res.status === "not_found" ? "The passages don’t answer this" : `Wrote the answer from ${say(nc)} of ${say(nr)} passages`, (model ? model : "") + took);
      const c = res.checks || {};
      const parts = [`${c.cited} of ${c.statements} statement${c.statements === 1 ? "" : "s"} cite a source`];
      if (c.numbers) parts.push(`${c.numbersMatched} of ${c.numbers} number${c.numbers === 1 ? "" : "s"} found in the sources`);
      if (c.invalidCitations) parts.push(`${c.invalidCitations} citation${c.invalidCitations === 1 ? "" : "s"} to nothing removed`);
      const clean = c.statements > 0 && c.cited === c.statements && c.numbersMatched === c.numbers;
      steps.add("check", clean ? "done" : "warn", "Checked every statement against its source", parts.join(" · "));
      if (res.confidence) steps.add("score", "done", `Rated confidence ${res.confidence.band}`, "From the checks, not the model’s own opinion");
    }
    done(turn, el, t0);
  }

  function lastAnswer() {
    return [...state.turns].reverse().find((t) => t.mode === "answer" && t.res && t.res.status !== "off_topic");
  }
  function chatReply(talk) {
    const last = lastAnswer();
    const asked = new Set(state.turns.map((t) => t.q.toLowerCase()));
    const fresh = (list) => list.filter((x) => !asked.has(x.toLowerCase())).slice(0, 3);
    const next = () => { const f = fresh((last && last.res.followups) || []); return f.length ? f : fresh(starters()); };
    if (talk.kind === "vote") {
      const t = [...state.turns].reverse().find((x) => x.mode === "answer" && x.fb);
      if (!t && !(talk.right && last)) return { say: "There’s no rating to change. You can rate any answer with the thumbs under it." };
      const target = t || last, was = target.fb;
      target.fb = talk.right ? "up" : null;
      target.reason = "";
      sendFeedback(target, talk.right ? "up" : "clear");
      refreshVotes(target);
      save();
      return { say: talk.right ? (was === "up" ? "It’s already marked helpful. Thanks." : "No problem. I’ve changed your rating on that answer to helpful.") : "No problem. I’ve cleared your rating on that answer." };
    }
    if (talk.kind === "hello") return { say: "Hi. Ask me anything about Indrajit’s work, case studies or resume.", chips: fresh(starters()) };
    if (talk.kind === "thanks") return { say: "You’re welcome. Anything else about his work?", chips: next() };
    if (talk.kind === "ack") return { say: "Anything else you’d like to know about his work?", chips: next() };
    if (talk.kind === "bye") return { say: `Thanks for stopping by. You can reach Indrajit at ${EMAIL}.` };
    if (talk.kind === "who") return { say: "I’m Indrajit’s agent, an AI assistant on his site, not Indrajit himself. I answer only from his portfolio, case studies and resume, show the source of every statement, and say how sure I am.", chips: fresh(starters()) };
    if (talk.kind === "sure") {
      const c = last && last.res.confidence;
      return { say: c && last.res.status !== "not_found"
        ? `I rated the last answer ${c.band}. ${c.why} Open its numbered sources to check each statement.`
        : "Every answer shows its sources, so you can check each statement where it came from." };
    }
    return { say: "Ask me anything about Indrajit’s work, case studies or resume.", chips: fresh(starters()) };
  }
  function chatTurn(q, talk) {
    if (!state.turns.length) log.innerHTML = "";
    rendered = true;
    const r = chatReply(talk);
    const turn = { q, t: Date.now(), mode: "chat", say: r.say, chips: r.chips || [], steps: [], ms: 0 };
    state.turns.push(turn);
    btnNew.hidden = false;
    const el = turnEl(turn, false);
    log.appendChild(el);
    save();
    status.textContent = r.say;
    requestAnimationFrame(() => showTurn(el));
  }
  function refreshVotes(turn) {
    const el = [...log.querySelectorAll(".ag-turn")].find((x) => x._turn === turn);
    if (!el) return;
    el.querySelectorAll("[data-vote]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vote === turn.fb)));
    const row = el.querySelector(".ag-why-down");
    if (row) row.remove();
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
    const e = ERRORS[turn.err] || ERRORS.upstream;
    status.textContent = turn.mode === "answer" && r
      ? (r.status === "off_topic" ? r.answer : r.status === "not_found" ? "His portfolio doesn’t cover that." : `Answer ready. Confidence ${r.confidence ? r.confidence.band : "not rated"}.`)
      : turn.mode === "search" ? "Written answers are off. Showing matching passages." : `${e[0]} ${e[1]}`;
    requestAnimationFrame(() => showTurn(el));
  }

  // ---------- clicks inside the chat ----------
  function hot(scope, n, on) {
    if (scope) scope.querySelectorAll(`.ag-sp[data-n="${n}"], .ag-cite[data-n="${n}"]`).forEach((x) => x.classList.toggle("is-hot", on));
  }
  log.addEventListener("mouseover", (e) => {
    const c = e.target.closest(".ag-cite, .ag-sp");
    if (c) hot(c.closest(".ag-a"), c.dataset.n, true);
  });
  log.addEventListener("mouseout", (e) => {
    const c = e.target.closest(".ag-cite, .ag-sp");
    if (c && !c.contains(e.relatedTarget)) hot(c.closest(".ag-a"), c.dataset.n, false);
  });
  document.addEventListener("click", (e) => {
    // a tapped confidence pill shows its reason until the next tap elsewhere
    root.querySelectorAll(".ag-pillwrap.is-on").forEach((w) => { if (!w.contains(e.target)) w.classList.remove("is-on"); });
  });
  log.addEventListener("click", (e) => {
    const t = e.target;
    const askBtn = t.closest("[data-ask]");
    if (askBtn) { if (!busy) ask(askBtn.dataset.ask); return; }
    const retry = t.closest("[data-retry]");
    if (retry) {
      const el = retry.closest(".ag-turn"), turn = el && el._turn;
      if (!turn || busy) return;
      state.turns = state.turns.filter((x) => x !== turn);
      el.remove();
      ask(turn.q);
      return;
    }
    const pill = t.closest(".ag-pill");
    if (pill) { pill.parentElement.classList.toggle("is-on"); return; }
    const cite = t.closest(".ag-cite, .ag-sp");
    if (cite) {
      const srcs = cite.closest(".ag-a").querySelector(".ag-srcs");
      if (srcs) openSource(srcs, Number(cite.dataset.n), cite.classList.contains("ag-cite"));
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
      const bar = vote.closest(".ag-foot-row"), turn = bar._turn || turnOf(bar);
      if (!turn) return;
      const old = bar.parentElement.querySelector(".ag-why-down");
      if (old) old.remove();
      // a second click on the same thumb takes the rating back
      if (turn.fb === vote.dataset.vote) {
        turn.fb = null;
        turn.reason = "";
        sendFeedback(turn, "clear");
        flash(bar, "Rating cleared");
      } else {
        turn.fb = vote.dataset.vote;
        turn.reason = "";
      }
      bar.querySelectorAll("[data-vote]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vote === turn.fb)));
      if (!turn.fb) { save(); return; }
      if (turn.fb === "up") { sendFeedback(turn); flash(bar, "Thanks"); }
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
      const bar = copy.closest(".ag-foot-row"), turn = bar._turn || turnOf(bar);
      if (!turn || !turn.res) return;
      const metas = (turn.res.cited || []).map(passageMeta).filter(Boolean);
      const text = turn.res.answer + (metas.length ? "\n\nSources\n" + metas.map((m, i) => `[${i + 1}] ${m.plain}: ${new URL(srcUrl(m), location.href).href}`).join("\n") : "");
      navigator.clipboard && navigator.clipboard.writeText(text).then(() => flash(bar, "Copied"), () => {});
    }
  });
  function turnOf(bar) {
    const el = bar.closest(".ag-turn");
    return el ? el._turn : null;
  }
  function flash(bar, text) {
    let s = bar.querySelector(".ag-flash");
    if (!s) { s = document.createElement("span"); s.className = "ag-flash"; bar.querySelector(".ag-acts").prepend(s); }
    s.textContent = text;
    clearTimeout(s._t);
    s._t = setTimeout(() => { s.textContent = ""; }, 1800);
  }
  function sendFeedback(turn, vote) {
    if (!ready || !turn.res) return;
    fetch(API, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feedback: { vote: vote || turn.fb, reason: turn.reason || "", q: turn.q, status: turn.res.status, band: turn.res.confidence ? turn.res.confidence.band : "" } }),
    }).catch(() => {});
  }
})();
