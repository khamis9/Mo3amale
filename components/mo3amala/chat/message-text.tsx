// Small safe Markdown renderer for chat prose. React escapes every text node;
// links support HTTP(S) only and no source HTML is ever executed.
import type { ReactNode } from "react";

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\)|https?:\/\/[^\s<>]+)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i} className="rounded bg-paper-deep px-1 py-0.5 text-[.87em]">{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(part);
    if (link || /^https?:\/\//.test(part)) {
      const href = link?.[2] ?? part.replace(/[.,;،؛]+$/, "");
      return <a key={i} href={href} target="_blank" rel="noopener noreferrer" className="break-words text-barry underline decoration-barry/30 underline-offset-4 hover:decoration-barry">{link?.[1] ?? href}</a>;
    }
    return part;
  });
}

/** Formats paragraphs, headings and lists while keeping Arabic and source links readable. */
export function MessageText({ text }: { text: string }) {
  const lines = text.replace(/\\([)\-*])/g, "$1").split("\n");
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (/^#{1,4} /.test(line)) { blocks.push(<h3 key={i} dir="auto" className="mt-5 mb-2 text-base font-semibold">{inline(line.replace(/^#+ /, ""))}</h3>); continue; }
    if (/^(?:[-*] |\d+[.)] )/.test(line)) {
      const items = [];
      const ordered = /^\d/.test(line);
      const start = i;
      while (i < lines.length && /^(?:[-*] |\d+[.)] )/.test(lines[i].trim())) {
        items.push(<li key={i} dir="auto">{inline(lines[i].trim().replace(/^(?:[-*] |\d+[.)] )/, ""))}</li>); i++;
      }
      i--;
      blocks.push(ordered ? <ol key={start} className="my-3 list-decimal space-y-2 ps-5">{items}</ol> : <ul key={start} className="my-3 list-disc space-y-2 ps-5">{items}</ul>);
      continue;
    }
    blocks.push(<p key={i} dir="auto" className="my-2 whitespace-pre-wrap">{inline(line)}</p>);
  }
  return <div className="min-w-0 break-words text-[15px] leading-[1.85] text-ink">{blocks}</div>;
}
