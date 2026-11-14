// Research tools: the office's legal library. Only reviewed articles in force are returned,
// so whatever Barry cites from here passes the citation guard.

import { z } from "zod";
import { citableArticle } from "../../law/library.ts";
import { reply } from "./shared.ts";
import { defineTool } from "./types.ts";

export const searchLaw = defineTool({
  name: "search_law",
  title: "Searched the legal library",
  description: "Searches the office's legal library for reviewed articles in force today. Only these articles may be cited as law. If nothing comes back, say you couldn't verify the law: never state it from memory.",
  inputExample: { query: "inheritance heirs shares" },
  input: z.object({ query: z.string().min(2).max(200) }).strict(),
  async run({ query }, ctx) {
    const words = query.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    const found = ctx.config.library.sources.flatMap((source) =>
      source.articles
        .filter((a) => citableArticle(ctx.config.library, a.id, ctx.today).ok)
        .map((a) => ({ a, source, hits: words.filter((w) => `${source.title} ${a.text}`.toLowerCase().includes(w)).length }))
        .filter((x) => x.hits > 0),
    );
    found.sort((x, y) => y.hits - x.hits);
    const articles = found.slice(0, 5).map(({ a, source }) => ({ article_id: a.id, number: a.number, source: source.title, text: a.text }));
    return reply({
      articles,
      note: articles.length ? null : "No reviewed article in the library matches. Do not state what the law says.",
    });
  },
});
