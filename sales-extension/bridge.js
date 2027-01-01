// Keep the hosted tab on the same viewer version as the installed scanner.
function mountSales(){
 if(location.hash!=="#sales")return;
 const root=document.querySelector("#sales-root");
 if(!root)return;
 const frame=document.createElement("iframe");
 frame.title="Facebook sales feed";frame.src=chrome.runtime.getURL("viewer.html");
 frame.style.cssText="width:100%;height:75vh;border:0";
 root.replaceWith(frame);
}
document.documentElement.dataset.magicDashSales=chrome.runtime.id;
document.dispatchEvent(new Event("magic-dash-sales-ready"));
new MutationObserver(mountSales).observe(document.body,{childList:true,subtree:true});
mountSales();