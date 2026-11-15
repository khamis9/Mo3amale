// Reviewed layout mappings for the supplied flat PDFs. Selection is data-driven.
import { z } from 'zod';
import raw from '../../config/document-templates.json' with { type: 'json' };
const Widget = z.object({ x: z.number().nonnegative(), y: z.number().nonnegative(), width: z.number().positive(), height: z.number().positive() }).strict();
export const DocumentTemplateSchema = z.object({ id: z.string().regex(/^[a-z_]+$/), title: z.string(), file: z.string(), scope: z.string(), fields: z.array(z.object({key:z.string(),label:z.string(),required:z.boolean(),widgets:z.array(Widget).min(1)}).strict()) }).strict();
export const DOCUMENT_TEMPLATES = z.array(DocumentTemplateSchema).parse(raw);
export type DocumentTemplate = z.infer<typeof DocumentTemplateSchema>;
/** Compact template menu, including exclusions: the model must match scope before filling. */
export function documentTemplateMenu(): string {
  return DOCUMENT_TEMPLATES.map(t=>`${t.id}: ${t.title}. ${t.scope} Fields: ${t.fields.map(f=>f.key).join(', ')}`).join('\n');
}
