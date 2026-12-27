'use strict';
const langKey='meihua.language';
const zhLanguage='zh-CN';
let chinese=false;
const tr=(en,zh)=>chinese?zh:en;
function setLanguage(zh, persist=false){
  chinese=zh;
  document.documentElement.lang=tr('en',zhLanguage);
  for(const el of document.querySelectorAll('[data-zh]')){
    el.dataset.en??=el.textContent;
    el.textContent=tr(el.dataset.en,el.dataset.zh);
  }
  for(const attribute of ['title','aria-label','placeholder','content']){
    for(const el of document.querySelectorAll('[data-zh-'+attribute+']')){
      const old='data-en-'+attribute;
      if(!el.hasAttribute(old))el.setAttribute(old,el.getAttribute(attribute));
      el.setAttribute(attribute,tr(el.getAttribute(old),el.getAttribute('data-zh-'+attribute)));
    }
  }
  const swap=document.getElementById('language');
  swap.textContent=tr('中文','EN');
  swap.lang=tr(zhLanguage,'en');
  swap.title=swap.ariaLabel=tr('Switch to Chinese','切换至英文');
  const ownerLink=document.getElementById('owner');
  if(ownerLink){
    const url=new URL(ownerLink.href);
    url.searchParams.set('lang',tr('en','zh'));
    ownerLink.href=url.href;
  }
  if(persist){
    try{localStorage.setItem(langKey,tr('en','zh'))}catch{}
  }
  window.dispatchEvent(new Event('tealanguage'));
}
const requested=new URLSearchParams(location.search).get('lang');
let preference='en';
try{preference=localStorage.getItem(langKey)||'en'}catch{}
const explicitLanguage=['en','zh'].includes(requested);
setLanguage((explicitLanguage?requested:preference)==='zh',explicitLanguage);
if(explicitLanguage){
 const here=new URL(location.href);
 here.searchParams.delete('lang');
 history.replaceState(null,'',here.href);
}
document.getElementById('language').onclick=()=>setLanguage(!chinese,true);
