import {createClient} from 'npm:@supabase/supabase-js@2.119.0';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type,x-client-info','Access-Control-Allow-Methods':'GET, OPTIONS','Content-Type':'application/json'};
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='GET')return new Response('Method not allowed',{status:405,headers});
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.rpc('registered_driver_count');
  const count=Number(data);
  if(error||data===null||!Number.isSafeInteger(count)||count<0)throw Error('Unavailable');
  return new Response(JSON.stringify({registered:count}),{headers:{...headers,'Cache-Control':'public,max-age=300'}});
 }catch{return new Response(JSON.stringify({error:'Count unavailable'}),{status:503,headers:{...headers,'Cache-Control':'no-store'}});}
});
