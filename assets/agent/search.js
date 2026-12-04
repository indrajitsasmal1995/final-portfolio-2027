/* Agent search: finds the passages of the corpus (assets/agent/corpus.json) that answer a question.
   Shared by the chat in the browser, which runs it first so a visitor sees what was found before
   the model writes anything, and by the server function, which uses the same words to check how
   much of the question the cited passages cover. Plain BM25 ranking over a small corpus, with a few
   synonyms so "results" finds "impact" and "now" finds "present". */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgentSearch = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const STOP = new Set(("a an the and or but if of in on at to for from by with about into over as is are was were be been being "
    + "do does did doing done have has had having can could would should will shall may might must "
    + "what which who whom whose when where why how this that these those there here it its it's "
    + "i me my mine you your yours we our us they them their he him his she her hers "
    + "indrajit sasmal indrajit's tell show give explain describe say said know list any some all more most much many "
    + "please thanks thank hi hello hey there just also very really ever kind sort thing things like "
    + "get got make made use used work worked works working").split(" "));

  // A few words visitors use that the pages say differently. Each maps to extra words to look for.
  const SYN = {
    // "Where it stands" is the results section of every case study
    result: ["impact", "outcome", "reported", "survey", "lifting", "cutting", "halved", "stands", "measured"],
    impact: ["result", "outcome", "reported", "lifting", "stands"],
    outcome: ["result", "impact", "stands"],
    metric: ["result", "impact", "stands", "measured"],
    number: ["result", "stands", "measured"],
    success: ["result", "impact", "stands"],
    achieve: ["result", "impact", "outcome", "reported", "survey", "stands"],
    achievement: ["result", "impact", "outcome", "awards"],
    now: ["present", "presently", "currently"],
    today: ["present", "presently", "currently"],
    current: ["present", "presently", "currently"],
    currently: ["present", "presently"],
    job: ["role", "designer", "position"],
    role: ["designer", "position", "responsibility"],
    company: ["leewayhertz", "employer"],
    tool: ["figma", "claude", "skills", "lovable"],
    skill: ["skills", "tools"],
    experience: ["years", "experience"],
    year: ["years"],
    hire: ["open", "roles", "opportunity"],
    available: ["open", "roles", "relocate", "opportunity"],
    availability: ["open", "roles", "relocate"],
    contact: ["email", "linkedin", "talk"],
    process: ["worked", "steps", "approach", "method"],
    approach: ["worked", "steps", "process"],
    workflow: ["worked", "steps", "process"],
    email: ["contact"],
    trust: ["confidence", "sources", "honest", "trusted"],
    hallucination: ["confidence", "sources", "grounded", "cites"],
    governance: ["policy", "rules", "guardrails", "governance"],
    ds: ["design", "system"],
    copilot: ["copilot", "ce"],
    cash: ["cash", "payments", "ar"],
    process: ["worked", "discovery", "research"],
    research: ["interviews", "discovery", "survey"],
    education: ["tech", "university", "studied"],
    degree: ["tech", "university", "studied"],
    award: ["awards", "performer"],
    recommendation: ["recommendations", "kind", "words"],
    recommend: ["recommendations", "kind", "words", "linkedin"],
    testimonial: ["recommendations", "kind", "words"],
    reference: ["recommendations", "kind", "words"],
    review: ["recommendations", "kind", "words"],
    team: ["teams", "collaboration", "engineers"],
  };

  // Questions whose answer has one home on the resume, whatever words they use. That passage goes
  // first, and a short question of this kind reads fewer passages, so the model isn't handed
  // look-alikes (the CE CoPilot "tool" is a machine, not software).
  const INTENTS = [
    [/\b(tools?|software|tech stack|stack|figma|framer|prototyping)\b/, "skills"],
    [/\b(skills?|skillset|expertise|strengths?|good at|speciali[sz]\w*)\b/, "skills"],
    [/\b(education|degree|university|college|school|graduat\w*|qualifications?)\b|(?<!case )\bstud(y|ied|ies)\b/, "education"],
    [/\b(languages?|speak)\b/, "education"],
    [/\b(awards?|recogni[sz]\w*|honou?rs?)\b/, "awards"],
    [/\b(based|located|location|lives?|living|city|country|relocat\w*|where is he|where does he live)\b/, "profile"],
    [/\b(open to|available|availability|hire|hiring|new roles?|looking for (a )?(job|role|work)|job hunting|relocat\w*)\b/, "profile"],
    [/\b(contact|reach|email|linkedin|get in touch)\b/, "profile"],
  ];
  const RESULTS = /\b(achiev\w*|results?|impact\w*|chang\w*|improv\w*|difference|outcomes?|success\w*|metrics?|numbers?|measur\w*|benefits?|effects?|gains?|work(ed)? out|stands?)\b/;
  const NOW = /\b(today|now|nowadays|currently|current|presently|these days|at the moment)\b|\bwhere (does|is) (he|indrajit) work/;

  const fold = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "'");
  // light stemming: enough that "agents" finds "agent" and "designed" finds "design"
  function stem(w) {
    if (w.length <= 3 || /\d/.test(w)) return w;
    return w.replace(/'s$/, "").replace(/ies$/, "y").replace(/(sses|xes|ches|shes)$/, (m) => m.slice(0, -2))
      .replace(/([^s])s$/, "$1").replace(/(ing|ed)$/, "").replace(/(.)\1$/, "$1").replace(/(..)e$/, "$1") || w;
  }
  function words(text) {
    return (fold(text).match(/[a-z0-9]+(?:[.,][0-9]+)?%?/g) || []);
  }
  function tokens(text) {
    return words(text).filter((w) => !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem);
  }
  // the question's own words, without filler: what a good answer has to cover
  function keyTerms(query) {
    return [...new Set(tokens(query))];
  }
  // the synonym list by stem, since the question's words are stemmed before they are looked up
  const SYNS = new Map();
  Object.entries(SYN).forEach(([k, v]) => { const t = stem(k); SYNS.set(t, [...(SYNS.get(t) || []), ...v]); });
  function expand(terms) {
    const out = new Map();
    terms.forEach((t) => {
      out.set(t, Math.max(out.get(t) || 0, 1));
      (SYNS.get(t) || []).forEach((s) => { const k = stem(s); if (!out.has(k)) out.set(k, 0.45); });
    });
    return out;
  }

  function index(corpus) {
    const src = new Map((corpus.sources || []).map((s) => [s.id, s]));
    const docs = corpus.passages.map((p) => {
      const s = src.get(p.src) || {};
      // the source's name and the section heading count as part of the passage, so "ZBrain results" finds ZBrain's results
      const toks = tokens(`${s.title || ""} ${s.kind || ""} ${p.section || ""} ${p.text}`);
      const tf = new Map();
      toks.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
      return { p, tf, len: toks.length };
    });
    const df = new Map();
    docs.forEach((d) => d.tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
    const avg = docs.reduce((a, d) => a + d.len, 0) / Math.max(1, docs.length);
    // a few passages found by their place, not their words: who he is and what he does now
    const first = (f) => (corpus.passages.find(f) || {}).id;
    const pick = {
      home: first((p) => p.src === "home"),
      about: first((p) => p.src === "home" && /about/i.test(p.section)),
      profile: first((p) => p.src === "resume" && p.section === "Profile"),
      summary: first((p) => p.src === "resume" && p.section === "Summary"),
      job: first((p) => p.src === "resume" && p.section === "Experience"),
      skills: first((p) => p.src === "resume" && p.section === "Skills"),
      education: first((p) => p.src === "resume" && p.section === "Education"),
      awards: first((p) => p.src === "resume" && p.section === "Awards"),
    };
    return { docs, df, avg, n: docs.length, src, pick, byId: new Map(docs.map((d) => [d.p.id, d.p])) };
  }

  function bm25(idx, q) {
    const k1 = 1.2, b = 0.75;
    return idx.docs.map((d) => {
      let s = 0;
      const hit = [];
      q.forEach((w, t) => {
        const f = d.tf.get(t);
        if (!f) return;
        const df = idx.df.get(t) || 0;
        const idf = Math.log(1 + (idx.n - df + 0.5) / (df + 0.5));
        s += w * idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / idx.avg));
        if (w === 1) hit.push(t);
      });
      return { id: d.p.id, score: s, hit };
    });
  }

  const PROJECTS = [
    ["zbrain", /\bz ?brain\b|\badmin console\b/],
    ["ce-copilot", /\bce\b|\bco-?pilot\b/],
    ["cash-app", /\bcash\b|\bremittances?\b/],
    ["dhs-tutor", /\bdhs\b|\btutor\b/],
    ["design-system", /\bdesign system\b/],
  ];
  // the one project a question names, if it names exactly one
  function projectOf(q) {
    const f = fold(q || "");
    const hit = PROJECTS.filter(([, re]) => re.test(f)).map(([id]) => id);
    return hit.length === 1 ? hit[0] : null;
  }

  // Top passages for a question. `prev` (the visitor's previous question) adds a little weight, so a
  // follow-up like "and the results?" still lands on the same project.
  function search(idx, query, opts) {
    opts = opts || {};
    // a project's name picks the project (below); inside it, the other words pick the passage, so
    // "success on CE CoPilot" finds its results, not every passage that repeats "CE CoPilot"
    const named = projectOf(query);
    const q = expand(keyTerms(query));
    if (named) {
      const name = new Set();
      for (const m of fold(query).matchAll(new RegExp(PROJECTS.find(([id]) => id === named)[1].source, "g"))) tokens(m[0]).forEach((t) => name.add(t));
      if ([...q.keys()].some((t) => q.get(t) === 1 && !name.has(t))) name.forEach((t) => { if (q.has(t)) q.set(t, 0.35); });
    }
    const main = bm25(idx, q);
    // the previous question only steers a short follow-up ("and the results?"); a question that names
    // a project, or says enough on its own, starts afresh
    const own = keyTerms(query).length;
    const pw = !opts.prev || named ? 0 : own <= 2 ? 0.45 : 0.2;
    const prev = pw ? bm25(idx, expand(keyTerms(opts.prev))) : null;
    let rows = main.map((r, i) => ({ ...r, score: r.score + (prev ? pw * prev[i].score : 0) }))
      .filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
    // A question that names a project reads that project first: "success on CE CoPilot" is not about
    // the cash app, whatever words they share. A follow-up that names none keeps the last one's project.
    const was = named ? null : (opts.prev ? projectOf(opts.prev) : null);
    if (named || was) {
      const up = named ? 1.5 : 1.4, down = named ? 0.5 : 0.6, id = named || was;
      rows = rows.map((r) => {
        const s = (idx.src.get(idx.byId.get(r.id).src) || {});
        return { ...r, score: r.score * (s.id === id ? up : s.kind === "Case study" ? down : 1) };
      }).sort((a, b) => b.score - a.score);
    }
    // "What did the cash app change?": a project's outcome is its "Where it stands" section, whatever
    // word the question uses for it
    if (named && RESULTS.test(fold(query))) {
      const stands = idx.docs.find((d) => d.p.src === named && /^where it stands/i.test(d.p.section));
      if (stands) {
        const best = rows.length ? rows[0].score : 1;
        const r = rows.find((x) => x.id === stands.p.id) || { id: stands.p.id, score: 0, hit: [] };
        rows = [{ ...r, score: Math.max(best * 1.1, 6) }, ...rows.filter((x) => x.id !== stands.p.id)];
      }
    }
    // "What does he do now?": his current job is in the hero and the resume, whatever words it uses
    if (NOW.test(fold(query))) {
      const best = rows.length ? rows[0].score : 1;
      [idx.pick.home, idx.pick.job, idx.pick.summary].filter(Boolean).reverse().forEach((id, i) => {
        const r = rows.find((x) => x.id === id) || { id, score: 0, hit: [] };
        rows = [{ ...r, score: best * 1.05 + i * 0.01 }, ...rows.filter((x) => x.id !== id)];
      });
    }
    const intents = [...new Set(INTENTS.filter(([re]) => re.test(fold(query))).map(([, key]) => idx.pick[key]).filter(Boolean))];
    if (intents.length) {
      const best = rows.length ? rows[0].score : 1;
      intents.slice().reverse().forEach((id, i) => {
        const r = rows.find((x) => x.id === id) || { id, score: 0, hit: [] };
        rows = [{ ...r, score: best * 1.1 + i * 0.01 }, ...rows.filter((x) => x.id !== id)];
      });
    }
    const k = intents.length && keyTerms(query).length <= 3 ? Math.min(opts.k || 6, 4) : (opts.k || 6);
    const top = rows.length ? rows[0].score : 0;
    // Two case studies keep their client anonymous, and the resume names its clients. A passage from
    // one side is never read beside the other, so an answer can't tie a case study to a company: the
    // side of the better match stays (corpus.json marks each passage's side; no names are involved).
    const first = rows.find((r) => idx.byId.get(r.id).side);
    const side = first ? idx.byId.get(first.id).side : null;
    const apart = (id) => { const s = (idx.byId.get(id) || {}).side; return !s || !side || s === side; };
    // keep what is reasonably close to the best match, at most two passages from any one section
    const kept = [], perSection = new Map();
    for (const r of rows) {
      if (kept.length >= k) break;
      if (r.score < top * 0.28) break;
      if (!apart(r.id)) continue;
      const p = idx.byId.get(r.id), key = p.src + "|" + p.section;
      if ((perSection.get(key) || 0) >= 2) continue;
      perSection.set(key, (perSection.get(key) || 0) + 1);
      kept.push(r);
    }
    // a broad question ("who is he?") matches nothing strongly: read his summary and about text
    const weak = top < 4;
    if (weak) [idx.pick.summary, idx.pick.about, idx.pick.profile].forEach((id) => {
      if (id && apart(id) && !kept.some((r) => r.id === id) && kept.length < k) kept.push({ id, score: 0, hit: [], profile: true });
    });
    return { results: kept, top, weak, side, terms: keyTerms(query) };
  }

  // How many of the question's key words the given passages contain (synonyms count)
  function coverage(idx, query, ids) {
    const terms = keyTerms(query);
    if (!terms.length) return { found: 0, total: 0, ratio: 1 };
    const bag = new Set();
    ids.forEach((id) => { const p = idx.byId.get(id); if (p) tokens(`${(idx.src.get(p.src) || {}).title || ""} ${p.section} ${p.text}`).forEach((t) => bag.add(t)); });
    // a word that found its passage by meaning ("based" -> his profile) is covered when that passage is read
    const q = fold(query);
    [...INTENTS, [NOW, "job"], [NOW, "home"], [NOW, "summary"]].forEach(([re, key]) => {
      if (!ids.includes(idx.pick[key])) return;
      for (const m of q.matchAll(new RegExp(re.source, "g"))) tokens(m[0]).forEach((t) => bag.add(t));
    });
    const found = terms.filter((t) => bag.has(t) || (SYNS.get(t) || []).some((s) => bag.has(stem(s)))).length;
    return { found, total: terms.length, ratio: found / terms.length };
  }

  // A short window of a passage around the words that matched, for a source card
  function snippet(text, hit, max) {
    max = max || 220;
    if (text.length <= max) return text;
    const f = fold(text);
    let at = -1;
    for (const h of hit || []) { const i = f.indexOf(h.slice(0, Math.max(4, h.length - 1))); if (i >= 0 && (at < 0 || i < at)) at = i; }
    let start = at < 0 ? 0 : Math.max(0, at - 70);
    if (start > 0) { const sp = text.lastIndexOf(" ", start); start = sp > 0 ? sp + 1 : start; }
    let end = Math.min(text.length, start + max);
    const sp2 = text.indexOf(" ", end); end = sp2 > 0 && sp2 - end < 20 ? sp2 : end;
    return (start > 0 ? "… " : "") + text.slice(start, end).trim() + (end < text.length ? " …" : "");
  }

  return { index, search, coverage, keyTerms, tokens, snippet, stem, fold, projectOf };
});
