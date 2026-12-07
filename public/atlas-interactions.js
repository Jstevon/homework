const offsets=new WeakMap();
const position=svg=>{
  if(!offsets.has(svg))offsets.set(svg,{x:0,y:0,scale:1});
  return offsets.get(svg);
};
const paint=(svg,o)=>svg.querySelector('.atlas-pan').setAttribute('transform','translate('+o.x+' '+o.y+') scale('+o.scale+')');

export function atlasZoom(target,factor){
  const svg=target.querySelector('[data-atlas-interactive] svg');
  if(!svg)return;
  const o=position(svg), {width,height}=svg.viewBox.baseVal;
  if(factor==='reset'){
    Object.assign(o,{x:0,y:0,scale:1});
    for(const node of svg.querySelectorAll('[data-node]')){
      delete node.dataset.dx;
      delete node.dataset.dy;
      node.removeAttribute('transform');
    }
    lines(svg);
  }else{
    const next=Math.max(.5,Math.min(4,o.scale*Number(factor)));
    o.x=width/2-(width/2-o.x)*next/o.scale;
    o.y=height/2-(height/2-o.y)*next/o.scale;
    o.scale=next;
  }
  paint(svg,o);
}

function lines(svg,nodeId){
  const points=new Map([...svg.querySelectorAll('[data-node]')].map(e=>[e.dataset.node,[
    Number(e.dataset.x)+Number(e.dataset.dx||0),Number(e.dataset.y)+Number(e.dataset.dy||0)
  ]]));
  for(const edge of svg.querySelectorAll('[data-from]')){
    if(nodeId&&edge.dataset.from!==nodeId&&edge.dataset.to!==nodeId)continue;
    const [ax,ay]=points.get(edge.dataset.from),[bx,by]=points.get(edge.dataset.to),middle=(ax+bx)/2;
    edge.setAttribute('d',['M',ax,ay,'C',middle,ay,middle,by,bx,by].join(' '));
  }
}

export function installAtlasInteractions(app){
  let drag,ignoreClick=false;
  const coordinate=(svg,event)=>new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  app.addEventListener('pointerdown',event=>{
    const svg=event.target.closest('[data-atlas-interactive] svg');
    if(!svg||event.button!==0)return;
    const node=event.target.closest('[data-node]'), start=coordinate(svg,event), o=position(svg);
    drag={svg,node,start,x:node?Number(node.dataset.dx||0):o.x,y:node?Number(node.dataset.dy||0):o.y,moved:false};
    ignoreClick=false;
  });
  window.addEventListener('pointermove',event=>{
    if(!drag)return;
    const {svg,node,start,x,y}=drag, current=coordinate(svg,event), o=position(svg);
    const dx=current.x-start.x,dy=current.y-start.y;
    if(!drag.moved&&Math.hypot(dx,dy)<5)return;
    drag.moved=true;
    if(node){
      const shiftX=x+dx/o.scale,shiftY=y+dy/o.scale;
      node.dataset.dx=shiftX;node.dataset.dy=shiftY;
      node.setAttribute('transform','translate('+shiftX+' '+shiftY+')');
      lines(svg,node.dataset.node);
    }else{
      o.x=x+dx;o.y=y+dy;paint(svg,o);
    }
  });
  window.addEventListener('pointerup',()=>{ignoreClick=!!drag?.moved;drag=null;});
  window.addEventListener('pointercancel',()=>{drag=null;ignoreClick=false;});
  app.addEventListener('click',event=>{
    if(!ignoreClick||!event.target.closest('[data-atlas-interactive]'))return;
    event.preventDefault();
    event.stopPropagation();
    ignoreClick=false;
  },true);
  const highlight=(event,on)=>{
    const node=event.target.closest('[data-atlas-interactive] [data-node]');
    if(!node||event.relatedTarget instanceof Node&&node.contains(event.relatedTarget))return;
    const svg=node.closest('svg');
    for(const edge of svg.querySelectorAll('[data-from]')){
      const related=edge.dataset.from===node.dataset.node||edge.dataset.to===node.dataset.node;
      edge.classList.toggle('atlas-highlight',on&&related);
      edge.classList.toggle('atlas-lowlight',on&&!related);
    }
  };
  app.addEventListener('pointerover',event=>highlight(event,true));
  app.addEventListener('pointerout',event=>highlight(event,false));
  app.addEventListener('focusin',event=>highlight(event,true));
  app.addEventListener('focusout',event=>highlight(event,false));
}
