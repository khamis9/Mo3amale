import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName } from 'pdf-lib';
import { DOCUMENT_TEMPLATES } from '../../../lib/drafts/template-catalog.ts';
import { resolveTemplate } from '../../../lib/drafts/template-document.ts';
import { renderTemplatePdf, templateBytes, templateHash } from '../../../lib/drafts/template-pdf.ts';
const ids={caseId:'00000000-0000-4000-8000-000000000001',runId:'00000000-0000-4000-8000-000000000002'};
const evidence={userTexts:['The company name is FAKE Cedar.'],documents:[]};
const assignment={field:'company_name',value:'FAKE Cedar',source:'user' as const,quote:evidence.userTexts[0]};
test('template fields need source quotes; unknown and duplicate fields fail closed',()=>{
  const input={template_id:'company_registration',scope_confirmed:true as const,fields:[assignment]};
  const draft=resolveTemplate(input,evidence,ids,'a'.repeat(64));
  assert.equal(draft.fields.find(f=>f.key==='company_name')?.value,'FAKE Cedar');
  assert.equal(draft.verified,false);
  assert.ok(draft.fields.some(f=>f.value===null));
  assert.equal(resolveTemplate({...input,fields:[{...assignment,value:'Invented'}]},evidence,ids,'a'.repeat(64)).fields.find(f=>f.key==='company_name')?.value,null);
  assert.throws(()=>resolveTemplate({...input,fields:[{...assignment,field:'signature'}]},evidence,ids,'a'.repeat(64)));
  assert.throws(()=>resolveTemplate({...input,fields:[assignment,assignment]},evidence,ids,'a'.repeat(64)));
  assert.throws(()=>resolveTemplate({...input,template_id:'../../secret'},evidence,ids,'a'.repeat(64)));
});
test('document-sourced values require the matching document, not assistant memory',()=>{
  const input={template_id:'company_registration',scope_confirmed:true as const,fields:[{...assignment,source:'document' as const,document_id:'doc1'}]};
  const resolve=(documents:{id:string;text:string}[])=>resolveTemplate(input,{userTexts:[],documents},ids,'a'.repeat(64)).fields.find(f=>f.key==='company_name')?.value;
  assert.equal(resolve([{id:'doc2',text:assignment.quote}]),null);
  assert.equal(resolve([{id:'doc1',text:assignment.quote}]),'FAKE Cedar');
});
for(const template of DOCUMENT_TEMPLATES) test(`${template.id}: canonical values, page widgets, appearances and duplicate copies agree`,async()=>{
  const text='FAKE تجريبي';
  const input={template_id:template.id,scope_confirmed:true as const,fields:template.fields.map((f,i)=>({field:f.key,value:i%2?'تجريبي':'FAKE',quote:text,source:'user' as const}))};
  const source=await templateBytes(template.id),hash=templateHash(source);
  const output=await renderTemplatePdf(resolveTemplate(input,{userTexts:[text],documents:[]},ids,hash));
  const pdf=await PDFDocument.load(output.bytes),form=pdf.getForm();
  assert.equal(form.getFields().length,template.fields.length);
  let widgets=0;
  for(const spec of template.fields) {
    const f=form.getTextField(spec.key), expected=output.draft.fields.find(x=>x.key===spec.key)?.value??'';
    assert.equal(f.getText()??'',expected);
    assert.equal(f.acroField.getWidgets().length,spec.widgets.length);
    for(const w of f.acroField.getWidgets()) {
      widgets++;
      assert.equal(w.dict.get(PDFName.of('Parent'))?.toString(),f.ref.toString());
      assert.ok(w.getAppearances()?.normal,'widget has a normal appearance');
    }
  }
  assert.equal(pdf.getPage(0).node.Annots()?.size(),widgets);
  assert.equal(templateHash(await templateBytes(template.id)),hash,'source remains unchanged');
  const changed=structuredClone(output.draft);changed.templateSha256='b'.repeat(64);
  await assert.rejects(()=>renderTemplatePdf(changed),/Template changed/);
});
test('oversized field is blank in JSON and PDF; no clipped or invented value',async()=>{
  const value='FAKE '.repeat(100),text=`Name: ${value}`;
  const draft=resolveTemplate({template_id:'company_registration',scope_confirmed:true,fields:[{...assignment,value,quote:text}]},{userTexts:[text],documents:[]},ids,templateHash(await templateBytes('company_registration')));
  const output=await renderTemplatePdf(draft);
  assert.equal(output.draft.fields.find(f=>f.key==='company_name')?.value,null);
  assert.match(output.draft.fields.find(f=>f.key==='company_name')?.reason??'',/layout/);
  assert.equal((await PDFDocument.load(output.bytes)).getForm().getTextField('company_name').getText()??'','');
});
