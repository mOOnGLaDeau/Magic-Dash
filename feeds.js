(() => {
  "use strict";
  const seededOnline = [
    {title:"Standard League",format:"Standard",type:"MTGO League",date:"2026-11-08",url:"https://www.mtgo.com/decklist/standard-league-2026-11-0811129"},
    {title:"Modern Challenge 32",format:"Modern",type:"MTGO Challenge",date:"2026-11-08",url:"https://www.mtgo.com/decklist/modern-challenge-32-2026-11-0812857691"},
    {title:"Legacy Challenge 16",format:"Legacy",type:"MTGO Challenge",date:"2026-11-08",url:"https://www.mtgo.com/decklist/legacy-challenge-16-2026-11-0812857693"}
  ];
  const seededPaper = [
    {title:"Bazaar of Boxes Series 20 · CardCon",format:"Legacy",type:"Paper",date:"2026-11-07",url:"https://mtgdecks.net/Legacy/bazaar-of-boxes-series-20-legacy-main-event-cardcon-2026-edition-tournament-278443"}
  ];
  const escape = value => String(value ?? "").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const keyFor = value => value.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const time = value => dateFormat(value,{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
  const validUrl = value => {
    try { const url=new URL(value); return url.protocol==="https:" && !url.username && !url.password ? url.href : ""; }
    catch { return ""; }
  };
  const link = (url,label) => validUrl(url) ? '<a href="'+escape(validUrl(url))+'" target="_blank" rel="noopener noreferrer">'+escape(label)+'</a>' : escape(label);
  const read = (name,fallback) => {
    try { return JSON.parse(localStorage.getItem("magic-dash-"+name)) ?? fallback; }
    catch { return fallback; }
  };
  const defaultSettings={url:read("scanner",{url:""}).url,key:""};
  const publicScanner={url:"https://magic-dash-scanner.andrewjamespender.workers.dev"};
  async function api(path,options,connection) {
    const base=validUrl(connection.url);
    if (!base) throw new Error("Connect a scanner to use live results.");
    const headers={...options.headers};
    const response=await fetch(new URL(path,base),{signal:AbortSignal.timeout(90000),redirect:"error",...options,headers});
    const data=await response.json();
    if (!response.ok) throw new Error(data.error || "Scanner temporarily unavailable.");
    return data;
  }

  function mergeWatchlists(existing,incoming) {
    const cards=new Map(existing.map(card=>[keyFor(card),card]));
    for (const card of incoming) if (!cards.has(keyFor(card))) cards.set(keyFor(card),card);
    return [...cards.values()];
  }

  function recentTournaments(format) {
    const online=tools.feed.online || seededOnline;
    const paper=tools.feed.paper || seededPaper;
    const rows=[...online,...paper].filter(item=>item.format===format).sort((a,b)=>b.date.localeCompare(a.date));
    const last=tools.feed.checkedAt;
    const links=rows.map(item=>'<li><div>'+link(item.url,item.title)+'<small class="muted">'+escape(item.type)+'</small></div><time datetime="'+escape(item.date)+'">'+escape(item.date)+'</time></li>');
    return '<section class="panel recent-results"><h3>Recent '+escape(format)+' tournaments</h3>'+
      (last?'<p class="small muted">Last attempted refresh '+escape(time(last))+'.'+
        (Object.values(tools.feed.status || {}).includes("previous data kept")?' Some sources kept their previous results.':'')+'</p>':
        '<p class="small muted">Showing saved results until the hourly feed is available.</p>')+
      (links.length?'<ul class="shop-list">'+links.slice(0,8).join("")+'</ul>':'<p class="small muted">No tournament results available for this format.</p>')+
      (links.length>8?'<details><summary>More results</summary><ul class="shop-list">'+links.slice(8).join("")+'</ul></details>':'')+
      '<div class="actions">'+link("https://www.mtgo.com/decklists","All MTGO decklists ↗")+' '+link("https://mtgdecks.net/","Paper results ↗")+'</div></section>';
  }

  async function loadFeed() {
    const connection=accountStorage ? read("scanner:"+accountStorage.id,defaultSettings) : defaultSettings;
    try {
      const feed=await api("/api/feed",{signal:AbortSignal.timeout(12000)},connection.url?connection:publicScanner);
      if (!Number.isFinite(Date.parse(feed.checkedAt))) return false;
      tools.feed=feed;
      return true;
    }
    catch { return false; }
  }

  const loadEvents=region=>api("/api/events"+(region?"?"+new URLSearchParams(region):""),{signal:AbortSignal.timeout(55000)},publicScanner);
  const tools={recentTournaments,loadFeed,loadEvents,mergeWatchlists,feed:{}};
  window.MagicDashTools=tools;
})();
