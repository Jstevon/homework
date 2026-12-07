import {esc} from './ui.js';

const books=[
  {id:'demo-a',code:'DEMO-A',title:'样例甲 · 路线纪事',year:'演示年份 A',publisher:'模拟样本',category:'路线型',caseTags:['典型案例'],study:{profile:{theme:'路线与空间',audience:'通识读者',genre:'纪事'}}},
  {id:'demo-b',code:'DEMO-B',title:'样例乙 · 图像故事',year:'演示年份 B',publisher:'模拟样本',category:'图像叙事型',study:{profile:{theme:'人物与行动',audience:'青少年',genre:'图画读本'}}},
  {id:'demo-c',code:'DEMO-C',title:'样例丙 · 页间叙事',year:'演示年份 C',publisher:'模拟样本',category:'图像叙事型',caseTags:['反例'],study:{profile:{theme:'人物与行动',audience:'青少年',genre:'图画读本'}}}
];
const definitions=[
  ['palette','色彩',['红灰对比','纯灰阶','红灰对比']],
  ['layout','版式',['图左文右','图左文右','图上文下']],
  ['text','图文关系',['图注说明','图注说明','图注说明']]
];
const parts=['封面','目录','跨页'];
const records=books.map(book=>({...book,kind:'book'}));
const reviewed={};
for(const book of books){
  for(const part of parts)records.push({id:book.id+'-'+part,kind:'asset',book:book.id,category:part,page:part==='跨页'?'演示 p. 2–3':'演示 · 无页码',filename:'模拟图版 '+part,annotations:[]});
}
for(const [key,name,values] of definitions){
  records.push({id:'demo-var-'+key,kind:'manual',name,unit:'跨页级',version:1,valueType:'单选',options:[...new Set(values)].join('\n')});
  for(const [i,book] of books.entries()){
    const id=book.id+'-'+key,asset=book.id+'-跨页';
    records.push({id,kind:'coding',book:book.id,manual:'demo-var-'+key,manualVersion:1,value:values[i],phase:'正式编码',
      unitLabel:'演示 p. 2–3',basis:'仅用于操作演示。示意页的色块、文字块和图注构成预设测试条件。',assets:[asset]});
    if(!(book.id==='demo-c'&&key==='palette'))reviewed[id]=values[i];
  }
}

export const demoCaseData={books:records.filter(row=>row.kind==='book'),records,reviewed};
export function demoImage(asset){
  const book=books.find(row=>row.id===asset.book);
  const index=books.indexOf(book),color=index===1?'#596b73':'#a34e44';
  const image=index===2?'<rect x="45" y="83" width="230" height="56" rx="4"/>':'<rect x="45" y="80" width="105" height="105" rx="4"/>';
  const lines=index===2?[154,167,180].map(y=>'<path d="M62 '+y+' h193"/>').join(''):[85,103,121,139,157].map(y=>'<path d="M176 '+y+' h105"/>').join('');
  const graphic='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220"><rect width="320" height="220" fill="#f5f1ea"/><rect x="26" y="24" width="268" height="173" fill="#fffdf9"/><text x="44" y="55" fill="#253746" font-size="15">'+esc(book.code+' · '+asset.category)+'</text><g fill="'+color+'">'+image+'</g><g stroke="#69747d" stroke-width="3">'+lines+'</g><text x="160" y="211" text-anchor="middle" fill="#596b73" font-size="11">SIMULATED EVIDENCE</text></svg>';
  return 'data:image/svg+xml,'+encodeURIComponent(graphic);
}
