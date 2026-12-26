# M1 manual checks / Ruční kontroly

## AC-36 staging deploy (maintainer)

Prerequisites: `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit + Zone DNS/Workers Routes for `kryhut.dev`) and `CLOUDFLARE_ACCOUNT_ID` in the environment; `npm ci` done.

```sh
npm run deploy        # build + check:dist + wrangler deploy -> https://pruh-engine.kryhut.dev
curl -sI https://pruh-engine.kryhut.dev/ | grep -iE 'content-security-policy|x-robots-tag'
```

Expected: the CSP from SPEC §3 (`default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; …`) and `x-robots-tag: noindex`.
Then on the live site: paste `tests/fixtures/sample.txt`, review, download; DevTools → Network shows only `pruh-engine.kryhut.dev` requests; switch the network off after the first load and repeat.
`wrangler.jsonc` serves `pruh.kryhut.dev` (production) and `pruh-engine.kryhut.dev`.
