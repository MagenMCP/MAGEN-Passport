// The rules. No AI here: the same evidence always gives the same decision, and only this
// file can create, use up or close a pass.
export const RECIPIENTS = { internal: "Internal reviewer", public: "Public board" };
export const FIELDS = { reference: "Reference", summary: "Summary", records: "Record details", contact: "Private details" };
const NEXT_STEP = {
  Unverified: "Obtain a second independent record.",
  Duplicate: "Find a different original. A copy adds nothing.",
  Outdated: "Capture both records on the current version.",
  Disputed: "Resolve the disagreement between the two records.",
  Invalid: "Check the source details.",
};
export const WHY = {
  Corroborated: () => "Two different originals agree on the current version.",
  Unverified: () => "One record alone cannot confirm this finding.",
  Duplicate: (r) => `Both reports trace back to ${r[0].artifact}. A copy adds no independent evidence.`,
  Disputed: () => "One record supports the finding. The other contradicts it.",
  Outdated: () => "At least one record describes an older version, or is too old.",
  Invalid: () => "A record is missing something needed to check it.",
};
const same = (a, b) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

/** Decide what the records show. Samples use a fixed 09:20 clock and a 15-minute limit. */
export function judge(c) {
  const [a, b] = c.records;
  if (!a || !b) return "Unverified";
  if (c.records.length !== 2 || c.records.some((r) => !r.source?.trim() || !r.artifact?.trim() || !["supports", "contradicts"].includes(r.says) || !Number.isInteger(r.version))) return "Invalid";
  if (same(a.source, b.source) || same(a.artifact, b.artifact)) return "Duplicate";
  if (c.records.some((r) => r.version !== c.version || (Number.isInteger(r.minute) && 20 - r.minute > 15))) return "Outdated";
  return a.says === "supports" && b.says === "supports" ? "Corroborated" : "Disputed";
}

const LEAK = [
  [/[^\s@]+@[^\s@]+\.[^\s@]+/, "an email address"],
  [/(?:\+?\d[\s().-]?){9,}\d/, "a phone or account number"],
  [/\bhttps?:\/\//i, "a web link"],
];
/** What a summary must not carry. Returns a plain reason, or "" when it is fine. */
export function leakIn(text) {
  for (const [pattern, words] of LEAK) if (pattern.test(text)) return `The summary contains ${words}.`;
  return "";
}

export class Passport {
  constructor(samples, clock = Date.now) {
    this.samples = structuredClone(samples);
    this.cases = structuredClone(samples);
    this.clock = clock; this.serial = 0; this.revision = 0; this.pending = null; this.receipts = []; this.added = 0; this.handoffs = [];
  }
  find(id) {
    const c = this.cases.find((x) => x.id === id);
    if (!c) throw new Error("Unknown case.");
    return c;
  }
  /** What survives a reload in this tab. Private details and open passes are left out. */
  save() {
    return { cases: this.cases.filter((c) => c.own).map(({ contact, ...c }) => c), receipts: this.receipts, serial: this.serial, added: this.added, mode: this.find("E-18").mode || "original" };
  }
  restore(saved) {
    if (!saved || !Array.isArray(saved.cases) || !Array.isArray(saved.receipts)) return;
    this.swapSecond(saved.mode || "original");
    for (const c of saved.cases.slice(0, 20)) if (/^M-\d{2}$/.test(c.id) && typeof c.summary === "string" && !leakIn(c.summary) && Array.isArray(c.records)) this.cases.push({ ...c, contact: "", own: true });
    this.receipts = saved.receipts.slice(0, 100); this.serial = Number(saved.serial) || 0; this.added = Number(saved.added) || 0;
  }
  /** Add someone's own finding. Refuses by returning a reason, and then changes nothing. */
  add({ summary, version, records, contact = "" }) {
    const refuse = (reason, field) => ({ ok: false, reason, field });
    if (this.cases.length >= 25) return refuse("That's the limit of 25 cases. Reload to start over.", "summary");
    summary = String(summary || "").trim().replace(/\s+/g, " ");
    if (summary.length < 8 || summary.length > 160) return refuse("Write the finding in 8 to 160 characters.", "summary");
    const leak = leakIn(summary);
    if (leak) return refuse(`${leak} Move it to the private details.`, "summary");
    if (!Number.isInteger(version) || version < 1 || version > 9999) return refuse("Give the current version as a whole number.", "version");
    const clean = (records || []).filter((r) => r && (r.source?.trim() || r.artifact?.trim())).slice(0, 2).map((r) => ({
      source: String(r.source || "").trim().slice(0, 60), artifact: String(r.artifact || "").trim().slice(0, 120), says: r.says, version: r.version,
    }));
    if (!clean.length) return refuse("Add at least one record.", "source0");
    for (const [i, r] of clean.entries()) {
      if (!r.source) return refuse("Say who or what made each record.", `source${i}`);
      if (!r.artifact) return refuse("Give the original each record came from, such as a file name or report number.", `artifact${i}`);
    }
    const c = { id: `M-${String(++this.added).padStart(2, "0")}`, name: summary.length > 26 ? `${summary.slice(0, 25).trim()}…` : summary, summary, version, records: clean, contact: String(contact).trim().slice(0, 500), own: true };
    this.cases.push(c); this.revision++; this.pending = null;
    return { ok: true, id: c.id };
  }
  /** Sample E-18 lets people swap the second record and watch the decision change. */
  swapSecond(mode) {
    if (!["original", "copy", "new"].includes(mode)) throw new Error("Unknown record.");
    const c = this.find("E-18"), first = this.samples.find((x) => x.id === "E-18").records[0];
    c.records = [{ ...first }];
    if (mode !== "original") c.records.push({ ...first, minute: 18, source: mode === "copy" ? "Forwarded report" : "Independent capture", artifact: mode === "copy" ? first.artifact : "R-18-B" });
    c.mode = mode; this.revision++; this.pending = null;
  }
  /** What would leave, and why or why not. Changes nothing. */
  evaluate(id, recipient) {
    const c = this.find(id);
    if (!Object.hasOwn(RECIPIENTS, recipient)) throw new Error("Unknown recipient.");
    const state = judge(c);
    const reason = NEXT_STEP[state] || (recipient === "internal" ? "" : "Switch to the internal reviewer. Public sharing is outside this pass.");
    const packet = reason ? {} : { reference: c.id, summary: c.summary };
    return { id: c.id, version: c.version, revision: this.revision, mode: c.mode || "original", recipient, state, reason, packet, withheld: Object.keys(FIELDS).filter((k) => !Object.hasOwn(packet, k)) };
  }
  /** Draw up a pass. It names one case, one recipient and two minutes. */
  prepare(id, recipient) {
    this.pending = { decision: this.evaluate(id, recipient), number: ++this.serial, expires: this.clock() + 120000 };
    return structuredClone(this.pending);
  }
  /** The only words that may go to a partner site for one released pass. */
  static handoffText({ reference, summary }) { return `${reference}: ${summary}`; }
  /** True when this exact text belongs to a released pass that hasn't been handed on. */
  canHandOn(text) { return this.handoffs.includes(String(text).trim()); }
  /** Spend that one handoff. */
  useHandoff(text) {
    const i = this.handoffs.indexOf(String(text).trim());
    if (i < 0) return false;
    this.handoffs.splice(i, 1);
    return true;
  }
  /** Use or close a pass. A pass works once, even when no answer comes back. */
  async finish(number, action, send, limit = 3000) {
    if (!this.pending || number !== this.pending.number || !["release", "deny"].includes(action)) throw new Error("This pass is no longer open.");
    const { decision: d, expires } = this.pending;
    if (action === "release" && (this.clock() >= expires || d.reason || JSON.stringify(this.evaluate(d.id, d.recipient)) !== JSON.stringify(d))) throw new Error("This pass can't be used. Start a new one.");
    this.pending = null;
    const row = {
      number, case: d.id, version: d.version, recipient: d.recipient, state: d.state, time: this.clock(), withheld: d.withheld,
      authorized: action === "release" ? Object.keys(d.packet) : [], attempted: false, acknowledged: false, outcome: "Denied",
      ifOtherRecipient: this.evaluate(d.id, d.recipient === "public" ? "internal" : "public").reason || "Could be approved",
    };
    this.receipts.unshift(row);
    if (this.receipts.length > 100) this.receipts.pop();
    if (action === "release") {
      row.attempted = true; row.outcome = "Unknown";
      this.handoffs.push(Passport.handoffText(d.packet));
      let timer;
      try {
        const ack = await Promise.race([send(structuredClone(d.packet), number), new Promise((done) => { timer = setTimeout(done, limit); })]);
        if (ack?.number === number && ack.reference === d.id && ack.accepted === true) { row.outcome = "Acknowledged"; row.acknowledged = true; }
      } catch { /* No answer. The outcome stays unknown. */ } finally { clearTimeout(timer); }
    }
    return structuredClone(row);
  }
}
