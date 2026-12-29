import React, {useLayoutEffect, useRef} from 'react';

// Preserve the actual responsive layout. Measure text only, never copy its contents.
export function LayoutSkeleton({loading,label,children,className='space-y-5'}: React.PropsWithChildren<{
  loading:boolean; label:string; className?:string;
}>) {
  const surface=useRef<HTMLDivElement>(null);
  const layer=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(!loading)return;
    const root=surface.current!, mask=layer.current!;
    root.setAttribute('inert','');
    const draw=()=>{
      const origin=root.getBoundingClientRect();
      const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
      const range=document.createRange();
      const blocks=document.createDocumentFragment();
      for(let node=walker.nextNode();node;node=walker.nextNode()){
        if(!node.textContent?.trim()||node.parentElement?.closest('svg,button:not(.glass-card),select,textarea,script,.sr-only,[data-smp-checkbox]'))continue;
        range.selectNodeContents(node);
        for(const rect of Array.from(range.getClientRects())){
          if(!rect.width||!rect.height)continue;
          const bar=document.createElement('span');
          Object.assign(bar.style,{left:rect.left-origin.left+'px',top:rect.top-origin.top+rect.height*.16+'px',width:rect.width+'px',height:rect.height*.68+'px'});
          blocks.appendChild(bar);
        }
      }
      mask.replaceChildren(blocks);
    };
    draw();
    const observer=new ResizeObserver(draw);
    observer.observe(root);
    window.addEventListener('resize',draw);
    return ()=>{observer.disconnect();window.removeEventListener('resize',draw);root.removeAttribute('inert')};
  },[loading]);
  return <div className={loading?'loading-layout':undefined} aria-busy={loading}>
    <div className={className} ref={surface} aria-hidden={loading||undefined}>{children}</div>
    {loading&&<><div ref={layer} className="layout-mask smp-shimmer" aria-hidden="true"/><span role="status" className="sr-only">{label}</span></>}
  </div>
}

const repeat=(n:number,draw:(i:number)=>React.ReactNode)=>Array.from({length:n},(_,i)=><React.Fragment key={i}>{draw(i)}</React.Fragment>);
function Bar({w='100%',h=12,round=false}:{w?:string;h?:number;round?:boolean}){
  return <div className="loading-bar" style={{width:w,height:h,borderRadius:round?999:5}}/>
}
function Fields({count}:{count:number}){
  return <div className="space-y-2">{repeat(count,i=><div className="flex items-center justify-between gap-2"><Bar w={i%2?'28%':'33%'} h={10}/><div className="w-[55%] h-[21px] flex items-center"><Bar w={['65%','46%','80%'][i%3]} h={11}/></div></div>)}</div>
}
// Keep the placeholder list as tall as the available list pane on resize.
export function useListRows(reserved:number, rowHeight:number){
  const measure=()=>Math.max(8,Math.ceil((window.innerHeight-reserved)/rowHeight));
  const [rows,setRows]=React.useState(measure);
  useLayoutEffect(()=>{
    const update=()=>setRows(measure());
    window.addEventListener('resize',update);
    return ()=>window.removeEventListener('resize',update);
  },[reserved,rowHeight]);
  return rows;
}

export function LoadingRows({columns,label,count=7}:{columns:string[];label:string;count?:number}){
  return <>{repeat(count,i=><tr aria-label={i===0?label:undefined} className="border-b border-[var(--border-subtle)]">
    {columns.map((width,j)=><td key={j} className="px-3 py-3"><div className="smp-shimmer flex" style={{justifyContent:j===0?'flex-start':'flex-end'}}>
      <Bar w={width} h={j===columns.length-1?24:12}/>
    </div></td>)}
  </tr>)}</>
}

type Kind='disk'|'sensors'|'wireless'|'startup'|'privacy'|'usb'|'bios'|'context'|'release'|'catalog'|'catalogDock'|'cleaner'|'files'|'treemap'|'optimizer';
export function SkeletonLoader({variant,label,rows=7}:{variant:Kind;label:string;rows?:number}){
  const body=()=>{
    switch(variant){
      case 'optimizer':return <div className="space-y-5">
        <div className="glass-card rounded-2xl p-4 flex items-center gap-4">
          <Bar w="44px" h={44}/>
          <div className="flex-1 space-y-2"><Bar w="30%"/><Bar w="67%" h={9}/><Bar w="45%" h={9}/></div>
          <Bar w="160px" h={34}/>
        </div>
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">Güç &amp; Pil Planları</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {repeat(4,i=><div className="glass-card rounded-2xl p-4 space-y-3">
              <Bar w="20px" h={20}/><Bar w={['64%','48%','56%','72%'][i]} h={14}/>
            </div>)}
          </div>
          <div className="glass-card rounded-2xl p-4 mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {repeat(4,i=><div className="space-y-2">
              <Bar w={i%2?'48%':'62%'} h={10}/>
              <div className="flex justify-between items-center h-9 px-3 border border-[var(--border-subtle)] rounded-lg">
                <Bar w="36%" h={10}/><Bar w="12px" h={10}/>
              </div>
            </div>)}
          </div>
        </section>
        <section className="glass-card rounded-2xl p-4 space-y-3" data-gpu-preview="">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Ekran Kartı</h2>
            <div className="flex gap-2"><Bar w="110px" h={32}/><Bar w="136px" h={32}/></div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {repeat(4,()=> <div className="rounded-xl border border-[var(--border-subtle)] p-3 space-y-2">
              <Bar w="42%" h={9}/><Bar w="65%" h={14}/>
            </div>)}
          </div>
          <div className="flex justify-end gap-2">{repeat(3,()=> <Bar w="108px" h={26}/>)}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {repeat(3,()=> <div className="space-y-2"><Bar w="38%" h={10}/><Bar h={36}/></div>)}
          </div>
        </section>
        <section>
          <div className="flex flex-wrap gap-3 items-center justify-between mb-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Geri Alınabilir Windows Ayarları</h2>
            <div className="flex gap-2">{repeat(4,i=><Bar w={i===1?'116px':'54px'} h={26} round/>)}</div>
          </div>
          <div className="glass-card rounded-2xl divide-y divide-[var(--border-subtle)]">
            {repeat(12,i=><div className="flex justify-between items-center p-4 gap-4">
              <div className="flex items-center gap-3 flex-1"><Bar w={['32%','23%','39%'][i%3]}/><Bar w="52px" h={16} round/></div>
              <Bar w="44px" h={22} round/>
            </div>)}
          </div>
        </section>
      </div>;
      case 'disk':return <div className="glass-card rounded-2xl overflow-hidden">
        <div className="flex gap-1.5 px-2 pt-2 border-b border-[var(--border-subtle)]">
          {repeat(2,()=> <div className="w-[116px] flex flex-col items-center gap-2 py-2.5 rounded-t-xl border border-b-0 border-[var(--border-subtle)]">
            <Bar w="58%" h={11}/><Bar w="36%" h={9}/><Bar w="46%" h={8}/>
          </div>)}
        </div>
        <div className="flex justify-center py-5"><Bar w="34%" h={18}/></div>
        <div className="px-6 pb-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-2 flex lg:flex-col items-center gap-4">
            {repeat(2,i=><div className="w-full flex flex-col items-center gap-3 rounded-xl border border-[var(--border-subtle)] py-3">
              <Bar w="55%" h={9}/><Bar w="42%" h={18} round={!!i}/>
            </div>)}
          </div>
          <div className="lg:col-span-6"><Fields count={7}/></div><div className="lg:col-span-4"><Fields count={7}/></div>
        </div>
        <div className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {repeat(8,i=><div className="grid grid-cols-[12px_6%_1fr_16%_18%] items-center gap-4 px-5 py-3">
            <Bar h={11} round/><Bar w="42%" h={10}/><Bar w={['30%','46%','38%','54%'][i%4]} h={11}/>
            <div className="flex justify-end"><Bar w={i%2?'54%':'36%'} h={10}/></div>
            <div className="flex justify-end"><Bar w={i%3?'58%':'42%'} h={10}/></div>
          </div>)}
        </div>
      </div>;
      case 'sensors':return <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">{repeat(3,i=>
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between"><Bar w="52%" h={32}/><Bar w="22%" h={28}/></div>
            <Bar h={58}/>{repeat(i===1?3:2,()=> <div className="space-y-2"><div className="flex justify-between"><Bar w="29%"/><Bar w="35%"/></div><Bar h={7} round/></div>)}
            <div className="grid grid-cols-2 gap-2">{repeat(4,()=> <Bar w="75%"/>)}</div>
          </div>)}</div>
        <div className="glass-card rounded-2xl p-4 space-y-3" data-storage-preview="">
          <div className="flex items-center gap-2"><Bar w="16px" h={16}/><Bar w="230px"/></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {repeat(3,i=><div className="rounded-xl border border-[var(--border-subtle)] p-3 space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex-1 space-y-2"><Bar w={['72%','60%','83%'][i]}/><Bar w="45%" h={9}/></div>
                <Bar w="54px" h={28}/>
              </div>
              <Bar h={7} round/>
            </div>)}
          </div>
        </div>
      </div>;
      case 'privacy':return <div className="space-y-5">
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between"><Bar w="145px" h={42}/><Bar w="40%" h={22}/></div>
        {[5,7].map(n=><div key={n} className="space-y-3"><Bar w="185px" h={15}/>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">{repeat(2,()=> <div className="glass-card rounded-2xl divide-y divide-[var(--border-subtle)]">
          {repeat(n,i=><div className="px-4 py-3 flex gap-3 items-center"><Bar w={i%2?'37%':'43%'}/><Bar w="48px" h={17} round/><div className="flex-1"/>
            {n===5?<Bar w="44px" h={24} round/>:<><Bar w="92px" h={36}/><Bar w="116px" h={36}/></>}</div>)}
          </div>)}</div></div>)}
      </div>;
      case 'usb':case 'cleaner':case 'catalog':case 'catalogDock':return <div className={'grid grid-cols-1 md:grid-cols-2 gap-3 '+(variant==='catalog'?'xl:grid-cols-3 2xl:grid-cols-4':variant==='catalogDock'?'lg:grid-cols-3':'')}>
        {repeat(variant==='usb'?1:variant==='cleaner'?6:12,()=> <div className="glass-card rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-3"><Bar w={variant==='usb'?'20px':'36px'} h={variant==='usb'?20:36}/><div className="flex-1 space-y-2"><Bar w="56%"/><Bar w="80%" h={9}/></div><Bar w="60px" h={26}/></div>
          {variant!=='usb'&&<Bar h={variant==='cleaner'?7:28}/>}</div>)}</div>;
      case 'bios':return <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{repeat(3,()=> <Bar h={54}/>)}</div>;
      case 'release':return <div className="glass-card rounded-xl p-3 flex justify-between items-center"><Bar w="43%"/><Bar w="116px" h={32}/></div>;
      case 'treemap':return <div className="flex gap-1 h-64"><Bar w="50%" h={256}/><div className="flex-1 grid grid-cols-2 gap-1">{repeat(6,()=> <Bar h={82}/>)}</div></div>;
      case 'wireless':return <div className="space-y-4"><div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"><Bar h={128}/></div>
        <div className="glass-card rounded-2xl p-4 space-y-4"><Bar w="165px" h={18}/><div className="flex gap-2">{repeat(3,()=> <Bar w="125px" h={34}/>)}</div>
        {repeat(2,()=> <><Bar w="95px"/><Bar w="48%" h={34}/></>)}<div className="grid grid-cols-2 gap-3">{repeat(6,()=> <Bar h={42}/>)}</div></div></div>;
      default:return <div className="divide-y divide-[var(--border-subtle)]">
        {repeat(variant==='context'?4:rows,i=><div className="flex items-center px-4 py-3.5 gap-3">
          {['startup','files'].includes(variant)&&<Bar w="34px" h={34}/>}
          <div className="flex-1 space-y-2"><Bar w={i%2?'30%':'40%'}/><Bar w={i%2?'60%':'48%'} h={9}/></div>
          <Bar w={variant==='files'?'65px':'44px'} h={22} round/>
        </div>)}</div>
    }
  };
  return <div className="smp-shimmer" data-skeleton={variant} role="status" aria-label={label}>{body()}</div>
}
