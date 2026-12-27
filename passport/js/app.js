// The page. The buttons and the assistant both go through App.page, so one set of rules
// covers both.
import { Passport, FIELDS, RECIPIENTS, WHY } from "./engine.js";
import { PARTNER } from "./partner.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, parent, style) => { const e = document.createElement(tag); e.textContent = text; if (style) e.className = style; parent?.append(e); return e; };

export class App {
  static page = null;
}

// Saving an AI key reloads the page, so findings and receipts are kept in this tab.
const KEEP = "magen-passport";
class Page {
  constructor(samples) {
    this.api = new Passport(samples);
    try { const kept = JSON.parse(sessionStorage.getItem(KEEP)); this.api.restore(kept); this.selected = kept?.selected; } catch { /* Start fresh. */ }
    if (!this.caseIds().includes(this.selected)) this.selected = this.api.cases[0].id; this.busy = false; this.current = null; this.tabs = new Map();
    this.wire(); this.show();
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
    this.selected = id; $("peer").value = recipient; this.show();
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
    const controls = [...this.tabs.values(), $("peer"), $("mode"), $("timeout"), $("deny"), $("release"), $("log"), $("add")];
    controls.forEach((x) => { x.disabled = true; });
    $("timer").textContent = ""; $("status").textContent = "Waiting for the reviewer…";
    let row = null;
    try {
      row = await this.api.finish(this.current.number, action, this.send.bind(this), 2000);
      $("verdict").textContent = row.outcome;
      $("status").textContent = { Acknowledged: "The reviewer has the reference and the summary. This pass is used up.", Unknown: "No answer came back. It may have arrived, so check before you send again.", Denied: "Nothing was sent. This pass is closed." }[row.outcome];
    } catch (e) { $("verdict").textContent = "Held"; $("status").textContent = e.message; }
    this.current = null; this.busy = false; controls.forEach((x) => { x.disabled = false; });
    $("release").hidden = $("deny").hidden = true; $("again").hidden = false;
    $("count").textContent = this.api.receipts.length;
    this.keep();
    return row;
  }
  tick() {
    if (!this.current || this.busy) return;
    const left = Math.max(0, Math.ceil((this.current.expires - Date.now()) / 1000)), held = Boolean(this.current.decision.reason);
    $("timer").textContent = held ? "" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (!left && !held) { $("verdict").textContent = "Expired"; $("status").textContent = "Passes last two minutes. Start a new one."; $("release").hidden = true; $("again").hidden = false; }
  }
  drawTabs() {
    const nav = document.querySelector("nav");
    for (const c of this.api.cases) {
      let b = this.tabs.get(c.id);
      if (!b) { b = el("button", "", nav); el("code", c.id, b); el("span", c.own ? c.name : c.name, b); b.onclick = () => { this.selected = c.id; this.show(); }; this.tabs.set(c.id, b); }
      b.setAttribute("aria-pressed", String(c.id === this.selected));
      b.className = this.api.evaluate(c.id, "internal").reason ? "" : "ok";
    }
  }
  show() {
    const c = this.api.find(this.selected);
    this.current = this.api.prepare(c.id, $("peer").value);
    const d = this.current.decision;
    this.drawTabs();
    $("version").textContent = `${c.id}, version ${c.version}`;
    $("state").textContent = d.state; $("state").className = d.state === "Corroborated" ? "ok" : "";
    $("claim").textContent = c.summary;
    $("records").replaceChildren();
    for (const r of c.records) {
      const box = el("div", "", $("records"), "source");
      el("b", r.source, box); el("code", `${r.artifact}, version ${r.version}${r.minute === undefined ? "" : `, 09:${r.minute}`}`, box);
      el("span", r.says === "supports" ? "Supports the finding" : r.says === "contradicts" ? "Contradicts the finding" : "Doesn't say", box);
    }
    if (c.records.length < 2) el("div", "Waiting for a second record", $("records"), "source");
    $("change").hidden = c.id !== "E-18";
    $("why").textContent = WHY[d.state](c.records);
    $("serial").textContent = `No. ${String(this.current.number).padStart(3, "0")}`;
    $("scope").replaceChildren();
    for (const [k, label] of Object.entries(FIELDS)) {
      const line = el("div", "", $("scope"), d.packet[k] ? "field" : "field muted");
      el("span", label, line); el("b", d.packet[k] || "Withheld", line);
    }
    $("verdict").textContent = d.reason ? "Held" : "Ready for you to approve";
    $("status").textContent = d.reason || "Only the reference and the summary will leave.";
    $("release").disabled = Boolean(d.reason); $("again").hidden = true; $("release").hidden = $("deny").hidden = false;
    $("count").textContent = this.api.receipts.length; $("mode").value = this.api.find("E-18").mode || "original";
    this.keep(); this.tick();
  }
  modal(title) { $("heading").textContent = title; $("body").replaceChildren(); $("modal").showModal(); return $("body"); }
  wire() {
    $("mode").onchange = () => { this.api.swapSecond($("mode").value); this.show(); };
    $("peer").onchange = $("again").onclick = () => this.show();
    $("release").onclick = () => this.act("release"); $("deny").onclick = () => this.act("deny");
    $("close").onclick = () => $("modal").close();
    $("partner").href = `${PARTNER}/`;
    $("add").onclick = () => { $("own-error").textContent = ""; $("own").showModal(); };
    $("own-close").onclick = () => $("own").close();
    $("own-form").onsubmit = (e) => {
      e.preventDefault();
      const f = $("own-form").elements, num = (n) => Number(f[n].value);
      const r = this.api.add({ summary: f.summary.value, version: num("version"), contact: f.contact.value, records: [0, 1].map((i) => ({ source: f[`source${i}`].value, artifact: f[`artifact${i}`].value, version: num(`version${i}`), says: f[`says${i}`].value })) });
      if (!r.ok) { $("own-error").textContent = r.reason; f[r.field]?.focus(); return; }
      this.selected = r.id; $("own").close(); $("own-form").reset(); this.show();
    };
    $("log").onclick = () => {
      const root = this.modal("Receipts"), rows = this.api.receipts;
      if (!rows.length) el("p", "Nothing yet. Release or deny a pass and it shows up here.", root);
      for (const r of rows) {
        const box = el("details", "", root); box.open = r === rows[0];
        el("summary", `${r.case} to ${RECIPIENTS[r.recipient].toLowerCase()}: ${r.outcome}`, box);
        el("p", `Pass ${r.number} at ${new Date(r.time).toLocaleTimeString()}. Evidence was ${r.state.toLowerCase()}.`, box);
        el("p", `Sent: ${r.attempted ? r.authorized.map((k) => FIELDS[k]).join(", ") : "nothing"}. Withheld: ${r.withheld.map((k) => FIELDS[k]).join(", ")}.`, box);
        el("p", `If you had picked the ${RECIPIENTS[r.recipient === "public" ? "internal" : "public"].toLowerCase()}: ${r.ifOtherRecipient}`, box);
      }
      if (rows.length) el("button", "Save receipts as a file", root).onclick = () => {
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" })); a.download = "passport-receipts.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      };
    };
    $("compare").onclick = () => {
      const root = this.modal("Compare policies"), all = this.api.cases, held = all.filter((c) => this.api.evaluate(c.id, "internal").reason);
      el("p", `A rule that only checks the recipient would send all ${all.length} findings to the internal reviewer. Passport holds ${held.length} of them because of the evidence.`, root);
      for (const c of all) { const d = this.api.evaluate(c.id, "internal"); el("p", `${c.id}: ${d.state}. ${d.reason || "You could approve it."}`, root); }
    };
    $("help").onclick = () => {
      const root = this.modal("How it works");
      for (const s of ["Open E-18. It has one report, so it's held. Set the second record to a copy, and it's still held, because both trace back to the same original.", "Now choose the independent capture. The finding is confirmed, and the pass opens.", "Switch the recipient to the public board. The evidence hasn't changed, but nothing may leave.", "Switch back and release it once. The receipt shows what was sent and what was withheld.", "Try it on your own finding. A record counts as independent only if both who made it and the original it came from are different."]) el("p", s, root);
    };
  }
}

if (typeof document !== "undefined" && document.getElementById("own-form")) {
  const samples = await (await fetch(new URL("../cases.json", import.meta.url))).json();
  App.page = new Page(samples);
}
