// The page. The buttons and the assistant both go through App.page, so one set of rules
// covers both.
import { Passport, FIELDS, RECIPIENTS, WHY } from "./engine.js";
import { PARTNER } from "./partner.js";
import { openTab } from "../shore/shore.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, parent, style) => { const e = document.createElement(tag); e.textContent = text; if (style) e.className = style; parent?.append(e); return e; };

export class App {
  static page = null;
}

// What the page calls each result. The rules and the agents keep their own short names.
const PLAIN = {
  Corroborated: ["Yes, two reports", "Ready to send"], Unverified: ["Only one report", "One report"], Duplicate: ["Same report, twice", "One report, forwarded"],
  Disputed: ["They disagree", "Reports disagree"], Outdated: ["One is out of date", "Out of date"], Invalid: ["Something's missing", "Details missing"],
};
const OUTCOME = { Acknowledged: "Sent", Unknown: "No answer", Denied: "Not sent" };

// Saving an AI key reloads the page, so findings and receipts are kept in this tab.
const KEEP = "magen-passport";
class Page {
  constructor(samples) {
    this.api = new Passport(samples);
    try { const kept = JSON.parse(sessionStorage.getItem(KEEP)); this.api.restore(kept); this.selected = kept?.selected; } catch { /* Start fresh. */ }
    if (!this.caseIds().includes(this.selected)) this.selected = this.api.cases[0].id; this.busy = false; this.current = null; this.tabs = new Map();
    this.recipient = "internal"; this.wire(); this.show();
    setInterval(() => this.tick(), 500);
  }
  keep() { try { sessionStorage.setItem(KEEP, JSON.stringify({ ...this.api.save(), selected: this.selected })); } catch { /* Works without it. */ } }
  caseIds() { return this.api.cases.map((c) => c.id); }
  /** For the assistant: the list, with no evidence and no private details. */
  listCases() {
    return { onScreen: this.selected, receivingDeskLink: `${PARTNER}/`, cases: this.api.cases.map((c) => { const d = this.api.evaluate(c.id, "internal"); return { id: c.id, finding: c.summary, state: d.state, canGoToInternalReviewer: !d.reason, nextStep: d.reason || "Ready for a pass." }; }) };
  }
  readEvidence(id) {
    if (!this.caseIds().includes(id)) return { ok: false, reason: `There is no case ${id}.` };
    const c = this.api.find(id), d = this.api.evaluate(id, "internal");
    return { ok: true, id, finding: c.summary, currentVersion: c.version, state: d.state, why: WHY[d.state](c.records), records: c.records.map(({ source, artifact, version, says, minute }) => ({ madeBy: source, original: artifact, version, says, ...(minute === undefined ? {} : { capturedAt: `09:${minute}` }) })), notShown: "Private details exist only on the page." };
  }
  checkDisclosure(id, recipient) {
    if (!this.caseIds().includes(id)) return { ok: false, reason: `There is no case ${id}.` };
    const d = this.api.evaluate(id, recipient);
    return { ok: true, id, recipient, allowed: !d.reason, reason: d.reason || "Both rules pass.", wouldSend: d.packet, withheld: d.withheld.map((k) => FIELDS[k]) };
  }
  canHandOn(text) { return this.api.canHandOn(text); }
  useHandoff(text) { return this.api.useHandoff(text); }
  readReceipts() { return { receipts: structuredClone(this.api.receipts.slice(0, 20)) }; }

  /** Release from the chat. The visitor has already said yes in the dialog. */
  async releaseFromChat(id, recipient) {
    const check = this.checkDisclosure(id, recipient);
    if (!check.ok || !check.allowed) return { ok: false, reason: check.reason };
    if (this.busy) return { ok: false, reason: "Another release is still running." };
    this.selected = id; this.recipient = recipient; this.show();
    const row = await this.act("release");
    return row ? { ok: true, sent: check.wouldSend, handoffText: Passport.handoffText(check.wouldSend), receipt: row } : { ok: false, reason: $("status").textContent };
  }

  send(packet, number) {
    return new Promise((resolve, reject) => {
      this.worker ??= new Worker(new URL("./reviewer-worker.js", import.meta.url));
      const nonce = crypto.randomUUID();
      this.worker.onmessage = ({ data }) => { if (data.nonce === nonce && !$("timeout").checked) resolve(data); };
      this.worker.onerror = () => { this.worker.terminate(); this.worker = null; reject(new Error("Reviewer stopped")); };
      this.worker.postMessage({ packet, number, nonce });
    });
  }
  async act(action) {
    if (this.busy || !this.current) return null;
    this.busy = true;
    const controls = [...this.tabs.values(), ...document.querySelectorAll("[data-peer], [data-mode]"), $("timeout"), $("deny"), $("release"), $("add")];
    controls.forEach((x) => { x.disabled = true; });
    $("timer").textContent = ""; $("status").textContent = "Waiting for the reviewer…";
    let row = null;
    try {
      row = await this.api.finish(this.current.number, action, this.send.bind(this), 2000);
      $("verdict").textContent = OUTCOME[row.outcome];
      $("status").textContent = { Acknowledged: "The reviewer got it. To send again you need a new pass.", Unknown: "It may have arrived, so ask before you send it again.", Denied: "Nothing left this page." }[row.outcome];
    } catch (e) { $("verdict").textContent = "Held"; $("status").textContent = e.message; }
    this.current = null; this.busy = false; controls.forEach((x) => { x.disabled = false; });
    $("release").hidden = $("deny").hidden = true; $("again").hidden = false;
    this.drawReceipts();
    this.keep();
    return row;
  }
  tick() {
    if (!this.current || this.busy) return;
    const left = Math.max(0, Math.ceil((this.current.expires - Date.now()) / 1000)), held = Boolean(this.current.decision.reason);
    $("timer").textContent = held ? "" : `Good for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (!left && !held) { $("verdict").textContent = "Expired"; $("status").textContent = "A pass lasts two minutes. Start over for a new one."; $("release").hidden = true; $("again").hidden = false; }
  }
  drawCases() {
    for (const c of this.api.cases) {
      let b = this.tabs.get(c.id);
      if (!b) { b = el("button", "", $("cases")); el("i", "", b, "dot"); const words = el("span", c.name, b); el("small", "", words); b.onclick = () => { this.selected = c.id; this.show(); document.querySelector(".split").toggleAttribute("data-one", true); document.querySelector("main").scrollTop = 0; }; this.tabs.set(c.id, b); }
      const d = this.api.evaluate(c.id, "internal");
      b.setAttribute("aria-pressed", String(c.id === this.selected));
      b.querySelector("i").className = d.reason ? "dot" : "dot up";
      b.querySelector("small").textContent = PLAIN[d.state][1];
    }
  }
  /** Two reports on top, where each came from below. Same place, one box. */
  drawRecords(c, state) {
    const root = $("records"), [a, b] = c.records, one = state === "Duplicate" || !b, good = state === "Corroborated";
    root.replaceChildren();
    const slips = el("div", "", root, "slips");
    for (const r of [a, b]) {
      if (!r) { const n = el("div", "No second report", slips, "slip none"); el("small", "yet", n); continue; }
      const n = el("div", r.source, slips, "slip");
      el("small", r.version !== c.version ? `about version ${r.version}, now ${c.version}` : r.says === "contradicts" ? "says no" : "says yes", n);
    }
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
    svg.setAttribute("viewBox", "0 0 100 52"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("aria-hidden", "true"); if (!good) svg.setAttribute("class", "bad");
    path.setAttribute("d", !b ? "M24 0V52" : one ? "M24 0C24 34 46 20 46 52M76 0C76 34 54 20 54 52" : "M24 0V52M76 0V52");
    svg.append(path); root.append(svg);
    const origins = el("div", "", root, one && b ? "origins one" : "origins");
    const from = (r, bad) => { const n = el("div", "", origins, bad ? "origin bad" : "origin"); el("small", "came from", n); n.append(r.artifact); };
    if (!b) { from(a, true); el("div", "", origins, "origin none"); } else if (one) from(a, true); else for (const r of [a, b]) from(r, state === "Outdated" ? r.version !== c.version : !good);
  }
  drawReceipts() {
    const root = $("rows"), rows = this.api.receipts;
    $("count").textContent = rows.length; $("count").hidden = !rows.length; $("save").hidden = !rows.length;
    root.replaceChildren();
    if (!rows.length) { el("p", "Nothing sent yet. Every time you send, or choose not to, it's written down here.", root, "lead"); return; }
    for (const r of rows) {
      const box = el("div", "", root, "receipt"), mid = document.createElement("div");
      el("b", r.case, box); box.append(mid);
      mid.append(`To the ${RECIPIENTS[r.recipient].toLowerCase()}, ${new Date(r.time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`);
      el("small", r.attempted ? "The number and one line went out. Who reported it, names and emails stayed." : "Nothing went out.", mid);
      el("span", OUTCOME[r.outcome], box, r.outcome === "Acknowledged" ? "up" : r.outcome === "Unknown" ? "down" : "");
    }
  }
  show() {
    const c = this.api.find(this.selected);
    this.current = this.api.prepare(c.id, this.recipient);
    const d = this.current.decision, ok = d.state === "Corroborated";
    this.drawCases();
    $("claim").textContent = c.summary;
    $("state").textContent = PLAIN[d.state][0]; $("state").className = ok ? "up" : "down";
    this.drawRecords(c, d.state);
    $("why").textContent = WHY[d.state](c.records);
    $("change").hidden = c.id !== "E-18"; $("to-send").hidden = !ok;
    const mode = this.api.find("E-18").mode || "original";
    for (const b of document.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    for (const b of document.querySelectorAll("[data-peer]")) b.setAttribute("aria-pressed", String(b.dataset.peer === this.recipient));
    $("goes").replaceChildren(); $("stays").replaceChildren();
    document.querySelector(".goes").toggleAttribute("data-held", Boolean(d.reason));
    $("goes-title").textContent = d.reason ? "Nothing goes out" : "Goes out";
    if (d.reason) el("b", c.summary, $("goes")); else { el("span", d.packet.reference, $("goes")); el("b", d.packet.summary, $("goes")); }
    for (const [k, words] of [["records", "Who reported it"], ["contact", "Names and emails"]]) if (d.withheld.includes(k)) { const line = el("p", "", $("stays")); line.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg>'; line.append(words); }
    $("verdict").textContent = d.reason ? "Held" : "Ready when you are";
    $("status").textContent = d.reason || "It can be sent one time.";
    $("release").disabled = Boolean(d.reason); $("again").hidden = true; $("release").hidden = $("deny").hidden = false; $("deny").hidden = Boolean(d.reason);
    const held = this.api.cases.filter((x) => this.api.evaluate(x.id, "internal").reason).length;
    $("compare").textContent = `A rule that only looks at who it's going to would send all ${this.api.cases.length} of these. Passport holds ${held}.`;
    this.drawReceipts(); this.keep(); this.tick();
  }
  wire() {
    for (const b of document.querySelectorAll("[data-mode]")) b.onclick = () => { this.api.swapSecond(b.dataset.mode); this.show(); };
    for (const b of document.querySelectorAll("[data-peer]")) b.onclick = () => { this.recipient = b.dataset.peer; this.show(); };
    $("again").onclick = () => this.show();
    // A pass lasts two minutes, so opening Send draws up a new one.
    addEventListener("tab", (e) => { if (e.detail === "send" && !this.busy) this.show(); });
    $("back").onclick = () => document.querySelector(".split").toggleAttribute("data-one", false);
    $("release").onclick = () => this.act("release"); $("deny").onclick = () => this.act("deny");
    for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => b.closest("dialog").close();
    $("partner").href = `${PARTNER}/`;
    $("help").onclick = () => $("how").showModal();
    $("add").onclick = () => { $("own-error").textContent = ""; $("own").showModal(); };
    $("own-form").onsubmit = (e) => {
      e.preventDefault();
      const f = $("own-form").elements, num = (n) => Number(f[n].value);
      const r = this.api.add({ summary: f.summary.value, version: num("version"), contact: f.contact.value, records: [0, 1].map((i) => ({ source: f[`source${i}`].value, artifact: f[`artifact${i}`].value, version: num(`version${i}`), says: f[`says${i}`].value })) });
      if (!r.ok) { $("own-error").textContent = r.reason; if (/^version/.test(r.field)) f[r.field].closest("details").open = true; f[r.field]?.focus(); return; }
      this.selected = r.id; $("own").close(); $("own-form").reset(); this.show(); openTab("check"); document.querySelector(".split").toggleAttribute("data-one", true);
    };
    $("save").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(this.api.receipts, null, 2)], { type: "application/json" })); a.download = "passport-receipts.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  }
}

if (typeof document !== "undefined" && document.getElementById("own-form")) {
  const samples = await (await fetch(new URL("../cases.json", import.meta.url))).json();
  App.page = new Page(samples);
}
