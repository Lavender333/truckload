const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const secret='unit-test-only-shared-secret-1234567890',attempt='11111111-1111-4111-8111-111111111111',key='truckload-welcome-'+attempt,mid='<'+key+'@gmail.com>';
function harness(account='truckload464@gmail.com'){
 const props=new Map([['TRUCKLOAD_GMAIL_SECRET',secret]]),sends=[],messages=[],cache=new Map();
 const utilities={Charset:{UTF_8:'utf8'},DigestAlgorithm:{SHA_256:'sha256'},base64EncodeWebSafe:s=>Buffer.from(s).toString('base64url'),base64Encode:s=>Buffer.from(s).toString('base64'),base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>Buffer.from(b).toString()}),computeHmacSha256Signature:(s,k)=>Array.from(crypto.createHmac('sha256',k).update(s).digest()),computeDigest:(algo,s)=>Array.from(crypto.createHash(algo).update(s).digest())};
 const ctx={Utilities:utilities,PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),getProperties:()=>Object.fromEntries(props),deleteProperty:k=>props.delete(k)})},ContentService:{MimeType:{JSON:'json'},createTextOutput:v=>({setMimeType:()=>JSON.parse(v)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},Gmail:{Users:{getProfile:()=>({emailAddress:account}),Messages:{send:m=>{sends.push(Buffer.from(m.raw,'base64url').toString());return {id:'gmail-id'};},get:(_,id)=>id==='gmail-id'?{payload:{headers:[{name:'Message-ID',value:mid}]}}:messages.find(m=>m.id===id),list:()=>({messages:messages.map(m=>({id:m.id}))})}}}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('integrations/gmail/Code.gs','utf8'),ctx);
 const call=(p,wrong=false,old=false)=>{const payload=JSON.stringify(p),ts=Date.now()-(old?180000:0),signature=crypto.createHmac('sha256',wrong?'wrong':secret).update(ts+'.'+payload).digest('hex');return ctx.doPost({postData:{contents:JSON.stringify({payload,ts,signature})}});};
 return {call,sends,messages};
}
test('Gmail bridge binds account, validates HMAC, sends branded MIME and deduplicates an attempt',()=>{
 const h=harness(),p={action:'send',key,to:'staff@example.test',subject:'Welcome to the Truckload team',text:'Welcome',html:'<h1>Truckload</h1>'};
 assert.equal(h.call(p,true).ok,false);assert.equal(h.call(p,false,true).ok,false);assert.equal(harness('wrong@example.test').call(p).ok,false);assert.equal(h.sends.length,0);
 assert.equal(h.call(p).id,mid);assert.equal(h.call(p).id,mid);assert.equal(h.sends.length,1);assert.match(h.sends[0],/From: Truckload <truckload464@gmail.com>/);assert.match(h.sends[0],/multipart\/alternative/);
});
test('Gmail DSNs update only matching recipient and message id; ambiguous messages are not delivery proof',()=>{
 const h=harness();const enc=s=>Buffer.from(s).toString('base64url'),dsn=(recipient,status,action)=>({id:'dsn-'+recipient,internalDate:String(Date.now()),payload:{mimeType:'multipart/report',headers:[{name:'From',value:'Mail Delivery Subsystem <mailer-daemon@googlemail.com>'},{name:'Return-Path',value:'<>'}],parts:[{mimeType:'message/delivery-status',body:{data:enc('Original-Message-ID: '+mid+'\r\n\r\nFinal-Recipient: rfc822; '+recipient+'\r\nAction: '+action+'\r\nStatus: '+status+'\r\n')}}]}});
 h.messages.push(dsn('wrong@example.test','5.1.1','failed'),dsn('staff@example.test','5.1.1','failed'));
 const r=h.call({action:'status',attempts:[{id:attempt,email:'staff@example.test',provider_id:mid}]});assert.equal(r.events.length,1);assert.equal(r.events[0].status,'bounced');assert.equal(r.events[0].id,attempt);
});
