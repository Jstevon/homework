import {button, checks, esc, field, stamp, table} from './ui.js';

export const collectionParts=[
  ['封面',['封面']],['书脊',['书脊']],['封底',['封底']],['扉页',['扉页']],['目录',['目录']],
  ['版权页',['版权页']],['正文版式',['章首页','跨页','内页']],['插图',['插图']],
  ['装帧细节',['环衬','材料','装订']]
];
export const collectionStates=['已采集','仅局部或网络图','待采集','不适用'];
export const physicalFields=[
  ['size','成品尺寸（宽 × 高 × 厚，mm）'],['format','标称开本与宽高比'],
  ['binding','装帧形式（平装、精装、线装等）'],['sewing','装订方式（锁线、胶订等）'],
  ['cover','封面材料'],['paper','内文纸张'],['printing','印刷方式'],
  ['foil','烫金'],['deboss','压凹'],['uv','UV'],['diecut','模切'],['structure','书籍结构与特殊设计']
];
export const physicalStates=['待核验','实物确认','文献确认','确认无此项','不适用'];
export const profileFields=[['theme','主要主题'],['secondary','辅助主题（逗号分隔）'],['genre','出版体裁'],['audience','目标受众'],['basis','受众与出版定位依据'],['medium','主要图像媒介'],['version','版本标签'],['editorial','编辑定位'],['task','叙事任务']];
export const sequenceRoles=['章节起始','常规正文','代表性图文页','连续跨页','章节转换','其他'];
export const studyAreas=['profile','checklist','sequence','physical'];
export const sequenceCategories=collectionParts.find(([label])=>label==='正文版式')[1];
export const comparisonProfiles=[['theme','主要主题'],['audience','目标受众'],['genre','出版体裁'],['group','版本／专题预设组']];
export function comparisonProfileValue(book,key){
  if(key==='group')return book.group||'';
  return book.study?.profile?.[key]||(key==='audience'?book.readers:'')||'';
}
export function alignmentAssets(book,label,t){
  return (t.get(book)?.study?.sequence||[]).filter(row=>row.alignment===label)
    .map(row=>t.get(row.asset)).filter(Boolean);
}

export function studyComparison(books,t){
  if(books.length<2)return '';
  const rows=profileFields.filter(([key])=>key!=='basis').map(([key,label])=>[
    esc(label),...books.map(book=>esc(comparisonProfileValue(book,key)||'待录'))
  ]);
  for(const [key,label] of physicalFields){
    const values=books.map(book=>book.study?.physical?.find(row=>row.key===key));
    if(values.every(value=>!value))continue;
    rows.push([esc(label),...values.map(row=>row?
      [esc(row.value),stamp(row.status),t.refs(row.evidence)].filter(Boolean).join(' '):'待录')]);
  }
  return '<details class="section card"><summary>出版定位与实物对照</summary>'+
    table(['比较项目',...books.map(book=>t.bookName(book.id))],rows)+'</details>';
}

export function collectionStatus(part, assets, study){
  const [label,categories]=part;
  const existing=study?.checklist?.find(row=>row.part===label);
  const related=assets.filter(asset=>categories.includes(asset.category));
  const status=existing?.status||(related.some(asset=>asset.origins?.length)?'仅局部或网络图':'待采集');
  return {status,related,note:existing?.note};
}
export function studyEditor(area,book,t){
  const data=book.study||{}, assets=t.assets(book.id);
  const pick=assets.map(a=>[a.id,t.assetName(a)]);
  if(area==='profile')return profileFields.map(([key,label])=>field(key,label,data.profile?.[key]||(key==='audience'?book.readers:''),{full:true})).join('');
  if(area==='checklist')return collectionParts.map((part,i)=>{
    const {related,note}=collectionStatus(part,assets,data);
    return '<fieldset class="study-fields full"><legend>'+esc(part[0])+'</legend>'+
      field('status_'+i,'采集状态',data.checklist?.find(row=>row.part===part[0])?.status,{list:[['','按归档来源提示'],...collectionStates]})+
      field('note_'+i,'待补或核验备注',note,{placeholder:'如 封底只有条码局部'})+t.refs(related.map(a=>a.id))+'</fieldset>';
  }).join('');
  if(area==='sequence'){
    const known=new Set(data.sequence?.map(row=>row.asset));
    const pages=assets.filter(a=>sequenceCategories.includes(a.category)||known.has(a.id));
    return '<p class="small muted full">按原书阅读顺序选 5–8 张。跨版本对照时，同一情节填写相同的对齐标签。</p>'+
      Array.from({length:8},(_,i)=>{
        const row=data.sequence?.[i]||{};
        return '<fieldset class="study-fields full"><legend>第 '+(i+1)+' 张</legend>'+
          field('asset_'+i,'选取原图',row.asset,{list:[['','空'],...pages.map(a=>[a.id,t.assetName(a)])]})+
          field('role_'+i,'页面用途',row.role,{list:[['','未指定'],...sequenceRoles]})+
          field('chapter_'+i,'章节或情节定位',row.chapter)+
          field('alignment_'+i,'对齐标签',row.alignment,{placeholder:'如 第一章开场'})+
          field('reason_'+i,'选取理由',row.reason)+'</fieldset>';
      }).join('');
  }
  return physicalFields.map(([key,label])=>{
    const row=data.physical?.find(item=>item.key===key)||{};
    return '<fieldset class="study-fields full"><legend>'+esc(label)+'</legend>'+
      field('value_'+key,'观察与实测',row.value)+field('status_'+key,'核验状态',row.status||physicalStates[0],{list:physicalStates})+
      field('source_'+key,'核验出处或方式',row.source,{placeholder:'如 实物侧光检查、版权页或出版社工艺说明'})+
      (pick.length?'<details><summary>关联原图'+(row.evidence?.length?' · '+row.evidence.length+' 张':'')+'</summary>'+checks('evidence_'+key,pick,row.evidence)+'</details>':'')+'</fieldset>';
  }).join('');
}
export function bookStudy(book,t){
  const study=book.study||{}, assets=t.assets(book.id);
  const edit=(area,title)=>button(title,'edit-study','square-pen','',area+':'+book.id);
  const panel=(title,action,body)=>'<section class="card section study-panel"><div class="card-head"><h2>'+title+'</h2>'+action+'</div>'+body+'</section>';
  const sequence=(study.sequence||[]).flatMap(row=>{
    const a=t.get(row.asset);
    return a?['<article class="study-page"><button data-act="view" data-value="'+esc(a.id)+'"><img loading="lazy" src="'+t.file(a.id,'?thumb')+'" alt="'+esc(t.assetName(a))+'"></button><strong>'+esc([a.page&&'p. '+a.page,row.role].filter(Boolean).join(' · ')||a.category)+'</strong><p>'+esc([row.chapter,row.alignment,row.reason].filter(Boolean).join(' · '))+'</p></article>']:[];
  });
  return panel('出版定位',edit('profile','编辑定位'),'<dl class="study-profile">'+profileFields.map(([key,label])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(study.profile?.[key]||(key==='audience'?book.readers:'')||'待录')+'</dd></div>').join('')+'</dl>')+
    panel('整体设计采集清单',edit('checklist','登记采集'),table(['部位','采集状态','原图与备注'],collectionParts.map(part=>{
      const {status,related,note}=collectionStatus(part,assets,study);
      return [esc(part[0]),stamp(status,status==='已采集'?'green':status==='仅局部或网络图'?'accent':''),t.refs(related.map(a=>a.id))+(note?'<p>'+esc(note)+'</p>':'')];
    })))+
    panel('正文与跨页序列',edit('sequence','选取并排序'),'<p class="small muted">'+sequence.length+' 张已选 · 取样目标 5–8 张</p>'+(sequence.length?'<div class="study-sequence">'+sequence.join('')+'</div>':'<p class="muted">选入已归档的章首页、跨页和内页，按原书顺序排列。</p>'))+
    panel('书籍形态与装帧工艺',edit('physical','登记实物'),table(['项目','观察与实测','核验依据'],physicalFields.map(([key,label])=>{
      const row=study.physical?.find(item=>item.key===key);
      return [esc(label),esc(row?.value||'待录'),stamp(row?.status||'待核验')+(row?.source?'<p>'+esc(row.source)+'</p>':'')+t.refs(row?.evidence||[])];
    })));
}
