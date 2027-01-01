import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Curve } from '../api';

vi.mock('../api', () => ({
  calculateGraph: vi.fn(),
  calculateImplicit: vi.fn(),
}));

import { calculateGraph, calculateImplicit } from '../api';
import { isWithinRangeLimit, useGraphStore } from './graphStore';
import { DEFAULT_BOUNDS, MAX_CACHE_ENTRIES } from '../constants';

const graphMock = vi.mocked(calculateGraph);
const implicitMock = vi.mocked(calculateImplicit);

/** 테스트에서 직접 resolve 할 수 있는 Promise */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const store = () => useGraphStore.getState();
/** 구간 하나짜리 곡선 목록 */
const pts = (y: number): Curve[] => [[0, y, 1, y]];

beforeEach(() => {
  graphMock.mockReset();
  implicitMock.mockReset();
  store().reset();
});

describe('compute: 계산 범위', () => {
  it('auto 모드는 수동 범위가 아니라 현재 뷰포트(+ 양옆 25% 여유)를 계산한다', async () => {
    graphMock.mockResolvedValue(pts(1));
    store().setRange2D(-10, 10, -10, 10, 0.1);
    store().setViewportBounds({ xMin: 90, xMax: 110, yMin: -5, yMax: 5, pxPerUnit: 40 });
    store().setExpression('x', 'explicit');

    await store().compute();

    expect(graphMock).toHaveBeenCalledWith(
      // 샘플 간격은 화면 배율 기준: 40px/단위 → 64 로 올려 2px 마다
      { formula: 'x', x_min: 85, x_max: 115, step: 2 / 64 },
      expect.any(Number)
    );
  });

  it('auto 모드에서 뷰포트를 아직 모르면 기본 범위를 쓴다', async () => {
    implicitMock.mockResolvedValue([]);
    store().setExpression('(x^(2)+y^(2))-(1)', 'implicit');

    await store().compute();

    const xPad = (DEFAULT_BOUNDS.xMax - DEFAULT_BOUNDS.xMin) / 4;
    const yPad = (DEFAULT_BOUNDS.yMax - DEFAULT_BOUNDS.yMin) / 4;
    expect(implicitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        x_min: DEFAULT_BOUNDS.xMin - xPad,
        x_max: DEFAULT_BOUNDS.xMax + xPad,
        y_min: DEFAULT_BOUNDS.yMin - yPad,
        y_max: DEFAULT_BOUNDS.yMax + yPad,
        // 30 단위 × 64px / 3px = 640칸
        grid_size: 641,
      }),
      expect.any(Number)
    );
  });

  it('manual 모드는 화면 범위를 모르면 입력한 범위와 간격을 쓴다', async () => {
    graphMock.mockResolvedValue(pts(1));
    store().setViewportBounds({ xMin: 90, xMax: 110, yMin: -5, yMax: 5, pxPerUnit: 40 });
    store().setViewportMode('manual');
    store().setRange2D(-3, 3, -2, 2, 0.5);
    store().setExpression('x', 'explicit');

    await store().compute();

    expect(graphMock).toHaveBeenCalledWith({ formula: 'x', x_min: -3, x_max: 3, step: 0.5 }, expect.any(Number));
  });

  it('manual 모드는 입력한 범위 밖이라도 화면에 보이는 곳까지 계산한다', async () => {
    graphMock.mockResolvedValue(pts(1));
    store().setViewportMode('manual');
    store().setRange2D(-3, 3, -2, 2, 0.5);
    store().setViewportBounds({ xMin: -8, xMax: 8, yMin: -4, yMax: 4, pxPerUnit: 100 });
    store().setExpression('x', 'explicit');

    await store().compute();

    expect(graphMock).toHaveBeenCalledWith({ formula: 'x', x_min: -8, x_max: 8, step: 0.5 }, expect.any(Number));
  });

  it('manual 모드에서 최소 ≥ 최대면 계산하지 않고 안내한다', async () => {
    store().setViewportMode('manual');
    store().setRange2D(3, -3, -2, 2, 0.5);
    store().setExpression('x', 'explicit');

    await store().compute();

    expect(graphMock).not.toHaveBeenCalled();
    expect(store().error).toBe('범위의 최소값이 최대값보다 작아야 합니다.');
  });

  it('모드를 바꾸면 이전 화면 범위를 버리고, 같은 모드를 다시 누르면 유지한다', () => {
    const view = { xMin: 90, xMax: 110, yMin: -5, yMax: 5, pxPerUnit: 40 };
    store().setViewportBounds(view);
    store().setViewportMode('auto');
    expect(store().viewportBounds).toEqual(view);
    store().setViewportMode('manual');
    expect(store().viewportBounds).toBeNull();
  });
});

describe('compute: 결과 반영', () => {
  it('요청마다 더 큰 번호를 보낸다 (백엔드가 이전 계산을 중단하는 기준)', async () => {
    graphMock.mockResolvedValue(pts(1));
    store().setExpression('x', 'explicit');
    await store().compute();
    store().setExpression('x+1', 'explicit');
    await store().compute();

    const [first, second] = graphMock.mock.calls.map(([, id]) => id);
    expect(second).toBeGreaterThan(first);
  });

  it('그릴 곡선이 없으면 안내하고, 곡선이 생기면 지운다', async () => {
    store().setExpression('((x-y)^(2))-(0)', 'implicit');
    implicitMock.mockResolvedValue([]);
    await store().compute();
    expect(store().notice).toContain('곡선을 찾지 못했습니다');
    expect(store().error).toBeNull();

    // 점 하나짜리 조각은 그릴 선이 없음
    store().setExpression('sqrt(-x^(2))', 'explicit');
    graphMock.mockResolvedValue([[0, 0]]);
    await store().compute();
    expect(store().notice).toContain('그릴 곡선이 없습니다');

    store().setExpression('x', 'explicit');
    graphMock.mockResolvedValue(pts(1));
    await store().compute();
    expect(store().notice).toBeNull();
  });

  it('늦게 도착한 이전 요청의 결과는 버린다', async () => {
    const first = deferred<Curve[]>();
    const second = deferred<Curve[]>();
    graphMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    store().setExpression('x', 'explicit');
    const run1 = store().compute();
    store().setExpression('x^(2)', 'explicit');
    const run2 = store().compute();

    second.resolve(pts(2));
    await run2;
    first.resolve(pts(1));
    await run1;

    expect(store().curves).toEqual(pts(2));
    expect(store().loading).toBe(false);
  });

  it('이전 요청의 오류도 최신 결과를 덮어쓰지 않는다', async () => {
    const first = deferred<Curve[]>();
    graphMock.mockReturnValueOnce(first.promise).mockResolvedValueOnce(pts(2));

    store().setExpression('x+', 'explicit');
    const run1 = store().compute();
    store().setExpression('x', 'explicit');
    await store().compute();
    first.reject('Invalid syntax');
    await run1;

    expect(store().error).toBeNull();
    expect(store().curves).toEqual(pts(2));
  });

  it('최신 요청의 오류는 표시하고 로딩을 끝낸다', async () => {
    graphMock.mockRejectedValue('Invalid syntax: x+');
    store().setExpression('x+', 'explicit');

    await store().compute();

    // 엔진 원문 대신 한국어 안내
    expect(store().error).toBe('수식을 해석할 수 없습니다. 괄호와 연산자를 확인해 주세요.');
    expect(store().loading).toBe(false);
  });

  it('같은 요청은 캐시에서 가져온다', async () => {
    graphMock.mockResolvedValue(pts(1));
    store().setExpression('x', 'explicit');

    await store().compute();
    await store().compute();

    expect(graphMock).toHaveBeenCalledTimes(1);
    expect(store().curves).toEqual(pts(1));
  });

  it('수식을 지우면 그래프를 비운다', async () => {
    graphMock.mockResolvedValue(pts(1));
    store().setExpression('x', 'explicit');
    await store().compute();

    store().setExpression('', 'explicit');
    await store().compute();

    expect(store().curves).toEqual([]);
    expect(graphMock).toHaveBeenCalledTimes(1);
  });
});

describe('compute: 캐시', () => {
  it('최근에 다시 쓴 항목은 오래된 항목보다 늦게 밀려난다 (LRU)', async () => {
    graphMock.mockImplementation(async ({ formula }) => pts(Number(formula)));
    const show = async (n: number) => {
      store().setExpression(String(n), 'explicit');
      await store().compute();
    };

    // 0 ~ MAX-1 을 채운 뒤 0 을 다시 쓰고, 새 항목 하나를 추가 → 1 이 밀려나야 함
    for (let n = 0; n < MAX_CACHE_ENTRIES; n++) await show(n);
    await show(0);
    await show(MAX_CACHE_ENTRIES);
    graphMock.mockClear();

    await show(0);
    expect(graphMock).not.toHaveBeenCalled();
    await show(1);
    expect(graphMock).toHaveBeenCalledTimes(1);
  });
});

describe('compute: 아주 큰 y 값 자르기', () => {
  /** (0, 0) → (1, 1e250): e^{x²} 처럼 SVG(float32) 로 그릴 수 없는 값 */
  const huge: Curve[] = [[0, 0, 1, 1e250]];
  const ys = () => store().curves.flat().filter((_, i) => i % 2 === 1);

  it('explicit 곡선은 계산 범위 위아래 높이 ×10 밖을 잘라서 그린다', async () => {
    graphMock.mockResolvedValue(huge);
    store().setViewportBounds({ xMin: -10, xMax: 10, yMin: -10, yMax: 10, pxPerUnit: 40 });
    store().setExpression('e^(x^(2))', 'explicit');

    await store().compute();

    // 계산 범위 y [-15, 15] (여유 25%), 높이 30 → [-315, 315]
    expect(store().curves).toEqual([[0, 0, 315 / 1e250, 315]]);
  });

  it('세로로만 팬하면 캐시를 쓰고 새 y 범위로 다시 자른다', async () => {
    graphMock.mockResolvedValue(huge);
    store().setViewportBounds({ xMin: -10, xMax: 10, yMin: -10, yMax: 10, pxPerUnit: 40 });
    store().setExpression('e^(x^(2))', 'explicit');
    await store().compute();

    store().setViewportBounds({ xMin: -10, xMax: 10, yMin: 990, yMax: 1010, pxPerUnit: 40 });
    await store().compute();

    expect(graphMock).toHaveBeenCalledTimes(1);
    // 계산 범위 y [985, 1015], 높이 30 → [685, 1315]
    expect(ys()).toEqual([685, 1315]);
  });

  it('implicit 곡선은 자르지 않는다 (점이 항상 계산 범위 안)', async () => {
    implicitMock.mockResolvedValue(huge);
    store().setExpression('(y)-(e^(x^(2)))', 'implicit');

    await store().compute();

    expect(store().curves).toBe(huge);
  });
});

describe('submitExpression', () => {
  it('수식이 같아도 재계산 토큰을 올린다', () => {
    store().setExpression('x', 'explicit');
    const before = store().recomputeToken;

    store().submitExpression('x', 'explicit');

    expect(store().recomputeToken).toBe(before + 1);
    expect(store().formula).toBe('x');
  });
});

describe('isWithinRangeLimit', () => {
  it('allows values within ±1e6 and rejects beyond or non-finite', () => {
    expect(isWithinRangeLimit(0)).toBe(true);
    expect(isWithinRangeLimit(-1e6)).toBe(true);
    expect(isWithinRangeLimit(1e6)).toBe(true);
    expect(isWithinRangeLimit(1e6 + 1)).toBe(false);
    expect(isWithinRangeLimit(-1e9)).toBe(false);
    expect(isWithinRangeLimit(NaN)).toBe(false);
    expect(isWithinRangeLimit(Infinity)).toBe(false);
  });
});
