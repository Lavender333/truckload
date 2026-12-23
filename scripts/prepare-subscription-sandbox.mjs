// Run from a fresh repository checkout on the owner's Mac. All subscription
// activation is confined to an ignored copy of the native project.
import {execFileSync} from 'node:child_process';
import {cpSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';
const run=(command,args)=>execFileSync(command,args,{stdio:'inherit'});
if(process.platform!=='darwin') throw Error('Run on a Mac with Xcode 27 or later.');
const workspace=resolve('build/subscription-sandbox');
if(existsSync(workspace)) throw Error('Sandbox project already exists. Move it aside before preparing a fresh copy.');
const url=new URL(process.env.TRUCKLOAD_STAGING_SUPABASE_URL||'');
const key=process.env.TRUCKLOAD_STAGING_SUPABASE_PUBLISHABLE_KEY||'';
if(url.protocol!=='https:'||!/^[-a-z0-9]+\.supabase\.co$/.test(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!/^sb_publishable_[-A-Za-z0-9_]+$/.test(key)) throw Error('Supply a separate staging Supabase URL and a publishable key only.');
const context={window:{}};
vm.runInNewContext(readFileSync('dist/cloud-config.js','utf8'),context);
if(new URL(context.window.TRUCKLOAD_CLOUD.url).origin===url.origin) throw Error('Refusing to use the current production backend.');
run('bash',['scripts/check-xcode.sh']);
run('npm',['run','ios:prepare']);
mkdirSync(workspace,{recursive:true});
cpSync('ios',resolve(workspace,'ios'),{recursive:true});
const app=resolve(workspace,'ios/App/App');
run('/usr/libexec/PlistBuddy',['-c','Set :TruckloadSubscriptionsEnabled true',resolve(app,'Info.plist')]);
run('/usr/libexec/PlistBuddy',['-c','Set :TruckloadSubscriptionSandboxOnly true',resolve(app,'Info.plist')]);
writeFileSync(resolve(app,'public/cloud-config.js'),`window.TRUCKLOAD_CLOUD = ${JSON.stringify({enabled:true,billingMode:"Sandbox",url:url.origin,publishableKey:key})};\n`);
console.log('Sandbox-only native project: '+resolve(workspace,'ios/App/App.xcodeproj'));
console.log('Open on an isolated test device or TestFlight test build only. No production data or live billing.');
