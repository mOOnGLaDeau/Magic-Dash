import {read} from "./catalog.mjs";

const locator = "https://locator.wizards.com";
export const brisbaneQuery = "Brisbane, QLD 4000, Australia";
const supported = ["Standard","Pioneer","Modern","Legacy","Commander","Booster Draft","Pauper","Vintage","Pauper Commander","Sealed","7-Point Highlander"];

function program(raw) {
  const labels = [raw.eventType,raw.eventTemplate,raw.title,...(raw.tags || [])].map(x=>typeof x==="string"?x:x?.name || "").join(" ").replace(/[_-]/g," ");
  if (/\b(?:regional championship qualifiers?|rcqs?|anz super series.*qualifier)\b/i.test(labels)) return "Regional Championship Qualifier";
  if (/\bstore champ(?:s|ionships?)\b/i.test(labels)) return "Store Championship";
  if (/\bstandard showdown\b/i.test(labels)) return "Standard Showdown";
  return "";
}

export function commanderFormat(text) {
  const words = text.replaceAll("_"," ").replaceAll("-"," ");
  if (/\b(?:cedh|competitive\s+(?:commander|edh))\b/i.test(words)) return "cEDH";
  if (/\b(?:commander|edh)\b/i.test(words)) return "Commander";
  return "";
}

export function locatorEvent(raw, day) {
  if (raw.isOnline || /cancelled|canceled/i.test(raw.status || "")) return;
  const title = raw.title || "";
  const label = raw.eventFormat?.name || "";
  const kind = program(raw);
  const commander = commanderFormat([title,label,...(raw.tags || []).map(t=>t?.name || t)].join(" "));
  const named = supported.find(name=>name.toLowerCase()===label.toLowerCase());
  const titleFormat = supported.find(name=>new RegExp("\\b"+name.replaceAll("-","[- ]")+"\\b","i").test(title));
  const specific = label && !/^(?:other|unknown|constructed|limited)$/i.test(label);
  const format = commander==="cEDH" ? commander : named || (specific ? label.trim() : commander || titleFormat ||
    (kind==="Standard Showdown" ? "Standard" : label.trim() || "Unspecified"));
  const start = new Date(raw.scheduledStartTime);
  if (!format || !title || !raw.id || !raw.organization?.name || !raw.scheduledStartTime || !Number.isFinite(+start)) return;
  const local = new Date(+start+36000000).toISOString().slice(0,19);
  if (local.slice(0,10)<day) return;
  const tournament = /rcq|qualifier|championship|tournament|league/i.test([title,...(raw.tags || [])].join(" "));
  const competitive = /^(competitive|professional)$/i.test(raw.rulesEnforcementLevel) || format==="cEDH" || /qualifier|championship|win[- ]a[- ](?:box|case)|competitive tournament/i.test(kind+" "+title);
  return {id:"wizards-"+raw.id,title,format,venue:raw.organization.name,scope:"local",category:competitive?"Competitive":"Casual",
    kind:kind || (/\b(?:fnm|friday night magic|standard showdown|weekly)\b/i.test([title,...(raw.tags || [])].join(" ").replaceAll("_"," ")) ? "Weekly play" : tournament?"Tournament":"Store event"),start:local+"+10:00",discoveredOn:day,
    url:locator+"/search?searchType=magic-events&eventId="+encodeURIComponent(raw.id)};
}

export async function scanLocator(saved,day,query=brisbaneQuery,distance="50") {
  const {decode} = await import("turbo-stream");
  async function readPage(page) {
    const params = new URLSearchParams({query,searchType:"magic-events",sortBy:"date",sortDirection:"Asc",distance,unit:"mi",pageSize:"50",page:String(page)});
    const response = await read(locator+"/search.data?"+params);
    const {value,done} = await decode(response.body);
    await done;
    const route = Object.keys(value).find(key=>key.endsWith(").search"));
    const batch = value[route]?.data?.events?.advancedSearchEvents;
    if (!Array.isArray(batch?.events) || !Number.isFinite(batch.pageInfo?.totalResults) || !(batch.pageInfo.pageSize>0)) throw Error("Unrecognised locator response");
    if (batch.pageInfo.page!==page-1) throw Error("Unexpected locator page "+page);
    for (const raw of batch.events) {
      if (Number.isFinite(raw.distance) && raw.distance>Number(distance)*1609.344) continue;
      const event = locatorEvent(raw,day);
      if (!event) continue;
      event.discoveredOn = saved.get(event.id)?.discoveredOn || day;
      saved.set(event.id,event);
    }
    if (!batch.events.length && page*batch.pageInfo.pageSize<batch.pageInfo.totalResults) throw Error("Incomplete locator results on page "+page);
    return Math.ceil(batch.pageInfo.totalResults/batch.pageInfo.pageSize);
  }
  const pages = await readPage(1);
  for (let first=2;first<=pages;first+=4) {
    await Promise.all(Array.from({length:Math.min(4,pages-first+1)},(_,index)=>readPage(first+index)));
  }
}
