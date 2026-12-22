const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('dist/index.html','utf8'),app=fs.readFileSync('dist/app.js','utf8'),terms=fs.readFileSync('dist/terms.html','utf8');
test('decision and OCR notices are present near the information being reviewed',()=>{
 assert.match(app,/class="estimate-disclaimer">Estimates only\. Verify all information before accepting a load or making business decisions\./);
 assert.ok(app.indexOf('class="estimate-disclaimer"')<app.indexOf('id="saveTrip"'));
 assert.match(html,/class="hint scan-disclaimer">Check scanned details against your original\./);
 assert.ok(html.indexOf('class="hint scan-disclaimer"')<html.indexOf('id="extractionNote"'));
 assert.equal((html.match(/href="terms\.html">Terms of Use/g)||[]).length,2);
});
test('full terms preserve the Apple license and avoid unrestricted liability exclusions',()=>{
 assert.match(terms,/To the extent permitted by applicable law/);
 assert.match(terms,/cannot lawfully be excluded or limited/);
 assert.match(terms,/https:\/\/www\.apple\.com\/legal\/internet-services\/itunes\/dev\/stdeula\//);
 assert.match(terms,/href="privacy\.html"/);
});
