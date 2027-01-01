import { describe, expect, it } from 'vitest';
import {
  MAX_GRAPH_SAMPLES,
  MAX_IMPLICIT_GRID,
  PX_PER_CELL,
  PX_PER_SAMPLE,
  computeAutoWindow,
  computeManualWindow,
} from './constants';

describe('computeAutoWindow', () => {
  const view = { xMin: -16, xMax: 16, yMin: -8, yMax: 8, pxPerUnit: 20 };

  it('pads each side by 25%', () => {
    expect(computeAutoWindow(view).bounds).toEqual({ xMin: -24, xMax: 24, yMin: -12, yMax: 12 });
  });

  it.each([5, 20, 32, 33, 300])('keeps resolution within half of the pixel target at %d px/unit', (pxPerUnit) => {
    // 화면 1000px 에 보이는 범위
    const half = 500 / pxPerUnit;
    const w = computeAutoWindow({ xMin: -half, xMax: half, yMin: -half, yMax: half, pxPerUnit });
    const samplePx = w.step * pxPerUnit;
    expect(samplePx).toBeLessThanOrEqual(PX_PER_SAMPLE);
    expect(samplePx).toBeGreaterThan(PX_PER_SAMPLE / 2);
    const cellPx = ((w.bounds.xMax - w.bounds.xMin) / (w.gridSize - 1)) * pxPerUnit;
    expect(cellPx).toBeLessThanOrEqual(PX_PER_CELL);
    expect(cellPx).toBeGreaterThan(PX_PER_CELL / 2 - 0.01);
  });

  it('caps the implicit grid', () => {
    const wide = { xMin: -100, xMax: 100, yMin: -50, yMax: 50, pxPerUnit: 64 };
    expect(computeAutoWindow(wide).gridSize).toBe(MAX_IMPLICIT_GRID);
  });
});

describe('computeManualWindow', () => {
  const range = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
  const view = { xMin: -24, xMax: 24, yMin: -12, yMax: 12, pxPerUnit: 40 };

  it('covers the visible area with samples aligned to the given xMin and step', () => {
    const w = computeManualWindow(range, 3, view);
    expect(w.step).toBe(3);
    expect(w.bounds).toEqual({ xMin: -25, xMax: 25, yMin: -12, yMax: 12 });
  });

  it('uses only the given range when the view is unknown or still shows another range', () => {
    expect(computeManualWindow(range, 0.5, null).bounds).toEqual(range);
    expect(computeManualWindow(range, 0.5, { ...view, xMin: 0 }).bounds).toEqual(range);
  });

  it('does not exceed the sample limit by extending the range', () => {
    for (const step of [20 / MAX_GRAPH_SAMPLES, 20 / 60_000]) {
      const { bounds } = computeManualWindow(range, step, view);
      expect(bounds.xMin).toBeLessThanOrEqual(range.xMin);
      expect((bounds.xMax - bounds.xMin) / step).toBeLessThanOrEqual(MAX_GRAPH_SAMPLES + 1e-6);
    }
  });
});
