import { useRef, useEffect, useMemo, useState } from 'react';
import { Mafs, Theme } from 'mafs';
import { useGraphStore } from '../store/graphStore';
import { DEFAULT_VIEW } from '../constants';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { AdaptiveCoordinates } from './AdaptiveCoordinates';
import { ViewportObserver } from './ViewportObserver';
import styles from './GraphCanvas.module.scss';

/** 수동 범위 입력이 멈춘 뒤 다시 계산하기까지 기다리는 시간 */
const MANUAL_RANGE_DEBOUNCE_MS = 300;

export function GraphCanvas() {
    const containerRef = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 800, height: 800 });
    const [pending, setPending] = useState(false);
    const {
        curves,
        notice,
        formulaType,
        xMin,
        xMax,
        yMin,
        yMax,
        step,
        loading,
        viewportMode,
        formula,
        viewportBounds,
        recomputeToken,
        compute,
        setViewportBounds,
    } = useGraphStore();

    // 모든 곡선을 path 하나로. 곡선마다 요소를 만들면 수만 개일 때 화면이 1초 넘게 멈춤
    const pathData = useMemo(() => curves.map((curve) => `M${curve.join(' ')}`).join(''), [curves]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const observer = new ResizeObserver(() => {
            setSize({ width: el.clientWidth, height: el.clientHeight });
        });
        observer.observe(el);
        setSize({ width: el.clientWidth, height: el.clientHeight });
        return () => observer.disconnect();
    }, []);

    // manual 모드: 범위·간격 입력이 멈추면 다시 계산 (입력값 검증은 NumberInput 이 담당)
    const manualRangeKey = viewportMode === 'manual' ? `${xMin},${xMax},${yMin},${yMax},${step}` : '';
    const settledManualRange = useDebouncedValue(manualRangeKey, MANUAL_RANGE_DEBOUNCE_MS);

    // 수식·모드·뷰포트·수동 범위가 바뀌거나 "그래프 그리기"를 누르면 재계산
    useEffect(() => {
        compute();
    }, [formula, formulaType, viewportMode, viewportBounds, settledManualRange, recomputeToken, compute]);

    // 수동 범위 입력 도중 최소 ≥ 최대가 되는 순간에는 뒤집힌 범위를 Mafs 에 넘기지 않음
    const useManualView = viewportMode === 'manual' && xMin < xMax && yMin < yMax;
    const viewBox = useManualView
        ? {
              x: [xMin, xMax] as [number, number],
              y: [yMin, yMax] as [number, number],
          }
        : { x: DEFAULT_VIEW, y: DEFAULT_VIEW };
    // 기본 여백(0.5 단위)은 좁은 수동 범위(0 ~ 0.001)를 점처럼 줄여 버리므로 수동 모드에서는 뺌
    const padding = useManualView ? 0 : undefined;

    return (
        <div ref={containerRef} className={styles.canvas}>
            {(loading || (pending && formula.trim() !== '')) && (
                <div
                    className={styles.loadingOverlay}
                    aria-live='polite'
                    data-pending={!loading}
                >
                    <span className={styles.loadingSpinner} />
                    <span>{loading ? '계산 중...' : '준비 중...'}</span>
                </div>
            )}
            {notice && !loading && (
                <p className={styles.notice} role='status'>
                    {notice}
                </p>
            )}
            {/* key: 모드가 바뀌면 다시 마운트해 auto 모드에서 팬/줌한 카메라를 버림.
                manual 모드는 입력한 범위가 곧 화면 범위이므로 팬/줌을 끔 */}
            <Mafs
                key={viewportMode}
                width={size.width}
                height={size.height}
                viewBox={{ ...viewBox, padding }}
                preserveAspectRatio='contain'
                zoom={viewportMode === 'auto' ? { min: 0.1, max: 10 } : false}
                pan={viewportMode === 'auto'}
            >
                <ViewportObserver
                    width={size.width}
                    height={size.height}
                    onBoundsChange={setViewportBounds}
                    onPendingChange={setPending}
                    debounceMs={250}
                />
                <AdaptiveCoordinates />
                {/* 계산된 점을 그대로 잇는다. 좌표 변환·선 두께는 Mafs Polyline 과 같은 방식 */}
                <path
                    d={pathData}
                    strokeWidth={2}
                    strokeLinejoin='round'
                    // 색은 style 로: Mafs 의 CSS 가 stroke 속성을 덮어씀
                    style={{
                        fill: 'none',
                        stroke: Theme.blue,
                        vectorEffect: 'non-scaling-stroke',
                        transform: 'var(--mafs-view-transform)',
                    }}
                />
            </Mafs>
        </div>
    );
}
