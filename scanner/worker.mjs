import {cardKey,validCard,scanOffers} from "./catalog.mjs";
import {refreshFeed} from "./feed.mjs";
import {refreshEvents} from "./events.mjs";

import {brisbaneQuery,scanLocator} from "./locator.mjs";
import {scanGoodGames} from "./goodgames.mjs";

const watchPrefix="watch:";
const resultPrefix="result:";
const complete=new Set(["checked","limited coverage"]);

export function watchResult(scan,previous) {
  const known={...previous?.known};
  const fresh=[];
  for (const {store,status} of scan.sources) {
    if (!complete.has(status)) continue;
    const ids=new Set(known[store] || []);
    for (const offer of scan.offers.filter(item=>item.store===store)) {
      if (Object.hasOwn(known,store) && !ids.has(offer.id)) fresh.push(offer);
      ids.add(offer.id);
    }
    known[store]=[...ids].slice(-1500);
  }
  return {checkedAt:scan.checkedAt,known,newOffers:fresh.sort((a,b)=>a.price-b.price),sources:scan.sources};
}

function authorized(request,key) {
  const token=request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token || token.length!==key.length) return false;
  let different=0;
  for (let i=0;i<token.length;i++) different|=token.charCodeAt(i)^key.charCodeAt(i);
  return different===0;
}

async function watches(data) {
  const {keys}=await data.list({prefix:watchPrefix});
  return keys.map(({name,metadata})=>({id:name.slice(watchPrefix.length),...metadata})).filter(item=>validCard(item.card));
}

async function refreshWatches(env) {
  const data=env.DASH_DATA;
  for (const {id,card,generation} of await watches(data)) {
    const key=resultPrefix+id+":"+generation;
    const previous=await data.get(key,"json");
    const scan=await scanOffers(card,env);
    await data.put(key,JSON.stringify(watchResult(scan,previous)),{expirationTtl:30*86400});
  }
}

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    const origin=request.headers.get("Origin");
    const headers={"Vary":"Origin","Cache-Control":"no-store"};
    if (origin && (env.DASH_ORIGINS || "https://moongladeau.github.io").split(",").map(s=>s.trim()).includes(origin)) {
      Object.assign(headers,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, PUT, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type"});
    }
    const json=(body,status=200)=>Response.json(body,{status,headers});
    if (origin && !headers["Access-Control-Allow-Origin"]) return json({error:"Origin not allowed"},403);
    if (request.method==="OPTIONS") return new Response(null,{status:204,headers});
    const data=env.DASH_DATA;
    try {
      if (request.method==="GET" && url.pathname==="/api/feed") return json(await data.get("feed","json") || {});
      if (request.method==="GET" && url.pathname==="/api/events") {
        if (url.searchParams.get("locator")==="brisbane50") {
          const key="locator:brisbane:50:v1";
          const cached=await data.get(key,"json");
          if (cached && Date.now()-Date.parse(cached.checkedAt)<3600000) return json(cached);
          const checkedAt=new Date().toISOString();
          const day=new Date(Date.now()+36000000).toISOString().slice(0,10);
          const rows=new Map();
          try { await scanLocator(rows,day,brisbaneQuery,"50"); }
          catch (error) {
            if (!cached) throw error;
            return json({...cached,partial:true,issues:["Wizards Event Locator unavailable; showing the previous scan"]});
          }
          const previous=new Map((cached?.events || []).map(row=>[row.id,row.discoveredOn]));
          const events=[...rows.values()].filter(row=>["Store Championship","Regional Championship Qualifier","Standard Showdown"].includes(row.kind))
            .map(row=>({...row,discoveredOn:previous.get(row.id) || day}));
          const feed={locator:"brisbane50",checkedAt,events};
          await data.put(key,JSON.stringify(feed),{expirationTtl:7*86400});
          return json(feed);
        }
        if (!url.searchParams.has("city")) return json(await data.get("events","json") || {});
        const region = Object.fromEntries(["city","region","postcode","country"].map(k=>[k,(url.searchParams.get(k)||"").trim()]));
        if (!region.city || !/^[A-Z]{2}$/.test(region.country) || Object.values(region).some(v=>v.length>100)) return json({error:"Invalid region"},400);
        const key = "region:"+JSON.stringify(region);
        const cached = await data.get(key,"json");
        if (cached) return json(cached);
        const query = [region.city,region.region,region.postcode,new Intl.DisplayNames(["en"],{type:"region"}).of(region.country)].filter(Boolean).join(", ");
        const day = new Date().toISOString().slice(0,10);
        const rows = new Map();
        const issues = [];
        if (region.country==="AU" && (/\bbrisbane\b/i.test(region.city) || /^4[01]\d{2}$/.test(region.postcode))) {
          const brisbane = await data.get("events","json");
          for (const row of brisbane?.events || []) {
            if (/^(scan-vault-|playmantis-)/.test(row.id) && row.start.slice(0,10)>=day) rows.set(row.id,row);
          }
        }
        await Promise.all([scanLocator(rows,day,query).catch(()=>issues.push("Wizards Event Locator unavailable")),region.country==="AU" && scanGoodGames(rows,day,region).catch(()=>issues.push("Good Games calendar unavailable"))]);
        const feed = {region,checkedAt:new Date().toISOString(),partial:!!issues.length,issues,events:[...rows.values()].map(row=>({...row,country:region.country}))};
        await data.put(key,JSON.stringify(feed),{expirationTtl:issues.length?300:3600});
        return json(feed);
      }
      const offersRequest=request.method==="GET" && url.pathname==="/api/offers";
      if (!offersRequest && url.pathname!=="/api/watch") return json({error:"Unknown route"},404);
      const key=typeof env.WATCH_KEY==="string" ? env.WATCH_KEY.trim() : "";
      if (key.length<24) return json({error:"The deployed scanner needs a WATCH_KEY secret of at least 24 characters."},503);
      if (!authorized(request,key)) return json({error:"The entered key does not match the deployed scanner key."},401);
      if (offersRequest) {
        const card=url.searchParams.get("card");
        return validCard(card)?json(await scanOffers(card.trim(),env)):json({error:"Enter a card name."},400);
      }
      if (request.method==="GET") {
        const results=await Promise.all((await watches(data)).map(async ({id,card,generation})=>{
          const result=await data.get(resultPrefix+id+":"+generation,"json");
          return {card,checkedAt:result?.checkedAt,newOffers:result?.newOffers || [],sources:result?.sources || []};
        }));
        return json({watches:results.sort((a,b)=>a.card.localeCompare(b.card))});
      }
      if (request.method!=="PUT") return json({error:"Method not allowed"},405);
      const body=await request.json().catch(()=>null);
      if (!validCard(body?.card) || typeof body.watch!=="boolean") return json({error:"Invalid watch request"},400);
      const card=body.card.trim();
      const id=cardKey(card);
      if (!body.watch) await data.delete(watchPrefix+id);
      else {
        const current=await watches(data);
        if (current.some(item=>item.id===id)) return json({card});
        if (current.length>=10) return json({error:"The scanner watchlist holds up to 10 cards."},409);
        await data.put(watchPrefix+id,"1",{metadata:{card,generation:crypto.randomUUID()}});
      }
      return json({card});
    } catch (error) {
      console.error(error);
      return json({error:"Scanner temporarily unavailable. Try again later."},503);
    }
  },
  async scheduled(_controller,env) {
    const failures=[];
    try { await refreshFeed(env.DASH_DATA); } catch (error) { failures.push(error); }
    try { await refreshEvents(env.DASH_DATA); } catch (error) { failures.push(error); }
    try { await refreshWatches(env); } catch (error) { failures.push(error); }
    if (failures.length) throw new AggregateError(failures,"Scheduled scan partially failed");
  }
};
