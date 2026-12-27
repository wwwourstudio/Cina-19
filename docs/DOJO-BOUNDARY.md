# Cina isolated Dojo boundary — qualified runtime pending

Checkpoint based on `7b51135a39d3201129534e358519f732935c0e0c`.

Cina retains the existing AI endpoint map (chat, image, video, music, transcription,
search/maps, voice synthesis, concierge and site builder), but all requests are
fail-closed with `503`, `provider: dojo`, `DOJO_UNAVAILABLE`, and manual continuation.
`GET /api/ai/status` reports unavailable and unqualified. The historical `/ws/live`
path sends the same honest error and closes; it does not read media frames.
The independent `/ws/screening` socket and account/vault/site/order/viewer/producer
routes remain in the service. Three AI-only microphone entrypoints check the
qualified status before requesting permission. There is no automatic external
fallback. The direct legacy `window.claude` fallbacks were removed; core editor
creation controls do not publish simulated newly rendered video, score, stills,
motion or voice takes. Existing manual forms, saved artifacts and local catalog
lookups remain. The remaining demo/provider catalog descriptions, local prototype
features, visual interactions and real business operations require separate review.

No Axiom/Dojo model has been connected or qualified on Cina yet. A shared runtime
must provide site-scoped owner authority and typed, separately qualified capabilities
before any capability can be enabled. No AI image, video, music, voice, research,
chat result or website generation is claimed by this checkpoint.

Validation: normal npm dependency resolution succeeded after correcting the existing
Vite/esbuild compatibility and Recharts react-is peer. `npm run lint`, `npm run
build`, and `node --test tests/dojo-boundary.test.mjs tests/dojo-runtime.test.mjs`
all passed (five native tests). Loopback-only production HTTP/WS tests verified the
ten former endpoints and unknown route, explicit unavailable status/voice closure,
four HTML responses and non-AI screening-summary response. No credentials, live
providers, audio/video capture, external data, purchases or deployments were used.
The attempted Chromium DOM smoke was blocked before launch by an absent local
browser binary; the standard download returned 403, so visual smoke is unverified.
