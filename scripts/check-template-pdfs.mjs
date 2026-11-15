// Render all supplied layouts with FAKE sample values; unit tests check the field tree separately.
import { mkdir, writeFile } from 'node:fs/promises';
import { createCanvas, DOMMatrix, ImageData, Path2D } from '@napi-rs/canvas';
import { DOCUMENT_TEMPLATES } from '../lib/drafts/template-catalog.ts';
import { resolveTemplate } from '../lib/drafts/template-document.ts';
import { templateBytes, templateHash, renderTemplatePdf } from '../lib/drafts/template-pdf.ts';
Object.assign(globalThis,{DOMMatrix,ImageData,Path2D});
const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
await mkdir('output/pdf/template-qa',{recursive:true});
for (const template of DOCUMENT_TEMPLATES) {
  const text='FAKE Demo تجريبي';
  const input={template_id:template.id,scope_confirmed:true,fields:template.fields.map((f,i)=>({field:f.key,value:i%2?'تجريبي':'FAKE',quote:text,source:'user'}))};
  const document=resolveTemplate(input,{userTexts:[text],documents:[]},{caseId:'00000000-0000-4000-8000-000000000001',runId:'00000000-0000-4000-8000-000000000002'},templateHash(await templateBytes(template.id)));
  const output=await renderTemplatePdf(document);
  await writeFile(`output/pdf/template-qa/${template.id}.pdf`,output.bytes);
  await writeFile(`output/pdf/template-qa/${template.id}.json`,JSON.stringify(output.draft,null,2));
  const task=getDocument({data:output.bytes,isEvalSupported:false});
  const pdf=await task.promise,page=await pdf.getPage(1),viewport=page.getViewport({scale:1.5});
  const canvas=createCanvas(viewport.width,viewport.height);
  await page.render({canvasContext:canvas.getContext('2d'),viewport,canvas,annotationMode:1}).promise;
  await writeFile(`output/pdf/template-qa/${template.id}.png`,canvas.toBuffer('image/png'));
  await task.destroy();
  console.log(`${template.id}: ${output.draft.fields.filter(f=>f.value!==null).length}/${template.fields.length} filled`);
}
