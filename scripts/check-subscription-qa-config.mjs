import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
const staging = 'https://jhmggblarsgdtpyclzln.supabase.co';
const key = 'sb_publishable_SiZtFcjLreN0ylZfNTR0VA_UvqqoEJa';
export function checkQAConfig(source, enabled, sandboxOnly) {
  if(enabled !== 'true' || sandboxOnly !== 'true') throw Error('Expected both compiled sandbox flags to be true.');
  const context = {window:{}};
  vm.runInNewContext(source,context,{timeout:500,codeGeneration:{strings:false,wasm:false}});
  const c=context.window.TRUCKLOAD_CLOUD;
  if(!c || c.enabled!==true || c.url!==staging || c.publishableKey!==key || Object.keys(c).sort().join(',') !== 'enabled,publishableKey,url') throw Error('Expected exact public staging configuration only.');
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  checkQAConfig(readFileSync(process.argv[2],'utf8'),process.argv[3],process.argv[4]);
  console.log('Compiled QA flags and isolated staging configuration validated.');
}
