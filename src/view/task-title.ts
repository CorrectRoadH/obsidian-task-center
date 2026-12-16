import { Marked, type MarkedToken, type Token } from "marked";

const markdown = new Marked({
  extensions: [{
    name: "note",
    level: "inline",
    start: source => source.search(/!?\[\[|==/),
    tokenizer(source) {
      const wiki = /^(!?)\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/.exec(source);
      if (wiki) return {
        type: wiki[1] ? "image" : "note", raw: wiki[0],
        href: wiki[2], text: wiki[3] || wiki[2],
      };
      const mark = /^==(.+?)==/.exec(source);
      if (mark) return { type: "mark", raw: mark[0], tokens: this.lexer.inlineTokens(mark[1]) };
    },
  }],
});

export type TitlePart = string
  | { tag: "strong" | "em" | "del" | "mark" | "code"; children: TitlePart[] }
  | { tag: "a"; target: string; external: boolean; children: TitlePart[] };

function parts(tokens: Token[], inLink = false): TitlePart[] {
  // Marked also permits arbitrary extension fields. Only the two local
  // extensions above add token shapes to this private lexer.
  type Inline = MarkedToken
    | { type: "note"; raw: string; text: string; href: string; tokens?: never }
    | { type: "mark"; raw: string; tokens: Token[] };
  return (tokens as Inline[]).map((token): TitlePart => {
    switch (token.type) {
      case "mark":
      case "strong":
      case "em":
      case "del":
        return { tag: token.type, children: parts(token.tokens ?? [], inLink) };
      case "codespan": return { tag: "code", children: [token.text] };
      case "image": return token.text || token.href.split("/").pop() || token.raw;
      case "note":
      case "link": {
        const target = token.href.trim();
        const external = /^https?:\/\//i.test(target);
        if (inLink || !target || Array.from(target).some(ch => ch < " ")
          || (!external && /^(?:[a-z][a-z\d+.-]*:|[/\\]{2})/i.test(target))) return token.raw;
        const children = token.tokens?.length ? parts(token.tokens, true) : [token.text || target];
        return { tag: "a", target, external, children };
      }
      case "escape": return token.text;
      default: return token.raw;
    }
  });
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/read-title.md#read
export function titleParts(source: string): TitlePart[] {
  if (!/[\\*_`~=[<:]/.test(source)) return [source];
  try {
    return parts(new markdown.Lexer(markdown.defaults).inlineTokens(source));
  } catch {
    return [source];
  }
}

export function titleText(source: string): string {
  const flatten = (part: TitlePart): string =>
    typeof part === "string" ? part : part.children.map(flatten).join("");
  return titleParts(source).map(flatten).join("");
}
