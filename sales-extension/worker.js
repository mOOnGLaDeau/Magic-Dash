import {capture} from "./capture.js";
import {previewPost} from "./detail.js";
const settings=async()=>(await chrome.storage.local.get("config")).config||{groups:[]};
let running;
async function schedule(){
 const config=await settings();
 if(config.auto&&config.groups.length){if(!await chrome.alarms.get("sales"))await chrome.alarms.create("sales",{periodInMinutes:10});}
 else await chrome.alarms.clear("sales");
}
async function readTab(url,func,args=[]){
 const tab=await chrome.tabs.create({url,active:false});
 try{
  for(let n=0;n<45;n++){
   const state=await chrome.tabs.get(tab.id);
   if(state.status==="complete"&&state.url?.startsWith("https://www.facebook.com/groups/")){
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func,args});
    if(result.error)throw Error(result.error);
    return result;
   }
   await new Promise(r=>setTimeout(r,450));
  }
  throw Error("Group did not load. Check Facebook sign-in.");
 }finally{await chrome.tabs.remove(tab.id).catch(()=>{});}
}
async function scan(){
 const config=await settings();
 if(!config.groups.length)throw Error("Choose your groups in Settings first.");
 for(const group of config.groups){
  const key="feed:"+group.url,old=(await chrome.storage.local.get(key))[key]||{posts:[]};
  try{
   const started=Date.now(),result=await readTab(group.url+"?sorting_setting=CHRONOLOGICAL",capture);
   const posts=new Map(old.posts.map(p=>[p.id,p])),fresh=[];
   const linkedSnapshots=new Set([...posts.values(),...result.posts].filter(p=>!p.groupOnly).map(p=>p.snapshotId).filter(Boolean));
   for(const p of result.posts){
    if(p.groupOnly && linkedSnapshots.has(p.id))continue;
    if(!p.groupOnly && p.snapshotId)posts.delete(p.snapshotId);
    const prior=posts.get(p.id);
    if(!p.groupOnly&&!prior&&old.baseline&&p.time>=old.baseline)fresh.push(p);
    posts.set(p.id,{...prior,...p,firstSeen:prior?.firstSeen||started,author:p.author||prior?.author||"",text:p.text||prior?.text||"",time:prior?.time??p.time,group:group.name});
   }
   const missing=[...posts.values()].filter(p=>!p.groupOnly&&!p.text&&!p.detailPhoto&&/^https:\/\/www\.facebook\.com\/groups\/[^/]+\/(?:posts|permalink)\/\w+\/?$/.test(p.url)&&(!p.previewChecked||started-p.previewChecked>86400000));
   missing.sort((a,b)=>(b.time||b.firstSeen||0)-(a.time||a.firstSeen||0));
   for(const post of missing.slice(0,3)){
    post.previewChecked=started;
    try{
     const detail=await readTab(post.url,previewPost,[post.id]);
     if(detail.text)post.text=detail.text;
     if(detail.author)post.author=detail.author;
     if(detail.photo)post.detailPhoto=detail.photo;
    }catch{/* Retain the original link if the individual page is unavailable. */}
   }
   await chrome.storage.local.set({[key]:{posts:[...posts.values()].sort((a,b)=>b.time-a.time||(b.firstSeen||0)-(a.firstSeen||0)).slice(0,250),baseline:old.baseline||(result.posts.length?started:null),checked:Date.now(),warning:result.warning}});
   if(config.alerts&&fresh.length){
    const target=fresh.length===1?fresh[0].url:"https://magicdash.app/#sales";
    await chrome.notifications.create(target,{type:"basic",iconUrl:"icon.png",title:group.name,message:fresh.length===1?(fresh[0].text||"New group post").slice(0,120):fresh.length+" new posts"});
   }
  }catch(e){const current=(await chrome.storage.local.get(key))[key]||old;await chrome.storage.local.set({[key]:{...current,warning:e.message}});}
 }
}
function refresh(){return running??=(scan().finally(()=>{running=null}));}
async function respond(action){
 if(action==="settings"){await chrome.runtime.openOptionsPage();return {};}
 if(action==="schedule"){await schedule();return {};}
 if(action==="refresh")await refresh();
 const config=await settings(),data=await chrome.storage.local.get(config.groups.map(g=>"feed:"+g.url));
 return {posts:config.groups.flatMap(g=>data["feed:"+g.url]?.posts||[]).sort((a,b)=>b.time-a.time||(b.firstSeen||0)-(a.firstSeen||0)||a.id.localeCompare(b.id)),groups:config.groups.map(g=>({name:g.name,checked:data["feed:"+g.url]?.checked,warning:data["feed:"+g.url]?.warning})),busy:!!running};
}
function handle(msg,sender,send){if(!["read","refresh","settings","schedule"].includes(msg?.action))return;respond(msg.action).then(send,e=>send({error:e.message}));return true;}
chrome.runtime.onMessage.addListener(handle);
chrome.runtime.onMessageExternal.addListener((m,s,r)=>{if(s.url&&new URL(s.url).origin==="https://magicdash.app"&&m.action!=="schedule")return handle(m,s,r);});
chrome.notifications.onClicked.addListener(id=>{if(id.startsWith("https://www.facebook.com/groups/")||id==="https://magicdash.app/#sales")chrome.tabs.create({url:id});});
chrome.alarms.onAlarm.addListener(a=>{if(a.name==="sales")return refresh();});
chrome.runtime.onStartup.addListener(schedule);
chrome.runtime.onInstalled.addListener(details=>{schedule();if(details.reason==="install")chrome.runtime.openOptionsPage();});
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:chrome.runtime.getURL("viewer.html")}));
