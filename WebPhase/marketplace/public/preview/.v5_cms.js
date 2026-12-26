
/* ══ CATEGORIES ══ */
function vCategories(){
  return `<div class="head"><div class="grow"><p>How the catalogue is grouped. Order controls
    the storefront chips.</p></div>
    <button class="btn sm" onclick="newCat()">+ New category</button></div>
  <div class="mobs">${DB.cats.map((c,i)=>`<div class="pm">
    <img src="${c.img}" alt="">
    <div class="b"><b>${e(c.name)}</b>
      <span style="font-size:10.5px;color:var(--muted)">/${e(c.slug)} ·
      ${DB.products.filter(p=>p.cat===c.name).length} products</span>
      <div class="row" style="margin-top:8px;gap:5px">
        <button class="mini" onclick="moveCat(${i},-1)">↑</button>
        <button class="mini" onclick="moveCat(${i},1)">↓</button>
        <button class="mini" onclick="editCat(${i})">✎</button>
        <button class="mini" onclick="delCat(${i})">×</button>
        <div class="sw ${c.visible?"on":""}" style="margin-left:auto"
          onclick="toggleCat(${i})"></div></div></div></div>`).join("")}</div>`;
}
function newCat(){
  form("New category","Adds a department to the storefront.",[{k:"name",label:"Name",value:""}],
    "Create category",v=>{ if(!v.name.trim())return;
    DB.cats.push({slug:v.name.toLowerCase().replace(/[^a-z0-9]+/g,"-"),name:v.name,
      visible:true,img:MEDIA+CATIMG[DB.cats.length%CATIMG.length]});
    log("cms.category.create",v.name,"");toast("Category created");});
}
function editCat(i){
  const c=DB.cats[i];
  form("Rename category",c.slug,[{k:"name",label:"Name",value:c.name}],"Save",v=>{
    if(!v.name.trim())return;log("cms.category.update",c.name,v.name);c.name=v.name;toast("Saved");});
}
function delCat(i){
  const c=DB.cats[i],count=DB.products.filter(p=>p.cat===c.name).length;
  if(count){toast("Move its "+count+" products first");return;}
  confirmDo("Delete "+c.name,"The category disappears from the storefront.","Delete",()=>{
    DB.cats.splice(i,1);log("cms.category.delete",c.name,"");toast("Category deleted");});
}
function moveCat(i,d){const j=i+d;if(j<0||j>=DB.cats.length)return;
  const [x]=DB.cats.splice(i,1);DB.cats.splice(j,0,x);render();}
function toggleCat(i){DB.cats[i].visible=!DB.cats[i].visible;
  log("cms.category.visibility",DB.cats[i].name,DB.cats[i].visible?"shown":"hidden");
  toast(DB.cats[i].name+(DB.cats[i].visible?" shown":" hidden"));render();}

/* ══ BRANDS ══ */
function vBrands(){
  return `<div class="head"><div class="grow"><p>${DB.brands.length} brands. Visible brands
    appear in the storefront carousel.</p></div>
    <button class="btn sm" onclick="newBrand()">+ New brand</button></div>
  <div class="mobs">${DB.brands.map((b,i)=>`<div class="pm">
    <img src="${b.img}" alt="">
    <div class="b"><b>${e(b.name)}</b>
      <span style="font-size:10.5px;color:var(--muted)">${b.visible?"Visible":"Hidden"}</span>
      <div class="row" style="margin-top:8px;gap:5px">
        <button class="mini" onclick="editBrand(${i})">✎</button>
        <button class="mini" onclick="delBrand(${i})">×</button>
        <div class="sw ${b.visible?"on":""}" style="margin-left:auto"
          onclick="toggleBrand(${i})"></div></div></div></div>`).join("")}</div>`;
}
function newBrand(){
  form("New brand","Adds a brand to the storefront carousel.",[{k:"name",label:"Name",value:""}],
    "Create brand",v=>{if(!v.name.trim())return;
    DB.brands.push({id:"b"+Date.now(),name:v.name,visible:true,
      img:MEDIA+BRANDIMG[DB.brands.length%BRANDIMG.length]});
    log("cms.brand.create",v.name,"");toast("Brand created");});
}
function editBrand(i){const b=DB.brands[i];
  form("Rename brand",b.name,[{k:"name",label:"Name",value:b.name}],"Save",v=>{
    if(!v.name.trim())return;log("cms.brand.update",b.name,v.name);b.name=v.name;toast("Saved");});}
function toggleBrand(i){const b=DB.brands[i];b.visible=!b.visible;
  log("cms.brand.visibility",b.name,b.visible?"shown":"hidden");
  toast(b.name+(b.visible?" shown":" hidden"));render();}
function delBrand(i){const b=DB.brands[i];
  confirmDo("Delete "+b.name,"It disappears from the storefront carousel.","Delete",()=>{
    DB.brands.splice(i,1);log("cms.brand.delete",b.name,"");toast("Brand deleted");});}

/* ══ INVENTORY ══ */
function vInventory(){
  let list=DB.products.slice().sort((a,b)=>a.stock-b.stock);
  if(S.inv==="low") list=list.filter(p=>p.stock<=10&&p.stock>0);
  if(S.inv==="out") list=list.filter(p=>p.stock===0);
  return `<div class="head"><div class="grow"><p>${DB.products.filter(p=>p.stock<=10).length}
    products at or below the low-stock threshold.</p></div></div>
  <div class="chips">${[["low","Low stock"],["out","Out of stock"],["all","Everything"]]
    .map(([k,l])=>`<button class="chip ${S.inv===k?"on":""}" data-inv="${k}">${l}</button>`).join("")}</div>
  <div class="card">${list.length?tbl([["Product"],["On hand"],["Threshold"],["State"],[""]],
    list.map(p=>`<tr>
      <td><div class="row" style="flex-wrap:nowrap;gap:11px">
        <img src="${p.img}" width="38" height="38" style="border-radius:10px;object-fit:cover;flex:none" alt="">
        <div><div class="nm">${e(p.title)}</div><div class="sub">${p.sku}</div></div></div></td>
      <td><b>${p.stock}</b></td><td class="sub">10</td>
      <td>${p.stock===0?tag("bad","Out"):p.stock<=10?tag("warn","Low"):tag("ok","In stock")}</td>
      <td style="text-align:right"><button class="btn ghost sm"
        onclick="adjustStock('${p.id}')">Adjust</button></td></tr>`).join(""))
    :none("Nothing needs restocking","Every product is above the low-stock threshold.","")}</div>`;
}
function adjustStock(id){
  const p=DB.products.find(x=>x.id===id);
  if(!p){toast("That product no longer exists");return;}
  form("Adjust stock",p.title+" · now "+p.stock,[
    {k:"d",label:"Change (+10 or -3)",value:""},{k:"why",label:"Reason",value:"",type:"area"}
  ],"Apply",v=>{
    const d=parseInt(v.d,10);if(isNaN(d)){toast("Enter a number");return;}
    p.stock=Math.max(0,p.stock+d);
    log("inventory.adjust",p.title,(d>0?"+":"")+d+" → "+p.stock+(v.why?" · "+v.why:""));
    toast(p.title+" now "+p.stock);});
}

/* ══ PAGES ══ */
function vPages(){
  return `<div class="head"><div class="grow"><p>${DB.docs.length} pages control every screen of
    the storefront. Open one to edit its sections.</p></div>
    <button class="btn sm" onclick="newPage()">+ New page</button></div>
  <div class="feed">${DB.docs.map((d,i)=>`<div class="frow" onclick="editPage('${d.id}')">
    <img src="${MEDIA+BANNER[i%BANNER.length]}" alt="">
    <div class="t"><b>${e(d.title)}</b>
      <span>${e(d.path)} · ${d.sections.length} section${d.sections.length===1?"":"s"}</span></div>
    <div class="r">${tag(d.status==="published"?"ok":"mut",d.status)}</div>
    <div class="row" style="gap:4px;flex:none" onclick="event.stopPropagation()">
      <button class="mini" onclick="dupPage('${d.id}')">⧉</button>
      <button class="mini" onclick="togglePublish('${d.id}')">
        ${d.status==="published"?"◌":"◉"}</button></div>
  </div>`).join("")}</div>`;
}
function newPage(){
  form("New page","A new document you fill with sections.",[
    {k:"title",label:"Title",value:""},{k:"path",label:"Address",value:"/",ph:"/new-page"}
  ],"Create page",v=>{if(!v.title.trim())return;
    DB.docs.push({id:"doc"+Date.now(),title:v.title,path:v.path||"/",status:"draft",sections:[]});
    log("cms.page.create",v.title,v.path);toast("Page created");});
}
function dupPage(id){
  const d=DB.docs.find(x=>x.id===id);
  const copy={id:"doc"+Date.now(),title:d.title+" copy",path:d.path+"-copy",status:"draft",
    sections:d.sections.map(s=>({...s,id:"s"+Math.random().toString(36).slice(2,8)}))};
  DB.docs.push(copy);log("cms.page.duplicate",d.title,copy.title);toast("Page duplicated");
}
function togglePublish(id){
  const d=DB.docs.find(x=>x.id===id);
  d.status=d.status==="published"?"draft":"published";
  log("cms.page.publish",d.title,d.status);toast(d.title+" → "+d.status);render();
}
function editPage(id){
  const d=DB.docs.find(x=>x.id===id);
  if(!d){toast("That page no longer exists");return;}
  S.doc=d;S.sec=d.sections[0]||null;S.ptab=0;go("pages-edit");
}

/* ══ PAGE EDITOR — sections left, preview centre and pinned, properties right ══ */
function vPageEditor(){
  const d=S.doc||DB.docs[0];S.doc=d;
  const secs=d.sections;
  if(!S.sec||!secs.find(s=>s.id===S.sec.id))S.sec=secs[0]||null;
  const sel=S.sec;
  return `<div class="head"><div class="grow">
      <p>${e(d.path)} · ${secs.length} section${secs.length===1?"":"s"} · ${e(d.status)} —
      the preview shows exactly what the storefront will render</p></div>
    <button class="btn ghost sm" onclick="go('pages')">← All pages</button>
    <button class="btn ghost sm" onclick="addSection()">+ Section</button>
    <button class="btn sm" onclick="publishPage()">Publish</button></div>
  <div class="editor">
    <div class="pane"><div class="ph"><span class="up">Sections</span>
      <span style="font-size:10px;color:var(--dim)">${secs.length}</span></div>
      <div class="seclist">${secs.length?secs.map((s,i)=>`<div class="sec ${s.id===(sel&&sel.id)?"on":""}
        ${s.visible?"":"off"}" data-sec="${s.id}">
        <span class="n">${i+1}</span>
        <div class="t"><b>${e(SECTION_SPEC[s.type]?SECTION_SPEC[s.type].name:s.type)}</b>
          <span>${e(s.type)}</span></div>
        <button class="mini" onclick="event.stopPropagation();moveSec('${s.id}',-1)">↑</button>
        <button class="mini" onclick="event.stopPropagation();moveSec('${s.id}',1)">↓</button>
        <span class="eye" onclick="event.stopPropagation();toggleSec('${s.id}')">
          ${s.visible?"◉":"◌"}</span></div>`).join("")
        :`<div class="blank" style="padding:28px 14px"><div class="b" style="font-size:12px">
          No sections yet</div><p style="font-size:11px">Add one — the preview builds itself from
          what you add.</p></div>`}</div></div>

    <div class="pane"><div class="ph"><span class="up">Live preview</span>
      <span style="font-size:10px;color:var(--dim)">tap a section to select it</span></div>
      <div class="stage"><div class="viewport"><div class="vp-top"><i></i></div>
        <div class="vp-body">${renderPreview(secs,sel)}</div></div></div></div>

    <div class="pane"><div class="ptabs">${["Content","Layout","Products","Schedule"]
        .map((t,i)=>`<button class="ptab ${S.ptab===i?"on":""}" data-ptab2="${i}">${t}</button>`).join("")}</div>
      <div class="props">${sel?propsFor(sel):`<p style="font-size:11.5px;color:var(--muted);
        line-height:1.65">Select a section, or add one, to edit its properties.</p>`}</div></div>
  </div>`;
}

/* each section renders the way the storefront's own renderer draws it */
function renderPreview(secs,sel){
  const vis=secs.filter(s=>s.visible);
  if(!vis.length) return `<div class="s-empty">Nothing to show yet.<br>
    Add a section, or switch one back on, and it appears here.</div>`;
  return vis.map(s=>{
    const on=sel&&s.id===sel.id?" sel":"";
    const label=`<span class="lbl">${e(SECTION_SPEC[s.type]?SECTION_SPEC[s.type].name:s.type)}</span>`;
    if(s.type==="hero_banner"||s.type==="hero_slim")
      return `<div class="vp-sec${on}" data-sec="${s.id}">${label}
        <div class="s-hero"><img src="${s.image||MEDIA+BANNER[0]}" alt=""><div class="sc"></div>
        <b>${e(s.heading||"Untitled")}</b><span>${e(s.body||"")}</span></div></div>`;
    if(s.type==="promo_strip")
      return `<div class="vp-sec${on}" data-sec="${s.id}">${label}
        <div class="s-strip">${e(s.heading||"Announcement")}</div></div>`;
    if(s.type==="category_grid")
      return `<div class="vp-sec${on}" data-sec="${s.id}">${label}
        <div class="s-h"><b>${e(s.heading||"Departments")}</b><span>see all</span></div>
        <div class="s-cats">${DB.cats.filter(c=>c.visible).slice(0,6).map(c=>
        `<div data-n="${e(c.name)}"><img src="${c.img}" alt=""></div>`).join("")}</div></div>`;
    if(s.type==="product_grid"||s.type==="product_carousel"){
      const pool=s.source==="newest_arrivals"?DB.products.slice().reverse():DB.products;
      return `<div class="vp-sec${on}" data-sec="${s.id}">${label}
        <div class="s-h"><b>${e(s.heading||"Products")}</b><span>${e(s.source||"feed")}</span></div>
        <div class="s-prods">${pool.slice(0,Number(s.limit)||4).map(p=>
        `<div><img src="${p.img}" alt=""><b>${e(p.title)}</b><span>${m(p.price)}</span></div>`).join("")}
        </div></div>`;
    }
    if(s.type==="brand_carousel")
      return `<div class="vp-sec${on}" data-sec="${s.id}">${label}
        <div class="s-h"><b>${e(s.heading||"Brands")}</b><span>${DB.brands.filter(b=>b.visible).length} verified</span></div>
        <div class="s-brands">${DB.brands.filter(b=>b.visible).slice(0,4).map(b=>
        `<div><img src="${b.img}" alt=""></div>`).join("")}</div></div>`;
    if(s.type==="featured_stores")
      return `<div class="vp-sec${on}" data-sec="${s.id}">${label}
        <div class="s-h"><b>${e(s.heading||"Featured stores")}</b><span>seller</span></div>
        <div class="s-hero" style="height:74px"><img src="${MEDIA+"ferixas-store-1600x700.jpg"}" alt="">
        <div class="sc"></div><b>Ferixas Official</b><span>12 products</span></div></div>`;
    return `<div class="vp-sec${on}" data-sec="${s.id}">${label}
      <div class="s-h"><b>${e(s.heading||SECTION_SPEC[s.type]?.name||s.type)}</b>
        <span>${e(s.type)}</span></div><div class="s-slot">promo slot</div></div>`;
  }).join("");
}

function propsFor(sel){
  const spec=SECTION_SPEC[sel.type]||{name:sel.type,render:"—",fields:[],desc:""};
  if(S.ptab===0){
    return `<div class="up" style="margin-bottom:4px">${e(spec.name)}</div>
      <p style="font-size:11px;color:var(--muted);margin:0 0 12px;line-height:1.6">${e(spec.desc)}</p>
      <div class="fieldlist">${spec.fields.map(([k,l])=>
        `<div><i>${e(k)}</i><span style="color:var(--muted)">${e(l)}</span></div>`).join("")}</div>
      ${spec.fields.map(([k,l])=>{
        const v=sel[k]??"";
        if(k==="source") return `<div class="fld"><label class="lab">${e(l)}</label>
          <select class="inp" id="s_source">${FEEDS.map(f=>
          `<option ${f===v?"selected":""}>${f}</option>`).join("")}</select></div>`;
        if(k==="image") return `<div class="fld"><label class="lab">${e(l)}</label>
          <select class="inp" id="s_image">${BANNER.concat([SLIM]).map(f=>
          `<option value="${MEDIA+f}" ${MEDIA+f===v?"selected":""}>${f}</option>`).join("")}</select></div>`;
        if(k==="body") return `<div class="fld"><label class="lab">${e(l)}</label>
          <textarea id="s_body">${e(v)}</textarea></div>`;
        return `<div class="fld"><label class="lab">${e(l)}</label>
          <input class="inp" id="s_${k}" value="${e(v)}"></div>`;
      }).join("")}
      <button class="btn full" onclick="saveSec('${sel.id}')">Save section</button>
      <button class="btn ghost full" style="margin-top:8px;border-color:#5c2b24;color:#fb7185"
        onclick="delSec('${sel.id}')">Delete section</button>`;
  }
  if(S.ptab===1) return `<div class="up" style="margin-bottom:9px">Renders with</div>
    <div class="pick"><span>${e(spec.render)}</span></div>
    <p style="font-size:11px;color:var(--muted);line-height:1.6;margin:8px 0 14px">
      Layout belongs to the storefront component. You can hide the section or reorder it,
      but its shape is not editable here.</p>
    <div class="row"><div class="grow"><div class="l">Visible</div>
      <div class="d">Hidden sections keep their settings but do not render.</div></div>
      <div class="sw ${sel.visible?"on":""}" onclick="toggleSec('${sel.id}')"></div></div>`;
  if(S.ptab===2){
    const has=spec.fields.some(f=>f[0]==="source");
    if(!has) return `<p style="font-size:11.5px;color:var(--muted);line-height:1.7">
      This section has no product feed. Its content comes from the live
      ${sel.type==="category_grid"?"category":sel.type==="brand_carousel"?"brand":"store"} list.</p>`;
    return `<div class="up" style="margin-bottom:8px">Feed</div>
      <div class="pick"><span>${e(sel.source||"best_sellers")}</span></div>
      <div class="up" style="margin:14px 0 8px">Showing ${Number(sel.limit)||4}</div>
      ${DB.products.slice(0,Number(sel.limit)||4).map(p=>
      `<div class="pick"><img src="${p.img}" alt=""><span>${e(p.title)}</span></div>`).join("")}`;
  }
  return `<div class="fld"><label class="lab">Starts</label><input class="inp" value="Always"></div>
    <div class="fld"><label class="lab">Ends</label><input class="inp" value="Never"></div>
    <p style="font-size:11px;color:var(--muted);line-height:1.65">Scheduled sections render only
    inside this window. Not wired yet — the storefront has no schedule support.</p>`;
}

function addSection(){
  const d=S.doc;
  form("Add section","Pick a type. The preview shows it straight away.",[
    {k:"type",label:"Type",value:"hero_banner",type:"select",
      options:SECTION_TYPES.map(t=>t+" — "+SECTION_SPEC[t].name)}
  ],"Add section",v=>{
    const type=v.type.split(" — ")[0];
    const s={id:"s"+Math.random().toString(36).slice(2,8),type,visible:true,
      position:d.sections.length,heading:"",body:"",
      ctaLabel:"Shop now",ctaHref:"/browse",
      image:MEDIA+BANNER[d.sections.length%BANNER.length],
      source:"best_sellers",limit:"4"};
    d.sections.push(s);S.sec=s;S.ptab=0;
    log("cms.section.create",d.title,type);toast("Section added — fill its content on the right");});
}
function saveSec(id){
  const s=S.doc.sections.find(x=>x.id===id);
  const spec=SECTION_SPEC[s.type]||{fields:[]};
  spec.fields.forEach(([k])=>{
    const el=$("#s_"+k); if(el) s[k]=el.value;
  });
  log("cms.section.update",S.doc.title,s.type);toast("Section saved");render();
}
function delSec(id){
  const d=S.doc,s=d.sections.find(x=>x.id===id);
  confirmDo("Delete section","It is removed from this page and stops rendering. You can add it again.",
    "Delete",()=>{d.sections=d.sections.filter(x=>x.id!==id);S.sec=d.sections[0]||null;
      log("cms.section.delete",d.title,s.type);toast("Section deleted");});
}
function moveSec(id,dir){
  const d=S.doc,i=d.sections.findIndex(x=>x.id===id),j=i+dir;
  if(j<0||j>=d.sections.length)return;
  const [x]=d.sections.splice(i,1);d.sections.splice(j,0,x);
  log("cms.section.reorder",d.title,dir<0?"up":"down");render();
}
function toggleSec(id){
  const s=S.doc.sections.find(x=>x.id===id);
  s.visible=!s.visible;log("cms.section.visibility",S.doc.title,s.visible?"shown":"hidden");
  toast((SECTION_SPEC[s.type]?.name||s.type)+(s.visible?" shown":" hidden"));render();
}
function publishPage(){
  const d=S.doc;d.status="published";
  log("cms.page.publish",d.title,"published");toast("Published — the storefront now shows this");render();
}

/* ══ MEDIA ══ */
function vMedia(){
  const q=S.q.toLowerCase();
  const list=DB.media.filter(x=>!q||x.name.toLowerCase().includes(q));
  return `<div class="head"><div class="grow"><p>${DB.media.length} files, stored locally and
    served from the site.</p></div>
    <button class="btn sm" onclick="uploadMedia()">Upload</button></div>
  <div class="search">🔍<input id="q3" placeholder="Search filename" value="${e(S.q)}"></div>
  <div class="mobs">${list.map(f=>`<div class="pm">
    <img src="${f.url}" alt="">
    <div class="b"><b style="min-height:auto;font-size:10px">${e(f.name)}</b>
      <div class="row" style="margin-top:7px;gap:5px">
        <button class="mini" onclick="toast('Address copied')">⧉</button>
        <button class="mini" onclick="delMedia('${f.id}')">×</button></div></div></div>`).join("")}</div>`;
}
function uploadMedia(){
  form("Upload media","In this prototype a file is added to the library.",[
    {k:"name",label:"Filename",value:"new-image.jpg"}],"Add file",v=>{
    DB.media.unshift({id:"m"+Date.now(),name:v.name||"upload.jpg",
      url:MEDIA+IMG[Math.floor(Math.random()*IMG.length)]});
    log("media.upload",v.name,"");toast("File added");});
}
function delMedia(id){
  const f=DB.media.find(x=>x.id===id);if(!f)return;
  confirmDo("Delete "+f.name,"Anything using this file shows nothing until it is replaced.",
    "Delete",()=>{DB.media=DB.media.filter(x=>x.id!==id);log("media.delete",f.name,"");
    toast("File deleted");});
}

/* ══ CAMPAIGNS ══ */
function vCampaigns(){
  return `<div class="head"><div class="grow"><p>Flash sales and scheduled promotions.</p></div>
    <button class="btn sm" onclick="newCampaign()">+ New campaign</button></div>
  ${DB.campaigns.length?`<div class="card">${tbl([["Campaign"],["Window"],["Discount"],["State"],[""]],
    DB.campaigns.map(c=>`<tr><td class="nm">${e(c.name)}</td><td class="sub">${e(c.window)}</td>
      <td><b>${c.discount}%</b></td>
      <td>${c.live?tag("ok","Live"):tag("mut","Paused")}</td>
      <td style="text-align:right"><div class="row" style="gap:6px;justify-content:flex-end">
        <div class="sw ${c.live?"on":""}" onclick="toggleCampaign('${c.id}')"></div>
        <button class="mini" onclick="delCampaign('${c.id}')">×</button></div></td></tr>`).join(""))}</div>`
  :`<div class="card">${none("No campaign running",
    "Create a flash sale to show a countdown and campaign prices on the storefront.",
    `<button class="btn sm" onclick="newCampaign()">Create campaign</button>`)}</div>`}`;
}
function newCampaign(){
  form("New campaign","Runs in the window you pick.",[
    {k:"name",label:"Name",value:""},{k:"discount",label:"Discount %",value:"10"},
    {k:"window",label:"Window",value:"Today → 7 days"}
  ],"Create",v=>{if(!v.name.trim())return;
    DB.campaigns.push({id:"c"+Date.now(),name:v.name,discount:v.discount,window:v.window,live:false});
    log("promotions.create",v.name,v.discount+"%");toast("Campaign created");});
}
function toggleCampaign(id){const c=DB.campaigns.find(x=>x.id===id);c.live=!c.live;
  log("promotions.state",c.name,c.live?"live":"paused");
  toast(c.name+(c.live?" is live":" paused"));render();}
function delCampaign(id){const c=DB.campaigns.find(x=>x.id===id);
  confirmDo("Delete "+c.name,"It stops applying to the storefront.","Delete",()=>{
    DB.campaigns=DB.campaigns.filter(x=>x.id!==id);log("promotions.delete",c.name,"");
    toast("Campaign deleted");});}
