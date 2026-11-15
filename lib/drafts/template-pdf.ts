// Server-side PDF I/O. Preserve original artwork, add editable canonical AcroForm fields.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { PDFDocument, PDFHexString, PDFName, TextAlignment, degrees, drawText, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { DOCUMENT_TEMPLATES } from './template-catalog.ts';
import type { TemplateDocument } from './template-document.ts';

/** Read only a catalog-listed template: model text can never become a filesystem path. */
export async function templateBytes(id:string):Promise<Uint8Array> {
  const template=DOCUMENT_TEMPLATES.find(t=>t.id===id);
  if(!template) throw new Error('Unknown document template.');
  return readFile(path.join(process.cwd(),'app','Lebanese_Legal_PDF_Templates',template.file));
}
/** Fingerprint the source so old draft JSON cannot silently target a changed layout. */
export function templateHash(bytes:Uint8Array):string { return createHash('sha256').update(bytes).digest('hex'); }

/** Render a draft, leaving unsupported/oversized values blank rather than clipping or replacing glyphs. */
export async function renderTemplatePdf(draft:TemplateDocument):Promise<{bytes:Uint8Array;draft:TemplateDocument}> {
  const template=DOCUMENT_TEMPLATES.find(t=>t.id===draft.templateId);
  if(!template) throw new Error('Unknown document template.');
  const original=await templateBytes(template.id);
  if(templateHash(original)!==draft.templateSha256) throw new Error('Template changed. Please prepare a new draft.');
  const pdf=await PDFDocument.load(original);
  pdf.registerFontkit(fontkit);
  const fontBytes=await readFile(path.join(process.cwd(),'config','fonts','Amiri-Regular.ttf'));
  const font=await pdf.embedFont(fontBytes);
  const shapingFont=fontkit.create(fontBytes);
  const page=pdf.getPage(0), form=pdf.getForm();
  form.acroForm.dict.set(PDFName.of('DR'),pdf.context.obj({Font:{[font.name]:font.ref}}));
  const resolved=structuredClone(draft);
  for(const spec of template.fields) {
    const value=resolved.fields.find(f=>f.key===spec.key);
    if(!value) throw new Error('Draft does not match its template fields.');
    const box=spec.widgets[0];
    let size=Math.min(12,box.height-3);
    if(value.value) {
      try {
        // PDF-lib does not wrap single-line fields. Reject overflow at the minimum readable size.
        const run=shapingFont.layout(value.value);
        const minY=Math.min(0,...run.glyphs.map((g,i)=>g.bbox.minY+run.positions[i].yOffset));
        const maxY=Math.max(0,...run.glyphs.map((g,i)=>g.bbox.maxY+run.positions[i].yOffset));
        while(size>8 && (font.widthOfTextAtSize(value.value,size)>box.width-4||(maxY-minY)*size/shapingFont.unitsPerEm>box.height-2)) size-=0.5;
        if(/[\r\n]/.test(value.value)||font.widthOfTextAtSize(value.value,size)>box.width-4||(maxY-minY)*size/shapingFont.unitsPerEm>box.height-2) throw new Error('overflow');
        const codes=new Set(font.getCharacterSet());
        if([...value.value].some(c=>!codes.has(c.codePointAt(0)!))) throw new Error('glyph');
      } catch { value.value=null;value.reason='Text needs manual layout or unsupported characters. Left blank to avoid clipping.'; }
    }
    const field=form.createTextField(spec.key);
    field.setAlignment(value.value && /[\u0600-\u06ff]/.test(value.value)?TextAlignment.Right:TextAlignment.Left);
    field.setText(value.value??'');
    for(const widget of spec.widgets) {
      if(widget.x+widget.width>page.getWidth()||widget.y+widget.height>page.getHeight()) throw new Error(`Invalid layout: ${spec.key}`);
      field.addToPage(page,{...widget,borderWidth:0,font,textColor:rgb(0.05,0.15,0.2)});
    }
    field.setFontSize(size);
    // Default PDF-lib appearances ignore shaping offsets and clip Arabic descenders.
    // Position each shaped glyph against its actual bounds, with a transparent background.
    field.updateAppearances(font,(_field,widget)=>{
      const text=value.value??'',run=shapingFont.layout(text),scale=size/shapingFont.unitsPerEm;
      const minY=Math.min(0,...run.glyphs.map((g,i)=>g.bbox.minY+run.positions[i].yOffset));
      const maxY=Math.max(0,...run.glyphs.map((g,i)=>g.bbox.maxY+run.positions[i].yOffset));
      const rect=widget.getRectangle(),width=font.widthOfTextAtSize(text,size);
      const startX=field.getAlignment()===TextAlignment.Right?rect.width-width-2:2;
      const baseline=(rect.height-(maxY-minY)*scale)/2-minY*scale;
      const encoded=font.encodeText(text).asString();
      let cursor=0;
      return run.positions.flatMap((p,i)=>{
        const operators=drawText(PDFHexString.of(encoded.slice(i*4,i*4+4)),{x:startX+(cursor+p.xOffset)*scale,y:baseline+p.yOffset*scale,size,font:font.name,color:rgb(0.05,0.15,0.2),rotate:degrees(0),xSkew:degrees(0),ySkew:degrees(0)});
        cursor+=p.xAdvance;return operators;
      });
    });
  }
  page.drawText('FAKE - DRAFT FOR LAWYER REVIEW - NOT SIGNED OR VERIFIED',{x:30,y:9,size:7,color:rgb(0.65,0.12,0.12)});
  pdf.setTitle(`DRAFT - ${template.title}`);pdf.setSubject('FAKE demo - lawyer review required');
  return {bytes:await pdf.save(),draft:resolved};
}
