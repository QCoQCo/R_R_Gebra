import type { Viewport, ViewportBounds } from './store/graphStore';

/** 그래프 기본 표시 범위 (x, y 공통) */
export const DEFAULT_VIEW: [number, number] = [-10, 10];

/** 화면 배율을 아직 모를 때 가정하는 그래프 영역 크기(px) */
const DEFAULT_CANVAS_PX = 800;

/** 뷰포트를 아직 모를 때(auto 모드 첫 계산) 쓰는 범위 */
export const DEFAULT_BOUNDS: Viewport = {
  xMin: DEFAULT_VIEW[0],
  xMax: DEFAULT_VIEW[1],
  yMin: DEFAULT_VIEW[0],
  yMax: DEFAULT_VIEW[1],
  pxPerUnit: DEFAULT_CANVAS_PX / (DEFAULT_VIEW[1] - DEFAULT_VIEW[0]),
};

/** explicit y=f(x) 그래프: 샘플 간격 상한 (화면 px) */
export const PX_PER_SAMPLE = 2;

/** 암시적 방정식: 격자 한 칸 크기 상한 (화면 px) */
export const PX_PER_CELL = 3;

/** explicit 한 번 계산의 최대 샘플 수 (Rust MAX_GRAPH_SAMPLES 와 동일) */
export const MAX_GRAPH_SAMPLES = 100_000;

/** 암시적 방정식 격자 한 변 최대 크기 (Rust MAX_GRID_SIZE 와 동일) */
export const MAX_IMPLICIT_GRID = 1024;

/**
 * auto 모드에서 화면 밖으로 미리 계산해 두는 여유 (각 방향, 화면 범위 대비 비율).
 * 팬하면 새로 드러나는 영역이 재계산(250ms 디바운스 + 계산) 전에도 이미 그려져 있도록.
 */
export const PREFETCH_RATIO = 0.25;

/**
 * explicit 곡선을 자르는 y 범위: 계산 범위 위아래로 높이의 이 배수만큼 여유.
 * e^{x²} 처럼 아주 큰 값이 있으면 SVG(float32)가 곡선 전체를 못 그리므로 자른다 (clipCurvesY).
 * 경계 교점에서 잘라 기울기는 유지되므로, 여유는 재계산 전 축소(줌 아웃)에도 끝이 보이지 않을 만큼이면 된다.
 */
export const CLIP_MARGIN_RATIO = 10;

/** 캐시 최대 엔트리 수 (LRU eviction) */
export const MAX_CACHE_ENTRIES = 20;

export interface ComputeWindow {
  /** 백엔드에 요청할 범위 */
  bounds: ViewportBounds;
  /** explicit 샘플 간격 */
  step: number;
  /** implicit 격자 한 변 크기 */
  gridSize: number;
}

/**
 * 해상도 계산에 쓰는 배율: pxPerUnit 이상인 가장 작은 2의 거듭제곱.
 * 실제 배율을 그대로 쓰면 줌할 때마다 해상도가 달라져 매번 재계산·캐시 미스가 난다.
 * 올림하므로 실제 간격은 항상 PX_PER_* 의 절반 ~ 1배 (상한보다 성겨지지 않음).
 */
export function quantizeScale(pxPerUnit: number): number {
  return 2 ** Math.ceil(Math.log2(pxPerUnit));
}

function gridSizeFor(bounds: ViewportBounds, pxPerUnit: number): number {
  const span = Math.max(bounds.xMax - bounds.xMin, bounds.yMax - bounds.yMin);
  const cells = Math.ceil((span * quantizeScale(pxPerUnit)) / PX_PER_CELL);
  return Math.min(MAX_IMPLICIT_GRID, cells + 1);
}

/** auto 모드: 화면 범위 + 바깥 여유. 해상도는 화면 픽셀 기준 */
export function computeAutoWindow(view: Viewport): ComputeWindow {
  const xPad = (view.xMax - view.xMin) * PREFETCH_RATIO;
  const yPad = (view.yMax - view.yMin) * PREFETCH_RATIO;
  const bounds = {
    xMin: view.xMin - xPad,
    xMax: view.xMax + xPad,
    yMin: view.yMin - yPad,
    yMax: view.yMax + yPad,
  };
  return {
    bounds,
    step: PX_PER_SAMPLE / quantizeScale(view.pxPerUnit),
    gridSize: gridSizeFor(bounds, view.pxPerUnit),
  };
}

/**
 * manual 모드: 입력한 범위를 포함해 화면에 보이는 범위 전체 (x·y 배율이 같아 한쪽 축은 입력보다 넓게 보임).
 * 샘플은 입력한 xMin 을 기준으로 입력한 간격 그대로 바깥까지 늘린다.
 * @param view 화면 범위. 아직 모르거나 입력한 범위로 바뀌기 전이면 입력한 범위만 계산
 */
export function computeManualWindow(
  range: ViewportBounds,
  step: number,
  view: Viewport | null
): ComputeWindow {
  const xSpan = range.xMax - range.xMin;
  const covers =
    view !== null &&
    view.xMin <= range.xMin &&
    view.xMax >= range.xMax &&
    view.yMin <= range.yMin &&
    view.yMax >= range.yMax;
  if (!covers) {
    const pxPerUnit = DEFAULT_CANVAS_PX / Math.max(xSpan, range.yMax - range.yMin);
    return { bounds: range, step, gridSize: gridSizeFor(range, pxPerUnit) };
  }
  // 바깥으로 늘리느라 샘플 수 상한을 넘지 않게 함 (입력한 범위만으로 넘으면 그대로 두어 백엔드가 안내)
  const room = Math.max(0, Math.floor((MAX_GRAPH_SAMPLES - xSpan / step) / 2) - 1);
  const before = Math.min(room, Math.ceil((range.xMin - view.xMin) / step));
  const after = Math.min(room, Math.ceil((view.xMax - range.xMax) / step));
  return {
    bounds: {
      xMin: range.xMin - before * step,
      xMax: range.xMax + after * step,
      yMin: view.yMin,
      yMax: view.yMax,
    },
    step,
    gridSize: gridSizeFor(view, view.pxPerUnit),
  };
}
