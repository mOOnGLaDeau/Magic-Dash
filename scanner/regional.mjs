import {read} from "./catalog.mjs";
import {plain} from "./feed.mjs";
import {scanLocator,brisbaneQuery,commanderFormat} from "./locator.mjs";

const venues=[
  ["Good Games Strathpine",/good games.*strathpine|strathpine.*good games/i],
  ["Vault Games Clayfield",/vault.*clayfield|clayfield.*vault/i],
  ["Vault Games Brisbane City",/vault.*brisbane city/i],
  ["MTG MATE Banyo",/mtg\s*mate/i],
  ["Raptor Games Wynnum",/raptor games/i],
  ["CTC Games Sumner",/ctc games/i],
  ["Playmantis Annerley",/playmantis/i]
];
const sources=[
  ["TavernFinder","https://tavernfinder.com/en/venues/good-games-strathpine","Good Games Strathpine"],
  ["StayHappening","https://stayhappening.com/e/mtg-anz-super-series-cycle-15-four-slot-rcq-E2IT071M7UF","Good Games Strathpine"],
  ["Oazis","https://oazis.app/en/whats-on/clayfield",""],
  ["MTG MATE","https://www.mtgmate.com.au/pages/event-centre","MTG MATE Banyo"],
  ["TryBooking","https://www.trybooking.com/book/search?aid=253083","MTG MATE Banyo"],
  ["Raptor Games","https://raptorgames.com/pages/brisbane-events","Raptor Games Wynnum"],
  ["ANZ Super Series","https://anzmtg.com.au/cycle15/store-events/?state=QLD",""]
];
const norm=s=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const venueName=s=>venues.find(([,re])=>re.test(s))?.[0];
const priority=name=>["TryBooking","MTG MATE","Raptor Games","Vault Games","Good Games","Playmantis","ANZ Super Series","Wizards","TavernFinder","Oazis","StayHappening"].indexOf(name);
function type(s){
  const commander=commanderFormat(s);
  if(commander)return commander==="cEDH"?"Competitive Commander (cEDH)":"Casual Commander";
  if (/\b(rcqs?|regional championship qualifiers?|(?:anz (?:mtg )?super series|store) qualifier)\b/i.test(s)) return "Regional Championship Qualifier";
  if (/\bstore champ(?:s|ionships?)\b/i.test(s)) return "Store Championship";
  if (/\bstandard showdown\b/i.test(s)) return "Standard Showdown";
}
const dateOf=row=>row.date || new Date(Date.parse(row.start)+36000000).toISOString().slice(0,10);
function listing(title,venue,when,url,source,day){
  const kind=type(title);
  const commander=commanderFormat(title);
  const formats=commander?[commander]:["Standard","Pioneer","Modern","Legacy","Sealed","Commander"].filter(f=>new RegExp("\\b"+f+"\\b","i").test(title));
  if (!kind || !venue || formats.length!==1 || !when || !/^https:\/\//.test(url)) return;
  const date=when.slice(0,10);
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(when)) || date<day) return;
  const timed=when.length>10;
  return {id:"regional-"+encodeURIComponent(url)+"-"+date,title,kind,venue,format:formats[0],scope:"local",category:(kind==="Standard Showdown" || formats[0]==="Commander")?"Casual":"Competitive",...(timed?{start:when}:{date}),url,source,discoveredOn:day};
}
export function pageEvents(html,[source,base,fixed],day){
  const rows=[];
  function add(title,place,when,href,registration){
    if (!href) return;
    let url; try {url=new URL(href.replaceAll("&amp;","&"),base)} catch {return}
    const venue=venueName(place) || fixed;
    const row=listing(title,venue,when,url.href,source,day);
    if(row)rows.push({...row,...(registration?{registration}:{})});
  }
  function visit(x){
    if(Array.isArray(x)){x.forEach(visit);return}
    if(!x || typeof x!=="object")return;
    if(x["@graph"])visit(x["@graph"]);
    if(![].concat(x["@type"]||[]).some(t=>/Event$/.test(t)) || /Cancelled|Postponed/i.test(x.eventStatus||""))return;
    let when=x.startDate;
    if(typeof when!=="string")return;
    if(/T/.test(when) && !/(Z|[+-]\d\d:\d\d)$/i.test(when))when+="+10:00";
    const title=x.name || "";
    const declared=plain(String(x.description || "")).match(/\bFormat\s*:\s*(Standard|Pioneer|Modern|Legacy|Sealed|Competitive Commander|Commander|cEDH|EDH)\b/i)?.[1];
    const offer=[].concat(x.offers || []).find(o=>typeof o?.url==="string" && /^https:\/\/(?:www\.)?(?:trybooking\.com|mtgmate\.com\.au|raptorgames\.com|vaultgames\.com\.au|goodgames\.com\.au)\//i.test(o.url));
    add(title+(declared?" · "+declared:""),x.location?.name || title,when,x.url || base,offer?.url);
  }
  for(const [,data] of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{visit(JSON.parse(data))}catch{}
  }
  for(const [,href,body] of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const label=plain(body);
    if(!type(label) || /pok.mon|lorcana|yu-gi-oh/i.test(label))continue;
    const date=(label+" "+href).match(/\b(20\d\d-\d\d-\d\d)\b/)?.[1];
    if(!date)continue;
    const clock=label.match(/\b(\d{1,2}):(\d\d)\s*(AM|PM)?/i);
    const hour=clock && (clock[3]?Number(clock[1])%12+(/pm/i.test(clock[3])?12:0):Number(clock[1]));
    add(label,label,clock?date+"T"+String(hour).padStart(2,"0")+":"+clock[2]+":00+10:00":date,href);
  }
  return rows;
}
async function scanPage(spec,day){
  const [source,base]=spec;
  const html=await (await read(base,{signal:AbortSignal.timeout(18000)})).text();
  const rows=pageEvents(html,spec,day);
  if(source!=="ANZ Super Series")return rows;
  const payload=html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const calendar=JSON.parse(payload).props.pageProps.upcomingEventsResponse;
  for(const event of calendar.results){
    const venue=venueName(event.store?.name || "");
    if(!venue || !event.slug || !event.date || !event.format)continue;
    const date=new Date(Date.parse(event.date)+36000000).toISOString().slice(0,10);
    const row=listing("RCQ "+event.name,venue,date,new URL(event.slug+"/",base).href,source,day);
    if(row)rows.push(row);
  }
  return rows;
}
function canonicalLink(value){
  try{
    const url=new URL(value);
    url.hash="";
    for(const key of [...url.searchParams.keys()])if(/^(utm_|fbclid$|gclid$)/i.test(key))url.searchParams.delete(key);
    url.searchParams.sort();
    return url.href.replace(/\/$/,"");
  }catch{return ""}
}
function eventRefs(row){
  return [row.url,row.registration].map(canonicalLink).filter(url=>url &&
    /[?&]eventId=[\w-]+|\/events?\/(?:landing\/)?[\w-]+(?:\/|$|\?)|\/products\/[\w-]+/i.test(url));
}
function sessions(group){
  const buckets=[];
  for(const row of [...group].sort((a,b)=>Number(Boolean(b.start))-Number(Boolean(a.start)))){
    const refs=eventRefs(row);
    const linked=buckets.filter(bucket=>bucket.some(other=>eventRefs(other).some(ref=>refs.includes(ref))));
    const sameTime=row.start?buckets.filter(bucket=>bucket.some(other=>other.source!==row.source && other.start && Date.parse(other.start)===Date.parse(row.start) && (norm(other.title)===norm(row.title) || type(row.title) && type(row.title)===type(other.title)))):[];
    let match=linked.length===1?linked[0]:sameTime.length===1?sameTime[0]:undefined;
    if(!match && !row.start){
      const titled=buckets.filter(bucket=>bucket.some(other=>norm(other.title)===norm(row.title)));
      if(titled.length===1)match=titled[0];
      else if(buckets.length===1)match=buckets[0];
      else if(buckets.length>1)continue; // An undated-time mention cannot establish a third session.
    }
    if(match)match.push(row);
    else buckets.push([row]);
  }
  return buckets;
}
export function mergeEvents(rows,old=[]){
  const groups=new Map();
  const usedIds=new Set();
  const competitiveRefs=new Set();
  const localRef=(row,ref)=>[dateOf(row),norm(venueName(row.venue)||row.venue),ref].join("|");
  for(const row of rows){
    if(commanderFormat([row.format,row.title].join(" "))==="cEDH"){
      for(const ref of eventRefs(row))competitiveRefs.add(localRef(row,ref));
    }
  }
  for(const original of rows){
    let format=original.format;
    if(format==="Commander" && eventRefs(original).some(ref=>competitiveRefs.has(localRef(original,ref))))format="cEDH";
    const kind=type([format,original.kind,original.title].join(" ")) || original.kind || "Store event";
    if(!kind)continue;
    const row={...original,format,kind};
    if(format==="Commander" || format==="cEDH")row.category=format==="cEDH"?"Competitive":"Casual";
    const key=[norm(venueName(row.venue)||row.venue),dateOf(row),row.format,type(row.kind+" "+row.title)].join("|");
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  const result=[];
  for(const group of groups.values()){
    for(const bucket of sessions(group)){
      bucket.sort((a,b)=>priority(a.source)-priority(b.source));
      const first=bucket[0],timed=bucket.find(r=>r.start);
      const previous=old.find(e=>!usedIds.has(e.id) && e.format===first.format && dateOf(e)===dateOf(first) &&
        bucket.some(r=>e.id===r.id || eventRefs(r).some(ref=>e.sources?.some(s=>canonicalLink(s.url)===ref))));
      const sources=[...new Map(bucket.map(r=>[canonicalLink(r.url),{name:r.source,url:r.url}])).values()];
      const registration=bucket.find(r=>r.registration)?.registration;
      let id=previous?.id || bucket.find(r=>r.source==="Wizards")?.id || first.id;
      if(usedIds.has(id))id+="-"+encodeURIComponent([first.format,first.venue,timed?.start || first.date].join("|"));
      usedIds.add(id);
      result.push({...first,registration,...(timed?{start:timed.start,date:undefined}:{}),id,discoveredOn:previous?.discoveredOn || first.discoveredOn,sources});
    }
  }
  return result;
}
export async function regionalFeed(data,day,cached){
  const issues=[], old=cached?.events || [];
  const scans=[["Wizards",async()=>{
    const map=new Map();await scanLocator(map,day,brisbaneQuery,"50");
    return [...map.values()].map(r=>({...r,source:"Wizards"}));
  }],...sources.map(spec=>[spec[0],()=>scanPage(spec,day)])];
  const rows=(await Promise.all(scans.map(async([name,scan])=>{
    try{return await scan()}catch(error){
      issues.push(name+" unavailable ("+(error.name==="TimeoutError"?"timed out":error.message)+")");
      return old.filter(r=>dateOf(r)>=day).flatMap(r=>(r.sources||[]).filter(s=>s.name===name).map(s=>({...r,source:name,url:s.url})));
    }
  }))).flat();
  const local=await data.get("events","json");
  for(const row of local?.events||[]){
    const venue=venueName(row.venue);
    if(!venue || !row.start || dateOf(row)<day)continue;
    const source=row.id.startsWith("scan-vault-")?"Vault Games":row.id.startsWith("goodgames-")?"Good Games":row.id.startsWith("playmantis-")?"Playmantis":undefined;
    if(source && type([row.format,row.title,row.kind].join(" ")))rows.push({...row,venue,source});
  }
  return {locator:"brisbane50",checkedAt:new Date().toISOString(),partial:!!issues.length,issues,events:mergeEvents(rows,old)};
}
