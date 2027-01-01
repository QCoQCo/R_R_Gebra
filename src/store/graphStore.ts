import { create } from 'zustand';
import { calculateGraph, calculateImplicit } from '../api';
import type { Curve } from '../api';
import {
  CLIP_MARGIN_RATIO,
  DEFAULT_BOUNDS,
  MAX_CACHE_ENTRIES,
  computeAutoWindow,
  computeManualWindow,
} from '../constants';
import { clipCurvesY } from '../utils/clipCurves';
import { friendlyError } from '../utils/friendlyError';

/** 뷰포트 자동: 줌/팬한 구간만 계산. 수동: 사용자가 x_min, x_max 입력 */
export type ViewportMode = 'auto' | 'manual';

/** 수식 타입: y=f(x) vs f(x,y)=0 */
export type FormulaType = 'explicit' | 'implicit';

/**
 * 범위 폭 상한 (x, y 각각 |max - min| ≤ 2e6).
 * 이보다 넓으면 Mafs 좌표 변환 정밀도 한계로 그래프가 검게 깨진다 (±1e6 정상, ±1e9 깨짐 확인).
 * auto 모드는 줌 한계(0.1배)로 실제로는 닿지 않는 방어선이고, 수동 범위 입력은 isWithinRangeLimit 로 막는다.
 */
export const X_RANGE_LIMIT = 2e6;

/**
 * 수동 범위 입력값 허용 여부: 크기가 X_RANGE_LIMIT / 2 (±1e6) 이내.
 * 폭(max - min)으로 검사하면 범위를 멀리 옮길 때 어느 칸을 먼저 고쳐도 중간 상태의 폭이
 * 상한을 넘어 입력이 막히므로, 값 하나씩 크기로 검사한다 (폭은 자동으로 2e6 이하).
 */
export function isWithinRangeLimit(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= X_RANGE_LIMIT / 2;
}

export interface ViewportBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** 화면 범위와 배율(단위당 픽셀). 배율은 계산 해상도를 정하는 데 씀 */
export interface Viewport extends ViewportBounds {
  pxPerUnit: number;
}

/**
 * 캐시 키. explicit: (formula, xMin, xMax, step), implicit: (formula, xMin, xMax, yMin, yMax, gridSize)
 * 두 타입 모두 곡선 목록을 반환하므로 캐시 하나에 타입 접두사로 구분해 저장
 */
export type CurveCacheKey = string;

function makeCacheKey(formula: string, xMin: number, xMax: number, step: number): CurveCacheKey {
  return `explicit|${formula}|${xMin}|${xMax}|${step}`;
}

function makeImplicitCacheKey(
  formula: string,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  gridSize: number
): CurveCacheKey {
  return `implicit|${formula}|${xMin}|${xMax}|${yMin}|${yMax}|${gridSize}`;
}

/** 새 엔트리를 추가한 캐시 사본. MAX_CACHE_ENTRIES 초과 시 가장 오래 쓰지 않은 엔트리 제거 */
function withCacheEntry<K, V>(cache: Map<K, V>, key: K, value: V): Map<K, V> {
  const next = new Map(cache).set(key, value);
  if (next.size > MAX_CACHE_ENTRIES) {
    const firstKey = next.keys().next().value;
    if (firstKey !== undefined) next.delete(firstKey);
  }
  return next;
}

/**
 * 가장 최근 compute 호출 번호. 응답이 도착했을 때 이 값과 다르면
 * 더 새로운 요청이 있다는 뜻이므로 결과를 버린다 (응답 순서 역전 방지).
 * 백엔드도 이 번호로 이전 계산을 중단한다. 화면만 새로 고치면 백엔드에는 예전 번호가 남으므로
 * 0 이 아니라 현재 시각에서 시작해 항상 더 큰 번호가 되게 한다.
 */
let latestRequestId = Date.now();

/** 계산은 됐지만 그릴 곡선이 없을 때의 안내 */
const EMPTY_NOTICE: Record<FormulaType, string> = {
  explicit: '이 화면 범위에는 그릴 곡선이 없습니다. 정의되지 않는 구간이거나 화면에서 먼 값일 수 있습니다.',
  implicit:
    '이 화면 범위에서 곡선을 찾지 못했습니다. 해가 없거나, (x-y)²=0 처럼 0에 닿기만 하는 식일 수 있습니다.',
};

interface GraphState {
  formula: string;
  formulaType: FormulaType;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  step: number;
  /** 그릴 곡선들. explicit 은 끊긴 구간별, implicit 은 등고선별 */
  curves: Curve[];
  loading: boolean;
  error: string | null;
  /** 오류는 아니지만 알려 줄 내용 (그릴 곡선이 없음) */
  notice: string | null;
  viewportMode: ViewportMode;
  viewportBounds: Viewport | null;
  /** "그래프 그리기"를 누를 때마다 증가. 수식이 같아도 다시 계산하게 하는 트리거 */
  recomputeToken: number;
  curveCache: Map<CurveCacheKey, Curve[]>;
  /** 입력 중 수식 반영 (디바운스된 실시간 입력) */
  setExpression: (formula: string, formulaType: FormulaType) => void;
  /** "그래프 그리기": 수식 반영 + 강제 재계산 */
  submitExpression: (formula: string, formulaType: FormulaType) => void;
  setRange2D: (xMin: number, xMax: number, yMin: number, yMax: number, step: number) => void;
  setError: (error: string | null) => void;
  setViewportMode: (mode: ViewportMode) => void;
  setViewportBounds: (bounds: Viewport | null) => void;
  /**
   * 현재 수식·모드·범위로 그래프를 계산한다. 모든 계산은 이 함수를 거친다.
   * - auto 모드: 현재 뷰포트(없으면 기본 범위), manual 모드: 입력한 범위를 포함해 보이는 화면 전체
   * - 캐시에 있으면 바로 반영, 없으면 백엔드 호출
   * - 더 최신 호출이 있으면 결과를 버림
   */
  compute: () => Promise<void>;
  reset: () => void;
}

const defaultState = {
  formula: '',
  formulaType: 'explicit' as FormulaType,
  xMin: -10,
  xMax: 10,
  yMin: -10,
  yMax: 10,
  step: 0.1,
  curves: [] as Curve[],
  loading: false,
  error: null as string | null,
  notice: null as string | null,
  viewportMode: 'auto' as ViewportMode,
  viewportBounds: null as Viewport | null,
  recomputeToken: 0,
  curveCache: new Map<CurveCacheKey, Curve[]>(),
};

export const useGraphStore = create<GraphState>((set, get) => ({
  ...defaultState,
  setExpression: (formula, formulaType) => set({ formula, formulaType, error: null }),
  submitExpression: (formula, formulaType) =>
    set((s) => ({ formula, formulaType, error: null, recomputeToken: s.recomputeToken + 1 })),
  setRange2D: (xMin, xMax, yMin, yMax, step) =>
    set({ xMin, xMax, yMin, yMax, step, error: null }),
  setError: (error) => set({ error, notice: null, loading: false }),
  // 모드가 바뀌면 Mafs 를 다시 마운트하므로 이전 카메라의 화면 범위는 버림
  setViewportMode: (mode) =>
    set((s) => (s.viewportMode === mode ? s : { viewportMode: mode, viewportBounds: null })),
  setViewportBounds: (bounds) => set({ viewportBounds: bounds }),
  compute: async () => {
    const id = ++latestRequestId;
    const isLatest = () => id === latestRequestId;
    const s = get();
    const formula = s.formula.trim();

    if (!formula) {
      set({ curves: [], loading: false, error: null, notice: null });
      return;
    }

    if (s.viewportMode === 'manual' && (s.xMin >= s.xMax || s.yMin >= s.yMax)) {
      set({ error: '범위의 최소값이 최대값보다 작아야 합니다.', notice: null, loading: false });
      return;
    }

    const { bounds, step: explicitStep, gridSize } =
      s.viewportMode === 'manual'
        ? computeManualWindow(
            { xMin: s.xMin, xMax: s.xMax, yMin: s.yMin, yMax: s.yMax },
            s.step,
            s.viewportBounds
          )
        : computeAutoWindow(s.viewportBounds ?? DEFAULT_BOUNDS);
    const { xMin, xMax, yMin, yMax } = bounds;

    const key =
      s.formulaType === 'explicit'
        ? makeCacheKey(formula, xMin, xMax, explicitStep)
        : makeImplicitCacheKey(formula, xMin, xMax, yMin, yMax, gridSize);

    try {
      let curves = s.curveCache.get(key);
      if (curves) {
        // LRU: 꺼낸 항목을 가장 최근으로. 캐시는 구독하는 컴포넌트가 없어 제자리에서 순서만 갱신
        s.curveCache.delete(key);
        s.curveCache.set(key, curves);
      } else {
        set({ loading: true, error: null });
        curves =
          s.formulaType === 'explicit'
            ? await calculateGraph({ formula, x_min: xMin, x_max: xMax, step: explicitStep }, id)
            : await calculateImplicit(
                {
                  formula,
                  x_min: xMin,
                  x_max: xMax,
                  y_min: yMin,
                  y_max: yMax,
                  grid_size: gridSize,
                },
                id
              );
        const result = curves;
        set((st) => ({ curveCache: withCacheEntry(st.curveCache, key, result) }));
      }
      if (isLatest()) {
        // explicit: 화면에서 아주 먼 y 는 잘라서 그림 (캐시에는 원본 — y 와 무관한 키라 세로 팬에도 적중).
        // implicit 은 점이 항상 계산 범위 안이라 자를 필요 없음
        const margin = (yMax - yMin) * CLIP_MARGIN_RATIO;
        const visible =
          s.formulaType === 'explicit' ? clipCurvesY(curves, yMin - margin, yMax + margin) : curves;
        // 점이 하나뿐인 조각은 그릴 선이 없음
        const isEmpty = visible.every((curve) => curve.length < 4);
        set({
          curves: visible,
          loading: false,
          error: null,
          notice: isEmpty ? EMPTY_NOTICE[s.formulaType] : null,
        });
      }
    } catch (err) {
      if (isLatest()) {
        const raw = err instanceof Error ? err.message : String(err);
        set({ error: friendlyError(raw), notice: null, loading: false });
      }
    }
  },
  reset: () =>
    set({
      ...defaultState,
      curveCache: new Map(),
    }),
}));
