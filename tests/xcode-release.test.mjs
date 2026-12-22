import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
test('CI selects Xcode 27 before any build and checks SDK version',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/ios-project.yml',import.meta.url),'utf8');
 assert.match(workflow,/runs-on: xcode-27\b/);
 assert.ok(workflow.indexOf('bash scripts/check-xcode.sh')<workflow.indexOf('npm run ios:build:simulator'));
});
test('Xcode preflight rejects older or mismatched SDKs',()=>{
 const dir=mkdtempSync(join(tmpdir(),'truckload-xcode-'));
 try{
  writeFileSync(join(dir,'xcodebuild'),'#!/bin/bash\nif [[ "$2" == "-sdk" ]]; then\n if [[ "$3" == "iphoneos" ]]; then echo "$PHONE"; else echo "$SIM"; fi\nelse echo "Xcode $XCODE"; fi\n',{mode:0o700});
  const check=(XCODE,PHONE,SIM)=>spawnSync('bash',['scripts/check-xcode.sh'],{env:{...process.env,PATH:dir+':'+process.env.PATH,XCODE,PHONE,SIM},encoding:'utf8'});
  assert.equal(check('27.2','27.2','27.2').status,0);
  assert.notEqual(check('26.3','27.2','27.2').status,0);
  assert.notEqual(check('27.2','26.2','27.2').status,0);
  assert.notEqual(check('27.2','27.2','26.2').status,0);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('all native configurations and generated SPM manifest target iOS 15',()=>{
 const project=readFileSync(new URL('../ios/App/App.xcodeproj/project.pbxproj',import.meta.url),'utf8');
 const targets=[...project.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([0-9.]+);/g)].map(match=>match[1]);
 assert.equal(targets.length,4);
 assert.deepEqual(targets,Array(4).fill('15.0'));
 const manifest=readFileSync(new URL('../ios/App/CapApp-SPM/Package.swift',import.meta.url),'utf8');
 assert.match(manifest,/platforms: \[\.iOS\(\.v15\)\]/);
});
test('compiled archive version checks reject older SDKs, targets and simulator metadata',()=>{
 const verify=(sdk,target)=>spawnSync('bash',['scripts/check-ios-archive-versions.sh',sdk,target],{encoding:'utf8'});
 assert.equal(verify('iphoneos27.2','15.0').status,0);
 assert.equal(verify('iphoneos28.0','16.0').status,0);
 assert.notEqual(verify('iphoneos26.2','15.0').status,0);
 assert.notEqual(verify('iphoneos27.2','14.0').status,0);
 assert.notEqual(verify('iphonesimulator27.2','15.0').status,0);
 assert.notEqual(verify('iphoneos','15.0').status,0);
 assert.notEqual(verify('iphoneos27.2','garbage').status,0);
});
test('CI and signed archive both verify compiled SDK and target',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/ios-project.yml',import.meta.url),'utf8');
 const validator=readFileSync(new URL('../scripts/validate-ios-archive.sh',import.meta.url),'utf8');
 for (const file of [workflow,validator]) {
  assert.match(file,/check-ios-archive-versions\.sh/);
  assert.match(file,/DTSDKName/);
  assert.match(file,/MinimumOSVersion/);
 }
});
