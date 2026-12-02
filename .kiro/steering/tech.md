---
inclusion: always
---

# Technology

- TypeScript in strict mode, ES modules, no UI framework. SVG for the stage,
  plain DOM for panels, the browser's print dialog for the cue card.
- Vite builds the static site (`base: './'`, output in `dist/`). Vitest runs
  the unit tests. Node 22.18 or later, which runs `scripts/*.ts` directly.
- Zero runtime dependencies: `src/` imports only its own modules and the
  fixture. Do not add a runtime package. Dev tools are pinned to exact
  versions; adding one needs a reason in the commit message.
- Commands: `npm ci`, `npm run dev`, `npm run build`, `npm test`,
  `npm run typecheck`, `npm run check` (typecheck + tests), `npm run guard`
  (commit guard).

## Code style

- Readonly data, pure functions that return new values, discriminated unions
  for state. No classes are needed.
- `erasableSyntaxOnly` is on: no `enum`, `namespace` or parameter properties.
- Inside `src/`, import without file extensions (`./schema`).
- A stub throws through `notImplemented(name, packet)`. When a packet
  implements a function, delete its stub call; delete the helper itself once
  no stub is left.

## Tests

- Vitest, `tests/*.test.ts`, node environment. The core is pure, so test it
  without a DOM.
- The sample show `fixtures/wren-halt.show.json` is the oracle. Build edge
  cases by copying it in the test, never by editing the fixture.
- Each `it.todo` names an acceptance criterion (for example `5.2`). The packet
  that implements it turns the todo into a test and keeps the number in the
  name. Write the test first and watch it fail.

## Security

- A show file is untrusted input. Validate it before use, cap imports at
  1 MB, and render its text with `textContent`. Never use `innerHTML`,
  `insertAdjacentHTML`, `eval` or `new Function`.
- No network calls of any kind (`tests/architecture.test.ts` checks).
