# ADR 0001: Detection = model ∪ rules, then propagation

Status: proposed (M1 spec) · Date: 2026-12-26

## Context
The spike (docs/spike.md §3) shows that `@newmean-ai/pii` large alone finds 20/25 Czech and 16/20 English items at about 100 % precision. It is blind to parcel numbers, health details and the signing place/date. The rules alone find 20/25 and 14/20, but they cannot find names. Signature blocks repeat names, and the model sometimes tags only part of the repeat ("Rose Carter").

## Decision
`detect(text, lang)` = trim(clip(model spans at blank lines)) ∪ rules(lang) ∪ rules(always), merged by **union**: overlapping or touching spans become one span. Redaction only needs coverage, so we never choose between overlapping candidates. Then **propagation**: every found or manually added value of ≥ 4 characters is redacted at all of its other exact occurrences. Rule sets: `cs` (rodné číslo, IČO, CZ account, PSČ, CZ phone, nar., parc./p. č., address, signing V … dne, health triggers), `en` (DOB phrasing, UK NI, US SSN, UK postcode, US state+ZIP, street line, health triggers, Signed in … on …), `always` (e-mail incl. OCR variant, IBAN mod 97, card Luhn, international `+` phone). The language comes from a heuristic and the user can override it.

## Consequences
+ 25/25 and 20/20 on the samples, with no extra false positives when all rule sets run (measured).
− Over-redaction is possible (a propagated value that also occurs as non-personal text). It is visible and can be toggled off in the review screen.
Rejected: "model wins on overlap" or "longest wins" voting (more code, no measured gain); DocCloak's NER providers (83–343 MB, owner veto); the pii package's `regex: true` (its README says it doubles over-masking for almost no gain, and it has no Czech patterns).
