import { describe, expect, it } from 'vitest';
import { detect } from '../../src/detect/pipeline';
import type { Detector } from '../../src/detect/types';

const stub = (text: string, ...values: string[]): Detector => ({
  detect: async () => values.map((v) => ({ start: text.indexOf(v), end: text.indexOf(v) + v.length, label: 'PERSON' })),
});

describe('M1-AC-05 pipeline wiring (stub detector)', () => {
  it('M1-AC-05 a model span running over a blank line is clipped', async () => {
    const t = 'Zdenek\n\nKolar';
    const f = await detect(t, 'cs', stub(t, t));
    expect(f.map((x) => x.text)).toEqual(['Zdenek', 'Kolar']);
  });

  it('M1-AC-05 a value found once is propagated to its repeat, from 4 characters up', async () => {
    for (const v of ['Hugo', 'Zdenek Kolar']) {
      const t = `${v} a potom znovu ${v}.`;
      const f = await detect(t, 'cs', stub(t, v));
      expect(f.map((x) => x.start), v).toEqual([0, t.lastIndexOf(v)]);
    }
    const t = 'Eva a potom znovu Eva.'; // 3 characters: not propagated
    expect((await detect(t, 'cs', stub(t, 'Eva'))).map((x) => x.start)).toEqual([0]);
  });
});
