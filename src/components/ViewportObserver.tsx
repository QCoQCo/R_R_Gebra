import { useEffect, useRef } from 'react';
import { usePaneContext, useTransformContext } from 'mafs';
import { quantizeScale } from '../constants';
import type { Viewport, ViewportBounds } from '../store/graphStore';
import { X_RANGE_LIMIT } from '../store/graphStore';

function clampBounds(bounds: ViewportBounds): ViewportBounds {
  const xSpan = bounds.xMax - bounds.xMin;
  const ySpan = bounds.yMax - bounds.yMin;
  const xOk = xSpan <= X_RANGE_LIMIT;
  const yOk = ySpan <= X_RANGE_LIMIT;
  if (xOk && yOk) return bounds;
  let { xMin, xMax, yMin, yMax } = bounds;
  if (!xOk) {
    const half = X_RANGE_LIMIT / 2;
    const center = (xMin + xMax) / 2;
    xMin = center - half;
    xMax = center + half;
  }
  if (!yOk) {
    const half = X_RANGE_LIMIT / 2;
    const center = (yMin + yMax) / 2;
    yMin = center - half;
    yMax = center + half;
  }
  return { xMin, xMax, yMin, yMax };
}

interface ViewportObserverProps {
  width: number;
  height: number;
  onBoundsChange: (bounds: Viewport) => void;
  onPendingChange?: (pending: boolean) => void;
  debounceMs?: number;
}

/**
 * Mafs 내부에서 usePaneContext로 현재 화면에 표시된 좌표 범위를 가져와
 * 해당 구간만 계산. viewBox와 무관하게 실제 보이는 영역에 맞춤.
 * 해상도를 정할 화면 배율(단위당 픽셀)도 함께 알린다.
 */
export function ViewportObserver({
  width,
  height,
  onBoundsChange,
  onPendingChange,
  debounceMs = 250,
}: ViewportObserverProps) {
  const { xPaneRange, yPaneRange } = usePaneContext();
  const [xMin, xMax] = xPaneRange;
  const [yMin, yMax] = yPaneRange;
  const { viewTransform } = useTransformContext();
  // 2의 거듭제곱 단위로만 바뀌게 해서 줌하는 동안 매번 다시 계산하지 않음
  const pxPerUnit = quantizeScale(Math.abs(viewTransform[0]));
  const lastBoundsRef = useRef<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (width <= 0 || height <= 0) return;

    onPendingChange?.(true);

    const run = () => {
      onPendingChange?.(false);
      if (xMax <= xMin || yMax <= yMin) return;
      const raw: ViewportBounds = { xMin, xMax, yMin, yMax };
      const bounds: Viewport = { ...clampBounds(raw), pxPerUnit };
      const key = `${bounds.xMin},${bounds.xMax},${bounds.yMin},${bounds.yMax},${pxPerUnit}`;
      if (lastBoundsRef.current === key) return;
      lastBoundsRef.current = key;
      onBoundsChange(bounds);
    };

    timeoutRef.current = setTimeout(run, debounceMs);
    return () => {
      onPendingChange?.(false);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, [width, height, xMin, xMax, yMin, yMax, pxPerUnit, onBoundsChange, onPendingChange, debounceMs]);

  return null;
}
