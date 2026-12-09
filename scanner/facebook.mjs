import {read} from "./catalog.mjs";
import {plain} from "./feed.mjs";

export const facebookPages=[
  ["Brisbane Facebook group","groups/865383531800243"],
  ["MTG MATE","mtgmate"],
  ["Let's Play Games Events","letsplaygamesevents"],
  ["Good Games Strathpine","GoodGamesStrathpine"],
  ["Raptor Games","raptorgamestcc"]
];

export function announcements(results,path){
  const posts=new Map();
  for(const hit of results){
    let url;
    try { url=new URL(hit.url); } catch { continue; }
    if(!["www.facebook.com","facebook.com","m.facebook.com"].includes(url.hostname))continue;
    const route=url.pathname.toLowerCase();
    const prefix="/"+path.toLowerCase()+"/";
    if(!route.startsWith(prefix) || !/^(?:posts|permalink)\/[a-z0-9]+\/?$/i.test(route.slice(prefix.length)))continue;
    const title=plain(hit.title || "");
    const excerpt=plain(hit.description || "");
    const words=title+" "+excerpt;
    if(!/\b(?:standard showdown|store championship|regional championship qualifier|rcq|super series qualifier|cedh|edh|commander)\b/i.test(words))continue;
    if(path==="letsplaygamesevents" && !/\b(?:brisbane|banyo|wynnum|sumner|strathpine|clayfield|annerley|geebung|ipswich|logan)\b/i.test(words))continue;
    const link="https://www.facebook.com"+url.pathname.replace(/\/$/,"");
    posts.set(link,{title,url:link});
  }
  return [...posts.values()];
}

export async function facebookNews(data,key){
  if(!key)return {status:"manual",posts:[]};
  const cacheKey="facebook:brisbane:posts:v2";
  const previous=await data.get(cacheKey,"json");
  if(previous && Date.now()-Date.parse(previous.checkedAt)<(previous.status==="partial"?3600000:86400000))return previous;
  const posts=[];
  let partial=false;
  for(const [name,path] of facebookPages){
    try {
      const params=new URLSearchParams({q:"site:facebook.com/"+path+' ("Standard Showdown" OR "Store Championship" OR "RCQ" OR "Regional Championship Qualifier" OR "cEDH" OR "Commander" OR "EDH")',country:"AU",count:"10",freshness:"pm"});
      const body=await (await read("https://api.search.brave.com/res/v1/web/search?"+params,{headers:{"X-Subscription-Token":key}})).json();
      if(body.type!=="search" && !Array.isArray(body.web?.results))throw Error("Invalid search response");
      posts.push(...announcements(body.web?.results || [],path).map(post=>({...post,name})));
    }catch{
      partial=true;
      posts.push(...(previous?.posts || []).filter(post=>post.name===name));
    }
  }
  const result={checkedAt:new Date().toISOString(),status:partial?"partial":"checked",posts};
  await data.put(cacheKey,JSON.stringify(result),{expirationTtl:7*86400});
  return result;
}
