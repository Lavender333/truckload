'use strict';
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TruckloadAccountSync=api;})(globalThis,()=>{
 const keys=['sagi-profile','sagi-trips','sagi-fuel','sagi-provider','truckload-business-budgets','truckload-business-expenses'];
 const prefix=id=>'truckload-account:'+id+':';
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 function create({client,userId,storage,notify=()=>{},delay=300}){
  const p=prefix(userId), state=new Map();let timer=null,inflight=null,closed=false,blocked=false;
  const get=k=>storage.getItem(p+k);
  const meta=k=>{try{return JSON.parse(storage.getItem(p+'baseline:'+k))}catch{return null}};
  const setBase=(k,row)=>storage.setItem(p+'baseline:'+k,JSON.stringify(row));
  const getValue=k=>get(k)===null?undefined:JSON.parse(get(k));
  async function hydrate(){
   const {data,error}=await client.from('driver_sync_records').select('record_key,value,revision').eq('user_id',userId);
   if(error)throw Error('Could not securely load your records. Reconnect and retry.');
   const remote=new Map((data||[]).map(r=>[r.record_key,r]));
   for(const k of keys){
    const row=remote.get(k),base=meta(k),local=getValue(k);
    if(local!==undefined&&base&&!same(local,base.value)){
     if(row&&Number(row.revision)!==Number(base.revision)&&!same(row.value,local)){blocked=true;throw Error('Records changed on another device. Local changes are preserved; contact support before replacing either version.');}
     if(row&&same(row.value,local))setBase(k,row);
     else state.set(k,local);
    }else if(local!==undefined&&!base){
     if(row&&!same(row.value,local)){blocked=true;throw Error('Local and cloud records both exist. Local changes are preserved; contact support to reconcile them.');}
     if(!row)state.set(k,local);else setBase(k,row);
    }else if(row){storage.setItem(p+k,JSON.stringify(row.value));setBase(k,row);}
    else {storage.removeItem(p+k);storage.removeItem(p+'baseline:'+k);}
   }
   return remote.size;
  }
  function write(k,v){if(closed||!keys.includes(k))throw Error('Account storage unavailable.');storage.setItem(p+k,JSON.stringify(v));state.set(k,JSON.parse(JSON.stringify(v)));notify('Saving your changes…');schedule();}
  function schedule(){if(closed||blocked)return;clearTimeout(timer);timer=setTimeout(()=>{void flush().catch(()=>{});},delay);}
  async function flush(){
   clearTimeout(timer);
   if(closed||blocked)throw Error('Sync paused. Local changes are preserved.');
   if(inflight)return inflight;
   inflight=(async()=>{
    while(state.size){
     const [k,value]=state.entries().next().value;
     const base=meta(k),revision=base?Number(base.revision)+1:1;
     const row={user_id:userId,record_key:k,value,revision};
     const q=base?client.from('driver_sync_records').update(row).eq('user_id',userId).eq('record_key',k).eq('revision',base.revision):client.from('driver_sync_records').insert(row);
     const {data,error}=await q.select('record_key,value,revision').maybeSingle();
     if(error||!data){notify('Not synced yet. Changes stay on this device. Reconnect or retry.');throw Error('Sync not confirmed; local changes preserved.');}
     setBase(k,data);
     if(same(state.get(k),value))state.delete(k);
    }
    notify('Your trip records are securely saved.');
   })().finally(()=>{inflight=null;});
   return inflight;
  }
  return {hydrate,write,read:(k,f)=>getValue(k)??f,flush,hasLocal:()=>keys.some(k=>get(k)!==null),close:()=>{closed=true;clearTimeout(timer)},get pending(){return state.size},get blocked(){return blocked}};
 }
 return {keys,prefix,create};
});
