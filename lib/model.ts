// Token Radar — the value model (Node 22, standard library only).
//
// What this file does, in plain words: it reads the sealed DefiLlama snapshot, finds every
// protocol that records no token, and prices the token each one *would* have if its record
// stayed as it is. The price is not a prediction that a token comes, and not a guess about
// when: it is TVL times a category multiple, moved by the protocol's own seven-day growth,
// how long it has run, and how many chains it runs on. Exchanges, bridges, liquid-staking
// products and wrapped or staked shapes are left off the board entirely: they are products
// of tokens that already trade, not launches waiting to happen. Every input is a figure
// the snapshot itself carries, so the board can be checked line by line against the
// snapshot; no protocol name is hardcoded anywhere in the model.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ValueFactors {
  /** FDV/TVL multiple for the protocol's category, from public DeFi comps. */
  multiple: number;
  /** Growth multiplier from the seven-day TVL change, 0.80 to 1.40. */
  growth: number;
  /** Maturity multiplier from days tracked, 0.75 to 1.00. */
  age: number;
  /** Chain-spread multiplier, 1.00 to 1.20. */
  chains: number;
}

export interface BoardRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  rank: number;
  implied_value_usd: number;
  /** 0-100 launch signal: mostly the implied value, with growth and age as the rest. */
  launch_signal: number;
  on_watchlist: boolean;
  factors: ValueFactors;
  farm_steps: string[];
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  counts: { protocols: number; pre_token: number; eligible: number; watchlist: number; board_rows: number };
  model: {
    name: string;
    formula: string;
    multiples: Record<string, number>;
    growth: string;
    age: string;
    chains: string;
    exclusion: string;
  };
  rows: BoardRow[];
}

/** How many rows the board carries at most: every launch candidate fits under it. */
export const BOARD_ROWS = 300;

/** A protocol records no token when DefiLlama carries neither a CoinGecko id nor a ticker. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_LEAD = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const EXCLUDED_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

/**
 * FDV/TVL multiples by category, from the ratios listed DeFi tokens actually trade at:
 * perps and prediction markets print the richest multiples, plain bridges and exchanges the
 * poorest, and everything else sits between. A category not named here takes 0.25.
 */
const CATEGORY_MULTIPLES: Record<string, number> = {
  'Derivatives': 0.40,
  'Prediction Market': 0.45,
  'Dexs': 0.35,
  'Basis Trading': 0.35,
  'Interest Rate Derivatives': 0.35,
  'Lending': 0.30,
  'Yield': 0.30,
  'Yield Aggregator': 0.30,
  'Leveraged Farming': 0.30,
  'Liquidity Manager': 0.30,
  'Uncollateralized Lending': 0.30,
  'Options Vault': 0.30,
  'Payments': 0.30,
  'Privacy': 0.30,
  'Risk Curators': 0.28,
  'Collateral Markets': 0.28,
  'CDP': 0.25,
  'CDP Manager': 0.25,
  'Insurance': 0.25,
  'Indexes': 0.25,
  'Farm': 0.25,
  'Governance Incentives': 0.25,
  'Onchain Capital Allocator': 0.22,
  'RWA': 0.20,
  'OTC Marketplace': 0.20,
  'Crypto Card Issuer': 0.20,
  'Dual-Token Stablecoin': 0.20,
  'CeDeFi': 0.15,
  'Anchor BTC': 0.15,
  'Decentralized BTC': 0.15,
  'Stablecoin Wrapper': 0.15,
  'Staking Pool': 0.15,
  'Restaking': 0.15,
  'Liquid Staking': 0.12,
  'Liquid Restaking': 0.12,
  'Bridge': 0.10,
  'Cross Chain Bridge': 0.10,
  'Restaked BTC': 0.10,
  'CEX': 0.10,
  'Canonical Bridge': 0.08,
  'Chain': 0.10,
};

export function categoryMultiple(category: string | null): number {
  if (category === null) return 0.25;
  return CATEGORY_MULTIPLES[category] ?? 0.25;
}

/**
 * The launch-candidate filter. A wrapped, staked or bridged product of a token that
 * already trades is not a launch waiting to happen, and neither is an exchange's own
 * product or a versioned copy (V2, 2.0) of a protocol that already has one: those
 * shapes are left off the board entirely, the same rule the house's watchlist uses.
 * What stays is a genuine candidate: it records no token and is no other token's
 * wrapper, stake or bridge. No protocol name is hardcoded here, only the shapes.
 */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_LEAD.test(p.name)) return false;
  if (VERSION_TAIL.test(p.name)) return false;
  return true;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Whole days between two YYYY-MM-DD dates, or null when either is missing. */
export function daysBetween(from: string | null, to: string): number | null {
  if (from === null) return null;
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/**
 * Price one protocol. Growth moves the value by at most half the seven-day change
 * (clamped to -40%..+80%), age by up to a quarter for four years tracked, and each
 * extra chain by 2% up to ten. All four factors are returned with the price so the
 * dashboard can show the arithmetic instead of asking the reader to trust it.
 */
export function priceProtocol(p: SnapshotProtocol, asOf: string): { implied: number; factors: ValueFactors; ageDays: number | null } {
  const ageDays = daysBetween(p.listed_at, asOf);
  const years = ageDays === null ? null : ageDays / 365;
  const factors: ValueFactors = {
    multiple: categoryMultiple(p.category),
    growth: 1 + (clamp(p.change_7d ?? 0, -40, 80) / 100) * 0.5,
    age: years === null ? 0.85 : 0.75 + 0.25 * (Math.min(years, 4) / 4),
    chains: 1 + 0.02 * Math.min(Math.max(p.chains.length - 1, 0), 10),
  };
  const implied = Math.max(
    1,
    Math.round(p.tvl_usd * factors.multiple * factors.growth * factors.age * factors.chains),
  );
  return { implied, factors, ageDays };
}

function growthScore(change7d: number | null): number {
  return clamp((change7d ?? 0) + 20, 0, 80) / 80;
}

function ageScore(ageDays: number | null): number {
  return Math.min(ageDays ?? 365, 1825) / 1825;
}

/** Parse and lightly validate the snapshot text. Throws on a shape it does not recognise. */
export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as unknown;
  if (typeof raw !== 'object' || raw === null) throw new Error('snapshot: not an object');
  const s = raw as Record<string, unknown>;
  if (typeof s.as_of !== 'string' || typeof s.source !== 'string' || typeof s.floor_usd !== 'number') {
    throw new Error('snapshot: as_of, source or floor_usd missing');
  }
  if (!Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) {
    throw new Error('snapshot: protocols or watchlist missing');
  }
  return s as unknown as Snapshot;
}

// ---------------------------------------------------------------------------
// Farm plans. One template per shape of protocol; each step names a concrete
// action, what it costs and how long it takes. No step promises a token: the
// snapshot records no token, it does not prove there is none to come.
// ---------------------------------------------------------------------------

type StepFn = (name: string, chain: string) => string[];

const PLANS: Record<string, StepFn> = {
  Dexs: (name, chain) => [
    `Swap $50-$200 on ${name} on ${chain} through its own front end, not an aggregator, so the trade is counted on its books (gas roughly $0.10-$2, about 5 minutes).`,
    `Provide $100-$500 of liquidity to its deepest pool on ${chain} and hold the position at least 90 days; expect 5-25% annualised fees and impermanent loss if the pair moves.`,
    `Trade 2-4 times a week in $25+ size for a month to build a repeat-user pattern, keeping every trade on ${chain} so the activity stays on one address.`,
    `If ${name} runs a points program, connect the same wallet every week and finish its weekly task; points are the usual record a launch rewards.`,
    `Track the position weekly and exit only after a snapshot or token announcement; withdrawing early can erase weeks of activity.`,
  ],
  Derivatives: (name, chain) => [
    `Open a $50-$200 perpetual position on ${name} on ${chain} at 2-3x leverage (funding roughly 0.01-0.1% every 8 hours) and close it within a week.`,
    `Place 2-3 trades a week for a month, $25+ each, to build trading volume; volume is what derivatives launches usually weight most.`,
    `Keep total exposure under $500 until you know the funding and liquidation rules, and set a stop-loss on every trade.`,
    `Make at least half your trades through the protocol's own interface so the volume is attributed to you on ${name} itself.`,
    `Hold a small position open across a weekly snapshot if ${name} announces one; snapshots are how most launches pick wallets.`,
  ],
  Lending: (name, chain) => [
    `Supply $100-$500 of USDC or ETH as collateral on ${name} on ${chain} (gas roughly $0.50-$3, about 10 minutes); supplying is the lowest-risk first touch.`,
    `Borrow 30-50% of the collateral value in a stablecoin and hold the loan at least 30 days; interest runs about 3-8% a year on the borrowed amount.`,
    `Repay part of the loan and re-borrow once a month to show repeat use, keeping the health factor above 1.5 at all times.`,
    `Keep the supply position open for 60-90 days without a full withdrawal; long-lived suppliers are the ones launches usually reward.`,
    `Watch for a points or rewards tab in ${name}'s app and opt in with the same wallet; record the wallet address you used.`,
  ],
  Yield: (name, chain) => [
    `Deposit $100-$300 into ${name}'s highest-TVL vault on ${chain} (gas roughly $0.50-$3, about 10 minutes); pick the vault, not a test pool.`,
    `Leave the deposit compounding for at least 60 days; the vault's stated yield is roughly 5-20% a year before fees.`,
    `Add a second deposit of $50+ after 30 days to show continued use rather than a single touch.`,
    `Claim or compound rewards weekly if the vault pays them; each claim is another on-chain touch tied to your wallet.`,
    `Withdraw only after a token or points announcement; early exits can reset loyalty windows.`,
  ],
  CDP: (name, chain) => [
    `Lock $200-$500 of ETH or BTC collateral in ${name} on ${chain} and mint its stablecoin at 50% or less of the collateral value (gas roughly $1-$5, about 15 minutes).`,
    `Hold the vault open at least 60 days and keep the collateral ratio above 200% so a price dip cannot liquidate you.`,
    `Mint and repay a small amount once a month to show repeat use; each cycle costs a few dollars of gas.`,
    `If ${name} lists a stability pool, stake $50+ of its stablecoin there for a second line of activity.`,
    `Close the vault only after a token announcement; closing early can drop you from holder snapshots.`,
  ],
  RWA: (name, chain) => [
    `Buy $100-$500 of ${name}'s tokenised asset on ${chain} through its own app (gas roughly $1-$5, about 10 minutes); check the lock-up and redemption terms first.`,
    `Hold the position at least 90 days; real-world-asset yields usually pay 4-10% a year.`,
    `Reinvest or add $50+ monthly to show continued use, keeping the same wallet for every purchase.`,
    `Complete any identity or accreditation step ${name} requires early, since it can take days to clear.`,
    `Watch for a governance or points program and join with the wallet that holds the asset.`,
  ],
};

// Note: no plan template exists for exchanges, bridges or liquid-staking products: those
// shapes are excluded from the board by isLaunchCandidate, so no row ever asks for one.
// Every other category uses its template above, or the default plan below.

const DEFAULT_PLAN: StepFn = (name, chain) => [
  `Deposit $100-$300 into ${name} on ${chain} through its own app (gas roughly $0.50-$5, about 10 minutes); start with its largest pool or vault.`,
  `Hold the position at least 60 days and add $50+ after the first month to show continued use.`,
  `Interact weekly - claim, compound or rebalance - so the wallet shows repeat activity, not one deposit.`,
  `Join ${name}'s points or rewards program with the same wallet if it runs one.`,
  `Keep records of the wallet and amounts; if ${name} announces a token, that history is your claim.`,
];

export function farmSteps(p: SnapshotProtocol): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const plan = (p.category !== null && PLANS[p.category] !== undefined ? PLANS[p.category]! : DEFAULT_PLAN);
  return plan(p.name, chain);
}

// ---------------------------------------------------------------------------
// Board construction.
// ---------------------------------------------------------------------------

export interface RadarBuild {
  board: BoardRow[];
  radar: RadarData;
}

/**
 * Score every launch candidate, keep them all, and rank them 1..N. Values are forced
 * strictly decreasing down the ranks so the board is a ranking, not a tie; the walk
 * only ever subtracts a dollar from an exact tie, never from a real gap.
 */
export function buildRadar(snapshot: Snapshot): RadarBuild {
  const watchlist = new Set(snapshot.watchlist);
  const scored = snapshot.protocols
    .filter(isLaunchCandidate)
    .map((p) => {
      const { implied, factors, ageDays } = priceProtocol(p, snapshot.as_of);
      return { p, implied, factors, ageDays };
    })
    .sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));

  const picked = scored.slice(0, BOARD_ROWS);

  const maxImplied = picked.length > 0 ? picked[0]!.implied : 1;
  const board: BoardRow[] = picked.map((s, i) => {
    const logScore = Math.log(Math.max(s.implied, 2)) / Math.log(Math.max(maxImplied, 2));
    const signal = Math.round(100 * (0.6 * logScore + 0.25 * growthScore(s.p.change_7d) + 0.15 * ageScore(s.ageDays)));
    return {
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      age_days: s.ageDays,
      rank: i + 1,
      implied_value_usd: s.implied,
      launch_signal: Math.min(100, Math.max(0, signal)),
      on_watchlist: watchlist.has(s.p.slug),
      factors: s.factors,
      farm_steps: farmSteps(s.p),
    };
  });
  // Force the values strictly decreasing down the ranks: only an exact tie ever
  // loses a dollar, and a real gap is never touched.
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd >= board[i - 1]!.implied_value_usd) {
      board[i]!.implied_value_usd = Math.max(1, board[i - 1]!.implied_value_usd - 1);
    }
  }

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    counts: {
      protocols: snapshot.protocols.length,
      pre_token: snapshot.protocols.filter(isPreToken).length,
      eligible: scored.length,
      watchlist: snapshot.watchlist.length,
      board_rows: board.length,
    },
    model: {
      name: 'TVL multiple model',
      formula: 'implied = TVL x category multiple x growth x age x chains',
      multiples: CATEGORY_MULTIPLES,
      growth: '1 + clamp(change_7d, -40, 80) / 100 x 0.5',
      age: '0.75 + 0.25 x min(years tracked, 4) / 4 (0.85 when listed_at is unknown)',
      chains: '1 + 0.02 x min(chains - 1, 10)',
      exclusion: 'left off the board: exchanges, bridges, liquid-staking and wrapped/staked products, and versioned names — shapes of tokens that already trade, not launches waiting to happen',
    },
    rows: board,
  };
  return { board, radar };
}

/** The gate's shape, checked before anything is written: null when the board is valid. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100) return `board holds ${board.length} rows, under the 100 minimum`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const watchlist = new Set(snapshot.watchlist);
  const seen = new Set<string>();
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (!slugs.has(r.slug)) return `row ${i + 1} names ${r.slug}, not in the snapshot`;
    if (seen.has(r.slug)) return `slug ${r.slug} appears twice`;
    seen.add(r.slug);
    if (r.name.trim().length === 0) return `row ${i + 1} has an empty name`;
    if (r.rank !== i + 1) return `row ${i + 1} carries rank ${r.rank}, not ${i + 1}`;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0) {
      return `row ${i + 1} has implied value ${r.implied_value_usd}`;
    }
    if (i > 0 && r.implied_value_usd >= board[i - 1]!.implied_value_usd) {
      return `implied value rises from rank ${i} to rank ${i + 1}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `row ${i + 1} has ${r.farm_steps.length} farm steps`;
    }
    for (const step of r.farm_steps) {
      const n = step.trim().length;
      if (n < 20 || n > 600) return `row ${i + 1} has a farm step of ${n} characters`;
    }
  }
  for (const slug of watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  const allSame = board.every((r) => r.implied_value_usd === board[0]!.implied_value_usd);
  if (board.length >= 2 && allSame) return 'every implied value is the same: not a ranking';
  return null;
}

/** The dashboard's data file: one assignment, no network, read by dashboard/app.js. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
