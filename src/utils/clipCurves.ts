import type { Curve } from '../api';

type Point = [x: number, y: number];

/**
 * 곡선들을 y ∈ [lo, hi] 띠 안쪽만 남기도록 자른다.
 *
 * SVG 좌표는 float32 로 처리되어, y 가 약 3.4e38 을 넘는 점이 하나라도 있으면
 * polyline 전체가 그려지지 않는다 (y = e^{x²} 은 x = 24 에서 1.4e250).
 * 1e30 정도도 그려지긴 하지만 화면 변환 정밀도가 깨진다.
 *
 * 선분을 띠 경계와의 교점에서 자르므로 띠 안의 선분 기울기는 그대로이고,
 * 띠 밖으로 나갔다 들어오는 곡선은 여러 조각으로 나뉜다.
 * 모든 점이 띠 안인 곡선은 그대로 (같은 배열) 돌려준다.
 */
export function clipCurvesY(curves: Curve[], lo: number, hi: number): Curve[] {
  const inside = (curve: Curve) => curve.every((v, i) => i % 2 === 0 || (v >= lo && v <= hi));
  if (curves.every(inside)) return curves;
  return curves.flatMap((curve) => (inside(curve) ? [curve] : clipCurveY(curve, lo, hi)));
}

function clipCurveY(curve: Curve, lo: number, hi: number): Curve[] {
  const pieces: Curve[] = [];
  let current: Curve = [];
  for (let i = 0; i + 3 < curve.length; i += 2) {
    const clipped = clipSegmentY([curve[i], curve[i + 1]], [curve[i + 2], curve[i + 3]], lo, hi);
    if (clipped === null) {
      // 선분 전체가 띠 밖
      if (current.length > 0) pieces.push(current);
      current = [];
      continue;
    }
    const [start, end, leaves] = clipped;
    if (current.length === 0) current.push(...start);
    current.push(...end);
    if (leaves) {
      // 띠 밖으로 나감
      pieces.push(current);
      current = [];
    }
  }
  if (current.length > 0) pieces.push(current);
  return pieces;
}

/**
 * 선분 p→q 중 y 가 [lo, hi] 안에 있는 부분 [시작점, 끝점, 끝점에서 띠 밖으로 나가는지]. 없으면 null.
 * 잘린 끝은 y 를 경계값 그대로 쓴다. 양 끝이 ±1e308 처럼 커도 넘치지 않도록 절반으로 줄여 계산.
 */
function clipSegmentY(p: Point, q: Point, lo: number, hi: number): [Point, Point, boolean] | null {
  const [px, py] = p;
  const [qx, qy] = q;
  const dy = qy / 2 - py / 2;
  if (dy === 0) return py >= lo && py <= hi ? [p, q, false] : null;
  // 경계 lo, hi 를 지나는 위치 (선분 위 매개변수 t). 올라가는 선분이면 lo 가 먼저
  const tLo = (lo / 2 - py / 2) / dy;
  const tHi = (hi / 2 - py / 2) / dy;
  const [tIn, yIn, tOut, yOut] = tLo < tHi ? [tLo, lo, tHi, hi] : [tHi, hi, tLo, lo];
  if (tIn > 1 || tOut < 0) return null;
  const at = (t: number, y: number): Point => [px + t * (qx - px), y];
  const start = tIn <= 0 ? p : at(tIn, yIn);
  const end = tOut >= 1 ? q : at(tOut, yOut);
  return [start, end, tOut < 1];
}
