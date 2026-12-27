import { takeIn } from "./intake.js";
const form = document.querySelector("#hand-in"), out = document.querySelector("#result");
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const r = takeIn({ reference: form.elements.reference.value, summary: form.elements.summary.value });
  out.dataset.ok = r.ok;
  out.textContent = r.ok ? `Received. Your receipt is ${r.receipt}. ${r.meaning}` : r.reason;
  if (!r.ok) form.elements[r.field].focus();
});
