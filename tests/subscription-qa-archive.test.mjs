import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {checkQAConfig} from '../scripts/check-subscription-qa-config.mjs';
const key='sb_publishable_SiZtFcjLreN0ylZfNTR0VA_UvqqoEJa';
const staging={enabled:true,url:'https://jhmggblarsgdtpyclzln.supabase.co',publishableKey:key};
const source=c=>`window.TRUCKLOAD_CLOUD=${JSON.stringify(c)};`;
test('QA archive accepts only enabled isolated sandbox flags and staging public config',()=>{
  assert.doesNotThrow(()=>checkQAConfig(source(staging),'true','true'));
  for(const [enabled,sandbox] of [['false','true'],['true','false'],['false','false'],['true',undefined]]) assert.throws(()=>checkQAConfig(source(staging),enabled,sandbox));
  for(const c of [{...staging,enabled:false},{...staging,url:'https://wxaghlxbiglxaqnbtjky.supabase.co'},{...staging,publishableKey:'sb_secret_bad'},{...staging,serviceRole:'secret'}]) assert.throws(()=>checkQAConfig(source(c),'true','true'));
});
test('QA archive creates sandbox copy before compiling and validates signature and version',()=>{
 const script=readFileSync(new URL('../scripts/archive-ios-subscription-qa.sh',import.meta.url),'utf8');
 assert.equal(spawnSync('bash',['-n',new URL('../scripts/archive-ios-subscription-qa.sh',import.meta.url).pathname]).status,0);
 assert.ok(script.indexOf('npm run ios:subscription:sandbox')<script.indexOf('xcodebuild -project'));
 for(const token of ['build/subscription-sandbox/ios/App/App.xcodeproj','CFBundleVersion','DTSDKName','MinimumOSVersion','check-subscription-qa-config.mjs','codesign --verify','TeamIdentifier=24YM7QGF6R','Never submit this QA archive']) assert.ok(script.includes(token),token);
 assert.doesNotMatch(script,/altool|notarytool|xcrun transporter|exportArchive/);
});
