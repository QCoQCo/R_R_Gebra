import { describe, expect, it } from 'vitest';
import {
  checkUnsupportedLatex,
  detectFormulaType,
  latexToMeval,
  latexToMevalImplicit,
} from './latexToMeval';

describe('latexToMeval', () => {
  it.each([
    // 기본
    ['x', 'x'],
    ['y=x^2', 'x^(2)'],
    ['$$x^{2}+1$$', 'x^(2)+1'],
    // 함수: 괄호/괄호 없음/거듭제곱
    ['\\sin\\left(x\\right)', 'sin(x)'],
    ['\\sin x', 'sin(x)'],
    ['\\sin 2x', 'sin(2*x)'],
    ['\\sin x^{2}', 'sin(x^(2))'],
    ['\\sin^2x', 'sin(x)^(2)'],
    ['\\sin\\,x', 'sin(x)'],
    ['\\sin\\pi x', 'sin(pi*x)'],
    ['\\sin x\\cos x', 'sin(x)*cos(x)'],
    ['\\arcsin(x)', 'asin(x)'],
    // f^{-1} 은 역함수 (1/f 아님). MathLive 가상 키보드 Shift+sin 출력
    ['\\sin^{-1}\\left(x\\right)', 'asin(x)'],
    ['\\cos^{-1}x', 'acos(x)'],
    ['\\tan^{-1}\\left(x\\right)', 'atan(x)'],
    ['\\sinh^{-1}x', 'asinh(x)'],
    ['\\cosh^{ -1 }x', 'acosh(x)'],
    ['\\sin^{-1}x^{2}', 'asin(x^(2))'],
    ['2\\sin^{-1}x', '2*asin(x)'],
    // 다른 지수는 그대로 거듭제곱, 역함수가 없는 함수의 -1 도 거듭제곱
    ['\\sin^{-2}x', 'sin(x)^(-2)'],
    ['\\ln^{-1}x', 'ln(x)^(-1)'],
    ['\\exp(x)', 'exp(x)'],
    ['\\ln x', 'ln(x)'],
    // 쌍곡선 함수: \sin 규칙이 \sinh 를 먹으면 안 됨
    ['\\sinh\\left(x\\right)', 'sinh(x)'],
    ['\\cosh(x)', 'cosh(x)'],
    ['\\tanh x', 'tanh(x)'],
    // 역수 삼각함수
    ['\\sec x', 'sec(x)'],
    ['\\csc^2\\left(x\\right)', 'csc(x)^(2)'],
    ['x\\cot x', 'x*cot(x)'],
    ['\\sec^{-1}x', 'asec(x)'],
    ['\\operatorname{sech}(x)', 'sech(x)'],
    ['xsecx', 'x*sec(x)'],
    // 바닥·천장·최대·부호
    ['\\left\\lfloor x\\right\\rfloor', 'floor(x)'],
    ['\\lceil 2x\\rceil+1', 'ceil(2*x)+1'],
    ['x\\lfloor(x+1)/2\\rfloor^2', 'x*floor((x+1)/2)^(2)'],
    ['\\operatorname{floor}\\left(x\\right)', 'floor(x)'],
    ['\\max\\left(x,1\\right)', 'max(x,1)'],
    ['\\operatorname{sgn}(x)', 'signum(x)'],
    // 로그 밑
    ['\\lg x', 'log(x)'],
    ['\\log(x)', 'log(x)'],
    ['\\log_{10}(x)', 'log(x)'],
    ['\\log_2 x', '(ln(x)/ln(2))'],
    // 암묵적 곱셈
    ['2x+1', '2*x+1'],
    ['2.5x', '2.5*x'],
    ['x\\sin x', 'x*sin(x)'],
    ['2\\pi x', '2*pi*x'],
    ['x(x+1)', 'x*(x+1)'],
    ['\\left(x+1\\right)\\left(x-1\\right)', '(x+1)*(x-1)'],
    ['x\\cdot2', 'x*2'],
    ['3\\times x', '3*x'],
    // 절댓값
    ['\\left|x\\right|', 'abs(x)'],
    ['\\left\\vert x\\right\\vert', 'abs(x)'],
    ['|x|+|y|', 'abs(x)+abs(y)'],
    ['||x|-1|', 'abs(abs(x)-1)'],
    ['\\sin|x|', 'sin(abs(x))'],
    // 막대 앞에 명령(\cdot, \sin …)이 있는 중첩 절댓값
    ['\\left|x\\cdot\\left|y\\right|\\right|', 'abs(x*abs(y))'],
    ['|x\\cdot|y||', 'abs(x*abs(y))'],
    ['|\\sin|x||', 'abs(sin(abs(x)))'],
    // 키보드로 |x*|y||, ||x|-1| 을 칠 때 MathLive 가 여닫이를 잘못 붙인 출력
    ['\\left|x\\cdot\\right|y\\left|\\right|', 'abs(x*abs(y))'],
    ['\\left|\\right|x\\left|-1\\right|', 'abs(abs(x)-1)'],
    ['\\left|\\left|x\\right|-1\\right|', 'abs(abs(x)-1)'],
    ['\\left|x\\left|y\\right|\\right|', 'abs(x*abs(y))'],
    ['|2\\pi|x', 'abs(2*pi)*x'],
    ['|x\\,|\\,|y|', 'abs(x)*abs(y)'],
    ['\\lvert x\\rvert+\\left\\lvert y\\right\\rvert', 'abs(x)+abs(y)'],
    ['\\left|\\lfloor x\\rfloor\\right|', 'abs(floor(x))'],
    ['\\operatorname{abs}(x)', 'abs(x)'],
    // 분수/근호: 중첩 중괄호
    ['\\frac{1}{x}', '(1)/(x)'],
    ['\\frac{1}{\\sqrt{x^{2}+1}}', '(1)/(sqrt(x^(2)+1))'],
    ['\\frac{\\frac{1}{x}}{2}', '((1)/(x))/(2)'],
    ['\\frac12', '(1)/(2)'],
    ['\\sqrt{x}', 'sqrt(x)'],
    // n 제곱근은 엔진의 nroot (홀수 근은 x < 0 도 그려짐)
    ['\\sqrt[3]{x}', 'nroot(x,3)'],
    ['2\\sqrt[3]{x+1}^2', '2*nroot(x+1,3)^(2)'],
    // 상수
    ['\\exponentialE^{x}', 'e^(x)'],
    ['e^x', 'e^(x)'],
    // 괄호 변형
    ['\\mleft(x\\mright)^{2}', '(x)^(2)'],
    ['\\left\\lbrack x\\right\\rbrack', '(x)'],
    // MathLive 가 \sin 대신 글자 그대로 넘기는 경우
    ['sinx', 'sin(x)'],
    ['xsinx', 'x*sin(x)'],
    ['sin2x', 'sin(2*x)'],
    ['sinx^2', 'sin(x^(2))'],
    ['sinxcosx', 'sin(x)*cos(x)'],
    ['sinh(x)', 'sinh(x)'],
    ['arcsin\\left(x\\right)', 'asin(x)'],
    ['2arccot(x)', '2*acot(x)'],
    ['sign(x)', 'signum(x)'],
    ['signum(x)', 'signum(x)'],
    ['cbrt(x)', 'cbrt(x)'],
    // 글자로 친 함수 이름 뒤의 거듭제곱·역함수·로그 밑 (\sin^2, \log_2 와 같은 규칙)
    ['sin^2\\left(x\\right)', 'sin(x)^(2)'],
    ['sin^{-1}\\left(x\\right)', 'asin(x)'],
    ['log_2\\left(x\\right)', '(ln(x)/ln(2))'],
    ['log_{10}x', 'log(x)'],
    ['arcsin^2(x)', 'asin(x)^(2)'],
    ['xsin^2x', 'x*sin(x)^(2)'],
    ['sin^2x+cos^2x', 'sin(x)^(2)+cos(x)^(2)'],
    // 붙여 친 다음 함수는 인자에 포함하지 않음
    ['sin^2xcos^2x', 'sin(x)^(2)*cos(x)^(2)'],
    ['\\sin xcosx', 'sin(x)*cos(x)'],
    // 인자 자체가 글자로 친 함수
    ['\\sin cos\\left(x\\right)', 'sin(cos(x))'],
    ['\\sin log_2x', 'sin((ln(x)/ln(2)))'],
    ['sin^2cos(x)', 'sin(cos(x))^(2)'],
    ['sqrt(x)+e^{x}', 'sqrt(x)+e^(x)'],
    ['2pix', '2*pi*x'],
    // % 는 퍼센트(÷100), 바로 앞 피연산자에만 붙음 (GeoGebra 와 같음)
    ['50\\%', '(50/100)'],
    ['30\\%600', '(30/100)*600'],
    ['x+50\\%', 'x+(50/100)'],
    ['x/50\\%', 'x/(50/100)'],
    ['\\left(x+1\\right)\\%', '((x+1)/100)'],
    ['\\sin(x)\\%', '(sin(x)/100)'],
    // 나머지 연산
    ['mod(x,3)', 'mod(x,3)'],
    ['\\operatorname{mod}\\left(x,2\\right)', 'mod(x,2)'],
    ['2mod(x,3)', '2*mod(x,3)'],
    ['\\operatorname{atan2}\\left(y,x\\right)', 'atan2(y,x)'],
    ['atan2(y,x)', 'atan2(y,x)'],
    // GeoGebra 식 함수 표기
    ['f(x)=x^2', 'x^(2)'],
    ['f\\left(x\\right)=\\sin x', 'sin(x)'],
    ['g(x) = 2x', '2*x'],
  ])('%s → %s', (latex, expected) => {
    expect(latexToMeval(latex)).toBe(expected);
  });

  it('returns empty string for blank input', () => {
    expect(latexToMeval('')).toBe('');
    expect(latexToMeval('   ')).toBe('');
  });
});

describe('latexToMevalImplicit', () => {
  it.each([
    ['x^2+y^2=1', '(x^(2)+y^(2))-(1)'],
    ['xy=1', '(x*y)-(1)'],
    ['\\left(x^2+y^2-1\\right)^3-x^2y^3=0', '((x^(2)+y^(2)-1)^(3)-x^(2)*y^(3))-(0)'],
    ['\\sin x=\\cos y', '(sin(x))-(cos(y))'],
    ['|x|+|y|=1', '(abs(x)+abs(y))-(1)'],
    ['y=x^2+y', '(y)-(x^(2)+y)'],
  ])('%s → %s', (latex, expected) => {
    expect(latexToMevalImplicit(latex)).toBe(expected);
  });

  it('treats an expression without "=" as expression = 0', () => {
    expect(latexToMevalImplicit('x^2+y^2-1')).toBe('(x^(2)+y^(2)-1)-(0)');
  });

  it('returns null for blank input', () => {
    expect(latexToMevalImplicit('  ')).toBeNull();
  });
});

describe('detectFormulaType', () => {
  it.each([
    ['x^2', 'explicit'],
    ['y=x^2', 'explicit'],
    ['x^2+y^2=1', 'implicit'],
    ['xy=1', 'implicit'],
    // f(x) = … 는 y = … 와 같음
    ['f(x)=x^2', 'explicit'],
    ['g\\left(x\\right)=\\sin x', 'explicit'],
    // = 가 없어도 y 를 쓰면 식 = 0
    ['x^2+y^2-1', 'implicit'],
    ['xy-1', 'implicit'],
    ['\\sin x', 'explicit'],
    ['\\left|y\\right|', 'implicit'],
    // y = … 의 우변에도 y 가 있으면 방정식
    ['y=x^2+y', 'implicit'],
    ['y = \\sin\\left(xy\\right)', 'implicit'],
    // f(x) = … 의 우변 y 는 오류로 안내 (방정식으로 바꾸지 않음)
    ['f(x)=x+y', 'explicit'],
  ])('%s → %s', (latex, expected) => {
    expect(detectFormulaType(latex)).toBe(expected);
  });
});

describe('checkUnsupportedLatex', () => {
  it('detects unsupported symbols on repeated calls', () => {
    // 전역(g) 플래그 정규식의 lastIndex 가 남아 두 번째 호출에서 놓치던 문제 방지
    expect(checkUnsupportedLatex('\\int x')).not.toBeNull();
    expect(checkUnsupportedLatex('\\int x')).not.toBeNull();
    // \b 는 _ 앞에서 경계로 인식되지 않아 \sum_{…}, \int_0^1 을 놓치던 문제 방지
    expect(checkUnsupportedLatex('\\sum_{n=1}^{10} x')).not.toBeNull();
    expect(checkUnsupportedLatex('\\int_{0}^{1} x')).not.toBeNull();
    expect(checkUnsupportedLatex('x^2')).toBeNull();
  });

  it.each([
    ['\\theta', "'\\theta'"],
    ['\\frac{\\theta}{2}', "'\\theta'"],
    ['\\sqrt{x+\\alpha}', "'\\alpha'"],
    ['x^{\\prime}', "'\\prime'"],
    ['\\infty', "'\\infty'"],
    ['\\operatorname{foo}(x)', "'foo'"],
    ['y\\le x', '부등식'],
    ['y<x^2', '부등식'],
    ['x\\ne y', '부등식'],
    ['\\frac{1}{\\placeholder{}}', '빈 칸'],
  ])('%s 는 글자로 쪼개지 않고 안내한다', (latex, expected) => {
    expect(checkUnsupportedLatex(latex)).toContain(expected);
  });

  it.each([
    '\\left(x^2+y^2-1\\right)^3-x^2y^3=0',
    '\\left\\lfloor x\\right\\rfloor+\\left|x\\right|',
    '2\\,\\pi x\\cdot\\exponentialE^{x}\\quad\\div3',
    '\\operatorname{arsinh}(x)+\\mathrm{abs}\\left(x\\right)+\\mathrm{xy}',
    '\\dfrac{\\sec x}{\\sqrt[3]{x}}+\\max(x,1)+50\\%',
    '\\left\\lbrack x\\right\\rbrack',
    '',
  ])('지원하는 수식은 통과한다: %s', (latex) => {
    expect(checkUnsupportedLatex(latex)).toBeNull();
  });
});
