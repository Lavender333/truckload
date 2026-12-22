import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionPlans,monthlyId,annualId} from '../src/subscription-plans.mjs';
const monthly={id:monthlyId,period:'month',price:'$4.99',trial:true,offerConfigured:true};
const annual={id:annualId,period:'year',price:'$49.99',trial:false,offerConfigured:false};
test('eligible monthly trial and annual alternate use StoreKit display prices',()=>{
 const [a,b]=subscriptionPlans([annual,monthly]);
 assert.equal(a.button,'Start 1-month free trial');
 assert.match(a.disclosure,/1 month free, then \$4.99\/month/);
 assert.equal(b.button,'Subscribe annually');assert.match(b.disclosure,/\$49.99\/year/);
});
test('ineligible monthly customer gets standard price and no free trial claim',()=>{
 const [a]=subscriptionPlans([{...monthly,trial:false,price:'€5,49'},annual]);
 assert.equal(a.button,'Subscribe monthly');assert.match(a.disclosure,/€5,49\/month/);assert.doesNotMatch(a.disclosure,/free/);
});
test('missing product, invalid offer configuration, duplicate or incorrect duration blocks checkout',()=>{
 for(const catalogue of [[monthly],[annual],[monthly,monthly,annual],[{...monthly,offerConfigured:false},annual],[monthly,{...annual,offerConfigured:true}],[monthly,{...annual,trial:true}],[{...monthly,period:'year'},annual],[{...monthly,price:''},annual]]) assert.deepEqual(subscriptionPlans(catalogue),[]);
});
