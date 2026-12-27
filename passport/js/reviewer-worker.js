// The internal reviewer for the page's own Release button: a separate worker that gets the
// two approved fields and nothing else. It keeps them only in memory.
const seen = new Set();
onmessage = ({ data: { packet, number, nonce } }) => {
  if (!Number.isSafeInteger(number) || seen.has(number) || Object.keys(packet || {}).sort().join() !== "reference,summary") return;
  if (!/^[EM]-\d{2}$/.test(packet.reference) || typeof packet.summary !== "string" || packet.summary.length > 160) return;
  seen.add(number);
  postMessage({ nonce, number, reference: packet.reference, accepted: true });
};
