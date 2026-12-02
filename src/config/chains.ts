import { Enum } from '@sinclair/typebox';
import { StringEnum } from '../utils/typebox';

/**
 * Chains this service can serve: each one needs a deployed `beefy-balances-<chain>` subgraph
 * and a viem chain in utils/viemClient.ts.
 * Whether a chain is still active or eol comes from the beefy api, see utils/beefy-chains.ts:
 * eol chains are left out of the cross-chain queries without having to be removed here.
 */
export enum ChainId {
  arbitrum = 'arbitrum',
  arc = 'arc',
  avax = 'avax',
  base = 'base',
  bsc = 'bsc',
  ethereum = 'ethereum',
  fraxtal = 'fraxtal',
  hyperevm = 'hyperevm',
  megaeth = 'megaeth',
  monad = 'monad',
  optimism = 'optimism',
  plasma = 'plasma',
  polygon = 'polygon',
  robinhood = 'robinhood',
  sonic = 'sonic',
}

export const allChainIds: Array<ChainId> = Object.values(ChainId);
export const chainIdSchema = StringEnum(allChainIds);
export const chainIdAsKeySchema = Enum(ChainId);
