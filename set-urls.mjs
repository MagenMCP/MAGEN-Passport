// Points both sites at their public addresses, then rebuilds the agent files.
//   node set-urls.mjs <Passport URL> <Receiving Desk URL> <agentic-web folder>
import { readFileSync, writeFileSync } from "node:fs"; import { execFileSync } from "node:child_process"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url";
const [main, desk, kit] = process.argv.slice(2);
if (!kit) { console.error("Usage: node set-urls.mjs <Passport URL> <Receiving Desk URL> <agentic-web folder>"); process.exit(1); }
const here = dirname(fileURLToPath(import.meta.url)), clean = (u) => new URL(u.endsWith("/") ? u : u + "/").href.replace(/\/$/, "");
const A = clean(main), B = clean(desk), edit = (f, fn) => { const p = join(here, f), s = readFileSync(p, "utf8"); writeFileSync(p, fn(s)); };
// The pass is enforced when the browser asks before contacting another site. On one shared
// host it never asks, so the check would be skipped. Refuse to publish that way.
if (new URL(A).origin === new URL(B).origin) { console.error("Passport and Receiving Desk need different hosts. On one host the pass would not be enforced."); process.exit(1); }
const old = /PARTNER = "([^"]+)"/.exec(readFileSync(join(here, "passport/js/partner.js"), "utf8"))[1];
edit("passport/js/partner.js", (s) => s.replace(old, B));
edit("passport/index.html", (s) => s.replace(`${old}/`, `${B}/`));
edit("passport/passport.hocon", (s) => s.replaceAll(`${old}/receiving_desk`, `${B}/receiving_desk`));
edit("passport/agent-manifest.json", (s) => { const m = JSON.parse(s); m.allowed_peers = [new URL(B).origin]; return JSON.stringify(m, null, 2); });
edit("receiving-desk/index.html", (s) => s.replace(/(id="home" href=")[^"]+/, `$1${A}/`));
for (const [d, n] of [["passport", "passport"], ["receiving-desk", "receiving_desk"]]) execFileSync("node", [join(kit, "skills/agentify-website/scripts/build_network.mjs"), join(here, d, `${n}.hocon`), "--manifest", join(here, d, "agent-manifest.json")], { stdio: "inherit" });
