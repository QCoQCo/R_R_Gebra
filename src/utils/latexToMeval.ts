/** 지원하지 않는 LaTeX 기호. 적분, 합 등은 그래프에 사용 불가 */
const UNSUPPORTED_PATTERNS = [
  { pattern: /\\(?:int|iint|iiint|oint)(?![a-zA-Z])/, name: '적분(∫)' },
  { pattern: /\\(?:sum|prod)(?![a-zA-Z])/, name: '합/곱(∑∏)' },
  { pattern: /\\lim(?![a-zA-Z])/, name: '극한(lim)' },
  {
    pattern: /[<>≤≥≠]|\\(?:lt|gt|leq?|geq?|leqslant|geqslant|neq?|not)(?![a-zA-Z])/,
    name: '부등식(<, >, ≤, ≥, ≠)',
  },
];

export type FormulaType = 'explicit' | 'implicit';

/**
 * y = f(x) 접두사: "y =", "f(x) =", "g\left(x\right) =" 등. 떼어 내고 오른쪽만 계산한다.
 * 함수 이름은 x, y 를 뺀 한 글자 (GeoGebra 식 입력 "f(x) = x^2" 대응)
 */
const EXPLICIT_PREFIX = /^\s*(?:y|[a-wz]\s*(?:\\m?left)?\(\s*x\s*(?:\\m?right)?\))\s*=\s*/i;

/**
 * 수식 타입 판정
 * - "y = …", "f(x) = …" → explicit. 단 "y = x^2 + y" 처럼 우변에도 y 가 있으면 implicit
 *   (f(x) = … 의 우변 y 는 방정식으로 볼 수 없으므로 explicit 로 두고 엔진이 오류로 안내)
 * - 그 밖에 = 가 있으면 → implicit (좌변 - 우변 = 0)
 * - = 가 없으면 변수 y 를 쓸 때 implicit (식 = 0), 아니면 explicit (y = 식)
 */
export function detectFormulaType(latex: string): FormulaType {
  const s = stripMathDelimiters(latex);
  if (EXPLICIT_PREFIX.test(s)) {
    const isYEquals = /^y\s*=/.test(s);
    return isYEquals && usesVariableY(s.replace(EXPLICIT_PREFIX, '')) ? 'implicit' : 'explicit';
  }
  if (s.includes('=')) return 'implicit';
  return usesVariableY(s) ? 'implicit' : 'explicit';
}

/** 변환한 식에 변수 y 가 있는지 (함수 이름 등에 들어간 y 는 제외하도록 토큰 단위로 확인) */
function usesVariableY(latex: string): boolean {
  return tokenizeMeval(convertLatex(normalizeLatex(latex))).some(
    (t) => t.kind === 'name' && t.text === 'y'
  );
}

/** 그래프로 그릴 수 없는 기호가 있으면 안내 문구, 없으면 null */
export function checkUnsupportedLatex(latex: string): string | null {
  const s = stripMathDelimiters(latex);
  const hint = 'y = f(x) 또는 f(x,y) = 0 형태만 입력해 주세요.';
  for (const { pattern, name } of UNSUPPORTED_PATTERNS) {
    if (pattern.test(s)) return `${name}은(는) 지원하지 않습니다. ${hint}`;
  }
  if (/\\placeholder(?![a-zA-Z])/.test(s)) return '수식의 빈 칸을 채워 주세요.';
  const unknown = findUnknownName(normalizeLatex(s));
  return unknown === null ? null : `'${unknown}'은(는) 지원하지 않는 기호입니다.`;
}

/**
 * 변환할 수 없는 명령(\theta)이나 이름(\operatorname{foo})을 찾는다.
 * 그대로 변환하면 글자 단위 곱(t*h*e*t*a)이 되어 "알 수 없는 변수 't'" 같은 엉뚱한 오류가 나온다.
 */
function findUnknownName(s: string): string | null {
  // {…} 는 미리보기(lookahead)로만 읽어 \frac{\theta}{2} 처럼 그 안에 든 명령도 검사되게 함
  for (const [, name, inner] of s.matchAll(/\\([a-zA-Z]+)(?=(?:\s*\{([^{}]*)\})?)/g)) {
    if (LATEX_WRAPPERS.has(name)) {
      const word = inner?.trim() ?? '';
      // 한 글자는 일반 변수와 같이 취급 (엔진이 "알 수 없는 변수"로 안내)
      if (/^[a-zA-Z]{2,}$/.test(word) && !isKnownWord(word)) return word;
    } else if (!isKnownCommand(name)) {
      return `\\${name}`;
    }
  }
  return null;
}

function isKnownCommand(name: string): boolean {
  return (
    LATEX_FUNCTIONS.has(name) ||
    LATEX_CONSTANTS.has(name) ||
    LATEX_SPACES.has(name) ||
    LATEX_OPERATORS.has(name) ||
    LATEX_FRACTIONS.has(name) ||
    MEVAL_FUNCTIONS.has(name)
  );
}

/** 함수 이름이거나, 아는 이름과 변수 x, y 만으로 나뉘는 글자열 (\mathrm{xy} 등) */
function isKnownWord(word: string): boolean {
  return (
    isKnownCommand(word) ||
    splitIdentifier(word).every((t) => t.kind === 'function' || ['x', 'y', 'pi', 'e'].includes(t.text))
  );
}

/** $...$ / $$...$$ 래퍼 제거 */
function stripMathDelimiters(latex: string): string {
  return latex.trim().replace(/^\s*\$\$?\s*|\s*\$\$?\s*$/g, '').trim();
}

/**
 * Splits "left = right" at the first top-level "=" (not inside braces).
 */
function splitAtEquals(s: string): [string, string] | null {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{' || c === '(') depth++;
    else if (c === '}' || c === ')') depth--;
    else if (c === '=' && depth === 0) {
      return [s.slice(0, i).trim(), s.slice(i + 1).trim()];
    }
  }
  return null;
}

/** LaTeX 함수 명령 → meval 함수명 */
const LATEX_FUNCTIONS = new Map(Object.entries({
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  sinh: 'sinh',
  cosh: 'cosh',
  tanh: 'tanh',
  asinh: 'asinh',
  acosh: 'acosh',
  atanh: 'atanh',
  arsinh: 'asinh',
  arcosh: 'acosh',
  artanh: 'atanh',
  sec: 'sec',
  csc: 'csc',
  cot: 'cot',
  sech: 'sech',
  csch: 'csch',
  coth: 'coth',
  arcsec: 'asec',
  arccsc: 'acsc',
  arccot: 'acot',
  ln: 'ln',
  log: 'log',
  lg: 'log',
  exp: 'exp',
  abs: 'abs',
  floor: 'floor',
  ceil: 'ceil',
  max: 'max',
  min: 'min',
  sign: 'signum',
  sgn: 'signum',
  mod: 'mod',
}));

/**
 * 역함수 표기 f^{-1} → meval 역함수. \sin^{-1} x 는 1/sin x 가 아니라 arcsin x
 * (MathLive 가상 키보드의 sin·cos 키를 Shift 로 누르면 \sin^{-1} 이 입력됨)
 */
const INVERSE_FUNCTIONS = new Map(Object.entries({
  sin: 'asin',
  cos: 'acos',
  tan: 'atan',
  sinh: 'asinh',
  cosh: 'acosh',
  tanh: 'atanh',
  sec: 'asec',
  csc: 'acsc',
  cot: 'acot',
}));

/** LaTeX 상수 명령 → meval 상수. \exponentialE 는 MathLive 가상 키보드의 e 키 출력 */
const LATEX_CONSTANTS = new Map(Object.entries({
  pi: 'pi',
  exponentialE: 'e',
  e: 'e',
}));

/** 공백 명령 (\, \; \quad 등) */
const LATEX_SPACES = new Set([',', ';', ':', '!', ' ', 'quad', 'qquad']);

/** 연산자 명령 → meval 연산자 */
const LATEX_OPERATORS = new Map(Object.entries({ cdot: '*', times: '*', div: '/' }));

const LATEX_FRACTIONS = new Set(['frac', 'dfrac', 'tfrac']);

/** 인자 하나를 그대로 감싸는 서식 명령 (\operatorname{abs}, \mathrm{e} 등) */
const LATEX_WRAPPERS = new Set(['operatorname', 'mathrm', 'mathit', 'text', 'textrm']);

/** LaTeX 문자열 위를 움직이는 커서 */
class LatexReader {
  pos = 0;

  constructor(readonly src: string) {}

  get done(): boolean {
    return this.pos >= this.src.length;
  }

  peek(): string {
    return this.src[this.pos] ?? '';
  }

  skipSpaces(): void {
    while (!this.done && /\s/.test(this.peek())) this.pos++;
  }

  /** 현재 위치가 `\name` 이면 name 반환 (소비하지 않음) */
  peekCommand(): string | null {
    if (this.peek() !== '\\') return null;
    const m = /^[a-zA-Z]+/.exec(this.src.slice(this.pos + 1));
    return m ? m[0] : (this.src[this.pos + 1] ?? '');
  }

  /** 현재 위치부터 이어지는 글자열 (소비하지 않음). 숫자가 든 함수 이름은 atan2 뿐 */
  peekLetters(): string {
    return /^(?:atan2|[a-zA-Z])*/.exec(this.src.slice(this.pos))![0];
  }

  /** `\name` 또는 `\,` 같은 한 글자 명령을 읽고 이름 반환. pos는 `\` 위치여야 함 */
  readCommand(): string {
    const name = this.peekCommand() ?? '';
    this.pos += 1 + name.length;
    return name;
  }

  /** pos의 여는 괄호부터 짝이 맞는 닫는 괄호까지 읽고 안쪽 내용 반환 */
  readBalanced(open: string, close: string): string {
    const start = ++this.pos;
    let depth = 1;
    while (!this.done) {
      const c = this.peek();
      if (c === '\\') {
        this.pos += 2; // \{ \} 같은 이스케이프는 깊이 계산에서 제외
        continue;
      }
      if (c === open) depth++;
      else if (c === close && --depth === 0) return this.src.slice(start, this.pos++);
      this.pos++;
    }
    return this.src.slice(start);
  }

  /** LaTeX 인자 하나: {group} 이면 안쪽 내용, 아니면 단일 문자 또는 단일 명령 */
  readArg(): string {
    this.skipSpaces();
    if (this.done) return '';
    if (this.peek() === '{') return this.readBalanced('{', '}');
    const start = this.pos;
    if (this.peek() === '\\') this.readCommand();
    else this.pos++;
    return this.src.slice(start, this.pos);
  }
}

/**
 * 파싱 전 정규화:
 * - \left( \right) \mleft \mright 제거 (구분자만 남김), \left. \right. 제거
 * - \lfloor … \rfloor → \floor( … ), \lceil … \rceil → \ceil( … )
 * - \lbrack \rbrack \lparen \rparen → [ ] ( )
 * - |x|, \left|x\right|, \lvert x\rvert → \abs(x)
 */
function normalizeLatex(s: string): string {
  s = s.replace(/\\(?:vert|mid)(?![a-zA-Z])/g, '|');
  s = s.replace(/\\m?left\s*\|/g, '\\lvert ');
  s = s.replace(/\\m?right\s*\|/g, '\\rvert ');
  s = s.replace(/\\m?(?:left|right)\s*\./g, '');
  s = s.replace(/\\m?(?:left|right)(?![a-zA-Z])/g, '');
  s = s.replace(/\\l(floor|ceil)(?![a-zA-Z])/g, '\\$1(');
  s = s.replace(/\\r(?:floor|ceil)(?![a-zA-Z])/g, ')');
  s = s.replace(/\\([lr])(brack|paren)(?![a-zA-Z])/g, (_, side, kind) =>
    kind === 'brack' ? (side === 'l' ? '[' : ']') : side === 'l' ? '(' : ')'
  );
  return convertAbsBars(s);
}

/**
 * 절댓값 막대 쌍을 \abs(...) 로 변환.
 * \lvert, \rvert (\left|, \right|) 는 여닫이 표시를 따른다. 단 키보드로 |x*|y|| 를 치면 MathLive 가
 * \left|x\cdot\right|y\left|\right| 로 잘못 짝지으므로, 표시가 말이 안 되면 무시하고 위치로 판정한다.
 */
function convertAbsBars(s: string): string {
  return replaceAbsBars(s, true) ?? replaceAbsBars(s, false) ?? s;
}

/**
 * 표시가 없는 | 는 열린 막대가 없거나 직전이 피연산자 끝이 아니면 여는 막대, 그 외에는 닫는 막대로 본다.
 * (|x|+|y|, ||x|-1|, |x\cdot|y|| 모두 처리)
 * @param trustFences \lvert, \rvert 의 여닫이를 그대로 믿을지. 빈 막대나 연산자 뒤에서 닫히면 null 반환
 */
function replaceAbsBars(s: string, trustFences: boolean): string | null {
  let out = '';
  let open = 0;
  let prevIsOperandEnd = false;
  // 명령은 통째로 본다: \cdot 의 t 를 변수로 착각하면 다음 여는 막대를 닫는 막대로 처리하게 됨
  for (const [c] of s.matchAll(/\\(?:[a-zA-Z]+|.)|./gs)) {
    if (c === '|' || c === '\\lvert' || c === '\\rvert') {
      const canClose = open > 0 && prevIsOperandEnd;
      const closes = trustFences && c !== '|' ? c === '\\rvert' : canClose;
      if (closes && !canClose) return null;
      if (closes) {
        out += ')';
        open--;
        prevIsOperandEnd = true;
      } else {
        out += '\\abs(';
        open++;
        prevIsOperandEnd = false;
      }
      continue;
    }
    out += c;
    if (c[0] === '\\') {
      const name = c.slice(1);
      if (!LATEX_SPACES.has(name)) prevIsOperandEnd = LATEX_CONSTANTS.has(name) || name === '%';
    } else if (!/\s/.test(c)) {
      prevIsOperandEnd = /[a-zA-Z0-9.)}\]]/.test(c);
    }
  }
  return out;
}

/** LaTeX → meval (암묵적 곱셈 삽입 전 단계). 그룹은 괄호로 감싼다 */
function convertLatex(src: string): string {
  const r = new LatexReader(src);
  let out = '';
  while (!r.done) {
    const c = r.peek();
    if (c === '\\') {
      out += convertCommand(r, r.readCommand());
    } else if (c === '{') {
      out += `(${convertLatex(r.readBalanced('{', '}'))})`;
    } else if (c === '^') {
      r.pos++;
      out += `^(${convertLatex(r.readArg())})`;
    } else if (c === '[') {
      out += '(';
      r.pos++;
    } else if (c === ']') {
      out += ')';
      r.pos++;
    } else if (/[a-zA-Z]/.test(c)) {
      out += convertLetters(r);
    } else {
      out += c;
      r.pos++;
    }
  }
  return out;
}

/**
 * 글자열 변환. 키보드로 친 함수는 \sin 이 아니라 sin 으로 오므로, 함수 이름 바로 뒤에 ^ 나 _ 가 오면
 * (sin^2 x, sin^{-1} x, log_2 x) 명령과 똑같이 변환한다. 그 밖에는 그대로 두고 토큰 단계에서 처리.
 */
function convertLetters(r: LatexReader): string {
  const run = r.peekLetters();
  r.pos += run.length;
  const names = splitNames(run);
  const last = names[names.length - 1];
  if (!MEVAL_FUNCTIONS.has(last.text) || !/^\s*[\^_]/.test(r.src.slice(r.pos))) return run;
  return run.slice(0, last.start) + convertFunction(r, last.text);
}

function convertCommand(r: LatexReader, name: string): string {
  if (LATEX_FRACTIONS.has(name)) {
    const num = convertLatex(r.readArg());
    const den = convertLatex(r.readArg());
    return `(${num})/(${den})`;
  }
  if (name === 'sqrt') {
    r.skipSpaces();
    const index = r.peek() === '[' ? convertLatex(r.readBalanced('[', ']')) : null;
    const radicand = convertLatex(r.readArg());
    return index === null ? `sqrt(${radicand})` : `nroot(${radicand},${index})`;
  }
  const fn = LATEX_FUNCTIONS.get(name);
  if (fn !== undefined) return convertFunction(r, fn);
  const constant = LATEX_CONSTANTS.get(name);
  if (constant !== undefined) return constant;
  if (LATEX_WRAPPERS.has(name)) {
    const inner = r.readArg();
    const wrappedFn = LATEX_FUNCTIONS.get(inner);
    return wrappedFn !== undefined ? convertFunction(r, wrappedFn) : convertLatex(inner);
  }
  const operator = LATEX_OPERATORS.get(name);
  if (operator !== undefined) return operator;
  if (LATEX_SPACES.has(name)) return ' ';
  // 나머지는 백슬래시만 제거. 알 수 없는 명령은 입력 단계의 checkUnsupportedLatex 에서 이미 걸러짐
  return name;
}

/**
 * 함수 호출 변환: \sin(x), \sin x, \sin^2 x, \sin^{-1} x, \log_2 x, \log_{10}(x) 등.
 */
function convertFunction(r: LatexReader, fn: string): string {
  let base: string | null = null;
  let power: string | null = null;
  for (;;) {
    r.skipSpaces();
    if (r.peek() === '_') {
      r.pos++;
      base = convertLatex(r.readArg());
    } else if (r.peek() === '^') {
      r.pos++;
      power = convertLatex(r.readArg());
    } else {
      break;
    }
  }

  // \sin^{-1} 은 거듭제곱이 아니라 역함수
  const inverse = power?.replace(/\s/g, '') === '-1' ? INVERSE_FUNCTIONS.get(fn) : undefined;
  if (inverse !== undefined) {
    fn = inverse;
    power = null;
  }

  const arg = readFunctionArgument(r);
  const call =
    fn === 'log' && base !== null && base !== '10'
      ? `(ln(${arg})/ln(${base}))`
      : `${fn}(${arg})`;
  return power === null ? call : `${call}^(${power})`;
}

/**
 * 함수 인자를 읽어 meval 로 변환.
 * - (…) / {…} → 괄호 안 전체
 * - \frac, \sqrt, \abs 등 명령 → 그 명령 하나
 * - 괄호 없음 → 연속된 숫자/문자/상수와 거듭제곱 (\sin 2x → sin(2x), \sin x^2 → sin(x^2)).
 *   글자로 친 다음 함수 앞에서 멈춤 (\sin xcosx → sin(x)cos(x))
 */
function readFunctionArgument(r: LatexReader): string {
  r.skipSpaces();
  while (LATEX_SPACES.has(r.peekCommand() ?? '')) {
    r.readCommand();
    r.skipSpaces();
  }
  const c = r.peek();
  if (c === '(') return convertLatex(r.readBalanced('(', ')'));
  if (c === '{') return convertLatex(r.readBalanced('{', '}'));

  const cmd = r.peekCommand();
  if (cmd !== null && !LATEX_CONSTANTS.has(cmd)) return convertCommand(r, r.readCommand());

  // 글자로 친 함수로 시작하면 (\sin cos(x)) 명령과 마찬가지로 그 함수 하나가 인자
  const run = r.peekLetters();
  const [first, second] = splitNames(run);
  if (first !== undefined && MEVAL_FUNCTIONS.has(first.text)) {
    r.pos += second?.start ?? run.length;
    return convertFunction(r, first.text);
  }

  const start = r.pos;
  while (!r.done) {
    const ch = r.peek();
    const next = r.peekCommand();
    if (/[a-zA-Z]/.test(ch)) {
      const letters = r.peekLetters();
      const nextFn = splitNames(letters).find((n) => MEVAL_FUNCTIONS.has(n.text));
      r.pos += nextFn?.start ?? letters.length;
      if (nextFn) break;
    } else if (/[0-9.]/.test(ch)) {
      r.pos++;
    } else if (ch === '^') {
      r.pos++;
      r.readArg();
    } else if (next !== null && LATEX_CONSTANTS.has(next)) {
      r.readCommand();
      r.skipSpaces(); // 명령 뒤 공백은 구분자일 뿐 (\sin\pi x → sin(pi x))
    } else {
      break;
    }
  }
  return convertLatex(r.src.slice(start, r.pos));
}

/** meval 에서 쓸 수 있는 함수 (Context::new 기본값 + math_engine.rs 의 math_context 에서 추가) */
const MEVAL_FUNCTIONS = new Set([
  'sqrt', 'exp', 'ln', 'log', 'abs',
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'floor', 'ceil', 'round', 'signum', 'max', 'min',
  // math_engine.rs 에서 추가 (위의 log 포함)
  'mod', 'nroot', 'cbrt',
  'sec', 'csc', 'cot', 'sech', 'csch', 'coth', 'asec', 'acsc', 'acot',
]);

/**
 * 문자열 안에서 식별자를 나눌 때 우선 매칭할 이름 → meval 이름 (긴 이름 우선).
 * 키보드로 친 함수 이름은 \arcsin 이 아니라 글자 그대로 오므로 LaTeX 쪽 이름(arcsin, sign …)도 포함
 */
const TYPED_NAMES = [
  ...LATEX_FUNCTIONS,
  ...[...MEVAL_FUNCTIONS, 'pi', 'e'].map((name): [string, string] => [name, name]),
].sort(([a], [b]) => b.length - a.length);

type TokenKind = 'number' | 'name' | 'function' | 'symbol';

interface Token {
  kind: TokenKind;
  text: string;
}

/** 연속된 문자열을 알려진 함수/상수 이름과 한 글자 변수로 분리 (xsin → x, sin / xy → x, y). start 는 위치 */
function splitNames(run: string): Array<{ text: string; start: number }> {
  const names = [];
  let i = 0;
  while (i < run.length) {
    const [typed, text] = TYPED_NAMES.find(([name]) => run.startsWith(name, i)) ?? [run[i], run[i]];
    names.push({ text, start: i });
    i += typed.length;
  }
  return names;
}

function splitIdentifier(run: string): Token[] {
  return splitNames(run).map(({ text }) => ({
    kind: MEVAL_FUNCTIONS.has(text) ? 'function' : 'name',
    text,
  }));
}

function tokenizeMeval(expr: string): Token[] {
  const tokens: Token[] = [];
  for (const [text] of expr.matchAll(/\s+|\d+\.?\d*|\.\d+|(?:atan2|[a-zA-Z])+|./g)) {
    if (/^\s/.test(text)) continue;
    if (/^[\d.]/.test(text)) tokens.push({ kind: 'number', text });
    else if (/^[a-zA-Z]/.test(text)) tokens.push(...splitIdentifier(text));
    else tokens.push({ kind: 'symbol', text });
  }
  return tokens;
}

function endsOperand(t: Token): boolean {
  return t.kind === 'number' || t.kind === 'name' || t.text === ')';
}

function startsOperand(t: Token): boolean {
  return t.kind !== 'symbol' || t.text === '(';
}

/** tokens[j] 부터 거듭제곱 지수 하나(괄호 묶음 또는 단일 토큰)가 끝나는 위치 */
function powerOperandEnd(tokens: Token[], j: number): number {
  if (tokens[j]?.text !== '(') return tokens[j] && tokens[j].kind !== 'symbol' ? j + 1 : j;
  let depth = 0;
  for (; j < tokens.length; j++) {
    if (tokens[j].text === '(') depth++;
    else if (tokens[j].text === ')' && --depth === 0) return j + 1;
  }
  return j;
}

/**
 * 괄호 없이 함수명 뒤에 붙은 인자를 감싼다: sinx → sin(x), sin2x → sin(2x), sinx^(2) → sin(x^(2)).
 * MathLive 에서 sin 이 \sin 으로 바뀌지 않고 글자 그대로 들어오는 경우 대비.
 */
function wrapBareFunctionArguments(tokens: Token[]): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i++];
    out.push(tok);
    if (tok.kind !== 'function' || tokens[i]?.text === '(') continue;
    const start = i;
    while (i < tokens.length && (tokens[i].kind === 'number' || tokens[i].kind === 'name')) i++;
    if (i === start) continue;
    if (tokens[i]?.text === '^') i = powerOperandEnd(tokens, i + 1);
    out.push({ kind: 'symbol', text: '(' }, ...tokens.slice(start, i), { kind: 'symbol', text: ')' });
  }
  return out;
}

const symbol = (text: string): Token => ({ kind: 'symbol', text });

/** tokens 끝에 있는 피연산자(숫자·변수·괄호 묶음, 앞의 함수 이름 포함)가 시작하는 위치 */
function operandStart(tokens: Token[]): number | null {
  let i = tokens.length - 1;
  if (i < 0) return null;
  if (tokens[i].kind === 'number' || tokens[i].kind === 'name') return i;
  if (tokens[i].text !== ')') return null;
  let depth = 0;
  for (; i >= 0; i--) {
    if (tokens[i].text === ')') depth++;
    else if (tokens[i].text === '(' && --depth === 0) break;
  }
  if (i < 0) return null;
  return i > 0 && tokens[i - 1].kind === 'function' ? i - 1 : i;
}

/**
 * 뒤에 붙는 % 를 ÷100 으로 (GeoGebra·Desmos 처럼 퍼센트. 나머지 연산은 mod(a, b)).
 * 50% → (50/100), (x+1)% → ((x+1)/100), 30%600 → (30/100)600 → 이후 곱셈 삽입으로 0.3×600.
 * 바로 앞 피연산자만 묶으므로 x/50% 도 x/(50/100) 로 계산된다.
 */
function applyPercent(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (const tok of tokens) {
    const start = tok.text === '%' ? operandStart(out) : null;
    if (start === null) {
      out.push(tok); // % 가 아니거나 앞에 피연산자가 없으면 그대로 (후자는 meval 오류로 드러남)
      continue;
    }
    out.splice(start, 0, symbol('('));
    out.push(symbol('/'), { kind: 'number', text: '100' }, symbol(')'));
  }
  return out;
}

/**
 * meval 은 암묵적 곱셈을 지원하지 않으므로 명시적 * 삽입.
 * 2x → 2*x, xy → x*y, x(x+1) → x*(x+1), sin(x)cos(x) → sin(x)*cos(x)
 */
function insertImplicitMultiplication(expr: string): string {
  let out = '';
  let prev: Token | null = null;
  for (const tok of wrapBareFunctionArguments(applyPercent(tokenizeMeval(expr)))) {
    if (prev && endsOperand(prev) && startsOperand(tok)) out += '*';
    out += tok.text;
    prev = tok;
  }
  return out;
}

/**
 * Converts LaTeX (from MathLive) to meval-compatible expression.
 * Handles common math notation: sin, cos, sqrt, frac, powers, |x|, implicit multiplication, etc.
 * @param stripYPrefix - if true, removes "y = " prefix (for explicit y=f(x))
 */
export function latexToMeval(latex: string, stripYPrefix = true): string {
  if (!latex || !latex.trim()) return '';

  let s = stripMathDelimiters(latex);
  if (stripYPrefix) s = s.replace(EXPLICIT_PREFIX, '');

  return insertImplicitMultiplication(convertLatex(normalizeLatex(s)));
}

/**
 * Converts implicit equation f(x,y)=0 LaTeX to meval: (left)-(right).
 * e.g. "x^2+y^2-1=0" → "(x^(2)+y^(2)-1)-(0)", "x^2+y^2=1" → "(x^(2)+y^(2))-(1)"
 * = 가 없으면 식 = 0 으로 본다: "x^2+y^2-1" → "(x^(2)+y^(2)-1)-(0)"
 */
export function latexToMevalImplicit(latex: string): string | null {
  if (!latex || !latex.trim()) return null;

  const s = stripMathDelimiters(latex);
  const parts = splitAtEquals(s) ?? [s, '0'];

  const [left, right] = parts;
  const leftMeval = latexToMeval(left, false);
  const rightMeval = latexToMeval(right, false);

  return `(${leftMeval})-(${rightMeval})`;
}
