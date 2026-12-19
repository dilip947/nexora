// Locally recorded simulator equity; never invent historical account performance.
export const PORTFOLIO_RANGES=['Today','7D','1M','3M','1Y'];
const DAY=86400000, SAMPLE_INTERVAL=60000, STORAGE_KEY='nexora-equity-v1';
const periods={'7D':7*DAY,'1M':30*DAY,'3M':90*DAY,'1Y':365*DAY};
function startOfRange(range,now){
 if(range==='Today'){const d=new Date(now);d.setHours(0,0,0,0);return d.getTime();}
 return now-(periods[range]||DAY);
}
export function pruneHistory(rows,now){
 const daily=new Map(),recent=[];
 for(const r of rows){
  if(!Array.isArray(r)||!Number.isFinite(r[0])||!Number.isFinite(r[1])||r[0]<now-366*DAY||r[0]>now)continue;
  if(r[0]<now-8*DAY)daily.set(Math.floor(r[0]/DAY),r);else recent.push(r);
 }
 return [...daily.values(),...recent].sort((a,b)=>a[0]-b[0]);
}
export function createEquityHistory(storage){
 let points=[];try{const saved=JSON.parse(storage.getItem(STORAGE_KEY)||'[]');if(Array.isArray(saved))points=pruneHistory(saved,Date.now());}catch{}
 return {
  record(value,now=Date.now()){
   if(!Number.isFinite(value)||value<0)return;
   const last=points.at(-1);if(last&&now-last[0]<SAMPLE_INTERVAL)return;
   points=pruneHistory([...points,[now,value]],now);
   try{storage.setItem(STORAGE_KEY,JSON.stringify(points));}catch{}
  },
  points(){return points.slice()}
 }
}
export function recordedSeries(history,current,range,now=Date.now()){
 if(!Number.isFinite(current)||current<0)return null;
 const cutoff=startOfRange(range,now);
 const within=history.filter(p=>p[0]>=cutoff&&p[0]<now);
 // Use the nearest recorded observation at or after the cutoff, not an invented prior value.
 if(!within.length)return null;
 const first=within[0];
 // An identical observation can still establish a legitimate 0% change after a minute.
 if(now-first[0]<SAMPLE_INTERVAL&&Math.abs(current-first[1])<0.005)return null;
 const raw=[...within,[now,current]];
 const stride=Math.max(1,Math.ceil((raw.length-1)/150));
 const sampled=raw.filter((_,i)=>i===0||i===raw.length-1||i%stride===0);
 const full=first[0]-cutoff<=SAMPLE_INTERVAL;
 return {values:sampled.map(p=>p[1]),times:sampled.map(p=>p[0]),percent:first[1]>0?(current-first[1])/first[1]*100:null,
  label:full?'Recorded simulator equity':'Recorded simulator equity · partial history',illustrative:false,start:first[0]};
}
export function illustrativeSeries(range){
 const idx=Math.max(0,PORTFOLIO_RANGES.indexOf(range)),ends=[0.86,-1.24,4.72,8.35,16.28];
 let seed=113+idx*97;const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
 const change=ends[idx],noise=Math.max(1,Math.abs(change)*.58);
 const values=Array.from({length:145},(_,i)=>{const t=i/144;return 100+change*t+Math.sin(Math.PI*t)*(noise*(.32*Math.sin(i*.14+idx)+.14*Math.sin(i*.39)+.065*Math.cos(i*.82)+(random()-.5)*.13));});
 // Ensure the plotted endpoints exactly determine the displayed illustrative return.
 values[0]=100;values[values.length-1]=100+change;
 return {values,percent:(values.at(-1)-values[0])/values[0]*100,label:'Illustrative history · no recorded range yet',illustrative:true};
}
export function graphGeometry(data){
 const min=Math.min(...data.values),max=Math.max(...data.values),span=Math.max(max-min,Math.max(Math.abs(max),1)*.00015);
 const points=data.values.map((v,i)=>{
 const fraction=data.times?(data.times[i]-data.times[0])/(data.times.at(-1)-data.times[0]||1):i/(data.values.length-1);
 return [+(fraction*320).toFixed(2),+(72-(v-min)/span*64).toFixed(2)];
 });
 let line='M'+points[0].join(' ');
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],mid=(a[0]+b[0])/2;line+=' L'+b.join(' ');}
 return {line,fill:line+' L320 80 L0 80 Z',last:points.at(-1),color:data.percent!==null&&data.percent<0?'#ff7389':'#51edbc'};
}

