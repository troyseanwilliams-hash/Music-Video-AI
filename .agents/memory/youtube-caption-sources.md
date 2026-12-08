---
name: YouTube caption sources
description: Which YouTube caption sources still return text without a browser token, and how to diagnose "blocked" errors.
---
Caption URLs taken from the watch page (or the WEB player client) now return HTTP 200 with an empty body unless a browser proof token is attached. Tracks returned by the ANDROID and IOS app player clients still download normally (verified Dec 2026). WEB, MWEB and embedded clients return UNPLAYABLE/ERROR.

**Why:** the first version used the watch page path and showed "YouTube temporarily blocked the request" to users on the published app, even though captions existed.

**How to apply:** treat an empty caption body as a refusal and try the next source, never as "no captions". Each failure logs per-source `attempts` (on the "YouTube transcript request failed" line); read those in production logs before changing clients. If every app client is refused from production IPs, a paid transcript provider is the user's decision. The feature must stay text-only (no audio download, no AssemblyAI).

**Production update (Dec 2026):** YouTube refuses every direct method (ANDROID, IOS, watch page) from the published server ("Sign in to confirm you're not a bot"), while dev still works. The owner chose the Supadata transcript service (`SUPADATA_API_KEY`, `mode=native` = existing captions only, no AI transcription) as the first source; direct YouTube is the fallback only. Supadata does not report whether captions were auto-generated.
