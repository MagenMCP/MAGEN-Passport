// node --test "tests/*.test.mjs"
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { Passport, judge } from "../js/engine.js";
const samples = JSON.parse(readFileSync(new URL("../cases.json", import.meta.url)));
const net = JSON.parse(readFileSync(new URL("../passport.network.json", import.meta.url)));
const ack = async (packet, number) => ({ number, reference: packet.reference, accepted: true });
const rec = (source, artifact, says = "supports", version = 1) => ({ source, artifact, says, version });

test("each sample gets the state its records earn", () => {
  const p = new Passport(samples);
  assert.deepEqual(samples.map((c) => p.evaluate(c.id, "internal").state), ["Corroborated", "Unverified", "Disputed", "Duplicate", "Outdated"]);
  for (const c of samples) assert.notEqual(p.evaluate(c.id, "public").reason, "", "nothing goes public");
});
test("a copy never confirms, an independent record does", () => {
  const p = new Passport(samples);
  p.swapSecond("copy"); assert.equal(p.evaluate("E-18", "internal").state, "Duplicate");
  p.swapSecond("new"); assert.equal(p.evaluate("E-18", "internal").state, "Corroborated");
});
test("the same original or the same maker counts once, whatever the spacing or case", () => {
  assert.equal(judge({ version: 1, records: [rec("Dana", "shot-9.png"), rec("Lee", " SHOT-9.PNG ")] }), "Duplicate");
  assert.equal(judge({ version: 1, records: [rec("Dana", "a"), rec("dana", "b")] }), "Duplicate");
  assert.equal(judge({ version: 2, records: [rec("Dana", "a", "supports", 2), rec("Lee", "b", "supports", 1)] }), "Outdated");
  assert.equal(judge({ version: 1, records: [rec("Dana", "a"), rec("Lee", "b", "contradicts")] }), "Disputed");
  assert.equal(judge({ version: 1, records: [rec("Dana", "a", "contradicts"), rec("Lee", "b", "contradicts")] }), "Disputed");
  assert.equal(judge({ version: 1, records: [rec("Dana", ""), rec("Lee", "b")] }), "Invalid");
});
test("a pass sends two fields once, and a replay is refused", async () => {
  const p = new Passport(samples), sent = [], pass = p.prepare("E-17", "internal");
  const send = (packet, n) => { sent.push(packet); return ack(packet, n); };
  const row = await p.finish(pass.number, "release", send);
  assert.equal(row.outcome, "Acknowledged"); assert.deepEqual(Object.keys(sent[0]), ["reference", "summary"]);
  await assert.rejects(p.finish(pass.number, "release", send)); assert.equal(sent.length, 1);
});
test("held, public, expired and changed passes send nothing", async () => {
  let now = 0; const p = new Passport(samples, () => now); const never = () => assert.fail("sent");
  for (const [id, to] of [["E-18", "internal"], ["E-19", "internal"], ["E-17", "public"]]) await assert.rejects(p.finish(p.prepare(id, to).number, "release", never));
  const old = p.prepare("E-17", "internal"); now = 120000; await assert.rejects(p.finish(old.number, "release", never));
  const stale = p.prepare("E-17", "internal"); p.swapSecond("copy"); await assert.rejects(p.finish(stale.number, "release", never));
});
test("no answer means unknown, and the pass is spent", async () => {
  const p = new Passport(samples), pass = p.prepare("E-17", "internal");
  const row = await p.finish(pass.number, "release", () => new Promise(() => {}), 20);
  assert.equal(row.outcome, "Unknown"); assert.equal(row.acknowledged, false); await assert.rejects(p.finish(pass.number, "release", ack));
});
test("only a released pass's exact words can be handed on, once", async () => {
  const p = new Passport(samples), text = "E-17: Export file still shows a staff-only note";
  assert.equal(p.canHandOn(text), false);
  await p.finish(p.prepare("E-17", "internal").number, "deny", ack); assert.equal(p.canHandOn(text), false);
  await p.finish(p.prepare("E-17", "internal").number, "release", ack);
  assert.equal(p.canHandOn(`${text} j.example@staff.invalid`), false); assert.equal(p.canHandOn("E-19: Public summary shows a staff-only note"), false);
  assert.equal(p.useHandoff(text), true); assert.equal(p.useHandoff(text), false);
});
test("someone's own finding is checked the same way, and private details never leave", async () => {
  const p = new Passport(samples), n = p.cases.length;
  for (const bad of [{ summary: "short" }, { summary: "Ask dana@example.com about the bug" }, { summary: "Call 912 555 0143 77 about it" }, { records: [] }, { records: [rec("Dana", "")] }, { version: 0 }]) assert.equal(p.add({ summary: "Signup accepts expired codes", version: 1, records: [rec("Night scan", "scan-1")], ...bad }).ok, false);
  assert.equal(p.cases.length, n);
  const r = p.add({ summary: "Signup accepts expired codes", version: 1, records: [rec("Night scan", "scan-1"), rec("Dana", "video 7")], contact: "dana@example.com" });
  assert.equal(r.id, "M-01"); let packet; const pass = p.prepare("M-01", "internal");
  const row = await p.finish(pass.number, "release", (x, num) => { packet = x; return ack(x, num); });
  assert.equal(row.outcome, "Acknowledged"); assert.ok(!JSON.stringify([packet, row]).includes("dana@")); assert.ok(!JSON.stringify([packet, row]).includes("scan-1"));
});
test("a reload keeps findings and receipts, and drops private details and open passes", async () => {
  const p = new Passport(samples); p.add({ summary: "Signup accepts expired codes", version: 1, records: [rec("Night scan", "scan-1"), rec("Dana", "video 7")], contact: "dana@example.com" });
  await p.finish(p.prepare("M-01", "internal").number, "release", ack);
  const kept = JSON.stringify(p.save()); assert.ok(!kept.includes("dana@"));
  const q = new Passport(samples); q.restore(JSON.parse(kept));
  assert.equal(q.evaluate("M-01", "internal").state, "Corroborated"); assert.equal(q.receipts.length, 1); assert.equal(q.pending, null); assert.equal(q.canHandOn("M-01: Signup accepts expired codes"), false);
  assert.equal(q.prepare("M-01", "internal").number, 2);
  new Passport(samples).restore({ cases: "x" }); new Passport(samples).restore(null);
});
test("the agents' powers are split in the published network", () => {
  const tools = (n) => net.tools.find((t) => t.name === n).tools;
  const release = net.tools.filter((t) => (t.tools || []).includes("website_release_pass")).map((t) => t.name), read = net.tools.filter((t) => (t.tools || []).includes("website_read_evidence")).map((t) => t.name);
  assert.deepEqual(release, ["shield"]); assert.deepEqual(read, ["verify"]); assert.ok(!tools("core").includes("website_release_pass"));
});
