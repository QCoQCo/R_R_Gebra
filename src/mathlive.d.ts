import type { HTMLAttributes, Ref } from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'math-field': HTMLAttributes<HTMLElement> & {
        'math-virtual-keyboard-policy'?: string;
        ref?: Ref<HTMLElement>;
      };
    }
  }
}
