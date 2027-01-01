(()=>{
 let version=0;
 async function draw(action="read"){
  const root=document.querySelector("#sales-root");if(!root)return;
  const id=++version, local=location.protocol==="chrome-extension:", ext=document.documentElement.dataset.magicDashSales;
  if(!local&&!ext){root.textContent="Install Magic Dash Sales in this Chrome profile to connect your groups.";const a=document.createElement("a");a.href="magic-dash-sales.zip";a.textContent=" Download extension";root.append(a);return}
  if(action==="refresh")root.querySelector("[role=status]").textContent="Checking your groups…";
  try{
   const data=local?await chrome.runtime.sendMessage({action}):await chrome.runtime.sendMessage(ext,{action});
   if(version!==id||!root.isConnected)return;
   if(data.error)throw Error(data.error);
   root.replaceChildren();
   function add(tag,text,parent=root){const el=document.createElement(tag);el.textContent=text;parent.append(el);return el}
   const refresh=add("button",data.busy?"Checking groups…":"Refresh sales");refresh.disabled=data.busy;refresh.onclick=()=>{refresh.disabled=true;draw("refresh")};
   add("button","Settings").onclick=()=>local?chrome.runtime.sendMessage({action:"settings"}):chrome.runtime.sendMessage(ext,{action:"settings"});
   const status=add("p",data.groups.length?data.groups.map(g=>g.name+" · "+(g.warning||(g.checked?"Checked "+new Date(g.checked).toLocaleTimeString():"Awaiting first check"))).join(" | "):"Choose your groups in Settings.");status.setAttribute("role","status");
   if(!data.posts.length)add("p",data.busy?"Waiting for the scan to finish.":"No posts saved yet.");
   const incomplete=data.posts.filter(p=>!p.text&&!p.detailPhoto);
   const more=document.createElement("details");
   if(incomplete.length)add("summary",incomplete.length+" links without a readable preview",more);
   const groupNames=["MTG Market Hub Australia","Magic the Gathering Buy and Sell","MTG Australia Buy Swap Sell","MTG Trading Australia"];
   const accents=["#9bd8ff","#f8c78b","#a7dfab","#d8b7ff"];
   const dateFormat=new Intl.DateTimeFormat("en-AU",{dateStyle:"medium",timeStyle:"short"});
   for(const p of data.posts){
    const card=add("article","",p.text||p.detailPhoto?root:more);card.className="panel sale-card";
    card.style.setProperty("--group-color",accents[groupNames.indexOf(p.group)]||"#b8c7dc");
    add("h2",p.group,card).className="sale-group";
    const meta=add("div","",card);meta.className="sale-meta";
    if(p.author)add("strong",p.author,meta);
    const when=p.time||p.firstSeen;
    if(when){const time=add("time",(p.time?"Posted ":"First seen ")+dateFormat.format(when),meta);time.dateTime=new Date(when).toISOString();}
    const body=add("p",p.text||"",card);body.style.whiteSpace="pre-wrap";
    if(p.detailPhoto){const img=add("img","",card);img.src=p.detailPhoto;img.alt="Photo attached to this post";img.loading="lazy";img.referrerPolicy="no-referrer";img.style.maxWidth="100%";img.style.maxHeight="320px";}
    const a=add("a",p.groupOnly?"Open Facebook group":"Open Facebook post",card);a.href=p.url;a.target="_blank";a.rel="noopener noreferrer";
   }
   if(incomplete.length)root.append(more);
  }catch(e){if(root.isConnected){let status=root.querySelector("[role=status]");if(!status){status=document.createElement("p");status.setAttribute("role","status");root.append(status)}status.textContent=e.message;const btn=root.querySelector("button");if(btn)btn.disabled=false;}}
 }
 window.showSalesFeed=draw;document.addEventListener("magic-dash-sales-ready",()=>draw());
 setInterval(()=>{if(!document.hidden&&document.querySelector("#sales-root"))draw()},60000);
 draw();
})();