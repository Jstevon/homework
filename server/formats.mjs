import JSZip from 'jszip';
import sax from 'sax';
import sharp from 'sharp';
import { Document, Packer, Paragraph, HeadingLevel } from 'docx';
import { readFileSync } from 'node:fs';

export const xml = s => String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
export const csv = rows => '\uFEFF'+rows.map(row=>row.map(value=>{
  let text = String(value??'');
  if(/^[=+@\-\r\t]/.test(text)) text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}).join(',')).join('\r\n');
export function parseCsv(text){
  text=text.replace(/^\uFEFF/,'');
  const delimiter=text.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
  const rows=[]; let row=[], value='', quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){value+='"';i++;}
      else if(!value||quoted) quoted=!quoted;
      else value+=c;
    }else if(!quoted&&(c===delimiter||c==='\n')){
      row.push(value.replace(/\r$/,''));value='';
      if(c==='\n'){rows.push(row);row=[];}
    }else value+=c;
  }
  if(quoted) throw new Error('CSV 中存在未闭合的引号');
  if(row.length||value) rows.push([...row,value.replace(/\r$/,'')]);
  return rows;
}

function scan(source,handlers){
  const parser=sax.parser(true,{trim:false});
  Object.assign(parser,handlers);
  parser.write(source).close();
}

export async function readSheet(buffer){
  const z=await JSZip.loadAsync(buffer);
  const xmlEntry=async path=>z.file(path)?.async('string');
  const workbook=await xmlEntry('xl/workbook.xml');
  if(!workbook) throw new Error('无法识别 XLSX 文件');
  const rels=await xmlEntry('xl/_rels/workbook.xml.rels');
  let first, target;
  scan(workbook,{onopentag:t=>{if(t.name.endsWith('sheet')&&!first) first=t.attributes['r:id'];}});
  if(rels&&first) scan(rels,{onopentag:t=>{if(t.attributes.Id===first) target=t.attributes.Target;}});
  target=target?.startsWith('/')?target.slice(1):'xl/'+(target||'worksheets/sheet1.xml');
  const source=await xmlEntry(target);
  if(!source) throw new Error('找不到第一个工作表');
  const shared=[];
  let sharedText='', inText=false;
  const strings=await xmlEntry('xl/sharedStrings.xml');
  if(strings) scan(strings,{
    onopentag:t=>{if(t.name==='si') sharedText=''; if(t.name==='t') inText=true;},
    ontext:t=>{if(inText) sharedText+=t;},
    onclosetag:t=>{if(t==='t') inText=false; if(t==='si') shared.push(sharedText);}
  });
  const result=[]; let row, col=0, type='', value='', reading=false;
  scan(source,{
    onopentag:t=>{
      if(t.name==='row') row=[];
      if(t.name==='c'&&row){
        const letters=(t.attributes.r||'').match(/^[A-Z]+/)?.[0];
        col=letters?[...letters].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1:row.length;
        type=t.attributes.t; value='';
      }
      if(t.name==='v'||t.name==='t') reading=true;
    },
    ontext:t=>{if(reading) value+=t;},
    onclosetag:t=>{
      if(t==='t'||t==='v') reading=false;
      if(t==='c'&&row) row[col]=type==='s'?shared[Number(value)]||'':value;
      if(t==='row'&&row){result.push(row); row=null;}
    }
  });
  return result;
}

export async function xlsx(rows){
  const z=new JSZip();
  z.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  z.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="ScholarSpace" sheetId="1" r:id="rId1"/></sheets></workbook>');
  z.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  z.file('xl/worksheets/sheet1.xml','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map(r=>'<row>'+r.map(v=>'<c t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>');
  return z.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}

export const bookColumns={code:'样本编号',title:'书名',author:'作者',publisher:'出版社',year:'出版年份',isbn:'ISBN',classCode:'中图分类号',category:'图书类型',position:'内容定位',readers:'目标读者',designer:'设计师',format:'开本',pages:'页数',binding:'装帧形式',role:'研究角色',reason:'样本入选理由',source:'原始资料来源',verification:'版本核验',progress:'研究进度'};
const aliases={title:['正题名','图书名称','图书名','题名'],author:['责任者','著者','作者/编者'],publisher:['出版者'],year:['年份','版本时间','出版年','出版时间'],code:['编号','样本号'],category:['样本类别','分类'],reason:['候选入选理由（非最终）','入选理由'],classCode:['中图法分类号','分类号'],source:['来源','来源定位']};

export function mapBooks(rows,source){
  let head, indices;
  const normalize=s=>String(s??'').replace(/\s+/g,'').toLowerCase();
  for(let i=0;i<Math.min(30,rows.length);i++){
    indices=Object.fromEntries(Object.entries(bookColumns).map(([field,label])=>[field,rows[i].findIndex(c=>[field,label,...aliases[field]||[]].some(n=>normalize(n)===normalize(c)))]));
    if(indices.title>=0){head=i;break;}
  }
  if(head===undefined) throw new Error('未识别表头。文件须包含“书名”列，可下载导入模板。');
  return rows.slice(head+1).filter(r=>String(r[indices.title]??'').trim()).map(r=>{
    const value=Object.fromEntries(Object.entries(indices).filter(([,i])=>i>=0).map(([k,i])=>[k,String(r[i]??'').trim()]));
    value.isbn=value.isbn?.replace(/[^\dXx]/g,'')||'';
    value.source=value.source||source;
    return value;
  });
}

export async function imageInfo(bytes){
  const processor=sharp(bytes,{limitInputPixels:60_000_000,failOn:'error'});
  const meta=await processor.metadata();
  const ext={jpeg:'jpg',png:'png',webp:'webp',avif:'avif',tiff:'tiff',gif:'gif',heif:'heic'}[meta.format];
  if(!ext) throw new Error('支持 JPEG、PNG、WebP、TIFF、AVIF、GIF 和可解码的 HEIC 图片');
  const thumbnail=await processor.autoOrient().resize({width:600,height:720,fit:'inside',withoutEnlargement:true}).webp({quality:84}).toBuffer();
  return {ext,thumbnail,width:meta.autoOrient?.width||meta.width,height:meta.autoOrient?.height||meta.height};
}

export async function colors(buffer,region){
  let pipeline=sharp(buffer,{limitInputPixels:60_000_000}).autoOrient();
  if(region) {
    const {data,info}=await pipeline.toBuffer({resolveWithObject:true});
    const left=Math.min(info.width-1,Math.floor(info.width*region.x)), top=Math.min(info.height-1,Math.floor(info.height*region.y));
    pipeline=sharp(data).extract({left,top,width:Math.max(1,Math.min(info.width-left,Math.floor(region.w*info.width))),height:Math.max(1,Math.min(info.height-top,Math.floor(region.h*info.height)))});
  }
  const {data,info}=await pipeline.resize({width:200,height:200,fit:'inside',withoutEnlargement:true}).toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const bins=new Map(), hue=Array(12).fill(0), saturation=Array(10).fill(0), lightness=Array(10).fill(0);
  let pixels=0;
  for(let i=0;i<data.length;i+=info.channels){
    if(data[i+3]<128) continue;
    const rgb=[data[i],data[i+1],data[i+2]];
    const [r,g,b]=rgb.map(v=>v/255), max=Math.max(r,g,b), min=Math.min(r,g,b), d=max-min, l=(max+min)/2;
    const s=d?d/(1-Math.abs(2*l-1)):0;
    if(s>=.05){
      const h=60*(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4);
      hue[Math.min(11,Math.floor(h/30))]++;
    }
    saturation[Math.min(9,Math.floor(s*10))]++;
    lightness[Math.min(9,Math.floor(l*10))]++;
    const key=rgb.map(v=>v>>5).join(',');
    const bin=bins.get(key)||[0,0,0,0];
    bin[0]++; rgb.forEach((v,j)=>bin[j+1]+=v); bins.set(key,bin); pixels++;
  }
  const palette=[...bins.values()].sort((a,b)=>b[0]-a[0]).slice(0,8).map(([count,...rgb])=>({hex:'#'+rgb.map(v=>Math.round(v/count).toString(16).padStart(2,'0')).join(''),share:count/pixels}));
  return {method:'sRGB 每通道 8 档（步长 32） / HSL 分布',pixels,palette,hue,saturation,lightness,region};
}

export async function literatureText(buffer,name){
  if(/\.(txt|bib|md)$/i.test(name)) return [{page:1,text:buffer.toString('utf8').slice(0,500000)}];
  if(/\.docx$/i.test(name)){
    const zip=await JSZip.loadAsync(buffer);
    const src=await zip.file('word/document.xml')?.async('string');
    if(!src) throw new Error('无法读取 DOCX');
    const paragraphs=[];let value='', inside=false;
    scan(src,{onopentag:t=>{if(t.name==='w:p') value=''; if(t.name==='w:t') inside=true;},ontext:t=>{if(inside) value+=t;},onclosetag:t=>{if(t==='w:t') inside=false; if(t==='w:p'&&value.trim()) paragraphs.push({position:'段落 '+(paragraphs.length+1),text:value});}});
    return paragraphs.slice(0,5000);
  }
  if(/\.pdf$/i.test(name)){
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc=await getDocument({data:new Uint8Array(buffer),useSystemFonts:true,isEvalSupported:false}).promise;
    try {
      const pages=[];
      for(let n=1;n<=Math.min(500,doc.numPages);n++){
        const page=await doc.getPage(n); const items=(await page.getTextContent()).items;
        pages.push({page:n,text:items.map(i=>(i.str||'')+(i.hasEOL?'\n':' ')).join('').slice(0,25000)});
      }
      return pages;
    } finally {await doc.destroy();}
  }
  throw new Error('支持 PDF、DOCX、TXT、Markdown 和 BibTeX');
}

export async function word(title,sections){
  const children=[new Paragraph({text:title,heading:HeadingLevel.TITLE})];
  for(const section of sections){
    children.push(new Paragraph({text:section.title,heading:HeadingLevel.HEADING_1}));
    for(const line of section.body.split('\n')) children.push(new Paragraph(line));
  }
  return Packer.toBuffer(new Document({sections:[{children}]}));
}

export function packageZip(entries){
  const zip=new JSZip();
  for(const [path,value] of entries) zip.file(path,value);
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
