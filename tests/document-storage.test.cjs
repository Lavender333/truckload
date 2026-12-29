const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const core=require('../dist/document-storage.js');
function doc(extra={}){return {id:'original',name:'rate.pdf',type:'application/pdf',fingerprint:'a'.repeat(64),text:'Load text',fields:{pay:1000},readStatus:'read',...extra};}
test('same bytes use same UUID even after rename and across devices; changes differ',async()=>{
 const first=await core.fingerprint(new Uint8Array([1,2,3])),second=await core.fingerprint(new Uint8Array([1,2,3])),changed=await core.fingerprint(new Uint8Array([1,2,4]));
 assert.equal(core.idFor(first),core.idFor(second));assert.notEqual(core.idFor(first),core.idFor(changed));assert.match(core.idFor(first),/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
});
test('large compressible local PDF round trips byte-for-byte and original metadata is unchanged',async()=>{
 const bytes=new TextEncoder().encode('%PDF-1.7\n'+ 'synthetic pdf contents\n'.repeat(70000)),blob=new Blob([bytes],{type:'application/pdf'});
 const d=doc({blob,size:blob.size,fingerprint:await core.fingerprint(bytes)}),stored=await core.cache(d);
 assert.ok(stored.compressedBlob);assert.ok(stored.compressedBlob.size<blob.size*.1);assert.equal(stored.blob,undefined);assert.equal(stored.size,blob.size);assert.equal(stored.name,d.name);
 assert.deepEqual(new Uint8Array(await (await core.original(stored)).arrayBuffer()),bytes);
 assert.equal(core.metadata(stored).compressedBlob,undefined);assert.deepEqual(core.metadata(stored),core.metadata(d));
 await assert.rejects(core.original({...stored,fingerprint:'0'.repeat(64)}),/verification failed/);
});
test('small PDFs and photos remain original bytes; absent cloud-only originals stay lazy',async()=>{
 const blob=new Blob(['%PDF-1.7'],{type:'application/pdf'}),d=doc({blob});
 assert.equal(await core.cache(d),d);assert.equal(await core.original(d),blob);
 assert.equal(await core.original(doc()),null);
 assert.equal(core.reusable(doc()),true);assert.equal(core.reusable(doc({readStatus:'error'})),false);assert.equal(core.reusable(doc({text:''})),false);
 const photo=doc({type:'image/png',blob:new Blob([new Uint8Array(2*1024*1024)],{type:'image/png'})});assert.equal(await core.cache(photo),photo);
});
test('metadata restore preserves verified local cache only for same fingerprint, never downloads original',()=>{
 const blob=new Blob(['original']),old=doc({blob}),row={id:old.id,metadata:core.metadata(old)};
 assert.equal(core.mergeRemote(row,null).blob,undefined);
 assert.equal(core.mergeRemote(row,old).blob,blob);
 assert.equal(core.mergeRemote({...row,metadata:{...row.metadata,fingerprint:'b'.repeat(64)}},old).blob,undefined);
 assert.equal(core.metadata(core.mergeRemote(row,old)).cloudCached,undefined);
});
function workspaceHarness(){
 const source=fs.readFileSync('dist/account-workspace.js','utf8'),rows=new Map(),objects=new Map(),calls=[];
 const client={from(table){assert.equal(table,'driver_documents');let filters={},mode='select',value;
  const q={select(){return q},eq(k,v){filters[k]=v;return q},contains(k,v){filters[k]=v;return q},order(){return q},limit(){return q},maybeSingle(){mode='single';return q},
   upsert(v){mode='upsert';value=v;return q},
   then(resolve){if(mode==='upsert'){rows.set(value.user_id+':'+value.id,value);calls.push('metadata');resolve({data:null});return;}
   const found=[...rows.values()].filter(r=>Object.entries(filters).every(([k,v])=>typeof v==='object'?Object.entries(v).every(([a,b])=>r[k]?.[a]===b):r[k]===v));
   resolve({data:mode==='single'?found[0]||null:found});}};return q;
 },storage:{from(bucket){assert.equal(bucket,'truckload-driver-documents');return {upload:async(path,blob)=>{calls.push('upload');objects.set(path,blob);return {};}}}}};
 const context={window:{TruckloadDocumentStorage:core},document:{getElementById(){return {}},body:{classList:{add(){}}},querySelectorAll:()=>[]},Date};
 vm.runInNewContext(source.replace('window.TruckloadWorkspace={','window.setTestAccount=(c,id)=>{client=c;userId=id;};window.TruckloadWorkspace={'),context);
 return {api:context.window.TruckloadWorkspace,setAccount:id=>context.window.setTestAccount(client,id),calls,objects,rows};
}
test('same account across devices looks up existing file, updates scan metadata without reuploading, and prevents pending overwrite',async()=>{
 const h=workspaceHarness();h.setAccount('driver-a');
 const d=doc({blob:new Blob(['%PDF-1.7']),readStatus:'pending',text:'',fields:{}});await h.api.uploadDocument(d);
 h.setAccount('driver-a');assert.equal((await h.api.findDocument(d.fingerprint)).id,d.id);
 await h.api.uploadDocument({...d,blob:undefined,readStatus:'read',text:'all loads',fields:{pay:1000}});
 await h.api.uploadDocument(d);assert.deepEqual(h.calls,['upload','metadata','metadata']);assert.equal(h.objects.size,1);assert.equal(h.rows.get('driver-a:'+d.id).metadata.readStatus,'read');
 h.setAccount('driver-b');assert.equal(await h.api.findDocument(d.fingerprint),null);await h.api.uploadDocument(d);assert.equal(h.objects.size,2);
});
