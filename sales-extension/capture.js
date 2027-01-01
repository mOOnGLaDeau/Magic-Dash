// Runs in the isolated world of the temporary group tab. Only inspect top-level posts.
export async function capture(){
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const posts=new Map();let maxLinks=0,maxArticles=0;
 const messageSelector='[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"],[data-ad-rendering-role="story_message_container"]';
 function permalink(anchor){
  const u=new URL(anchor.href);
  if(u.origin!==location.origin || u.searchParams.has("comment_id") || u.searchParams.has("reply_comment_id"))return;
  const parts=u.pathname.split("/").filter(Boolean);
  if(parts[0]!=="groups" || !parts[1])return;
  const id=["posts","permalink"].includes(parts[2])?parts[3]:u.searchParams.get("multi_permalinks");
  if(id && /^\w+$/.test(id))return {id,path:"/groups/"+parts[1]+"/posts/"+id+"/"};
 }
 for(let attempt=0;attempt<8;attempt++){
  if(!location.pathname.startsWith("/groups/"))return {error:"Open Facebook and check your sign-in."};
  const articles=[...document.querySelectorAll('[role="article"],[role="feed"] > div')].filter(a=>!a.parentElement.closest('[role="article"]') && (a.matches('[role="article"]') || !a.querySelector('[role="article"]') && [...a.querySelectorAll('a[href]')].filter(permalink).map(permalink).every((p,i,list)=>p.id===list[0].id)));
  // Some layouts wrap several stories together without article roles.
  const links=[...document.querySelectorAll('a[href]')].filter(permalink);
  maxLinks=Math.max(maxLinks,links.length);
  for(const anchor of links){
   if(anchor.closest('[role="article"]'))continue;
   let card=anchor.parentElement;
   while(card && card!==document.body && !card.matches('[role="feed"],main,[role="main"]')){
    const ids=new Set([...card.querySelectorAll('a[href]')].map(permalink).filter(Boolean).map(p=>p.id));
    if(ids.size>1)break;
    if(card.querySelector(messageSelector)){if(!articles.includes(card))articles.push(card);break;}
    card=card.parentElement;
   }
  }
  maxArticles=Math.max(maxArticles,articles.length);
  for(const article of articles){
   const anchors=[...article.querySelectorAll("a[href]")].filter(a=>!a.closest('[role="article"]') || a.closest('[role="article"]')===article || !article.matches('[role="article"]')&&!a.closest('[role="article"]')?.parentElement.closest('[role="article"]'));
   const link=anchors.find(a=>permalink(a));if(!link)continue;
   const {path,id}=permalink(link);
   const stamp=link.querySelector("time,abbr[data-utime]")||link.closest("time,abbr[data-utime]");
   const label=link.getAttribute("aria-label")||link.title||link.textContent.trim();
   let time=stamp?.dateTime?Date.parse(stamp.dateTime):stamp?.dataset.utime?Number(stamp.dataset.utime)*1000:NaN;
   if(!Number.isFinite(time)&&/\b20\d\d\b/.test(label))time=Date.parse(label.replace(/\bat\b/i," "));
   if(!Number.isFinite(time)){const rel=label.trim().match(/^(\d+)\s*(s|sec(?:onds?)?|m|min(?:utes?)?|h|hours?|d|days?|w|weeks?)(?:\s+ago)?$/i);
    if(rel)time=Date.now()-Number(rel[1])*({s:1000,m:60000,h:3600000,d:86400000,w:604800000}[rel[2][0].toLowerCase()]);
    else if(/^just now$/i.test(label.trim()))time=Date.now();
   }
   if(!Number.isFinite(time)||time>Date.now()+60000)time=null;
   const own=el=>!el.closest('[role="article"]') || el.closest('[role="article"]')===article;
   const body=[...article.querySelectorAll(messageSelector)].find(own);
   const author=[...article.querySelectorAll('h2 a,h3 a,h4 a,[data-ad-rendering-role="profile_name"] a,a[href*="/user/"],a[href*="profile.php?id="]')].filter(own).map(a=>a.textContent.trim()).find(Boolean);
   const paragraphs=[...article.querySelectorAll('[dir="auto"]')].filter(el=>own(el)&&!el.querySelector('[dir="auto"]')&&!el.closest('a,button,[role="button"],h2,h3,h4,[role="heading"]')).map(el=>el.innerText?.trim()).filter(Boolean);
   const prior=posts.get(id);
   posts.set(id,{id,time:time??prior?.time??null,author:author||prior?.author||"",text:(body?.innerText||paragraphs.join("\n")||prior?.text||"").slice(0,5000),photos:[],url:"https://www.facebook.com"+path});
  }
  if(attempt===7)break;
  if(articles.length&&attempt%2===1)window.scrollBy(0,innerHeight);
  await wait(900);
 }
 return {posts:[...posts.values()],warning:posts.size?"":"Read "+maxArticles+" possible post containers and "+maxLinks+" post links, but could not match a listing. Check the group in this Chrome profile."};
}