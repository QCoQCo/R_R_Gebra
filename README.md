<p align="center">
  <strong>🌐 언어 / Language</strong><br>
  <a href="#ko">한국어</a> · <a href="#ja">日本語</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript" alt="TypeScript">
  <img src="https://img.shields.io/badge/Vite-7.x-646CFF?style=flat-square&logo=vite" alt="Vite">
  <img src="https://img.shields.io/badge/Rust-1.x-CE422B?style=flat-square&logo=rust" alt="Rust">
  <img src="https://img.shields.io/badge/Tauri-2.0-24C8DB?style=flat-square&logo=tauri" alt="Tauri 2.0">
  <img src="https://img.shields.io/badge/Mafs-Graph-2E7D32?style=flat-square" alt="Mafs">
  <img src="https://img.shields.io/badge/MathLive-LaTeX-00897B?style=flat-square" alt="MathLive">
  <img src="https://img.shields.io/badge/Zustand-Store-443F48?style=flat-square" alt="Zustand">
  <img src="https://img.shields.io/badge/SCSS-Modules-CC6699?style=flat-square&logo=sass" alt="SCSS">
</p>

---

<a id="ko"></a>

# R_R_Gebra

Tauri 기반 수학 그래프 앱 (GeoGebra 스타일). LaTeX 수식을 입력하면 Rust로 계산하고, Mafs로 그래프를 그립니다.

## 스크린샷

<details>
<summary><strong>📷 스크린샷 (클릭하여 펼치기)</strong></summary>

|                                          |
| :--------------------------------------: |
|   ![메인 화면 1](src/assets/main2.png)   |
| _수식 입력과 explicit 그래프 (y = f(x))_ |

|                                      |
| :----------------------------------: |
| ![메인 화면 2](src/assets/main1.png) |
|     _Implicit 방정식 (f(x,y)=0)_     |

</details>

---

## 실행

```bash
npm install
npm run tauri dev
```

### 테스트

```bash
npm test            # 프론트엔드 (vitest)
npm run test:rust   # 수학 엔진 (cargo test)
```

---

## 아키텍처

### 기술 스택

| 구분       | 기술                       |
| ---------- | -------------------------- |
| 프론트엔드 | React 19, TypeScript, Vite |
| 백엔드     | Rust (Tauri 2.0)           |
| 그래프     | Mafs                       |
| 수식 입력  | MathLive (LaTeX)           |
| 상태       | Zustand                    |
| 스타일     | SCSS Modules               |

### 프로젝트 구조

```
R_R_Gebra/
├── src/
│   ├── components/
│   │   ├── FormulaInput.tsx         # 수식 입력(MathLive), 모드·테마, 수동 범위
│   │   ├── GraphCanvas.tsx          # Mafs 렌더링, 재계산 시점 결정
│   │   ├── ViewportObserver.tsx     # auto 모드에서 화면 범위 추적
│   │   └── AdaptiveCoordinates.tsx  # 확대 배율에 맞춘 축 눈금·라벨
│   ├── store/                       # graphStore(계산·캐시), themeStore
│   ├── hooks/useDebouncedValue.ts
│   ├── utils/
│   │   ├── latexToMeval.ts          # LaTeX → meval 식, 수식 타입 판정
│   │   ├── friendlyError.ts         # 엔진 오류 → 한국어 안내
│   │   ├── clipCurves.ts            # 아주 큰 y 값 자르기 (SVG float32 한계)
│   │   └── axisLineInterval.ts      # 눈금 간격·라벨 형식
│   ├── api.ts                       # Tauri invoke 래퍼
│   └── constants.ts                 # 계산 범위·해상도 (computeWindow)
└── src-tauri/src/
    ├── lib.rs                       # Tauri 커맨드 (async + spawn_blocking)
    └── math_engine.rs               # 샘플링·marching squares (meval)
```

### 데이터 흐름

```
LaTeX 입력 → latexToMeval() (타입 판정·변환) → graphStore
  → compute(): 범위·해상도 결정 → 캐시 확인 → (미스 시) Tauri invoke → math_engine
  → 곡선 목록 Curve[] → 캐시 저장 → (explicit) 화면에서 먼 y 자르기 → GraphCanvas (SVG path 하나)
```

- 모든 계산은 `graphStore.compute()` 하나를 거칩니다. 수식·모드·화면 범위·수동 범위가 바뀌거나 "그래프 그리기"를 누르면 `GraphCanvas`가 호출합니다.
- 요청마다 더 큰 번호를 붙입니다. 새 요청이 오면 Rust 는 이전 계산을 중단하고, 프론트는 늦게 도착한 결과를 버립니다.
- 계산은 됐지만 그릴 곡선이 없으면 그래프 위에 안내를 띄웁니다.
- 수식 입력은 500ms, 화면 범위는 250ms, 수동 범위 입력은 300ms 동안 변화가 없을 때 반영합니다.

### API (`src/api.ts`)

| 함수                | 요청                            | 반환                                         |
| ------------------- | ------------------------------- | -------------------------------------------- |
| `calculateGraph`    | formula, x_min, x_max, step     | `Curve[]` — 점근선·정의역 경계에서 끊긴 구간 |
| `calculateImplicit` | formula, x_min~y_max, grid_size | `Curve[]` — 등고선별 곡선                    |

`Curve`는 `[x0, y0, x1, y1, …]` 형태의 평탄한 숫자 배열입니다. 두 함수 모두 두 번째 인자로 요청 번호를 받습니다.

### 계산 범위와 캐시

- **auto 모드**: 화면 범위(Mafs pane) + 바깥 25%를 미리 계산 → 팬할 때 가장자리가 비지 않음.
- **해상도**: 실제 화면 픽셀 기준. explicit 샘플은 1~2px, implicit 격자는 1.5~3px 간격(격자는 최대 1024). 줌할 때마다 다시 계산하지 않도록 배율을 2의 거듭제곱으로 올려서 사용.
- **manual 모드**: 입력한 범위가 화면에 들어오게 맞추고, 가로세로 배율을 같게 유지하느라 더 보이는 부분까지 계산. 샘플은 입력한 x 최소를 기준으로 입력한 간격 그대로(implicit 은 간격을 쓰지 않음). 값은 ±1,000,000 이내만 반영 (Mafs 표시 한계).
- **캐시**: 최근 사용 20건(LRU). 키는 수식·범위·해상도.
- **큰 y 값 자르기**: explicit 곡선은 계산 범위 위아래로 높이 ×10(`CLIP_MARGIN_RATIO`) 밖을 경계 교점에서 잘라 그림. SVG 좌표는 float32 라 `e^{x²}` 처럼 3.4e38 을 넘는 점이 하나라도 있으면 곡선 전체가 사라지기 때문. 캐시에는 원본을 두므로 세로 팬은 캐시로 처리.

---

## 수학 엔진 (Rust, `src-tauri/src/math_engine.rs`)

- **calculate_graph** (`y = f(x)`): `x_min + i·step` 위치에서 샘플링(마지막은 항상 `x_max`). 정의되지 않는 구간, 점근선, 점프(`floor`, `mod`)에서 구간을 나눠 세로선이 생기지 않음 — 이웃 샘플 사이를 좁혀 가며 불연속을 판정하고, 곡선 끝은 정의역 경계·점근선 바로 앞까지 늘림(`sqrt(1-x^2)`는 x축까지, `ln x`는 화면 아래까지). 샘플 최대 100,000개.
- **calculate_implicit** (`f(x, y) = 0`): marching squares (saddle 셀 처리)
  - 격자 안쪽 선을 살짝 어긋나게 배치해 대칭선(x = ±y, x = 0) 위 꼭짓점의 퇴화를 피함
  - 격자보다 가는 띠(`|xy| = 0.1` 등)는 해당 셀을 4×4로 다시 나눠 계산 (적응형 세분화)
  - 극(`1/x`, `tan x`)에서 부호가 바뀌는 곳은 곡선으로 그리지 않음
  - 선분 연결은 끝점 해시로 O(n). 격자 최대 1024, 선분이 20만 개를 넘으면 격자를 절반씩 줄여 다시 계산
- **추가 함수**: `log`(상용로그), `mod(a, b)`(나머지, 결과 부호는 b를 따름), `nroot(x, n)`·`cbrt`(홀수 근은 음수에서도 실수), `sec`·`csc`·`cot`(쌍곡선 `sech` …, 역함수 `asec` … 포함)
- 커맨드는 `async` + `spawn_blocking`으로 실행되어 계산 중에도 창이 멈추지 않고, 새 요청이 오면 이전 계산을 중단합니다.

---

## 설정 상수

| 상수                      | 값   | 설명                                                 |
| ------------------------- | ---- | ---------------------------------------------------- |
| `PX_PER_SAMPLE`           | 2    | explicit 샘플 간격 상한 (화면 px)                    |
| `PX_PER_CELL`             | 3    | implicit 격자 한 칸 크기 상한 (화면 px)              |
| `PREFETCH_RATIO`          | 0.25 | auto 모드에서 화면 밖으로 미리 계산하는 비율 (각 방향) |
| `MAX_CACHE_ENTRIES`       | 20   | LRU 캐시 크기                                        |
| `CLIP_MARGIN_RATIO`       | 10   | explicit 곡선을 자르는 y 여유 (계산 범위 높이의 배수) |
| `X_RANGE_LIMIT`           | 2e6  | 범위 폭 상한 (`graphStore.ts`, 수동 입력은 ±1e6)     |

---

## 지원 수식

- **y = f(x)**: `y = …`, `f(x) = …`, 또는 y가 없는 식 (`x^2`)
- **f(x, y) = 0**: `=`가 있는 식 (`x^2+y^2=1` → `(x^2+y^2)-(1)`), 또는 `=` 없이 y가 들어간 식 (`x^2+y^2-1`), 우변에도 y가 있는 `y = …` (`y=x+\sin y`)
- **암묵적 곱셈**: `2x`, `xy`, `x(x+1)`, `2\pi x`, `x\sin x`

### 지원 함수·기호

| LaTeX                                          | meval                    | 예시                    |
| ---------------------------------------------- | ------------------------ | ----------------------- |
| `\sin x`, `\cos x`, `\tan x`, `\sin^2 x`      | sin, cos, tan            | `sin(x)^(2)`            |
| `\arcsin`, `\arccos`, `\arctan`, `\sin^{-1}` 등 | asin, acos, atan         | `atan(x)`               |
| `\sinh`, `\cosh`, `\tanh` (`\arsinh` 등)       | sinh … atanh             | `cosh(x)`               |
| `\sec`, `\csc`, `\cot` (`\sech`, `\arcsec` 등) | sec, csc, cot …          | `sec(x)`                |
| `\ln x`, `\log x`, `\log_{10} x`, `\log_2 x`   | ln, log (상용로그)       | `(ln(x)/ln(2))`         |
| `\exp`, `e^{x}`                                | exp, e                   | `e^(x)`                 |
| `\sqrt{x}`, `\sqrt[3]{x}`                      | sqrt, nroot              | `nroot(x,3)`            |
| `\frac{a}{b}` (중첩 가능)                      | (a)/(b)                  | `(1)/(sqrt(x^(2)+1))`   |
| `\left\|x\right\|`, `\|x\|`                     | abs                      | `abs(x)`                |
| `\lfloor x\rfloor`, `\lceil x\rceil`           | floor, ceil              | `floor(x)`              |
| `\max(a, b)`, `\min(a, b)`, `\operatorname{sign}(x)` | max, min, signum   | `max(x,1)`              |
| `\pi`, `\cdot`, `\times`                       | pi, \*                   | `2*pi*x`                |
| `50\%`                                         | ÷100 (퍼센트)            | `(50/100)`              |
| `mod(x, 3)`                                    | mod (나머지)             | `mod(x,3)`              |
| `\operatorname{atan2}(y, x)`                   | atan2                    | `atan2(y,x)`            |

### 미지원 (안내 메시지 표시)

- 적분 `\int`, `\iint`, `\oint`
- 합/곱 `\sum`, `\prod`
- 극한 `\lim`
- 부등식 `<`, `>`, `\le`, `\ge`, `\ne`
- 그 밖의 모르는 명령 (`\theta` 등), 채우지 않은 빈 칸

### 모드

- **뷰포트 자동**: 팬/줌한 화면 범위를 계산 (기본값)
- **수동 범위**: x/y 최소·최대·간격을 입력하면 입력이 멈춘 뒤 자동으로 다시 계산. 입력 범위 밖이라도 화면에 보이는 부분은 그립니다. 이 모드에서는 팬/줌을 끕니다.

가상 키보드는 수식 칸 오른쪽의 키보드 버튼으로 엽니다.

---

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

---

<a id="ja"></a>

# 🇯🇵 日本語

Tauri ベースの数学グラフアプリ（GeoGebra 風）。LaTeX 式を入力すると Rust で計算し、Mafs でグラフを描画します。

## スクリーンショット

<details>
<summary><strong>📷 スクリーンショット（クリックで展開）</strong></summary>

|                                         |
| :-------------------------------------: |
|  ![メイン画面 1](src/assets/main2.png)  |
| _数式入力と explicit グラフ (y = f(x))_ |

|                                       |
| :-----------------------------------: |
| ![メイン画面 2](src/assets/main1.png) |
|     _Implicit 方程式 (f(x,y)=0)_      |

</details>

---

## 実行方法

```bash
npm install
npm run tauri dev
```

### テスト

```bash
npm test            # フロントエンド (vitest)
npm run test:rust   # 数式エンジン (cargo test)
```

---

## アーキテクチャ

### 技術スタック

| 区分     | 技術                       |
| -------- | -------------------------- |
| フロント | React 19, TypeScript, Vite |
| バック   | Rust (Tauri 2.0)           |
| グラフ   | Mafs                       |
| 数式入力 | MathLive (LaTeX)           |
| 状態     | Zustand                    |
| スタイル | SCSS Modules               |

### プロジェクト構造

```
R_R_Gebra/
├── src/
│   ├── components/
│   │   ├── FormulaInput.tsx         # 数式入力(MathLive)、モード・テーマ、手動範囲
│   │   ├── GraphCanvas.tsx          # Mafs 描画、再計算タイミング
│   │   ├── ViewportObserver.tsx     # auto モードで表示範囲を追跡
│   │   └── AdaptiveCoordinates.tsx  # 拡大率に合わせた軸目盛り・ラベル
│   ├── store/                       # graphStore(計算・キャッシュ), themeStore
│   ├── hooks/useDebouncedValue.ts
│   ├── utils/
│   │   ├── latexToMeval.ts          # LaTeX → meval 式、式タイプ判定
│   │   ├── friendlyError.ts         # エンジンのエラー → 韓国語メッセージ
│   │   ├── clipCurves.ts            # 非常に大きい y 値の切り取り（SVG float32 の限界）
│   │   └── axisLineInterval.ts      # 目盛り間隔・ラベル形式
│   ├── api.ts                       # Tauri invoke ラッパー
│   └── constants.ts                 # 計算範囲・解像度 (computeWindow)
└── src-tauri/src/
    ├── lib.rs                       # Tauri コマンド (async + spawn_blocking)
    └── math_engine.rs               # サンプリング・marching squares (meval)
```

### データフロー

```
LaTeX 入力 → latexToMeval() (タイプ判定・変換) → graphStore
  → compute(): 範囲・解像度を決定 → キャッシュ確認 → (ミス時) Tauri invoke → math_engine
  → 曲線リスト Curve[] → キャッシュ保存 → (explicit) 画面から遠い y を切り取り → GraphCanvas (SVG path 1 つ)
```

- 計算はすべて `graphStore.compute()` を通ります。式・モード・表示範囲・手動範囲が変わるか「グラフ描画」を押すと `GraphCanvas` が呼び出します。
- リクエストごとにより大きい番号を付けます。新しいリクエストが来ると Rust は以前の計算を中断し、フロントは遅れて届いた結果を破棄します。
- 計算できても描く曲線がない場合は、グラフ上にメッセージを表示します。
- 数式入力は 500ms、表示範囲は 250ms、手動範囲の入力は 300ms 変化がないときに反映します。

### API (`src/api.ts`)

| 関数                | リクエスト                       | 戻り値                                      |
| ------------------- | -------------------------------- | ------------------------------------------- |
| `calculateGraph`    | formula, x_min, x_max, step      | `Curve[]` — 漸近線・定義域の境界で分割した区間 |
| `calculateImplicit` | formula, x_min～y_max, grid_size | `Curve[]` — 等高線ごとの曲線                |

`Curve` は `[x0, y0, x1, y1, …]` 形式の平坦な数値配列です。どちらの関数も第 2 引数にリクエスト番号を取ります。

### 計算範囲とキャッシュ

- **auto モード**: 表示範囲（Mafs pane）＋外側 25% を先に計算 → パン時に端が空白にならない。
- **解像度**: 実際の画面ピクセル基準。explicit のサンプルは 1～2px、implicit の格子は 1.5～3px 間隔（格子は最大 1024）。ズームのたびに再計算しないよう、倍率を 2 の累乗に切り上げて使用。
- **manual モード**: 入力した範囲が画面に収まるように合わせ、縦横の倍率を等しく保つために余分に見える部分まで計算。サンプルは入力した x 最小を基準に、入力した刻みのまま（implicit では刻みを使わない）。値は ±1,000,000 以内のみ反映（Mafs の表示限界）。
- **キャッシュ**: 最近使った 20 件（LRU）。キーは式・範囲・解像度。
- **大きい y 値の切り取り**: explicit 曲線は計算範囲の上下に高さ ×10（`CLIP_MARGIN_RATIO`）より外を境界との交点で切り取って描画。SVG 座標は float32 のため、`e^{x²}` のように 3.4e38 を超える点が 1 つでもあると曲線全体が消える。キャッシュには元データを保存するので縦方向のパンはキャッシュで処理。

---

## 数式エンジン (Rust, `math_engine.rs`)

- **calculate_graph** (`y = f(x)`): `x_min + i·step` でサンプリング（最後は必ず `x_max`）。定義されない区間・漸近線・ジャンプ（`floor`, `mod`）で区間を分け、縦線が出ないようにする — 隣接サンプル間を狭めながら不連続を判定し、曲線の端は定義域の境界・漸近線の直前まで延ばす（`sqrt(1-x^2)` は x 軸まで、`ln x` は画面の下まで）。サンプル最大 100,000。
- **calculate_implicit** (`f(x, y) = 0`): marching squares（saddle セル対応）
  - 格子の内側の線をわずかにずらし、対称線（x = ±y, x = 0）上の頂点による退化を回避
  - 格子より細い帯（`|xy| = 0.1` など）はそのセルを 4×4 に再分割して計算（適応的細分化）
  - 極（`1/x`, `tan x`）で符号が変わる箇所は曲線として描かない
  - 線分の連結は端点ハッシュで O(n)。格子最大 1024、線分が 20 万本を超えると格子を半分ずつ減らして再計算
- **追加関数**: `log`（常用対数）、`mod(a, b)`（剰余、結果の符号は b に従う）、`nroot(x, n)`・`cbrt`（奇数乗根は負の数でも実数）、`sec`・`csc`・`cot`（双曲線 `sech` …、逆関数 `asec` … を含む）
- コマンドは `async` + `spawn_blocking` で実行され、計算中もウィンドウが固まらず、新しいリクエストが来ると以前の計算を中断します。

---

## 定数

`PX_PER_SAMPLE`=2（explicit サンプル間隔の上限、画面 px）、`PX_PER_CELL`=3（implicit 格子 1 マスの大きさの上限、画面 px）、`PREFETCH_RATIO`=0.25（auto モードで画面外を先に計算する割合）、`MAX_CACHE_ENTRIES`=20（LRU）、`CLIP_MARGIN_RATIO`=10（explicit 曲線を切り取る y の余裕、計算範囲の高さの倍数）、`X_RANGE_LIMIT`=2e6（範囲幅の上限、手動入力は ±1e6）。

---

## 対応数式

- **y = f(x)**: `y = …`、`f(x) = …`、または y を含まない式（`x^2`）
- **f(x, y) = 0**: `=` を含む式（`x^2+y^2=1` → `(x^2+y^2)-(1)`）、または `=` なしで y を含む式（`x^2+y^2-1`）、右辺にも y がある `y = …`（`y=x+\sin y`）
- **暗黙の乗算**: `2x`, `xy`, `x(x+1)`, `2\pi x`, `x\sin x`

### 対応関数・記号

| LaTeX                                          | meval                  | 例                    |
| ---------------------------------------------- | ---------------------- | --------------------- |
| `\sin x`, `\cos x`, `\tan x`, `\sin^2 x`      | sin, cos, tan          | `sin(x)^(2)`          |
| `\arcsin`, `\arccos`, `\arctan`, `\sin^{-1}` など | asin, acos, atan     | `atan(x)`             |
| `\sinh`, `\cosh`, `\tanh`（`\arsinh` など）    | sinh … atanh           | `cosh(x)`             |
| `\sec`, `\csc`, `\cot`（`\sech`, `\arcsec` など） | sec, csc, cot …     | `sec(x)`              |
| `\ln x`, `\log x`, `\log_{10} x`, `\log_2 x`   | ln, log（常用対数）    | `(ln(x)/ln(2))`       |
| `\exp`, `e^{x}`                                | exp, e                 | `e^(x)`               |
| `\sqrt{x}`, `\sqrt[3]{x}`                      | sqrt, nroot            | `nroot(x,3)`          |
| `\frac{a}{b}`（入れ子可）                      | (a)/(b)                | `(1)/(sqrt(x^(2)+1))` |
| `\left\|x\right\|`, `\|x\|`                     | abs                    | `abs(x)`              |
| `\lfloor x\rfloor`, `\lceil x\rceil`           | floor, ceil            | `floor(x)`            |
| `\max(a, b)`, `\min(a, b)`, `\operatorname{sign}(x)` | max, min, signum | `max(x,1)`            |
| `\pi`, `\cdot`, `\times`                       | pi, \*                 | `2*pi*x`              |
| `50\%`                                         | ÷100（パーセント）     | `(50/100)`            |
| `mod(x, 3)`                                    | mod（剰余）            | `mod(x,3)`            |
| `\operatorname{atan2}(y, x)`                   | atan2                  | `atan2(y,x)`          |

### 非対応（メッセージ表示）

- 積分 `\int`, `\iint`, `\oint`
- 和・積 `\sum`, `\prod`
- 極限 `\lim`
- 不等式 `<`, `>`, `\le`, `\ge`, `\ne`
- その他の未知のコマンド（`\theta` など）、未入力の空欄

### モード

- **ビューポート自動**: パン・ズームした表示範囲を計算（デフォルト）
- **手動範囲**: x/y の最小・最大・刻みを入力すると、入力が止まった後に自動で再計算。入力範囲の外でも画面に見える部分は描画。このモードではパン・ズームを無効化。

仮想キーボードは数式欄右側のキーボードボタンで開きます。

---

## 推奨 IDE

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
