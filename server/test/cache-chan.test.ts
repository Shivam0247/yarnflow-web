/** stock results are kept until something that moves stock is saved, then worked out again in the background */
import { describe, expect, it } from 'vitest';
import { bumpChan, memoChan } from '../src/lib/cache.js';

describe('memoChan', () => {
  it('keeps a result until its channel moves on, then rebuilds the used views in the background', async () => {
    let runs = 0;
    const fn = async () => ++runs;
    expect(await memoChan('t1', 'k', 60_000, fn)).toBe(1);
    expect(await memoChan('t1', 'k', 60_000, fn)).toBe(1); // kept
    bumpChan('other'); // another channel: still kept
    expect(await memoChan('t1', 'k', 60_000, fn)).toBe(1);
    bumpChan('t1');
    await new Promise((r) => setTimeout(r, 1700)); // the background rebuild after a save
    expect(runs).toBe(2);
    expect(await memoChan('t1', 'k', 60_000, fn)).toBe(2); // ready, nobody waited
    expect(runs).toBe(2);
  });
});
