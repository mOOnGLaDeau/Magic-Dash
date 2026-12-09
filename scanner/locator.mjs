import {read} from "./catalog.mjs";

const locator = "https://locator.wizards.com";
export const brisbaneQuery = "Brisbane, QLD 4000, Australia";
const supported = ["Standard","Pioneer","Modern","Legacy","Commander","Sealed","7-Point Highlander"];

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
  const title = raw.title || "";
  const label = raw.eventFormat?.name || "";
  const kind = program(raw);
  const commander = commanderFormat([title,label,...(raw.tags || []).map(t=>t?.name || t)].join(" "));
  const format = (commander==="cEDH" && commander) || supported.find(name=>new RegExp("\\b"+name+"\\b","i").test(label.replace(/[_-]/g," "))) || commander ||
    supported.find(name=>name.toLowerCase()===label.toLowerCase()) ||
    supported.find(name=>new RegExp("\\b"+name.replaceAll("-","[- ]")+"\\b","i").test(title)) ||
    (/\bedh\b/i.test(title+" "+label) ? "Commander" : kind==="Standard Showdown" ? "Standard" : null);
  const start = new Date(raw.scheduledStartTime);
  if (!format || !title || !raw.id || !raw.organization?.name || !raw.scheduledStartTime || !Number.isFinite(+start)) return;
  const local = new Date(+start+36000000).toISOString().slice(0,19);
  if (local.slice(0,10)<day) return;
  const tournament = /rcq|qualifier|championship|tournament|league/i.test([title,...(raw.tags || [])].join(" "));
  const casual = format==="Commander" || (format!=="cEDH" && /\b(?:casual|social)\b/i.test(title));
  return {id:"wizards-"+raw.id,title,format,venue:raw.organization.name,scope:"local",category:casual?"Casual":"Competitive",
    kind:kind || (/\b(?:fnm|friday night magic|standard showdown|weekly)\b/i.test([title,...(raw.tags || [])].join(" ").replaceAll("_"," ")) ? "Weekly play" : tournament?"Tournament":"Store event"),start:local+"+10:00",discoveredOn:day,
    url:locator+"/search?searchType=magic-events&eventId="+encodeURIComponent(raw.id)};
}

export async function scanLocator(saved,day,query=brisbaneQuery,distance="50") {
  const {decode} = await import("turbo-stream");
  for (let page=1;;page++) {
    const params = new URLSearchParams({query,searchType:"magic-events",sortBy:"date",sortDirection:"Asc",distance,page:String(page),pageSize:"100"});
    const response = await read(locator+"/search.data?"+params);
    const {value,done} = await decode(response.body);
    await done;
    const route = Object.keys(value).find(key=>key.endsWith(").search"));
    const batch = value[route]?.data?.events?.advancedSearchEvents;
    if (!Array.isArray(batch?.events) || !Number.isFinite(batch.pageInfo?.totalResults) || !(batch.pageInfo.pageSize>0)) throw Error("Unrecognised locator response");
    for (const raw of batch.events) {
      const event = locatorEvent(raw,day);
      if (!event) continue;
      event.discoveredOn = saved.get(event.id)?.discoveredOn || day;
      saved.set(event.id,event);
    }
    if (page*batch.pageInfo.pageSize>=batch.pageInfo.totalResults) return;
    if (!batch.events.length || batch.pageInfo.page!==page) throw Error("Incomplete locator results on page "+page);
  }
}
