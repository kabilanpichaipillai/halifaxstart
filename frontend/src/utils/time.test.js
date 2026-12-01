import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS, MINUTE_MS, MS_PER_SECOND } from './time';

// #180: the units every duration is built from.
describe('time units', () => {
  it('builds minutes, hours and days from milliseconds', () => {
    expect(MS_PER_SECOND).toBe(1000);
    expect(MINUTE_MS).toBe(60_000);
    expect(HOUR_MS).toBe(3_600_000);
    expect(DAY_MS).toBe(86_400_000);
  });
});
