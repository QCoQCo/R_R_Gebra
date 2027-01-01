import { invoke } from '@tauri-apps/api/core';

/** 이어진 곡선 하나: [x0, y0, x1, y1, …] */
export type Curve = number[];

export interface GraphRequest {
  formula: string;
  x_min: number;
  x_max: number;
  step: number;
}

export interface ImplicitRequest {
  formula: string;
  x_min: number;
  x_max: number;
  y_min: number;
  y_max: number;
  grid_size: number;
}

/*
 * requestId: 요청 번호. 백엔드는 더 큰 번호의 요청이 들어오면 이전 계산을 중단하고 오류("cancelled")를 돌려준다.
 */

/** y=f(x) 샘플링. 점근선·정의되지 않는 구간에서 끊긴 연속 구간 목록을 반환 */
export async function calculateGraph(
  request: GraphRequest,
  requestId: number
): Promise<Curve[]> {
  return invoke<Curve[]>('calculate_graph', { request, requestId });
}

/** f(x, y) = 0 등고선 (marching squares). 곡선별 점 목록을 반환 */
export async function calculateImplicit(
  request: ImplicitRequest,
  requestId: number
): Promise<Curve[]> {
  return invoke<Curve[]>('calculate_implicit', { request, requestId });
}
