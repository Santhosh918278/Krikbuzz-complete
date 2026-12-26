# What the model can do

The server supports Gemini, Groq and OpenRouter through `backend/src/ai.ts`. If several credentials are set, Gemini takes priority, followed by Groq and then OpenRouter. In normal use set only one. The model and key are server configuration. The browser never receives the credential.

## Commentary and summaries

Each committed ball places a uniquely named job in PostgreSQL. The worker sends a small set of delivery facts and legitimate ways to describe them. The model chooses a one-line rendering under a strict vocabulary. The server accepts only a complete allowed sentence or sentence pair. It rejects invented shot descriptions, unsupported directions, speeds, names and scores. The fallback is generated from the same delivery. A `source` field records `ai` or `local`. This constrained style can be repetitive.

The commentary is persisted separately and broadcast with its original sequence number. It does not change a user's cursor. The scoreboard can advance even while the provider is slow. A completed innings also creates a summary job. The worker validates exactly three different lines from the supplied facts.

## Ask the match

The route reads the PostgreSQL snapshot and sequence in the same row. Supported English questions map to functions over the **current innings**. Examples include top scorer, leading wicket taker, score, run rate, last completed over, extras, number of boundaries, current partnership, target, runs needed and required run rate.

The server calculates the answer, including ties. The model can select a supported phrasing. The server checks the entire response against complete, verified alternatives. This prevents a real number from being attached to the wrong player. Invalid, missing or late model output falls back to the calculated answer. The model cannot issue SQL or call tools. Unsupported topics, arbitrary player lookups, other innings, forecasts and out-of-scope instructions receive a refusal. This conservative allowlist can also decline valid but unfamiliar wording.

## Chat

The route counts attempts per authenticated account in a rolling ten-second window. The sixth attempt receives 429. A local filter first screens obvious abuse and spam. With a key, remaining messages require an explicit boolean approval from the model. Negative decisions return 422. Malformed output and provider outages yield 503. Only approved text is saved and broadcast. With no provider, the limited development filter is the only moderator. Test language coverage and false positives with your provider before public use.

## Verification with a live key

1. Run the demo with one valid provider key and a supported JSON model. Wait a few deliveries.
2. Check `GET /api/matches/demo` for commentary with `source: "ai"`. The newest ball may still be pending.
3. Log in as admin and inspect `GET /api/admin/status`. The calls count should rise. Repeated failures indicate credentials, model, response format, quota or network problems.
4. Ask about the top scorer and compare with the saved scoreboard at the returned `seq`. Ask an unrelated question and confirm the refusal.
5. Send a clean chat message and verify another tab receives it. Verify a blocked message never appears. In an isolated local test, disable network access to the provider and verify the score continues while chat fails closed.

A successful fallback is not evidence of a successful provider request. Automated tests use deterministic responses and local mode. No live billing account is required to run them.

