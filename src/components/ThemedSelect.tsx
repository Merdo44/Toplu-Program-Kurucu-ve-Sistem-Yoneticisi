import React,{ useId,useRef,useState,useLayoutEffect } from 'react';
import {createPortal} from 'react-dom';
import {Check} from 'lucide-react';

// Keep the native control for form events, accessibility and closed-state typeahead.
export function ThemedSelect(props:React.SelectHTMLAttributes<HTMLSelectElement>) {
  const source=useRef<HTMLSelectElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const id=useId();
  const [active,setActive]=useState<number|null>(null);
  const open=active!==null && !props.disabled;
  const options=open && source.current ? Array.from(source.current.options) : [];
  const show=()=>{
    const el=source.current!;
    if(el.disabled||!el.options.length)return;
    el.focus({preventScroll:true});
    setActive(el.selectedIndex<0?0:el.selectedIndex);
  };
  function choose(i:number){
    const el=source.current!;
    if(el.disabled||!el.options[i]||el.options[i].disabled)return;
    setActive(null);
    if(el.selectedIndex!==i){
      el.selectedIndex=i;
      el.dispatchEvent(new Event('change',{bubbles:true}));
    }
  }
  useLayoutEffect(()=>{
    if(!open){setActive(null);return}
    const el=source.current!,box=list.current!;
    const rect=el.getBoundingClientRect();
    const above=innerHeight-rect.bottom<Math.min(280,box.scrollHeight+12)&&rect.top>innerHeight-rect.bottom;
    box.style.minWidth=Math.min(innerWidth-20,rect.width)+'px';
    box.style.maxHeight=Math.min(320,Math.max(54,(above?rect.top:innerHeight-rect.bottom)-16))+'px';
    box.style.left=Math.max(10,Math.min(rect.left,innerWidth-box.offsetWidth-10))+'px';
    box.style.top=(above?rect.top-box.offsetHeight-5:rect.bottom+5)+'px';
    const close=()=>setActive(null);
    const outside=(event:Event)=>{if(event.target!==el&&!box.contains(event.target as Node))close()};
    window.addEventListener('resize',close);
    window.addEventListener('blur',close);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('scroll',outside,true);
    return ()=>{
      window.removeEventListener('resize',close);
      window.removeEventListener('blur',close);
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('scroll',outside,true);
    }
  },[open,options.length]);
  useLayoutEffect(()=>{
    const box=list.current;
    if(open&&active!==null&&box){
      const row=box.children[active] as HTMLElement;
      if(!row)return;
      if(row.offsetTop<box.scrollTop)box.scrollTop=row.offsetTop;
      if(row.offsetTop+row.offsetHeight>box.scrollTop+box.clientHeight)box.scrollTop=row.offsetTop+row.offsetHeight-box.clientHeight;
    }
  },[active,open]);
  return <>
    <select {...props} ref={source} aria-expanded={open} aria-controls={open?id:undefined}
      aria-activedescendant={open?id+'-'+active:undefined}
      onMouseDown={e=>{
        if(e.button!==0||props.multiple)return;
        e.preventDefault();
        if(open)setActive(null);else show()
      }}
      onBlur={e=>{setActive(null);props.onBlur?.(e)}}
      onKeyDown={e=>{
        props.onKeyDown?.(e);
        if(e.defaultPrevented||props.multiple)return;
        if(['F4',' ','Enter'].includes(e.key)||e.altKey&&e.key==='ArrowDown'){
          e.preventDefault(); if(open)choose(active!);else show();return;
        }
        if(!open||e.key==='Tab')return;
        e.preventDefault();e.stopPropagation();
        if(e.key==='Escape'){setActive(null);return}
        const delta=['ArrowUp','End'].includes(e.key)?-1:1;
        const search=e.key.length===1?e.key.toLocaleLowerCase():'';
        if(!search&&!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
        let i=e.key==='Home'?-1:e.key==='End'?options.length:active!;
        for(let n=0;n<options.length;n++){
          i=(i+delta+options.length)%options.length;
          if(!options[i].disabled&&options[i].label.toLocaleLowerCase().startsWith(search)){setActive(i);break}
        }
      }}
    />
    {open&&createPortal(<div id={id} ref={list} className="smp-listbox" role="listbox"
      aria-label={props['aria-label']||'Seçenekler'} onMouseDown={e=>e.preventDefault()}>
      {options.map((opt,i)=><div role="option" id={id+'-'+i} key={i} aria-selected={opt.selected}
        aria-disabled={opt.disabled} data-active={active===i} onClick={e=>{e.stopPropagation();choose(i)}}>
        <span>{opt.label}</span>{opt.selected&&<Check size={15} className="shrink-0"/>}
      </div>)}
    </div>,document.body)}
  </>
}
