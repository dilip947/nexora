// Screen motion and edge gestures, independent of market-data rendering.
export const PRIMARY_TABS = ['Home','Markets','Positions','Wallet','Profile'];
const REDUCE = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const interactive = 'input,select,textarea,a,[contenteditable],#chart,.book,.tabs,.wallettabs,.sheetback,[data-pull-refresh]';
const PULL_THRESHOLD=72;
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
  let gesture=null, running=false, suppressClickUntil=0, navGesture=null, dragFrame=0, pullFrame=0, pullPointer=null, latestPull=0;
  const app=document.getElementById('app');
  function show(progress, message, spinning=false) {
    if(hud.dataset.visible!=='true')hud.dataset.visible='true';
    const spin=String(spinning);
    if(hud.dataset.spinning!==spin)hud.dataset.spinning=spin;
    const value=String(progress);
    if(hud.style.getPropertyValue('--pull-progress')!==value)hud.style.setProperty('--pull-progress',value);
    if(label.textContent!==message)label.textContent=message;hud.dataset.armed=String(latestPull>=PULL_THRESHOLD);
  }
  function resetPull(){
    if(pullFrame){cancelAnimationFrame(pullFrame);pullFrame=0}
    latestPull=0;
    if(!running&&hud.dataset.visible!=='false'){hud.dataset.visible='false';label.textContent='';}
  }
  // Animate only the small indicator, never the entire scrollable page or chart.
  function paintPull(amount){
    latestPull=amount;
    if(pullFrame)return;
    pullFrame=requestAnimationFrame(()=>{
      pullFrame=0;if(running)return;
      if(latestPull<=0){resetPull();return;}
      show(Math.min(1,latestPull/PULL_THRESHOLD),latestPull>=PULL_THRESHOLD?'Release to refresh':'Pull to refresh');
    })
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
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,450-(performance.now()-start))));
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
    if(dragFrame){cancelAnimationFrame(dragFrame);dragFrame=0}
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
    const first=g.bounds[0],pitch=(g.bounds.at(-1).left-first.left)/(g.bounds.length-1)||first.width;
    g.position=Math.max(0,Math.min(g.buttons.length-1,(e.clientX-first.left-first.width/2)/pitch));
    g.index=Math.round(g.position);
    if(!dragFrame)dragFrame=requestAnimationFrame(()=>{
      dragFrame=0;if(navGesture!==g||!g.nav.isConnected)return;
      g.nav.style.setProperty('--nav-drag',String(g.position));
      if(g.paintedIndex!==g.index){g.buttons.forEach((b,i)=>{if(i===g.index)b.dataset.dragActive='true';else b.removeAttribute('data-drag-active')});g.paintedIndex=g.index}
    });
  },{passive:true});
  document.addEventListener('pointerup',e=>{
    const g=navGesture;if(!g||e.pointerId!==g.id)return;
    navGesture=null;
    if(!g.active)return; // Ordinary taps still use native button click.
    suppressClickUntil=performance.now()+180;
    const target=PRIMARY_TABS[g.index],from=g.position;
    resetNavDrag(g);
    if(target&&target!==getPage())navigate(target,from);
  });
  document.addEventListener('pointercancel',e=>{
    if(navGesture?.id!==e.pointerId)return;
    resetNavDrag(navGesture);navGesture=null;
  });
  function clearGesture(){gesture=null;if(!pullPointer)resetPull()}
  function finishPull(distance){
    resetPull();
    suppressClickUntil=performance.now()+180;
    if(distance>=PULL_THRESHOLD)void runRefresh();
  }
  function onGestureMove(e){
    // Registered on the stable app surface before a gesture begins. Safari otherwise
    // may commit to native scrolling before a listener installed in touchstart exists.
    const g=gesture;
    if(!g)return;
    if(e.touches.length!==1||g.page!==getPage()){clearGesture();return;}
    const t=e.touches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
    if(!g.mode){
      if(Math.max(Math.abs(dx),Math.abs(dy))<8)return;
      if(Math.abs(dy)>Math.abs(dx)*1.2&&((g.top&&dy>0)||(g.bottom&&dy<0))){
        g.mode='pull';g.sign=dy>0?1:-1;
      }else if(Math.abs(dx)>Math.abs(dy)*1.5&&PRIMARY_TABS.includes(g.page)&&!g.control){
        g.mode='swipe';
      }else{clearGesture();return;}
    }
    if(g.mode==='pull'){
      g.distance=Math.max(0,dy*g.sign);
      // Some iOS versions deliver non-cancelable moves during rubber-band overscroll.
      // Continue measuring the gesture rather than dismissing the indicator immediately.
      if(e.cancelable)e.preventDefault();
      paintPull(g.distance);
    }else{
      g.dx=dx;
      if(e.cancelable)e.preventDefault();
    }
  }
  app.addEventListener('touchstart',e=>{
    gesture=null;suppressClickUntil=0;
    if(running||e.touches.length!==1||document.getElementById('nxsheet'))return;
    const target=e.target;
    if(!target.closest('main.page')||target.closest(interactive))return;
    const t=e.touches[0],edge=scrollEdge();
    if(t.clientX<16||t.clientX>innerWidth-16)return;
    const control=!!target.closest('button');
    if(!edge.top&&!edge.bottom&&(!PRIMARY_TABS.includes(getPage())||control))return;
    gesture={x:t.clientX,y:t.clientY,page:getPage(),...edge,control,mode:null,distance:0,dx:0};
  },{passive:true});
  // Scope the non-passive listener to the app, not the document. Its idle path is a
  // single null check and ordinary vertical scroll is never canceled.
  app.addEventListener('touchmove',onGestureMove,{passive:false});
  document.addEventListener('touchend',()=>{
    const g=gesture;gesture=null;
    if(!g)return;
    if(g.mode==='pull')finishPull(g.distance);
    else if(g.mode==='swipe'&&Math.abs(g.dx)>=75){
      suppressClickUntil=performance.now()+180;
      const index=PRIMARY_TABS.indexOf(g.page)+(g.dx<0?1:-1);
      if(PRIMARY_TABS[index])navigate(PRIMARY_TABS[index]);
    }
  },{passive:true});
  document.addEventListener('touchcancel',clearGesture,{passive:true});
  // The small top handle is also a reliable pull target on iOS. Its touch-action:none
  // applies only to this control, allowing smooth native scrolling everywhere else.
  app.addEventListener('pointerdown',e=>{
    const target=e.target.closest('[data-pull-refresh]');
    if(!target||!e.isPrimary||e.button!==0||running||document.getElementById('nxsheet'))return;
    suppressClickUntil=0;
    pullPointer={id:e.pointerId,target,x:e.clientX,y:e.clientY,distance:0,active:false};
  });
  app.addEventListener('pointermove',e=>{
    const p=pullPointer;if(!p||e.pointerId!==p.id)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(!p.active){
      if(Math.max(Math.abs(dx),Math.abs(dy))<8)return;
      if(dy<=0||Math.abs(dx)>Math.abs(dy)){pullPointer=null;suppressClickUntil=performance.now()+180;return;}
      p.active=true;try{p.target.setPointerCapture(p.id)}catch{}
    }
    p.distance=Math.max(0,dy);paintPull(p.distance);
  },{passive:true});
  document.addEventListener('pointerup',e=>{
    const p=pullPointer;if(!p||p.id!==e.pointerId)return;
    pullPointer=null;if(p.active)finishPull(p.distance);
    try{if(p.target.hasPointerCapture(p.id))p.target.releasePointerCapture(p.id)}catch{}
  });
  document.addEventListener('pointercancel',e=>{
    if(pullPointer?.id!==e.pointerId)return;
    pullPointer=null;resetPull();
  });
  return runRefresh;
}



