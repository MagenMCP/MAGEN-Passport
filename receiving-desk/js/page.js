import { takeIn } from "./intake.js";
const form = document.querySelector("#hand-in"), out = document.querySelector("#result"), [big, words] = out.children;
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const r = takeIn({ reference: form.elements.reference.value, summary: form.elements.summary.value });
  out.hidden = false; out.dataset.ok = r.ok;
  big.textContent = r.ok ? r.receipt : "Refused"; big.className = `big ${r.ok ? "up" : "down"}`;
  words.textContent = r.ok ? `That's your receipt. ${r.meaning}` : r.reason.replace(/^Refused\. /, "");
  if (!r.ok) form.elements[r.field].focus();
});
