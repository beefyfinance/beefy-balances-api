import { type ChainId, allChainIds } from '../config/chains';
import { getLoggerFor } from './log';

const logger = getLoggerFor('beefy-chains');

export const BEEFY_CHAINS_API = 'https://api.beefy.finance/chains';

export type ChainStatus = 'active' | 'eol';
export type ChainStatuses = Record<ChainId, ChainStatus>;

type ApiChain = { id?: unknown; status?: unknown };
type ApiChains = Record<string, ApiChain>;

const SUCCESS_TTL_MS = 10 * 60 * 1000; // 10 minutes
const FAILURE_TTL_MS = 60 * 1000; // retry a failed fetch after 1 minute
const FETCH_TIMEOUT_MS = 5000;

let cached: { statuses: ChainStatuses; expiresAt: number } | null = null;
let lastKnown: ChainStatuses | null = null;
let inflight: Promise<ChainStatuses> | null = null;

const allActive = (): ChainStatuses =>
  Object.fromEntries(allChainIds.map(chain => [chain, 'active'])) as ChainStatuses;

/**
 * Maps the beefy api response onto the chains this service supports.
 * A supported chain is only considered eol when the api says so explicitly,
 * so a chain missing from the api (or with an unknown status) stays active.
 */
export function toChainStatuses(apiChains: ApiChains): ChainStatuses {
  const statuses = allActive();
  for (const chain of allChainIds) {
    if (apiChains[chain]?.status === 'eol') {
      statuses[chain] = 'eol';
    }
  }
  return statuses;
}

/** Chains marked active on beefy that this service has no subgraph/viem config for. */
export function findUnsupportedActiveChains(apiChains: ApiChains): string[] {
  const supported = new Set<string>(allChainIds);
  return Object.entries(apiChains)
    .filter(([id, chain]) => chain?.status === 'active' && !supported.has(id))
    .map(([id]) => id);
}

async function fetchChainStatuses(): Promise<ChainStatuses> {
  const res = await fetch(BEEFY_CHAINS_API, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) {
    throw new Error(`${BEEFY_CHAINS_API} responded with ${res.status}`);
  }
  const body = (await res.json()) as unknown;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error(`${BEEFY_CHAINS_API} returned an unexpected payload`);
  }
  const apiChains = body as ApiChains;

  const unsupported = findUnsupportedActiveChains(apiChains);
  if (unsupported.length > 0) {
    logger.info({ msg: 'Chains active on beefy but not supported here', data: { unsupported } });
  }

  return toChainStatuses(apiChains);
}

async function refresh(): Promise<ChainStatuses> {
  try {
    const statuses = await fetchChainStatuses();
    lastKnown = statuses;
    cached = { statuses, expiresAt: Date.now() + SUCCESS_TTL_MS };
    return statuses;
  } catch (e) {
    // fail open: keep serving the last known statuses, or treat every chain as active
    const statuses = lastKnown ?? allActive();
    logger.warn({
      msg: 'Failed to fetch chain statuses from beefy api, using fallback',
      data: { error: String(e), fallback: lastKnown ? 'last-known' : 'all-active' },
    });
    cached = { statuses, expiresAt: Date.now() + FAILURE_TTL_MS };
    return statuses;
  }
}

/** Status of every supported chain, as reported by the beefy api (cached). */
export async function getChainStatuses(): Promise<ChainStatuses> {
  if (cached && cached.expiresAt > Date.now()) {
    return cached.statuses;
  }
  if (!inflight) {
    inflight = refresh().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

/** Supported chains that are not eol on beefy. */
export async function getActiveChainIds(): Promise<ChainId[]> {
  const statuses = await getChainStatuses();
  return allChainIds.filter(chain => statuses[chain] !== 'eol');
}

export async function isChainActive(chain: ChainId): Promise<boolean> {
  const statuses = await getChainStatuses();
  return statuses[chain] !== 'eol';
}

/** Test helper: forget any cached statuses. */
export function resetChainStatusCache() {
  cached = null;
  lastKnown = null;
  inflight = null;
}
