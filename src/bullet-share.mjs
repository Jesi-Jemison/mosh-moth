export function bulletShare(source, readItems) {
 if(new URLSearchParams(location.search).get('bullet')!=='1'||!window.opener)return;
 const section=document.createElement('section');
 section.setAttribute('aria-label','Share with Bullet');
 section.className='bullet-share-overlay';
 const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./bullet-share.css',import.meta.url).href;document.head.append(style);
 const heading=document.createElement('h1');heading.textContent='Send selected items to Bullet';section.append(heading);
 const note=document.createElement('p');note.textContent='Choose the dated items to add to your journal, then review the import in Bullet.';section.append(note);
 const status=document.createElement('p');status.setAttribute('role','status');section.append(status);
 const list=document.createElement('div');section.append(list);
 const reload=document.createElement('button');reload.textContent='Refresh available items';section.append(reload);
 const send=document.createElement('button');send.textContent='Review selection in Bullet';send.className='bullet-share-send';section.append(send);
 const close=document.createElement('button');close.textContent='Close selection';close.onclick=()=>section.remove();section.append(close);
 document.body.append(section);
 let items=[];
 async function refresh(){
  reload.disabled=true;send.disabled=true;list.replaceChildren();
  try{
   items=(await readItems()).filter(item=>item.date&&/^\d{4}-\d{2}-\d{2}$/.test(item.date)).slice(0,1000);
   items.forEach((item,index)=>{
    const label=document.createElement('label');label.className='bullet-share-choice';
    const input=document.createElement('input');input.type='checkbox';input.value=String(index);
    label.append(input,document.createTextNode(' '+item.date+' · '+item.title));list.append(label);
   });
   status.textContent=items.length+' dated items available. Records are shared only after you select them.';
   send.disabled=false;
  }catch(error){status.textContent=error.message||'Sign in or load your saved items, then refresh.';}
  finally{reload.disabled=false;}
 }
 reload.onclick=()=>void refresh();
 send.onclick=()=>{
  const selected=[...list.querySelectorAll('input:checked')].map(input=>items[Number(input.value)]);
  if(!selected.length){status.textContent='Choose at least one item.';return;}
  window.opener.postMessage({type:'bullet-import-selection',source,items:selected},'https://bullet.jesicat.online');
  status.textContent='Sent to Bullet for review. Return to your journal to confirm.';
 };
 void refresh();
}
