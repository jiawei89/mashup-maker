import type { ReactNode } from "react";

// The pages' shared copy renderer. Approved prose may carry [label](href)
// links, **bold** spans and ~~struck-through~~ prices; every page prints its
// copy through this helper, which turns each into real markup and keeps
// everything else verbatim.
export function renderCopy(text: string): ReactNode {
  const parts: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|~~([^~]+)~~/g;
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      const href = m[2];
      parts.push(
        <a key={key++} href={href} rel={/^https?:/i.test(href) ? "noopener noreferrer" : undefined}>
          {m[1]}
        </a>,
      );
    } else if (m[4] !== undefined) {
      parts.push(<s key={key++}>{m[4]}</s>);
    } else {
      parts.push(<strong key={key++}>{m[3]}</strong>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
