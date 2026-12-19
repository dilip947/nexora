// Screen motion and edge gestures, independent of market-data rendering.
export const PRIMARY_TABS = ['Home','Markets','Positions','AI','Profile'];
const REDUCE = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const interactive = 'input,select,textarea,button,a,[contenteditable],#chart,.book,.tabs,.wallettabs,.sheetback';
const scrollEdge = () => {
  const root = document.scrollingElement || document.documentElement;
  return {top: root.scrollTop <= 2, bottom: root.scrollHeight-root.clientHeight-root.scrollTop <= 2};
};
export function installMotion({getPage,navigate,refresh,notify}) {
  const hud=document.createElement('div');
  hud.className='nx-refresh-hud';
  hud.setAttribute('role','status');
  hud.setAttribute('aria-live','polite');
  hud.innerHTML='<span class="nx-refresh-ring" aria-hidden="true"></span><span class="nx-refresh-text"></span>';
  document.body.append(hud);
  const label=hud.querySelector('.nx-refresh-text');
  let gesture=null, running=false, suppressClickUntil=0, navGesture=null;
  const pageEl=()=>document.querySelector('main.page');
  function show(progress, message, spinning=false) {
    hud.dataset.visible='true';
    hud.dataset.spinning=String(spinning);
    hud.style.setProperty('--pull-progress',String(progress));
    if(label.textContent!==message)label.textContent=message;
  }
  function resetPull(){
    pageEl()?.classList.remove('nx-pulling');
    pageEl()?.style.removeProperty('--pull-offset');
    if(!running){hud.dataset.visible='false';label.textContent='';}
  }
  async function runRefresh(){
    if(running||document.getElementById('nxsheet'))return;
    running=true;
    gesture=null;
    resetPull();
    show(1,'Refreshing…',true);
    const start=performance.now();
    let ok=false;
    try{ok=await refresh();}catch{}
    finally{
      // Only keep the spinner briefly visible; the network, not a fake delay, controls completion.
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,350-(performance.now()-start))));
      running=false;
      resetPull();
      if(!ok)notify('Some data could not refresh. Try again.');
    }
  }
  document.addEventListener('click',e=>{
    if(performance.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation();return;}
    if(e.target.closest('[data-refresh]'))void runRefresh();
  },true);
  // Prevent Safari long-press selection/copy on the tab bar only.
  for(const type of ['selectstart','contextmenu','dragstart'])document.addEventListener(type,e=>{
    if(e.target.closest('.nav'))e.preventDefault();
  },true);
  function resetNavDrag(g){
    if(!g?.nav)return;
    g.nav.removeAttribute('data-drag');
    g.nav.style.removeProperty('--nav-drag');
    g.nav.querySelectorAll('[data-drag-active]').forEach(b=>b.removeAttribute('data-drag-active'));
    try{if(g.nav.hasPointerCapture(g.id))g.nav.releasePointerCapture(g.id)}catch{}
  }
  document.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
    const nav=e.target.closest('.nav');
    if(!nav||document.getElementById('nxsheet'))return;
    suppressClickUntil=0;
    const current=PRIMARY_TABS.indexOf(getPage());
    const buttons=[...nav.querySelectorAll('[data-nav]')];
    if(buttons.length!==PRIMARY_TABS.length)return;
    const bounds=buttons.map(b=>b.getBoundingClientRect());
    navGesture={nav,id:e.pointerId,x:e.clientX,y:e.clientY,buttons,bounds,active:false,index:current,position:current};
  });
  document.addEventListener('pointermove',e=>{
    const g=navGesture;if(!g||e.pointerId!==g.id)return;
    if(!g.nav.isConnected){navGesture=null;return;}
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(!g.active){
      if(Math.abs(dx)<8&&Math.abs(dy)<8)return;
      if(Math.abs(dx)<Math.abs(dy)){navGesture=null;return;}
      g.active=true;g.nav.dataset.slide='false';g.nav.dataset.drag='true';
      try{g.nav.setPointerCapture(e.pointerId)}catch{}
      // Cancel any visible selected text left by an earlier iOS long press.
      const selection=window.getSelection?.();
      if(selection?.anchorNode&&g.nav.contains(selection.anchorNode))selection.removeAllRanges();
    }
    if(e.cancelable)e.preventDefault();
    const first=g.bounds[0],pitch=(g.bounds.at(-1).left-first.left)/(g.bounds.length-1)||first.width;
    g.position=Math.max(0,Math.min(g.buttons.length-1,(e.clientX-first.left-first.width/2)/pitch));
    g.index=Math.round(g.position);
    g.nav.style.setProperty('--nav-drag',String(g.position));
    g.buttons.forEach((b,i)=>{if(i===g.index)b.dataset.dragActive='true';else b.removeAttribute('data-drag-active')});
  },{passive:false});
  document.addEventListener('pointerup',e=>{
    const g=navGesture;if(!g||e.pointerId!==g.id)return;
    navGesture=null;
    if(!g.active)return; // Ordinary taps still use native button click.
    suppressClickUntil=performance.now()+400;
    const target=PRIMARY_TABS[g.index],from=g.position;
    resetNavDrag(g);
    if(target&&target!==getPage())navigate(target,from);
  });
  document.addEventListener('pointercancel',e=>{
    if(navGesture?.id!==e.pointerId)return;
    resetNavDrag(navGesture);navGesture=null;
  });
  document.addEventListener('touchstart',e=>{
    gesture=null;suppressClickUntil=0;
    if(running||e.touches.length!==1||document.getElementById('nxsheet'))return;
    const target=e.target;
    if(!target.closest('main.page')||target.closest(interactive))return;
    const t=e.touches[0];
    if(t.clientX<20||t.clientX>innerWidth-20)return; // Safari system edge navigation
    const edge=scrollEdge();
    gesture={x:t.clientX,y:t.clientY,page:getPage(),...edge,mode:null,distance:0,dx:0};
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!gesture)return;
    if(e.touches.length!==1||gesture.page!==getPage()){gesture=null;resetPull();return;}
    const t=e.touches[0],dx=t.clientX-gesture.x,dy=t.clientY-gesture.y;
    if(!gesture.mode){
      if(Math.max(Math.abs(dx),Math.abs(dy))<12)return;
      if(Math.abs(dy)>Math.abs(dx)*1.3&&((gesture.top&&dy>0)||(gesture.bottom&&dy<0))){
        gesture.mode='pull';gesture.sign=dy>0?1:-1;
      }else if(Math.abs(dx)>Math.abs(dy)*1.5&&PRIMARY_TABS.includes(gesture.page)){
        gesture.mode='swipe';
      }else{gesture=null;return;}
    }
    if(gesture.mode==='pull'){
      const amount=Math.max(0,dy*gesture.sign);
      gesture.distance=amount;
      if(e.cancelable)e.preventDefault();else {gesture=null;resetPull();return;}
      const offset=Math.min(76, amount*0.45)*gesture.sign;
      if(!REDUCE()){pageEl()?.classList.add('nx-pulling');pageEl()?.style.setProperty('--pull-offset',offset+'px');}
      show(Math.min(1,amount/115),amount>=115?'Release to refresh':'Pull to refresh');
    }else{
      gesture.dx=dx;
      if(e.cancelable)e.preventDefault();else gesture=null;
    }
  },{passive:false});
  document.addEventListener('touchend',()=>{
    const g=gesture;gesture=null;
    if(!g)return;
    if(g.mode)suppressClickUntil=performance.now()+300;
    if(g.mode==='pull'){
      resetPull();
      if(g.distance>=115)void runRefresh();
    }else if(g.mode==='swipe'&&Math.abs(g.dx)>=75){
      const index=PRIMARY_TABS.indexOf(g.page)+(g.dx<0?1:-1);
      if(PRIMARY_TABS[index])navigate(PRIMARY_TABS[index]);
    }
  },{passive:true});
  document.addEventListener('touchcancel',()=>{gesture=null;resetPull();},{passive:true});
  return runRefresh;
}

