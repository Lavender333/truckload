// Apple sends no Supabase JWT. Verify its certificate chain and JWS before writes.
import {createClient} from 'npm:@supabase/supabase-js@2.119.0';
import {Environment,SignedDataVerifier} from 'npm:@apple/app-store-server-library@3.1.0';
import {Buffer} from 'node:buffer';
import {acceptedNotification,bundle} from './notification-policy.mjs';
const required=(key:string)=>{const value=Deno.env.get(key);if(!value)throw Error('Missing configuration');return value;};
const reply=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
const MAX=131072;
async function readBounded(req:Request){
  const reader=req.body?.getReader();
  if(!reader)throw Error('Missing body');
  let size=0;const decoder=new TextDecoder();let text='';
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;if(size>MAX){await reader.cancel();throw Error('Too large');}
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  }finally{reader.releaseLock();}
}
Deno.serve(async(req:Request)=>{
  if(req.method!=='POST')return reply(405);
  if(Deno.env.get('APPLE_SUBSCRIPTIONS_ENABLED')!=='true'||Deno.env.get('APPLE_NOTIFICATIONS_ENABLED')!=='true')return reply(503);
  let signedPayload:string;
  try{
    const body=JSON.parse(await readBounded(req));
    if(typeof body?.signedPayload!=='string'||body.signedPayload.length>MAX||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(body.signedPayload))return reply(400);
    signedPayload=body.signedPayload;
  }catch{return reply(400);}
  try{
    const configured=required('APPLE_STORE_ENVIRONMENT');
    if(!['Sandbox','Production'].includes(configured))throw Error('Invalid environment');
    const environments=configured==='Production'&&Deno.env.get('APPLE_ALLOW_REVIEW_SANDBOX')==='true'
      ? ['Production','Sandbox']: [configured];
    const appId=Number(required('APPLE_APP_ID'));
    if(!Number.isSafeInteger(appId)||appId<=0)throw Error('Invalid app ID');
    const roots=JSON.parse(required('APPLE_ROOT_CA_BASE64_JSON')).map((v:string)=>Buffer.from(v,'base64'));
    if(!roots.length)throw Error('Missing roots');
    let params;
    for(const env of environments){
      try{
        const verifier=new SignedDataVerifier(roots,true,env==='Production'?Environment.PRODUCTION:Environment.SANDBOX,bundle,appId);
        const notification=await verifier.verifyAndDecodeNotification(signedPayload);
        const tx=notification.data?.signedTransactionInfo
          ? await verifier.verifyAndDecodeTransaction(notification.data.signedTransactionInfo):undefined;
        params=acceptedNotification(notification,tx,env,appId);
        break;
      }catch{/* Never trust decoded fields or write on verification failure. */}
    }
    // Retry transient certificate/verification failures; no unverified writes.
    if(!params)return reply(503);
    const admin=createClient(required('SUPABASE_URL'),required('SUPABASE_SERVICE_ROLE_KEY'),
      {auth:{persistSession:false,autoRefreshToken:false}});
    const {error}=await admin.rpc('invalidate_apple_paid_entitlement',params);
    return reply(error?503:200);
  }catch{return reply(503);}
});

