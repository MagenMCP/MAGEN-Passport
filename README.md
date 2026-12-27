# MAGEN Passport

Two reports, or one report twice? Passport checks whether a finding has two independent sources, then hands another agent only what it needs, once, after you approve.

**Live:** https://magenmcp.github.io/MAGEN-Passport/

Two open agentic websites work together:

- **passport/** checks findings and issues one-use passes. Five made-up samples are included, and you can add your own.
- **receiving-desk/** takes a reference and one line, from people or other sites' agents, and refuses anything more.

## Agents with split powers

| Agent | Can | Can't |
| --- | --- | --- |
| `core` | Talk to you, list cases, read receipts | Read evidence, release anything |
| `verify` | Read evidence | Release anything |
| `shield` | Check a disclosure, ask you to approve a release | Read evidence |
| `intake` (Receiving Desk) | Accept a reference and a summary | Accept personal details |

The limits are in code. An agent only gets the tools on its list. The page blocks any message to another site unless it is the exact text of a released pass that hasn't been used.

## What is AI and what isn't

Fixed rules decide whether evidence is independent and what may leave. The AI model explains results and routes requests. It can't change a decision or create a pass. Private details never reach the model.

## Run it

Needs Node.js 22.

    node serve.mjs passport 8082
    node serve.mjs receiving-desk 8083

Open http://127.0.0.1:8082/. Test with `cd passport && node --test "tests/*.test.mjs"`.

The two sites must be on different hosts, or the browser won't ask before one contacts the other. `set-urls.mjs` refuses to publish them on one host.

## Limits

- Passport checks the details it's given. It can't prove who really wrote a report.
- The Release button on the page uses a reviewer that runs in your browser. Sending to Receiving Desk goes through the assistant.
- Passes and findings live in one browser tab. There is no server or account.

## Credits

MIT license. The `runtime/` folders come from Cognizant AI Lab's agentic-web kit and keep their own license. Built with AI coding assistance.
