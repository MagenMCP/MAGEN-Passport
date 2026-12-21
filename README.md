# MAGEN Passport

[Open the review desk](https://magenmcp.github.io/MAGEN-Passport/)

A browser lab for checking the evidence behind a finding before another agent receives it. All cases are fictional.

Try E-18. Compare a copy of the first report with an independent capture. Switch to the public board, then back to the internal reviewer. Release once and inspect the receipt.

Serve this directory as static files over HTTPS or use python -m http.server 8080 --bind 127.0.0.1 and open http://127.0.0.1:8080/. The browser loads the two network definitions through agent-manifest.json. The runtime implements these specific graphs. The receiving agent is a local worker. Its acknowledgment confirms local processing only.

The default assistant uses local rules. Optional model explanations require a separately configured OpenAI-compatible local server with streaming and tool support. No credentials are required. Browser policy may block local model requests. Use fictional data only. This demo does not authenticate real organizations or establish actual security findings.

MIT licensed. Built with AI coding assistance.
