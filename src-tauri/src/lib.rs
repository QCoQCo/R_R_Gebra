mod math_engine;

use math_engine::{GraphRequest, ImplicitRequest, Point};
use std::sync::atomic::{AtomicU64, Ordering};

/// 지금까지 받은 가장 큰 요청 번호 (프론트 graphStore 의 latestRequestId).
/// 이보다 작은 번호의 계산은 결과를 버릴 것이므로 도중에 멈춘다.
static LATEST_REQUEST: AtomicU64 = AtomicU64::new(0);

/// 곡선 하나 = [x0, y0, x1, y1, …]. {x, y} 객체 배열보다 전송량이 적다.
type FlatCurve = Vec<f64>;

fn flatten(curves: Vec<Vec<Point>>) -> Vec<FlatCurve> {
    curves
        .into_iter()
        .map(|curve| curve.into_iter().flat_map(|p| [p.x, p.y]).collect())
        .collect()
}

/// 계산을 블로킹 전용 스레드에서 돌린다. 동기 커맨드는 메인 스레드에서 실행되어 계산 동안 창이 멈춘다.
/// compute 에는 더 새로운 요청이 들어왔는지 확인하는 함수를 넘긴다.
async fn run_latest(
    request_id: u64,
    compute: impl FnOnce(&dyn Fn() -> bool) -> Result<Vec<Vec<Point>>, String> + Send + 'static,
) -> Result<Vec<FlatCurve>, String> {
    LATEST_REQUEST.fetch_max(request_id, Ordering::Relaxed);
    tauri::async_runtime::spawn_blocking(move || {
        compute(&|| LATEST_REQUEST.load(Ordering::Relaxed) > request_id).map(flatten)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn calculate_graph(request: GraphRequest, request_id: u64) -> Result<Vec<FlatCurve>, String> {
    run_latest(request_id, move |cancelled| math_engine::calculate_graph(request, cancelled)).await
}

#[tauri::command]
async fn calculate_implicit(request: ImplicitRequest, request_id: u64) -> Result<Vec<FlatCurve>, String> {
    run_latest(request_id, move |cancelled| math_engine::calculate_implicit(request, cancelled)).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![calculate_graph, calculate_implicit])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_newer_request_cancels_older() {
        let run = |id: u64| {
            tauri::async_runtime::block_on(run_latest(id, |cancelled| {
                if cancelled() {
                    Err("cancelled".to_string())
                } else {
                    Ok(vec![vec![Point { x: 1.0, y: 2.0 }, Point { x: 3.0, y: 4.0 }]])
                }
            }))
        };
        assert_eq!(run(10), Ok(vec![vec![1.0, 2.0, 3.0, 4.0]]));
        // 늦게 시작한 이전 요청은 중단, 같은 번호·새 번호는 계산
        assert_eq!(run(9), Err("cancelled".to_string()));
        assert!(run(10).is_ok());
        assert!(run(11).is_ok());
    }
}
