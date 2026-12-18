import { describe, expect, it } from 'vitest';
import type { Point } from '../api';
import { clipCurvesY } from './clipCurves';

const curve = (...ys: number[]): Point[] => ys.map((y, x) => ({ x, y }));

describe('clipCurvesY', () => {
  it('모든 점이 띠 안이면 같은 배열을 그대로 돌려준다', () => {
    const curves = [curve(0, 1, -1), curve(5)];
    expect(clipCurvesY(curves, -10, 10)).toBe(curves);
  });

  it('띠 밖으로 나가는 선분은 경계 교점에서 자르고 기울기를 유지한다', () => {
    // (0, 0) → (1, 20): y = 10 은 x = 0.5
    expect(clipCurvesY([curve(0, 20)], -10, 10)).toEqual([
      [
        { x: 0, y: 0 },
        { x: 0.5, y: 10 },
      ],
    ]);
  });

  it('띠 밖을 지나 다시 들어오면 조각을 나누고, 완전히 밖인 점은 버린다', () => {
    // y = 0, 30, 40, 0: (0→1) 에서 나가고 (2→3) 에서 들어옴
    const out = clipCurvesY([curve(0, 30, 40, 0)], -10, 10);
    expect(out).toEqual([
      [
        { x: 0, y: 0 },
        { x: 1 / 3, y: 10 },
      ],
      [
        { x: 2.75, y: 10 },
        { x: 3, y: 0 },
      ],
    ]);
  });

  it('위에서 아래로 띠를 가로지르는 선분은 양쪽 경계 사이만 남긴다', () => {
    expect(clipCurvesY([curve(20, -20)], -10, 10)).toEqual([
      [
        { x: 0.25, y: 10 },
        { x: 0.75, y: -10 },
      ],
    ]);
  });

  it('float32 를 넘는 값(1e250)과 ±1e308 도 넘치지 않고 자른다', () => {
    const out = clipCurvesY([curve(0, 1e250), curve(1.7e308, -1.7e308)], -10, 10);
    expect(out).toHaveLength(2);
    for (const piece of out) {
      for (const p of piece) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(10);
      }
    }
    expect(out[0]).toEqual([
      { x: 0, y: 0 },
      { x: 1e-249, y: 10 },
    ]);
  });

  it('띠 밖의 점 하나짜리 조각은 버린다', () => {
    expect(clipCurvesY([curve(100), curve(1)], -10, 10)).toEqual([curve(1)]);
  });

  it('경계 위의 점은 띠 안으로 본다', () => {
    const curves = [curve(10, -10)];
    expect(clipCurvesY(curves, -10, 10)).toBe(curves);
  });
});
