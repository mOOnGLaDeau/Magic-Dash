const names=["MTG Market Hub Australia","Magic the Gathering Buy and Sell","MTG Australia Buy Swap Sell","MTG Trading Australia"];
(async()=>{
 const {config={groups:[]}}=await chrome.storage.local.get("config");
 for(const name of names){
  const label=document.createElement("label"), input=document.createElement("input");
  label.textContent=name;input.type="url";input.placeholder="https://www.facebook.com/groups/…";input.dataset.name=name;
  input.value=config.groups.find(g=>g.name===name)?.url||"";label.append(input);groups.append(label);
 }
 auto.checked=!!config.auto;alerts.checked=!!config.alerts;
 settings.onsubmit=async e=>{
  e.preventDefault();const entries=[];const used=new Set();
  for(const field of groups.querySelectorAll("input")){
   if(!field.value.trim())continue;
   const u=new URL(field.value),match=u.pathname.match(/^\/groups\/([\w.-]+)\/?$/);
   if(!["facebook.com","www.facebook.com","m.facebook.com"].includes(u.hostname)||!match||used.has(match[1])){document.querySelector("#status").textContent="Enter a different Facebook group homepage for each group.";return}
   used.add(match[1]);entries.push({name:field.dataset.name,url:"https://www.facebook.com/groups/"+match[1]+"/"});
  }
  await chrome.storage.local.set({config:{groups:entries,auto:auto.checked,alerts:alerts.checked}});
  await chrome.runtime.sendMessage({action:"schedule"});document.querySelector("#status").textContent="Settings saved.";
 };
})();