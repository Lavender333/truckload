import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
test('CI selects Xcode 26 before any build and checks SDK version',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/ios-project.yml',import.meta.url),'utf8');
 assert.match(workflow,/Xcode_26\.3\.app/);
 assert.ok(workflow.indexOf('bash scripts/check-xcode.sh')<workflow.indexOf('npm run ios:build:simulator'));
});
test('Xcode preflight rejects older or mismatched SDKs',()=>{
 const dir=mkdtempSync(join(tmpdir(),'truckload-xcode-'));
 try{
  writeFileSync(join(dir,'xcodebuild'),'#!/bin/bash\nif [[ "$2" == "-sdk" ]]; then\n if [[ "$3" == "iphoneos" ]]; then echo "$PHONE"; else echo "$SIM"; fi\nelse echo "Xcode $XCODE"; fi\n',{mode:0o700});
  const check=(XCODE,PHONE,SIM)=>spawnSync('bash',['scripts/check-xcode.sh'],{env:{...process.env,PATH:dir+':'+process.env.PATH,XCODE,PHONE,SIM},encoding:'utf8'});
  assert.equal(check('26.3','26.2','26.2').status,0);
  assert.notEqual(check('16.4','26.2','26.2').status,0);
  assert.notEqual(check('26.3','18.5','26.2').status,0);
  assert.notEqual(check('26.3','26.2','18.5').status,0);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
