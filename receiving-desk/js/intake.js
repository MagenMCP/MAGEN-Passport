// The intake rule: a reference, one line, nothing personal. No AI, and nothing is stored.
const LEAKS = [
  [/[^\s@]+@[^\s@]+\.[^\s@]+/, "an email address"],
  [/(?:\+?\d[\s().-]?){9,}\d/, "a phone or account number"],
  [/\bhttps?:\/\//i, "a web link"],
];
/** The same two fields always give the same receipt number. */
export function receiptNumber(reference, summary) {
  let h = 2166136261;
  for (const ch of `${reference}\n${summary}`) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return `RD-${h.toString(36).toUpperCase().padStart(7, "0")}`;
}
export function takeIn({ reference, summary }) {
  const ref = String(reference || "").trim().toUpperCase(), text = String(summary || "").trim().replace(/\s+/g, " ");
  const refuse = (reason, field) => ({ ok: false, accepted: false, reason, field });
  if (!/^[A-Z]{1,4}-\d{1,6}$/.test(ref)) return refuse("The reference should look like E-17.", "reference");
  if (text.length < 8) return refuse("Add a one-line summary.", "summary");
  if (text.length > 160) return refuse("Keep the summary under 160 characters. We don't take full reports.", "summary");
  for (const [pattern, words] of LEAKS) if (pattern.test(text)) return refuse(`Refused. The summary contains ${words}, and we only take a reference and a summary.`, "summary");
  return { ok: true, accepted: true, receipt: receiptNumber(ref, text), received: { reference: ref, summary: text }, notReceived: "No records, names or private details.", meaning: "It arrived. We haven't checked whether it's true.", stored: false };
}
export const TAKE_IN = {
  name: "take_in",
  description: "Take in one finding: a reference such as E-17 and a one-line summary. Refuses emails, phone numbers, links and long text. Returns a receipt number or the reason it was refused. Stores nothing.",
  effect: "read",
  inputSchema: { type: "object", additionalProperties: false, required: ["reference", "summary"], properties: { reference: { type: "string", minLength: 1, maxLength: 20, description: "The part before the colon." }, summary: { type: "string", minLength: 1, maxLength: 400, description: "The rest, unchanged." } } },
  execute: takeIn,
};
