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
  let gesture=null, running=false, suppressClickUntil=0;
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
