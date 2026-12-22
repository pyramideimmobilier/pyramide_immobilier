import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
const root = process.cwd();
const req = createRequire(path.join(root,'package.json'));
const ts = req('typescript');
const PizZip = req('pizzip');
let role='ADMIN', query, patch, record, writes=0;
const clientId='000000000000000000000121';
const userId='000000000000000000000122';
const chain=(value)=>({select(){return this;},lean:async()=>value});
const mocks={
 '@/lib/mongoose':{__esModule:true,default:async()=>({})},
 '@/lib/getUserBySessionEmail':{getUserBySessionEmail:async()=>({success:true,data:{_id:userId,role,firstname:'Test',lastname:'Documents',email:'documents@example.test'}})},
 '@/lib/handlers/error':{__esModule:true,default:(error)=>({success:false,error:{message:error.message},status:500})},
 'next/cache':{revalidatePath:()=>{}},
 '@/models':{
  Client:{findOne(q){query=q;return chain(q._id===clientId?{_id:clientId,firstName:'Ancien',lastName:'Nom',referenceCode:'BUY-TEST'}:null);},updateOne:async(q,update)=>{patch=update.$set;writes++;return{matchedCount:1};}},
  Listing:{find:()=>chain([])},Visit:{},DocumentCounter:{findOneAndUpdate:()=>chain({sequence:1})},
  GeneratedDocument:{find:()=>chain([]),create:async(data)=>{record=data;return{_id:'000000000000000000000123'};}}
 }
};
const cache=new Map();
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const mod={exports:{}};cache.set(file,mod);
 const output=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const local=(id)=>{
  if(mocks[id])return mocks[id];
  if(id.startsWith('@/'))return load(path.join(root,id.slice(2))+'.ts');
  if(id.startsWith('.'))return load(path.resolve(path.dirname(file),id)+'.ts');
  return req(id);
 };
 new Function('require','module','exports','__dirname',output)(local,mod,mod.exports,path.dirname(file));return mod.exports;
}
const {formatError,DOCUMENT_TEMPLATES}=load(path.join(root,'lib/documents/template-config.ts'));
const {propertyDesignation,clientDetailsPatch,documentClientQuality}=load(path.join(root,'lib/documents/form-values.ts'));
const {generateDocument}=load(path.join(root,'lib/actions/document.action.ts'));
await test('CNI accepts shorter numbers and keeps leading zeros; dates remain validated',()=>{
 for(const n of ['012345678','12345678','123456789012345678'])assert.equal(formatError('cni',n),null);
 assert.ok(formatError('cni','123ABC'));assert.ok(formatError('birthdate','31-02-1990'));
});
await test('designation composes floor, ground floor and decimal area without missing-field text',()=>{
 assert.equal(propertyDesignation('Appartement F3','90','2'),'Appartement F3, d’une superficie de 90 m², situé au 2ème étage');
 assert.match(propertyDesignation('Local','45,5','0'),/45,5 m², situé au rez-de-chaussée/);
 assert.equal(propertyDesignation('Terrain','200',''),'Terrain, d’une superficie de 200 m²');
});
await test('client patch updates supplied identity only, never phone, agent or blank names',()=>{
 const data=clientDetailsPatch({clientFirstName:' Samira ',clientLastName:'',clientIdNumber:'001234567',clientBirthAbroad:'true',assignedAgent:'hacker',phone:'bad'});
 assert.deepEqual(data,{firstName:'Samira','documentIdentity.idNumber':'001234567','documentIdentity.birthAbroad':true});
 assert.equal(documentClientQuality('mandat-vente','BUYER'),'Propriétaire');
 assert.equal(documentClientQuality('mandat-achat'),'Acheteur');
});
function values(template,abroad){
 const data={};
 for(const v of template.variables){
  if(v.type!=='text'||v.autoDate)continue;
  data[v.key]= v.format==='birthdate'?'12-03-1990':v.format==='date'||v.format==='freedate'?'15-12-2026':v.format==='cni'?'001234567':v.format==='amount'?'20 000 000 DA':v.format==='count'?'2':v.defaultValue||(v.optionsOnly?v.options[0]:'Test');
 }
 return {...data,clientFirstName:'Samira',clientLastName:'Documents',clientFullName:'Documents Samira',clientBirthPlace:abroad?'Paris':'Oran',clientCommune:abroad?'Paris':'Bir El Djir',clientWilaya:abroad?'France':'Oran',clientBirthAbroad:abroad?'true':'false',propertyDesignation:propertyDesignation('Appartement F3','90','2'),propertyNature:'Appartement F3',clientQuality:''};
}
await test('real Word models generate abroad labels and save supplied names and identity',async()=>{
 fs.mkdirSync('/private/tmp/pyramide-documents-preview',{recursive:true});
 for(const template of DOCUMENT_TEMPLATES){
  role='ADMIN';const result=await generateDocument({templateId:template.id,data:values(template,true),clientId});
  assert.equal(result.success,true,JSON.stringify(result.error));assert.equal(result.data.clientUpdated,true);
  assert.equal(patch.firstName,'Samira');assert.equal(patch.lastName,'Documents');assert.equal(patch['documentIdentity.idNumber'],'001234567');
  const zip=new PizZip(Buffer.from(result.data.docxBase64,'base64'));
  const xml=zip.file('word/document.xml').asText();const text=xml.replace(/<[^>]*>/g,'');
  assert.ok(!text.includes('{{'));
  if(template.variables.some(v=>v.key==='clientCommune')){assert.match(text,/Pays/);assert.ok(!text.includes('Commune de'));assert.ok(!text.includes('Wilaya de'));assert.equal(patch['documentIdentity.commune'],'Paris');}
  if(template.variables.some(v=>v.key==='clientQuality'))assert.ok(text.includes(documentClientQuality(template.id)));
  fs.writeFileSync(`/private/tmp/pyramide-documents-preview/${template.id}.docx`,Buffer.from(result.data.docxBase64,'base64'));
 }
});
await test('local birth prints one birthplace and Wilaya; no selected client means no CRM write',async()=>{
 const template=DOCUMENT_TEMPLATES.find(t=>t.id==='mandat-vente');const before=writes;
 const result=await generateDocument({templateId:template.id,data:values(template,false)});
 assert.equal(result.success,true);assert.equal(writes,before);assert.equal(result.data.clientUpdated,false);
 const text=new PizZip(Buffer.from(result.data.docxBase64,'base64')).file('word/document.xml').asText().replace(/<[^>]*>/g,'');
 assert.ok(!text.includes('Commune de'));assert.match(text,/Wilaya de/);assert.match(text,/à\s*:\s*Oran/);
});
await test('foreign or invalid clients and read-only roles cannot update a client file',async()=>{
 const template=DOCUMENT_TEMPLATES.find(t=>t.id==='mandat-vente');const before=writes;
 for(const [id,expected] of [['bad',400],['000000000000000000000999',404]]){const result=await generateDocument({templateId:template.id,data:values(template,false),clientId:id});assert.equal(result.status,expected);}
 role='VIEWER';const denied=await generateDocument({templateId:template.id,data:values(template,false),clientId});assert.equal(denied.status,403);assert.equal(writes,before);
 role='AGENT';await generateDocument({templateId:template.id,data:values(template,false),clientId});assert.deepEqual(query.$or,[{assignedAgent:userId},{createdBy:userId}]);
});
await test('the minimum price of a sale mandate is optional: dotted line when empty, amount when filled',async()=>{
 role='ADMIN';const template=DOCUMENT_TEMPLATES.find(t=>t.id==='mandat-vente');const base=values(template,false);
 const minimum=template.variables.find(v=>v.key==='propertyPriceMin');assert.equal(minimum.required,false);
 const text=(result)=>new PizZip(Buffer.from(result.data.docxBase64,'base64')).file('word/document.xml').asText().replace(/<[^>]*>/g,'');
 const empty=await generateDocument({templateId:template.id,data:{...base,propertyPriceMin:''}});
 assert.equal(empty.success,true);assert.match(text(empty),new RegExp(`minimal\\s*\\.{${minimum.blank.length}}`));assert.equal(record.values.PRICE_MIN,undefined);
 const filled=await generateDocument({templateId:template.id,data:{...base,propertyPriceMin:'19 000 000 DA'}});
 assert.match(text(filled),/minimal\s*19 000 000 DA/);
 assert.equal((await generateDocument({templateId:template.id,data:{...base,propertyPrice:''}})).status,400);
});
await test('rental mandates print the rent advance, the deposit and a one-year contract',async()=>{
 role='ADMIN';
 const text=(result)=>new PizZip(Buffer.from(result.data.docxBase64,'base64')).file('word/document.xml').asText().replace(/<[^>]*>/g,'').replace(/[\u00a0\u202f]/g,' ');
 for(const id of ['mandat-mise-en-location','mandat-recherche-location']){
  const template=DOCUMENT_TEMPLATES.find(t=>t.id===id);const base=values(template,false);
  const none=text(await generateDocument({templateId:id,data:{...base,rentAdvance:'6 mois',rentDeposit:'',leaseRenewal:'',leaseDuration:'9 ans'}}));
  assert.match(none,/payable par : 6 mois d’avance/);assert.match(none,/ordre de : aucun/);assert.match(none,/location est de : 1 an renouvelable ou non renouvelable/);
  const paid=text(await generateDocument({templateId:id,data:{...base,rentAdvance:'1 an',leaseRenewal:'',rentDeposit:'50 000 DA'}}));
  assert.match(paid,/payable par : 1 an d’avance/);assert.match(paid,/ordre de : 50 000 DA/);assert.match(paid,/location est de : 1 an renouvelable ou non renouvelable/);
  assert.equal((await generateDocument({templateId:id,data:{...base,rentAdvance:'3 mois'}})).status,400);
  for(const leaseRenewal of ['renouvelable','non renouvelable']){
   const chosen=text(await generateDocument({templateId:id,data:{...base,leaseRenewal}}));
   assert.ok(chosen.includes(`location est de : 1 an ${leaseRenewal}`));assert.ok(!chosen.includes('renouvelable ou non'));
  }
  assert.equal((await generateDocument({templateId:id,data:{...base,leaseRenewal:'autre'}})).status,400);
 }
});
