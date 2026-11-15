// Reviewed-in-code discovery metadata is NOT lawyer-reviewed law. This small
// source catalog supplements retrieval coverage; category-specific aliases are data.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ResearchResponseSchema, type ResearchPassage } from "./research.ts";

const Catalog = z.array(ResearchResponseSchema.shape.passages.element.extend({ aliases: z.array(z.string()),topics:z.array(z.string()).optional() }));
const fold = (text: string) => text.toLowerCase().normalize("NFKC").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/[\u064b-\u065f]/g, "");
/** Source aliases come from config, never transaction-specific branches in the engine. */
export async function catalogResearch(query: string): Promise<ResearchPassage[]> {
  const raw = await readFile(path.join(process.cwd(), "config/research-sources.json"), "utf8");
  const records = Catalog.parse(JSON.parse(raw));
  const text = fold(query);
  return records.filter((p) => p.aliases.some((a) => text.includes(fold(a)))&&(!p.topics||p.topics.some(t=>text.includes(fold(t)))))
    .map(({ aliases, topics, ...p }) => { void aliases;void topics; return p; });
}
