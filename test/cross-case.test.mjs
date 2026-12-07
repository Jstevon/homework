import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareCases, comparisonCSV, cooccurrences} from '../public/cross-case-data.js';
import {demoCaseData} from '../public/cross-case-demo.js';

const scope={ids:demoCaseData.books.map(book=>book.id),part:'跨页'};
const demoFeature=(data,value)=>data.features.find(feature=>feature.value===value);

test('cross-case comparison uses the reviewed denominator and preserves pending and missing states',()=>{
  const data=compareCases(demoCaseData,scope);
  const shared=demoFeature(data,'图左文右');
  assert.equal(shared.count,2);
  assert.equal(shared.status,'已观察共性');
  assert.equal(demoFeature(data,'图上文下').status,'本次仅一例');
  assert.equal(demoFeature(data,'红灰对比').status,'待比较');
  assert.deepEqual(demoFeature(data,'红灰对比').links.find(link=>link.book==='demo-c').pending,['demo-c-palette']);
  assert.equal(data.report[2].series[0].valid,0);
  assert.equal(compareCases(demoCaseData,{...scope,part:'封底'}).report[0].series[0].status,'未采集');
  assert.equal(compareCases(demoCaseData,{...scope,part:'封面'}).report[0].series[0].status,'未编码');
  assert.ok(comparisonCSV(data).some(row=>row.includes('待复核／冲突')));
});

test('cooccurrence requires a common unit, source plates, stage and current manual version',()=>{
  const data=compareCases(demoCaseData,scope);
  const shared=cooccurrences(data).find(pair=>pair.count===2&&pair.denominator===3);
  assert.equal(shared.unit,'跨页级');
  assert.equal(shared.records.size,4);
  const versioned={...demoCaseData,records:demoCaseData.records.map(row=>row.id==='demo-var-layout'?{...row,version:2}:row)};
  const current=compareCases(versioned,scope);
  assert.equal(current.report[0].series.find(row=>row.variable.id==='demo-var-layout').valid,0);
  assert.ok(cooccurrences(current).every(pair=>!pair.left.includes('版式')&&!pair.right.includes('版式')));
  assert.equal(cooccurrences(compareCases(demoCaseData,{...scope,phase:'预编码'})).length,0);
});
