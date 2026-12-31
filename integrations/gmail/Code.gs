// Deploy only as truckload464@gmail.com. Configure the shared secret in Script Properties.
const ACCOUNT = 'truckload464@gmail.com';
const ID = /^truckload-(welcome-[0-9a-f-]{36}|support-[0-9a-f-]{36}-[0-9]+)$/i;
function json_(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
function b64_(s){return Utilities.base64EncodeWebSafe(s,Utilities.Charset.UTF_8).replace(/=+$/,'');}
function digest_(s,secret){return Utilities.computeHmacSha256Signature(s,secret).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');}
function equal_(a,b){if(typeof a!=='string'||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function email_(v){return typeof v==='string'&&v.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)&&!/[\r\n]/.test(v);}
function header_(m,name){return ((m.payload||m||{}).headers||[]).find(h=>h.name.toLowerCase()===name.toLowerCase())?.value||'';}
function profile_(){return Gmail.Users.getProfile('me').emailAddress.toLowerCase()===ACCOUNT;}
function doPost(e){
 try{
  const raw=e?.postData?.contents||'';if(raw.length>200000)return json_({ok:false});
  const envelope=JSON.parse(raw),secret=PropertiesService.getScriptProperties().getProperty('TRUCKLOAD_GMAIL_SECRET');
  if(!secret||secret.length<32||typeof envelope.payload!=='string'||!Number.isSafeInteger(envelope.ts)||Math.abs(Date.now()-envelope.ts)>120000||!equal_(envelope.signature,digest_(envelope.ts+'.'+envelope.payload,secret)))return json_({ok:false});
  const p=JSON.parse(envelope.payload);if(!profile_())return json_({ok:false});
  if(p.action==='health')return json_({ok:true,account:ACCOUNT});
  if(p.action==='send')return json_(send_(p));
  if(p.action==='status')return json_(status_(p.attempts));
 }catch(e){/* Never expose mailbox contents or credentials in a web-app response. */}
 return json_({ok:false});
}
function send_(p){
 if(!ID.test(p.key)||!email_(p.to)||typeof p.subject!=='string'||!/^Welcome to the Truckload team$|^Truckload support \| Your message has a reply$/.test(p.subject)||typeof p.text!=='string'||typeof p.html!=='string'||p.text.length>30000||p.html.length>100000)return {ok:false};
 const lock=LockService.getScriptLock();if(!lock.tryLock(10000))return {ok:false};
 try{
  const props=PropertiesService.getScriptProperties(),ref='sent:'+p.key,prior=props.getProperty(ref);
  if(prior){const r=JSON.parse(prior);return r.messageId||r.sent?{ok:true,id:r.messageId||null}:{ok:false};}
  // Reserve before sending; an ambiguous provider error must never cause a duplicate automatic send.
  props.setProperty(ref,JSON.stringify({at:Date.now()}));
  const boundary='truckload_'+p.key.replace(/[^\w]/g,'_'),mid='<'+p.key+'@gmail.com>';
  const encodedSubject='=?UTF-8?B?'+Utilities.base64Encode(p.subject,Utilities.Charset.UTF_8)+'?=';
  const encoded=x=>Utilities.base64Encode(x,Utilities.Charset.UTF_8).match(/.{1,76}/g).join('\r\n');
  const mime=['From: Truckload <'+ACCOUNT+'>','To: '+p.to,'Reply-To: '+ACCOUNT,'Subject: '+encodedSubject,'Message-ID: '+mid,'MIME-Version: 1.0','Content-Type: multipart/alternative; boundary="'+boundary+'"','','--'+boundary,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',encoded(p.text),'--'+boundary,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',encoded(p.html),'--'+boundary+'--',''].join('\r\n');
  const sent=Gmail.Users.Messages.send({raw:b64_(mime)},'me');
  if(!sent?.id)return {ok:false};
  // Obtain Gmail's actual RFC Message-ID for accurate DSN correlation, even if Gmail rewrites it.
  let actual='';try{const meta=Gmail.Users.Messages.get('me',sent.id,{format:'metadata',metadataHeaders:['Message-ID']});actual=header_(meta,'Message-ID');}catch{}
  if(!/^<[^<>\s]{1,126}>$/.test(actual)){props.setProperty(ref,JSON.stringify({at:Date.now(),sent:true}));return {ok:true,id:null};}
  props.setProperty(ref,JSON.stringify({at:Date.now(),messageId:actual}));
  // Remove only old idempotency keys; no contents or credentials are stored here.
  Object.entries(props.getProperties()).forEach(([k,v])=>{if(k.startsWith('sent:'))try{if(JSON.parse(v).at<Date.now()-35*86400000)props.deleteProperty(k);}catch{}});
  return {ok:true,id:actual};
 }finally{lock.releaseLock();}
}
function body_(part){try{return Utilities.newBlob(Utilities.base64DecodeWebSafe(part.body?.data||'')).getDataAsString('UTF-8');}catch{return '';}}
function parts_(part){return [part].concat((part.parts||[]).flatMap(parts_));}
function report_(m,attempts){
 const mime=String(m.payload?.mimeType||'').toLowerCase();
 if(mime!=='multipart/report'||header_(m,'Return-Path').trim()!=='<>'||!/mailer-daemon@googlemail\.com/i.test(header_(m,'From')))return [];
 const all=parts_(m.payload),delivery=all.filter(x=>x.mimeType==='message/delivery-status').map(body_).join('\n');
 // Only explicit machine-readable DSNs with both RFC Message-ID and recipient are accepted.
 const attached=all.filter(x=>['message/rfc822','text/rfc822-headers'].includes(x.mimeType)).map(x=>header_(x,'Message-ID')+'\n'+body_(x)).join('\n');
 const ids=[...delivery.matchAll(/^Original-Message-ID:\s*(<[^<>\s]+>)/gim),...attached.matchAll(/^Message-ID:\s*(<[^<>\s]+>)/gim)].map(x=>x[1]);
 const result=[];
 for(const a of attempts){
  if(!ids.includes(a.provider_id)&&!attached.split('\n').includes(a.provider_id))continue;
  for(const block of delivery.split(/\r?\n\r?\n/)){
   const recipient=block.match(/^Final-Recipient:\s*rfc822;\s*([^\s<>]+)/im)?.[1]?.toLowerCase();
   const action=block.match(/^Action:\s*(\w+)/im)?.[1]?.toLowerCase(),status=block.match(/^Status:\s*([245])\./im)?.[1];
   if(recipient!==a.email.toLowerCase())continue;
   const state=action==='failed'&&status==='5'?'bounced':action==='delayed'&&status==='4'?'delayed':action==='delivered'&&status==='2'?'delivered':null;
   if(state)result.push({id:a.id,email:a.email,provider_id:a.provider_id,status:state,event_at:new Date(Number(m.internalDate)).toISOString()});
  }
 }
 return result;
}
function status_(attempts){
 if(!Array.isArray(attempts)||attempts.length>50)return {ok:false};
 const valid=attempts.filter(a=>a&&/^[0-9a-f-]{36}$/i.test(a.id)&&email_(a.email)&&/^<[^<>\s]{1,126}>$/.test(a.provider_id));if(!valid.length)return {ok:true,events:[]};
 const cache=CacheService.getScriptCache(),cacheKey='status:'+b64_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(valid)).map(b=>String.fromCharCode(b&255)).join(''));const prior=cache.get(cacheKey);if(prior)return JSON.parse(prior);
 const listing=Gmail.Users.Messages.list('me',{q:'from:mailer-daemon@googlemail.com newer_than:30d',maxResults:100});
 const events=[];for(const meta of listing.messages||[]){const m=Gmail.Users.Messages.get('me',meta.id,{format:'full'});events.push(...report_(m,valid));}
 const result={ok:true,events,partial:!!listing.nextPageToken};if(JSON.stringify(result).length<90000)cache.put(cacheKey,JSON.stringify(result),90);return result;
}
