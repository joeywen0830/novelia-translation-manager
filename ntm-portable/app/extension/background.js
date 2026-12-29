const dashboard=()=>chrome.runtime.getURL("dashboard.html");
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:dashboard()}));
// An unpacked extension reload invalidates the old page. Reopen only our own dashboard after an update.
chrome.runtime.onInstalled.addListener(async()=>{
 try{
  const {ntmUpdateResume:r}=await chrome.storage.local.get("ntmUpdateResume");
  if(!r?.reload||r.expires<Date.now()||r.target!==chrome.runtime.getManifest().version)return;
  const tabs=await chrome.tabs.query({url:dashboard()+"*"});
  if(tabs.length)await chrome.tabs.reload(tabs[0].id);else await chrome.tabs.create({url:dashboard(),active:true});
 }catch{}
});
