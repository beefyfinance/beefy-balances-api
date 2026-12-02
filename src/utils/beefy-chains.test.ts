import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ChainId, allChainIds } from '../config/chains';
import {
  findUnsupportedActiveChains,
  getActiveChainIds,
  getChainStatuses,
  resetChainStatusCache,
  toChainStatuses,
} from './beefy-chains';

const okResponse = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

describe('beefy-chains', () => {
  const fetchMock = jest.fn<typeof fetch>();

  beforeEach(() => {
    resetChainStatusCache();
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('marks only chains flagged eol by the api as eol', () => {
    const statuses = toChainStatuses({
      [ChainId.sonic]: { status: 'eol' },
      [ChainId.base]: { status: 'active' },
      [ChainId.arc]: { status: 'something-new' },
      metis: { status: 'eol' },
    });
    expect(statuses[ChainId.sonic]).toBe('eol');
    expect(statuses[ChainId.base]).toBe('active');
    expect(statuses[ChainId.arc]).toBe('active');
    // missing from the api response
    expect(statuses[ChainId.polygon]).toBe('active');
    expect(Object.keys(statuses).sort()).toEqual([...allChainIds].sort());
  });

  it('lists active beefy chains this service does not support', () => {
    expect(
      findUnsupportedActiveChains({
        [ChainId.base]: { status: 'active' },
        newchain: { status: 'active' },
        metis: { status: 'eol' },
      })
    ).toEqual(['newchain']);
  });

  it('filters eol chains out of the active chain list and caches the result', async () => {
    fetchMock.mockResolvedValue(okResponse({ [ChainId.sonic]: { status: 'eol' } }));

    const active = await getActiveChainIds();
    expect(active).not.toContain(ChainId.sonic);
    expect(active).toContain(ChainId.base);

    await getActiveChainIds();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('treats every chain as active when the api cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));

    expect(await getActiveChainIds()).toEqual(allChainIds);
  });

  it('keeps the last known statuses when a refresh fails', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(0);
    fetchMock.mockResolvedValueOnce(okResponse({ [ChainId.sonic]: { status: 'eol' } }));
    expect((await getChainStatuses())[ChainId.sonic]).toBe('eol');

    // past the cache ttl, the api now fails
    jest.spyOn(Date, 'now').mockReturnValue(24 * 60 * 60 * 1000);
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    expect((await getChainStatuses())[ChainId.sonic]).toBe('eol');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
