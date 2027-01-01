// This function runs on the individual post page in the signed-in Chrome profile.
export async function previewPost(postId){
 const expected=new RegExp("/(?:posts|permalink)/"+postId+"/?$");
 if(!expected.test(location.pathname))return {};
 const message='[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"]';
 for(let pass=0;pass<6;pass++){
  const main=document.querySelector('[role="dialog"]')||document.querySelector('main,[role="main"]');
  const candidates=main?[...main.querySelectorAll('[role="article"]')].filter(el=>!el.parentElement.closest('[role="article"]')):[];
  const card=candidates.find(el=>[...el.querySelectorAll('a[href]')].some(a=>a.closest('[role="article"]')===el&&expected.test(new URL(a.href).pathname)));
  const scope=card||main;
  if(scope){
   const belongs=el=>!el.closest('[aria-label^="Comment by" i],[data-ad-rendering-role="comment"]') && (!el.closest('[role="article"]')||el.closest('[role="article"]')===card);
   const messages=[...scope.querySelectorAll(message)].filter(belongs);
   const body=messages.length===1?messages[0]:null;
   let text=body?.innerText?.trim();
   if(!text&&card){
    const lines=[...card.querySelectorAll('[dir="auto"]')].filter(el=>belongs(el)&&!el.querySelector('[dir="auto"]')&&!el.closest('a,button,[role="button"],h1,h2,h3,[role="heading"]')).map(el=>el.innerText.trim()).filter(t=>t&&!/^(like|comment|share|send|see more)$/i.test(t));
    text=[...new Set(lines)].join("\n");
   }
   const author=card&&[...card.querySelectorAll('h2 a,h3 a,h4 a,[data-ad-rendering-role="profile_name"] a')].filter(belongs).map(a=>a.innerText.trim()).find(Boolean);
   const img=card&&[...card.querySelectorAll('a[href*="/photo"] img')].find(i=>belongs(i)&&/^https:\/\//.test(i.currentSrc||i.src));
   if(text||img)return {text:(text||"").slice(0,5000),author:author||"",photo:img?(img.currentSrc||img.src):""};
  }
  await new Promise(resolve=>setTimeout(resolve,700));
 }
 return {};
}
