import { describe, expect, it } from 'vitest';
import { captureMinutes } from './metrics';
import type { Panel } from './types';

const panel = (minutes: number[]): Panel => ({
  photos: Object.fromEntries(minutes.map((m, i) => [String(i), { ownerType: 'item', deletedAt: null, createdAt: new Date(m * 60000).toISOString() }])),
} as unknown as Panel);

describe('captureMinutes', () => {
  it('median first→last item photo, panels with 10+ photos only', () => {
    const ten = (span: number) => Array.from({ length: 10 }, (_, i) => (i * span) / 9);
    expect(captureMinutes([panel(ten(3)), panel(ten(4)), panel(ten(9)), panel([0, 50])])).toBeCloseTo(4);
    expect(captureMinutes([panel([0, 1])])).toBeNull();
  });
});
