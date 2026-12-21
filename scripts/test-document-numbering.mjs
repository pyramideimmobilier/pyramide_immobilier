import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
const root=process.cwd(), req=createRequire(path.join(root,'package.json'));
const ts=req('typescript'), mongoose=req('mongoose');
const uri=process.env.DOCUMENT_TEST_MONGODB_URI;
if(!uri)throw new Error('DOCUMENT_TEST_MONGODB_URI doit sélectionner explicitement MongoDB local.');
const dbName='document_numbering_test_'+randomUUID().replaceAll('-','');
const connection=await mongoose.createConnection(uri,{dbName}).asPromise();
const Counter=connection.model('Counter',new mongoose.Schema({_id:String,sequence:Number}));
const Document=connection.model('Document',new mongoose.Schema({templateId:String,number:String,values:Object}));
const mod={exports:{}};
const source=ts.transpileModule(fs.readFileSync(path.join(root,'lib/documents/numbering.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
new Function('require','module','exports',source)((id)=>id==='@/models'?{DocumentCounter:Counter,GeneratedDocument:Document}:req(id),mod,mod.exports);
const {nextDocumentNumber,documentCounterKey,documentSequence}=mod.exports;
try{
 await test('same number can belong to purchase and sale without renumbering existing documents',async()=>{
  await Document.insertMany([{templateId:'mandat-achat',number:'0016/2026'},{templateId:'mandat-vente',number:'0016/2026'}]);
  const before=await Document.find().lean();
  const numbers=await Promise.all([nextDocumentNumber('mandat-achat',2026),nextDocumentNumber('mandat-vente',2026)]);
  assert.deepEqual(numbers,['0017/2026','0017/2026']);
  assert.deepEqual((await Document.find().lean()).map(d=>d.number),before.map(d=>d.number));
 });
 await test('concurrent generation stays unique inside each model; years and other models start independently',async()=>{
  const sale=await Promise.all(Array.from({length:8},()=>nextDocumentNumber('mandat-vente',2026)));
  assert.equal(new Set(sale).size,8);assert.deepEqual(sale.map(x=>documentSequence(x,2026)).sort((a,b)=>a-b),[18,19,20,21,22,23,24,25]);
  assert.equal(await nextDocumentNumber('mandat-achat',2026),'0018/2026');
  assert.equal(await nextDocumentNumber('mandat-vente',2027),'0001/2027');
  assert.equal(await nextDocumentNumber('mandat-mise-en-location',2026),'0001/2026');
 });
 await test('preview does not reserve a number and counters never move backwards',async()=>{
  assert.equal(await nextDocumentNumber('mandat-vente',2026,false),'0026/2026');
  assert.equal(await nextDocumentNumber('mandat-vente',2026,false),'0026/2026');
  assert.equal((await Counter.findById(documentCounterKey('mandat-vente',2026))).sequence,25);
 });
}finally{
 await connection.dropDatabase();await connection.close();
}
