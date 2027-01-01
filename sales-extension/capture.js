// Runs in the isolated world of the temporary group tab. Only inspect top-level posts.
export async function capture(){
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const posts=new Map();let skipped=0;
 for(let attempt=0;attempt<8;attempt++){
  if(!location.pathname.startsWith("/groups/"))return {error:"Open Facebook and check your sign-in."};
  const articles=[...document.querySelectorAll('[role="article"]')].filter(a=>!a.parentElement.closest('[role="article"]'));
  for(const article of articles){
   const anchors=[...article.querySelectorAll("a[href]")].filter(a=>a.closest('[role="article"]')===article);
   const link=anchors.find(a=>/^\/groups\/[^/]+\/(posts|permalink)\/\d+\/?$/.test(new URL(a.href).pathname)&&!/[?&](comment_id|reply_comment_id)=/.test(a.href));
   if(!link)continue;
   const path=new URL(link.href).pathname, id=path.split("/").filter(Boolean).pop();
   const stamp=link.querySelector("time,abbr[data-utime]")||link.closest("time,abbr[data-utime]");
   const label=link.getAttribute("aria-label")||link.title||link.textContent.trim();
   let time=stamp?.dateTime?Date.parse(stamp.dateTime):stamp?.dataset.utime?Number(stamp.dataset.utime)*1000:NaN;
   if(!Number.isFinite(time)&&/\b20\d\d\b/.test(label))time=Date.parse(label.replace(/\bat\b/i," "));
   if(!Number.isFinite(time)){const rel=label.trim().match(/^(\d+)\s*(s|sec(?:onds?)?|m|min(?:utes?)?|h|hours?|d|days?|w|weeks?)(?:\s+ago)?$/i);
    if(rel)time=Date.now()-Number(rel[1])*({s:1000,m:60000,h:3600000,d:86400000,w:604800000}[rel[2][0].toLowerCase()]);
    else if(/^just now$/i.test(label.trim()))time=Date.now();
   }
   if(!Number.isFinite(time)||time>Date.now()+60000){skipped++;continue}
   const body=article.querySelector('[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"]');
   const photos=[...article.querySelectorAll('a[href*="/photo"] img')].filter(i=>i.closest('[role="article"]')===article).map(i=>i.currentSrc||i.src).filter(src=>/^https:\/\//.test(src)).slice(0,4);
   posts.set(id,{id,time,text:(body?.innerText||"").slice(0,2500),photos,url:"https://www.facebook.com"+path});
  }
  if(attempt===7)break;
  if(articles.length&&attempt%2===1)window.scrollBy(0,innerHeight);
  await wait(900);
 }
 return {posts:[...posts.values()],warning:skipped?"Some post times could not be read.":posts.size?"":"No readable dated posts. Check sign-in and group access."};
}