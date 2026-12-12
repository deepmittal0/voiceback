// An explicit save records one self-report per local calendar day on this client.
export const feelings=["Comfortable","Happy","Calm","Sad","Frustrated","Worried","Need a pause","Prefer not to say"];
export const diaryKey="voiceback.self-reports.v1";
const dateKey=(y,m,d)=>[y,String(m+1).padStart(2,"0"),String(d).padStart(2,"0")].join("-");
export function mountDiary(currentFeeling) {
  const el=id=>document.getElementById(id);
  let entries={}, offset=0, epoch=0, queue=Promise.resolve();
  const native=window.webkit?.messageHandlers?.privateDiary;
  const store=(action,value)=>native ? native.postMessage({action,...(value!==undefined?{value}:{})}) :
    action==="load" ? localStorage.getItem(diaryKey)||"{}" :
      action==="save" ? localStorage.setItem(diaryKey,value) : localStorage.removeItem(diaryKey);
  function operation(fn){const next=queue.then(fn);queue=next.catch(()=>{});return next;}
  const note=s=>el("diaryNote").textContent=s;
  function draw(){
    const today=new Date(), date=new Date(today.getFullYear(),today.getMonth()+offset,1);
    const year=date.getFullYear(),month=date.getMonth(), grid=el("monthGrid");
    el("monthName").textContent=date.toLocaleDateString(undefined,{month:"long",year:"numeric"});
    grid.replaceChildren();
    for(const day of ["Su","Mo","Tu","We","Th","Fr","Sa"]){const h=document.createElement("span");h.textContent=day;grid.append(h);}
    for(let n=0;n<date.getDay();n++)grid.append(document.createElement("span"));
    for(let d=1;d<=new Date(year,month+1,0).getDate();d++){
      const cell=document.createElement("span"),key=dateKey(year,month,d),value=entries[key];
      cell.textContent=String(d);cell.setAttribute("aria-label",key+(value?" "+value:""));
      if(value){cell.className="marked";cell.title=value;}
      grid.append(cell);
    }
    const list=el("monthEntries");list.replaceChildren();
    for(const [day,value] of Object.entries(entries).sort()){
      if(!day.startsWith(dateKey(year,month,1).slice(0,7)))continue;
      const item=document.createElement("li");item.textContent=day+" · "+value;list.append(item);
    }
  }
  function close(){epoch++;entries={};offset=0;el("diaryOpt").checked=false;el("diaryPanel").hidden=true;el("monthGrid").replaceChildren();el("monthEntries").replaceChildren();note("");}
  async function remove(){
    close();
    const ticket=epoch;
    try{await operation(()=>store("delete"));if(ticket===epoch)note("Saved check-ins deleted.");}
    catch{if(ticket===epoch)note("Storage unavailable. Deletion could not be verified.");}
  }
  el("diaryOpt").onchange=async()=>{
    if(!el("diaryOpt").checked){close();return;}
    const ticket=++epoch;
    try{
      const stored=JSON.parse(await operation(()=>store("load")));
      if(ticket!==epoch)return;
      if(!stored||Array.isArray(stored)||typeof stored!=="object")throw Error();
      entries=Object.fromEntries(Object.entries(stored).filter(([k,v])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&feelings.includes(v)).sort().slice(-366));
      el("diaryPanel").hidden=false;draw();note("Choose Save to record today's check-in.");
    }catch{if(ticket===epoch){close();note("Saved diary unavailable. Delete saved check-ins to reset.");}}
  };
  el("saveFeeling").onclick=async()=>{
    const value=currentFeeling();
    if(!el("diaryOpt").checked || !value || value==="Prefer not to say"){note("Choose a current feeling to save.");return;}
    const ticket=epoch;
    const now=new Date(),key=dateKey(now.getFullYear(),now.getMonth(),now.getDate());
    try{
      await operation(async()=>{
        if(ticket!==epoch)return;
        const next=Object.fromEntries(Object.entries({...entries,[key]:value}).sort().slice(-366));
        await store("save",JSON.stringify(next));if(ticket!==epoch)return;
        entries=next;offset=0;draw();note("Saved today's self-report on this device.");
      });
    }catch{if(ticket===epoch)note("Could not save on this device.");}
  };
  el("deleteDiary").onclick=remove;
  el("prevMonth").onclick=()=>{offset--;draw();};
  el("nextMonth").onclick=()=>{offset++;draw();};
  return close;
}
