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
   for(const p of data.posts){
    const card=add("article","");card.className="panel";add("strong",p.group,card);add("p",new Date(p.time).toLocaleString(),card);add("p",p.text,card);
    for(const src of p.photos){const img=add("img","",card);img.loading="lazy";img.referrerPolicy="no-referrer";img.width=180;img.alt="Listing photo";img.src=src;}
    const a=add("a","Open Facebook post",card);a.href=p.url;a.target="_blank";a.rel="noopener noreferrer";
   }
  }catch(e){if(root.isConnected){let status=root.querySelector("[role=status]");if(!status){status=document.createElement("p");status.setAttribute("role","status");root.append(status)}status.textContent=e.message;const btn=root.querySelector("button");if(btn)btn.disabled=false;}}
 }
 window.showSalesFeed=draw;document.addEventListener("magic-dash-sales-ready",()=>draw());
 setInterval(()=>{if(!document.hidden&&document.querySelector("#sales-root"))draw()},60000);
 draw();
})();