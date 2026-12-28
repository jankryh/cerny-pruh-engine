# Lessons

Rules derived from defects that were found in review or QA and then fixed. Read this before planning or
changing code; a new rule is added when a fix is accepted. Format: what broke → the rule → how it is checked.

## Text and Unicode
- **Combining marks break word boundaries.** Propagation matched inside words written in NFD.
  Rule: normalise or treat `\p{M}` as part of the word in every boundary check. Check: a unit test with
  an NFD sample next to each boundary rule.
- **NBSP is ordinary whitespace in Czech documents.** A rule after `k. ú.` / `území` missed values joined
  by U+00A0. Rule: every whitespace in a pattern accepts `[\s\u00A0]`. Check: an NBSP fixture per rule.

## Detection spans
- **A checksum-valid head is not a whole value.** A 9-digit head of a 10-digit birth number (and a
  Luhn-valid head of a longer card number) passed `complete()`, so a value wrapped across lines was
  clipped. Rule: decide span boundaries from line structure, not from "the checksum already passes".
  Check: wrapped-value fixtures in `tests/fixtures/`.
- **Heuristic patches that fail three review rounds mean the model is wrong.** Stop patching and
  redesign the boundary rule first.

## Repo hygiene
- **A hygiene script must not match itself.** Exclude the script path from its own grep. Check: the
  script passes on a clean tree.

## Tests
- **No wall-clock assertions.** A fixed sleep followed by an assert is flaky on a busy runner. Rule:
  wait for a signal (event, promise, route handler), not for time.
