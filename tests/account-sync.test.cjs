const test=require('node:test'),assert=require('node:assert/strict');
const {create,prefix}=require('../dist/account-sync.js');
const memory=()=>{const m=new Map;return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
function database(){
 const rows=new Map;let offline=false;
 function client(id){
  return {from(table){assert.equal(table,'driver_sync_records');let mode='select',payload,filters={},single=false;
   const query={
    select(){return this},eq(k,v){filters[k]=v;return this},
    insert(p){mode='insert';payload=structuredClone(p);return this},
    update(p){mode='update';payload=structuredClone(p);return this},
    maybeSingle(){single=true;return this},
    then(resolve,reject){let result;try{
      if(offline)result={error:{message:'offline'}};
      else if(mode==='select')result={data:[...rows.values()].filter(r=>r.user_id===id&&Object.entries(filters).every(([k,v])=>r[k]===v)).map(structuredCloneRow)};
      else if(payload.user_id!==id)result={error:{message:'RLS'}};
      else{const key=id+':'+payload.record_key,old=rows.get(key);
       if(mode==='insert'&&old)result={error:{message:'exists'}};
       else if(mode==='update'&&(!old||Object.entries(filters).some(([k,v])=>old[k]!==v)))result={data:null};
       else{rows.set(key,payload);result={data:structuredCloneRow(payload)};}
      }
      resolve(result);
    }catch(e){reject(e)}}
   };return query;
  }};
 }
 function structuredCloneRow(r){return structuredClone(r)}
 return {client,rows,setOffline:v=>offline=v};
}
const opts=(db,id,storage)=>({client:db.client(id),userId:id,storage,delay:30});
test('auto sync restores all record types and isolates two accounts on one browser',async()=>{
 const db=database(),storage=memory(),a=create(opts(db,'driver-a',storage));
 await a.hydrate();a.write('sagi-trips',[{id:'one',pay:7350}]);a.write('sagi-fuel',[{amount:1111}]);a.write('sagi-profile',{mpg:6.5});a.write('truckload-business-expenses',[{amount:200}]);a.write('truckload-business-budgets',[]);a.write('sagi-provider','EFS');await a.flush();a.close();
 const b=create(opts(db,'driver-b',storage));assert.equal(await b.hydrate(),0);assert.deepEqual(b.read('sagi-trips',[]),[]);b.write('sagi-trips',[{id:'two',pay:200}]);await b.flush();b.close();
 const restored=create(opts(db,'driver-a',memory()));assert.equal(await restored.hydrate(),6);assert.equal(restored.read('sagi-trips',[])[0].pay,7350);assert.equal(restored.read('sagi-fuel',[])[0].amount,1111);restored.close();
});
test('offline changes survive reload and retry without duplicate rows',async()=>{
 const db=database(),storage=memory(),a=create(opts(db,'a',storage));await a.hydrate();a.write('sagi-trips',[{id:'x'}]);db.setOffline(true);
 await assert.rejects(a.flush(),/not confirmed/);a.close();db.setOffline(false);
 const b=create(opts(db,'a',storage));await b.hydrate();await b.flush();assert.equal(db.rows.size,1);assert.equal(b.pending,0);b.close();
});
test('concurrent device updates never silently overwrite newer server records',async()=>{
 const db=database(),sa=memory(),sb=memory(),a=create(opts(db,'a',sa));await a.hydrate();a.write('sagi-trips',[{id:'x'}]);await a.flush();
 const b=create(opts(db,'a',sb));await b.hydrate();
 a.write('sagi-trips',[{id:'x'},{id:'first'}]);await a.flush();b.write('sagi-trips',[{id:'x'},{id:'second'}]);
 await assert.rejects(b.flush(),/not confirmed/);assert.equal(db.rows.get('a:sagi-trips').value[1].id,'first');assert.equal(JSON.parse(sb.getItem(prefix('a')+'sagi-trips'))[1].id,'second');
 a.close();b.close();const reopened=create(opts(db,'a',sb));await assert.rejects(reopened.hydrate(),/changed on another device/);reopened.close();
});
test('login gate loads no calculator or trip scripts until workspace hydration',()=>{
 const fs=require('node:fs'),html=fs.readFileSync('dist/index.html','utf8'),ws=fs.readFileSync('dist/account-workspace.js','utf8');
 assert.match(html,/<body class="account-required account-checking">/);assert.match(html,/<section id="dashboard" class="page" hidden>/);
 assert.doesNotMatch(html,/<script src="app\.js/);assert.doesNotMatch(html,/<script src="ratecons\.js/);
 assert(ws.indexOf('await sync.hydrate()')<ws.indexOf('for(const script of scripts)await load(script)'));
});
