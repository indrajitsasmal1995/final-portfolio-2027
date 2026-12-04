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

  const NOW = /\b(today|now|nowadays|currently|current|presently|these days|at the moment)\b|\bwhere (does|is) (he|indrajit) work/;

  const fold = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "'");
  // light stemming: enough that "agents" finds "agent" and "designed" finds "design"
  function stem(w) {
    if (w.length <= 3 || /\d/.test(w)) return w;
    return w.replace(/'s$/, "").replace(/ies$/, "y").replace(/(sses|xes|ches|shes)$/, (m) => m.slice(0, -2))
      .replace(/([^s])s$/, "$1").replace(/(ing|ed)$/, "").replace(/(.)\1$/, "$1") || w;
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
  function expand(terms) {
    const out = new Map();
    terms.forEach((t) => {
      out.set(t, Math.max(out.get(t) || 0, 1));
      (SYN[t] || []).forEach((s) => { const k = stem(s); if (!out.has(k)) out.set(k, 0.45); });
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

  // Top passages for a question. `prev` (the visitor's previous question) adds a little weight, so a
  // follow-up like "and the results?" still lands on the same project.
  function search(idx, query, opts) {
    opts = opts || {};
    const k = opts.k || 6;
    const main = bm25(idx, expand(keyTerms(query)));
    const prev = opts.prev ? bm25(idx, expand(keyTerms(opts.prev))) : null;
    let rows = main.map((r, i) => ({ ...r, score: r.score + (prev ? 0.45 * prev[i].score : 0) }))
      .filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
    // "What does he do now?": his current job is in the hero and the resume, whatever words it uses
    if (NOW.test(fold(query))) {
      const best = rows.length ? rows[0].score : 1;
      [idx.pick.home, idx.pick.job, idx.pick.summary].filter(Boolean).reverse().forEach((id, i) => {
        const r = rows.find((x) => x.id === id) || { id, score: 0, hit: [] };
        rows = [{ ...r, score: best * 1.05 + i * 0.01 }, ...rows.filter((x) => x.id !== id)];
      });
    }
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
    const found = terms.filter((t) => bag.has(t) || (SYN[t] || []).some((s) => bag.has(stem(s)))).length;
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

  return { index, search, coverage, keyTerms, tokens, snippet, stem, fold };
});
