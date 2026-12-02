---
name: Source-file reads in jsdom tests
description: Why Node URL construction can still fail for source-file assertions in Vitest's jsdom environment.
---

For source-file assertions in jsdom tests, resolve files from the package working directory rather than from `import.meta.url`.

**Why:** Vitest can rewrite `import.meta.url` to an HTTP URL in this environment. Importing Node's `URL` does not restore a file scheme, so `readFileSync` still rejects the result.

**How to apply:** When adding source-file assertions to browser-environment tests, use package-relative paths under the normal package test command, or explicitly resolve a known filesystem root.
