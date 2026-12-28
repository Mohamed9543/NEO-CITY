# Decisions

Short records of choices that are not obvious from the code.

**1. Modular monolith and one separate service.** Computation has a different runtime (NumPy) and load than the API, so only that part is separate.

**2. The city is a pure function.** State is computed from records and time instead of being stored and nudged by random jobs. Domains stay coherent, history can be rebuilt, tests are exact. Cost: values follow a model and never surprise.

**3. One route table instead of controller files.** The brief lists controllers, services, repositories and validators. Routes here declare access, schema and handler in one entry; logic is in services; shared lookups in `repositories/base.js`. A controller layer would only pass arguments on. Access, validation and documentation cannot drift apart.

**4. Zod instead of Mongoose `sanitizeFilter`.** Handlers only receive parsed values, so an operator object cannot reach a query. `sanitizeFilter` also broke the API's own operators.

**5. Roles are code.** The administration page shows the matrix and assigns roles, but does not edit permissions. A misclick there would be a security incident.

**6. No Pandas.** It was in the suggested stack. The engines work on arrays and never on tables, so NumPy and SciPy are enough and the image stays smaller.

**7. Redis is optional.** It adds shared limits, cache and socket events for several instances, and holds nothing durable.

**8. Polling between API and engine.** The API asks for new frames every 400 ms. Simpler than a message broker, and fast enough for a playback of at most 64 frames per second in batches. Commands update the API's own copy at once, so a page never reads the state from before its click.

**9. No imported 3D assets.** Generated geometry keeps the scene tied to the data, small and free of licence questions. Cost: buildings are stylised.

**10. No distance-based LOD.** Requested in the brief, left out for the reason in [3D_ENGINE.md](3D_ENGINE.md). Quality levels and instancing do the work.

**11. Chart colours differ from the brand accents.** The accents are too close in lightness for colour-blind readers. The series use validated steps of the same hues.

**12. The default assistant is not a language model.** `local` answers by rules from the same tools and says so. It works without a key and invents nothing. With `anthropic`, the default model is Claude Opus 5.6 with server-side fallbacks on; that model needs 30-day data retention, so use `AI_MODEL=claude-opus-5-5` under zero retention.

**13. A same-hour comparison.** "Compared with the previous period" shifts by whole days, because night against day would always look like a trend.

**14. Development binds to 127.0.0.1.** Only the container listens on all addresses.
