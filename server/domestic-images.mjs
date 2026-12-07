import {readFileSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const curated=JSON.parse(readFileSync(new URL('../seed/image-sources.json',import.meta.url),'utf8'));
const imageHosts=[
  /^(?:img\d+\.)?doubanio\.com$/, /^pic\.arkread\.com$/,
  /^bookbk\.img\.zhangyue01\.com$/, /^img\.megbook\.hk$/,
  /^img\d+\.360buyimg\.com$/, /^img\d+\.ddimg\.cn$/,
  /^(www\.)?(?:jspph\.com|ppmg\.cn|ppm\.cn)$/,
  /^covers\.openlibrary\.org$/, /^(?:[a-z\d.-]+\.)?archive\.org$/,
  /^books\.google(?:usercontent)?\.com$/, /^(?:[a-z\d-]+\.)?search\.brave\.com$/
];
const pageHosts={
  catalog:/^book\.douban\.com$/,
  reader:/^read\.douban\.com$/,
  trial:/^se\.zhangyue\.com$/,
  shop:/^(?:([a-z]+\.)?megbook\.com\.tw|item\.jd\.com|product\.dangdang\.com)$/,
  press:/^(?:www\.)?(?:jspph\.com|ppmg\.cn|ppm\.cn)$/
};
export const normalizedISBN=value=>String(value||'').replace(/[\s\-‐‑–—]/g,'').toUpperCase();
const isbnPattern=/(?:97[89][\d\s\-]{9,24}\d|[\d\s\-]{9,18}[\dX])/i;
const nbspEntities={'amp':'&','quot':'"','apos':"'",'lt':'<','gt':'>','nbsp':' '};
function decode(value=''){
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(match,key)=>{
    if(key[0]!=='#')return nbspEntities[key.toLowerCase()]||match;
    const radix=key[1].toLowerCase()==='x'?16:10;
    const point=parseInt(key.slice(radix===16?2:1),radix);
    return point>0&&point<0x110000?String.fromCodePoint(point):match;
  });
}
function htmlText(source){
  return decode(source.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi,' ').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
}
function attributes(tag){
  const values={};
  for(const attr of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){
    values[attr[1].toLowerCase()]=decode(attr[2]??attr[3]??attr[4]);
  }
  return values;
}
function metadata(html){
  const result=new Map();
  for(const tag of html.matchAll(/<meta\b[^>]*>/gi)){
    const p=attributes(tag[0]);
    if(p.content)result.set((p.property||p.name||p.itemprop||'').toLowerCase(),p.content);
  }
  return result;
}
function absolute(value,base,hosts){
  if(typeof value!=='string'||!value.trim())return null;
  try{
    const url=new URL(value,base);
    if(url.protocol!=='https:'||url.username||url.password||url.port||!hosts.some(re=>re.test(url.hostname)))return null;
    return url;
  }catch{return null;}
}
export const previewableImage=value=>Boolean(value&&absolute(value,undefined,imageHosts));

async function readPublic(url,hosts,{accept,max,timeout},request=fetch){
  const signal=AbortSignal.timeout(timeout);
  for(let redirects=0;redirects<4;redirects++){
    const response=await request(url,{headers:{Accept:accept.endsWith('/')?accept+'*':accept},signal,redirect:'manual'});
    if(response.status>=300&&response.status<400){
      const next=response.headers.get('location');
      await response.body?.cancel();
      url=next&&absolute(next,url,hosts);
      if(!url)throw new Error('来源跳转到非支持页面');
      continue;
    }
    const mime=response.headers.get('content-type')||'';
    if(!response.ok||!response.body||!mime.startsWith(accept)||Number(response.headers.get('content-length'))>max){
      await response.body?.cancel();
      throw new Error('来源未提供可读取的公开文件（HTTP '+response.status+'）');
    }
    const chunks=[];
    let size=0;
    for await(const chunk of response.body){
      size+=chunk.length;
      if(size>max)throw new Error('公开文件超过读取上限');
      chunks.push(chunk);
    }
    return {url,mime,bytes:Buffer.concat(chunks,size)};
  }
  throw new Error('公开来源重定向次数过多');
}

export async function downloadBookImage(value){
  const url=absolute(value,undefined,imageHosts);
  if(!url)throw new Error('这个图像地址不在已核验的来源范围内');
  try{return await readPublic(url,imageHosts,{accept:'image/',max:8_000_000,timeout:14000});}
  catch(error){
    const code=error.cause?.code;
    if(process.platform!=='darwin'||!['UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY'].includes(code))throw error;
    // Some CDNs need the system TLS implementation to validate their certificate chain.
    const {stdout}=await promisify(execFile)('/usr/bin/curl',['-q','--silent','--show-error','--max-time','12','--max-filesize','8000000','--proto','=https',
      '--header','Accept: image/*','--write-out','\n%{http_code}\n%{content_type}',url.href],{encoding:'buffer',maxBuffer:8_002_000,timeout:14000});
    const tail=stdout.subarray(-160).toString('latin1');
    const result=tail.match(/\n(\d{3})\n(image\/[^\r\n]+)$/);
    if(!result||result[1]!=='200')throw new Error('源站未返回可缓存的公开图像');
    return {url,mime:result[2],bytes:stdout.subarray(0,stdout.length-result[0].length)};
  }
}

function declaredISBN(html,plain,meta){
  const semantic=html.match(/<(?:a|span)\b[^>]*itemprop=["']isbn["'][^>]*>\s*([0-9Xx -]+)\s*</i)?.[1];
  const value=meta.get('book:isbn')||meta.get('isbn')||semantic||html.match(/"isbn"\s*:\s*"([^"]+)"/i)?.[1]||
    plain.match(new RegExp('ISBN(?:[- ]?13)?\\s*[:：]\\s*('+isbnPattern.source+')','i'))?.[1];
  const normalized=normalizedISBN(value);
  return /^(?:\d{13}|\d{9}[\dX])$/.test(normalized)?normalized:'';
}
function bookYear(html,plain,meta){
  return (meta.get('book:release_date')||html.match(/"datePublished"\s*:\s*"([^"]+)"/i)?.[1]||
    plain.match(/(?:出版时间|出版日期|出版年)\s*[:：]\s*((?:19|20)\d\d)/)?.[1]||
    plain.match(/出版社\s+[^/]{1,45}\s*\/\s*((?:19|20)\d\d)(?:[-年])/u)?.[1]||'').match(/(?:19|20)\d\d/)?.[0]||'';
}
const sourceNames={press:'出版社官网',catalog:'豆瓣读书',reader:'豆瓣阅读',shop:'电商商品页',trial:'掌阅授权试读'};
const sourceOrders={press:0,catalog:1,reader:1,shop:2,trial:3};
function productImage(html,meta,type){
  const hero=meta.get('og:image')||meta.get('twitter:image');
  if(hero)return hero;
  if(type!=='trial')return '';
  const coverTag=html.match(/<div\b[^>]*class=["']book_wraper["'][^>]*>\s*(<img\b[^>]*>)/i)?.[1];
  return coverTag?attributes(coverTag).src||'':'';
}
function taggedPageImages(html,base,type,title){
  if(!['press','shop','trial'].includes(type))return [];
  const rows=[];
  for(const tag of html.matchAll(/<img\b[^>]*>/gi)){
    const p=attributes(tag[0]);
    const designation=[p.alt,p.title,p['data-page-type']].filter(Boolean).join(' ');
    const category=designation.match(/封底|书脊|版权页|目录|内页|试读页|跨页/)?.[0];
    if(!category||!designation.replace(/\s+/g,'').includes(title.replace(/\s+/g,''))&& !p['data-page-type'])continue;
    const image=absolute(p['data-src']||p.src,base,imageHosts);
    if(image)rows.push({image:image.href,category:category==='试读页'?'内页':category});
  }
  return rows.slice(0,8);
}
export function inspectBookPage(book,source,html,url){
  const meta=metadata(html), plain=htmlText(html), title=String(book.title);
  const compact=value=>String(value||'').replace(/[\s《》]/g,'');
  if(!compact(plain).includes(compact(title)))return [];
  let isbn=declaredISBN(html,plain,meta), year=bookYear(html,plain,meta);
  const hero=productImage(html,meta,source.type);
  if(source.catalogISBN&&hero?.includes('/'+source.catalogISBN+'.')&&compact(plain).includes(compact(source.catalogPublisher))){
    isbn ||= source.catalogISBN;
    year ||= source.catalogYear;
  }
  const expected=normalizedISBN(book.isbn), bookDate=String(book.year||'').match(/(?:19|20)\d\d/)?.[0];
  const exact=Boolean(expected&&isbn===expected);
  const conflict=Boolean(exact&&bookDate&&year&&bookDate!==year);
  const matched=exact&&!conflict&&(!bookDate||Boolean(year));
  const dateMessage=conflict?'ISBN 相同，出版年份冲突':matched?'ISBN 一致':exact?'ISBN 一致，出版年待核':isbn?'ISBN 不一致':'未核实 ISBN';
  const provider=source.type==='shop'&&url.hostname.endsWith('megbook.com.tw')?'台湾大书城':sourceNames[source.type];
  const common={
    provider,title,url:url.href,isbn,year,match:dateMessage,edition:[book.publisher,year,isbn].filter(Boolean).join(' · '),
    status:conflict?'版本不匹配':'待核验线索',query:expected,rank:sourceOrders[source.type],
    access:'公开页面 · 仅供本地研究核对',
    note:conflict?'来源标注 '+year+' 年，档案为 '+bookDate+' 年。可能为重印或目录记录差异。':
      source.type==='trial'?'授权电子版页面，与纸本版式应分别核对。':''
  };
  const cover=absolute(hero,url,imageHosts);
  const candidates=taggedPageImages(html,url,source.type,title);
  if(cover)candidates.unshift({image:cover.href,category:'封面'});
  const results=candidates.map(row=>({...common,...row,kind:row.category==='封面'?(source.coverKind||(['trial','reader'].includes(source.type)?'电子版封面':'封面')):row.category,
    importable:matched,format:source.type==='trial'||source.type==='reader'?'电子版展示':'网页展示'}));
  if(source.type==='trial')results.push({...common,kind:'试读入口',image:null,importable:false,
    note:'公开版权页为电子版文字；更多内页可在原站按授权查看。'});
  return results;
}

async function discoverDomestic(book,config){
  if(!config.braveKey)return [];
  const endpoint=new URL('https://api.search.brave.com/res/v1/web/search');
  const query=[book.title,normalizedISBN(book.isbn),'(site:jspph.com OR site:ppmg.cn OR site:ppm.cn OR site:douban.com OR site:dangdang.com OR site:jd.com OR site:zhangyue.com OR site:megbook.com.tw)'].filter(Boolean).join(' ');
  endpoint.searchParams.set('q',query);
  endpoint.searchParams.set('count','12');
  const response=await fetch(endpoint,{headers:{Accept:'application/json','X-Subscription-Token':config.braveKey},redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!response.ok)throw new Error('国内网页检索返回 HTTP '+response.status);
  const result=await response.json();
  return (result.web?.results||[]).flatMap(item=>{
    const url=absolute(item.url,undefined,Object.values(pageHosts));
    if(!url)return [];
    const type=Object.keys(pageHosts).find(name=>pageHosts[name].test(url.hostname));
    return [{url:url.href,type}];
  }).slice(0,6);
}

export async function domesticBookImages(book,config,savedSources=[]){
  const isbn=normalizedISBN(book.isbn);
  const errors=[];
  const known=savedSources.flatMap(value=>{
    const url=absolute(value,undefined,Object.values(pageHosts));
    if(!url)return [];
    const type=Object.keys(pageHosts).find(name=>pageHosts[name].test(url.hostname));
    return [{url:url.href,type}];
  });
  const sources=[...curated[isbn]||[],...known.slice(0,12)];
  if(/^(?:\d{13}|\d{9}[\dX])$/.test(isbn))sources.unshift({type:'catalog',url:'https://book.douban.com/isbn/'+isbn+'/'});
  const search=discoverDomestic(book,config).catch(error=>{errors.push(error.message);return [];});
  const visited=new Set();
  const read=async source=>{
    if(visited.has(source.url))return [];
    visited.add(source.url);
    const hosts=[pageHosts[source.type]];
    const url=absolute(source.url,undefined,hosts);
    if(!url)return [];
    try{
      const result=await readPublic(url,hosts,{accept:'text/html',max:2_000_000,timeout:8500});
      return inspectBookPage(book,source,result.bytes.toString('utf8'),result.url);
    }catch(error){
      errors.push(sourceNames[source.type]+'：'+error.message);
      return [];
    }
  };
  const [direct,discovered]=await Promise.all([Promise.all(sources.map(read)),search.then(rows=>Promise.all(rows.map(read)))]);
  const items=direct.flat().concat(discovered.flat()).sort((a,b)=>a.rank-b.rank||Number(b.importable)-Number(a.importable));
  return {items,errors:[...new Set(errors)]};
}
