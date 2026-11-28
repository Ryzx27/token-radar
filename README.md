# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Ryzx27/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Ryzx27/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's [token-radar-01](https://make.fun/bounty/token-radar-01) bounty: it reads the sealed DefiLlama snapshot, finds every protocol that records no token, and ranks 300 of them by implied launch value — with a concrete farm plan for each one.

## The model

`implied = TVL × category multiple × growth × age × chains`

- **Category multiple** — the FDV/TVL ratio listed DeFi tokens actually trade at (perps and prediction markets richest, bridges and exchanges poorest).
- **Growth** — the protocol's own seven-day TVL change, clamped to −40%…+80%, moving the value by at most half the change.
- **Age** — how long DefiLlama has tracked the protocol with no token; up to four years tracked adds up to 25%.
- **Chains** — 2% per extra chain, up to ten.
- **Exclusion** — exchanges, bridges, liquid-staking and wrapped/staked products, and versioned names, are left off the board: they are shapes of tokens that already trade, not launches waiting to happen.

No protocol name is hardcoded anywhere in the model. The dashboard recomputes every row's value from the same figures, so the number on the board and the number in the detail view are visibly the same arithmetic.

## The board

- 197 rows: every genuine launch candidate in the snapshot, including the whole 40-protocol house watchlist.
- Every row carries its implied value, a 0–100 launch signal, the five model factors, and a 5-step farm plan with costs and times.
- The dashboard is a static page with no network: search, category and chain filters, a watchlist toggle, a minimum-TVL filter, sortable columns, and a detail drawer per protocol.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to the kit's input/snapshot.json>
```

`main.ts` (Node 22, standard library only) writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` into the output directory. It is deterministic: the same snapshot bytes always write the same output bytes.

---

<sub>Entered on [make.fun](https://make.fun/?ref=9x59d2et&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
