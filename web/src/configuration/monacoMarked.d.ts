// The markdown parser Monaco renders hovers and suggestion details with (marked, bundled in
// monaco-editor). The sanitizer checks its output with this parser, so what it checks is
// what draws. Only the part the sanitizer uses is typed.
declare module "monaco-editor/esm/vs/base/common/marked/marked.js" {
  export interface MarkedToken {
    readonly type: string;
    readonly raw: string;
    readonly href?: string;
    readonly tokens?: readonly MarkedToken[];
  }

  export type MarkedTokensList = MarkedToken[] & {
    readonly links: Readonly<Record<string, { href: string | null; title: string | null }>>;
  };

  /** The default instance: `parse` renders HTML (the tests check what draws with it). */
  export const marked: { parse: (src: string, options?: Record<string, unknown>) => string };

  export class Marked {
    lexer(src: string, options?: Record<string, unknown>): MarkedTokensList;
    walkTokens(tokens: readonly MarkedToken[], callback: (token: MarkedToken) => void): unknown[];
  }
}
