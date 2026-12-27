// The tabs at the bottom. The open tab is remembered in this browser tab, because saving an
// AI key reloads the page.
const KEY = `tab:${location.pathname}`;
const names = [...document.querySelectorAll("#tabs button")].map((b) => b.getAttribute("aria-controls"));
const kept = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };

export function openTab(name, focus = false) {
  if (!names.includes(name)) return;
  for (const n of names) document.getElementById(n).hidden = n !== name;
  for (const b of document.querySelectorAll("#tabs button")) {
    if (b.getAttribute("aria-controls") === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  document.querySelector("main").scrollTop = 0;
  try { sessionStorage.setItem(KEY, name); } catch { /* Works without it. */ }
  if (focus) document.querySelector("main").focus({ preventScroll: true });
  dispatchEvent(new CustomEvent("tab", { detail: name }));
}
document.addEventListener("click", (e) => {
  const tab = e.target.closest("#tabs button, [data-open]");
  if (tab) openTab(tab.dataset.open || tab.getAttribute("aria-controls"), Boolean(tab.dataset.open));
  // A ready-made question goes straight into the chat.
  const ask = e.target.closest("[data-ask]"), input = document.querySelector("#ns-input");
  if (ask && input) { input.value = ask.dataset.ask; input.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#ns-send").click(); }
});
addEventListener("hashchange", () => openTab(location.hash.slice(1)));
openTab(names.includes(location.hash.slice(1)) ? location.hash.slice(1) : names.includes(kept()) ? kept() : names[0]);

/** The chat kit repeats its setup steps as a long note. Hide that note, but show anything
    it says later, such as a key that didn't work. */
export function quietSetup(needsKey) {
  const note = document.querySelector("#ns-profile-hint"), first = note?.textContent;
  if (!note || !needsKey) return;
  const sync = () => { note.hidden = note.textContent === first; };
  new MutationObserver(sync).observe(note, { childList: true, subtree: true, characterData: true });
  sync();
}
