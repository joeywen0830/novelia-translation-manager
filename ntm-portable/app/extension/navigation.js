"use strict";
(function(){
 const button=document.getElementById("backTop");
 if(!button)return;
 let timer=null,hover=false,returning=false;
 const hide=()=>{clearTimeout(timer);button.classList.remove("is-visible");button.tabIndex=-1;button.setAttribute("aria-hidden","true")};
 const later=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!hover&&document.activeElement!==button)hide()},2500)};
 function onScroll(){
   if(window.scrollY<=0){returning=false;hide();return;}
   if(returning)return;
   button.classList.add("is-visible");button.tabIndex=0;button.setAttribute("aria-hidden","false");later();
 }
 window.addEventListener("scroll",onScroll,{passive:true});
 button.addEventListener("pointerenter",()=>{hover=true;clearTimeout(timer)});
 button.addEventListener("pointerleave",()=>{hover=false;later()});
 button.addEventListener("focus",()=>clearTimeout(timer));
 button.addEventListener("blur",later);
 button.addEventListener("click",()=>{returning=true;button.blur();hide();window.scrollTo({top:0,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});setTimeout(()=>{returning=false;if(window.scrollY>0)onScroll()},1200)});
 document.addEventListener("ntm-view",()=>{returning=false;hover=false;hide()});
})();
