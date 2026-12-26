
/* ══ navigation ══ */
const NAV=[
  ["Platform",[["overview","Overview","◉"],["errors","Errors","▲"]]],
  ["Customers",[["customers","Customers","◍"]]],
  ["Catalogue",[["catalog","Products","▤"],["categories","Categories","⊞"],
    ["brands","Brands","◈"],["inventory","Inventory","≡"]]],
  ["Content",[["pages","Pages","▢"],["pages-edit","Page editor","✎"],["media","Media","▧"],
    ["campaigns","Campaigns","⚑"]]],
  ["Commerce",[["orders","Orders","▭"],["payments","Payments","▣"],["refunds","Refunds","↩"],
    ["payouts","Payouts","◫"]]],
  ["Settings",[["settings","Settings","⚙"]]]
];
const TITLE={overview:"Overview",errors:"Errors",customers:"Customers",catalog:"Products",
  categories:"Categories",brands:"Brands",inventory:"Inventory",pages:"Pages",
  "pages-edit":"Page editor",media:"Media",campaigns:"Campaigns",orders:"Orders",
  payments:"Payments",refunds:"Refunds",payouts:"Payouts",settings:"Settings"};
const CRUMB={overview:"Platform",errors:"Platform",customers:"Customers",catalog:"Catalogue",
  categories:"Catalogue",brands:"Catalogue",inventory:"Catalogue",pages:"Content",
  "pages-edit":"Content",media:"Content",campaigns:"Content",orders:"Commerce",
  payments:"Commerce",refunds:"Commerce",payouts:"Commerce",settings:"Settings"};
function go(r){S.route=r;S.tab=0;closeDrawer();render();}

/* ══ shared bits ══ */
const tag=(t,x)=>`<span class="tag ${t}">${e(x)}</span>`;
const kv=(k,v,tot)=>`<div class="kv${tot?" tot":""}"><span class="k">${e(k)}</span>
  <span class="v">${e(v)}</span></div>`;
const none=(b,p,act)=>`<div class="blank"><div class="b">${e(b)}</div><p>${e(p)}</p>${act||""}</div>`;
const tbl=(h,rows)=>{
  const body=Array.isArray(rows)?rows.join(""):(rows||"");
  return `<table><thead><tr>${h.map(x=>`<th class="${x[1]||""}">${e(x[0])}</th>`).join("")}
  </tr></thead><tbody>${body}</tbody></table>`;
};

/* ══ OVERVIEW — photo-led, each tile opens the thing it describes ══ */
function vOverview(){
  const paid=DB.orders.filter(o=>o.pay==="paid");
  const rev=paid.reduce((s,o)=>s+o.total,0);
  const low=DB.products.filter(p=>p.stock<=10);
  const pending=DB.orders.filter(o=>o.pay==="pending");
  const home=DB.docs[0];
  const visible=home.sections.filter(s=>s.visible).length;

  return `
  <div class="hero">
    <img src="${MEDIA+BANNER[0]}" alt="">
    <div class="scrim"></div>
    <div class="in">
      <div class="pulse">Storefront live · ${visible} of ${home.sections.length} sections showing</div>
      <h2>Your shop is <em>trading</em> — ${m(rev)} in ${paid.length} paid orders</h2>
      <p>${pending.length?pending.length+" order"+(pending.length>1?"s are":" is")+" waiting on payment. ":""}
        ${low.length?low.length+" product"+(low.length>1?"s are":" is")+" low on stock. ":""}
        ${DB.errors.length?DB.errors.length+" error"+(DB.errors.length>1?"s":"")+" need a look.":"Nothing is failing."}</p>
      <div class="acts">
        <button class="btn" onclick="editPage('doc0')">Edit the homepage</button>
        <button class="btn ghost" onclick="go('orders')">See orders</button>
      </div>
    </div>
  </div>

  <div class="rule"><b>At a glance</b><span>tap any tile to open it</span></div>
  <div class="tiles">
    <div class="tile" onclick="go('orders')">
      <img src="${MEDIA+IMG[0]}" alt=""><div class="sc"></div>
      <div class="in"><div class="k">Orders</div><div class="v">${DB.orders.length}</div>
      <div class="d">${pending.length} awaiting payment</div></div>
    </div>
    <div class="tile" onclick="go('customers')">
      <img src="${MEDIA+CATIMG[2]}" alt=""><div class="sc"></div>
      <div class="in"><div class="k">Customers</div><div class="v">${DB.users.length}</div>
      <div class="d">${DB.users.filter(u=>u.blocked).length} blocked</div></div>
    </div>
    <div class="tile" onclick="go('inventory')">
      <img src="${MEDIA+IMG[2]}" alt=""><div class="sc"></div>
      <div class="in"><div class="k">Low stock</div><div class="v">${low.length}</div>
      <div class="d">of ${DB.products.length} products</div></div>
    </div>
    <div class="tile" onclick="go('errors')">
      <img src="${MEDIA+BANNER[4]}" alt=""><div class="sc"></div>
      <div class="in"><div class="k">Errors</div><div class="v">${DB.errors.length}</div>
      <div class="d">${DB.errors.length?"with the account that caused them":"nothing failing"}</div></div>
    </div>
  </div>

  <div class="rule"><b>Needs attention</b><span>${pending.length+low.length+DB.errors.length} items</span></div>
  <div class="feed">
    ${DB.errors.slice(0,2).map(x=>`<div class="frow" onclick="openError('${x.id}')">
      <img src="${MEDIA+BANNER[2]}" alt="">
      <div class="t"><b>${e(x.msg)}</b><span>${e(x.route)} · ${e(x.who)}</span></div>
      <div class="r">${tag("bad",x.code)}</div></div>`).join("")}
    ${pending.map(o=>`<div class="frow" onclick="openOrder('${o.id}')">
      <img src="${MEDIA+IMG[10]}" alt="">
      <div class="t"><b>${e(o.id)} · ${e(o.cust)}</b><span>Waiting on payment</span></div>
      <div class="r"><b>${m(o.total)}</b><span>${e(o.date)}</span></div></div>`).join("")}
    ${low.slice(0,2).map(p=>`<div class="frow" onclick="adjustStock('${p.id}')">
      <img src="${p.img}" alt="">
      <div class="t"><b>${e(p.title)}</b><span>${e(p.sku)} · low on stock</span></div>
      <div class="r"><b>${p.stock}</b><span>left</span></div></div>`).join("")}
    ${(pending.length+low.length+DB.errors.length)===0?`<div class="card">${none("Nothing needs attention",
      "Orders, stock and errors are all clear.","")}</div>`:""}
  </div>

  <div class="rule"><b>Storefront</b><span>${DB.docs.length} pages · ${home.sections.length} homepage sections</span></div>
  <div class="pillrow" style="margin-bottom:14px">
    ${DB.docs.slice(0,7).map(d=>`<button class="pchip" onclick="editPage('${d.id}')">
      <img src="${MEDIA+BANNER[DB.docs.indexOf(d)%BANNER.length]}" alt="">
      ${e(d.title)} · ${d.sections.length}</button>`).join("")}
    <button class="pchip" onclick="go('pages')">All pages →</button>
  </div>

  <div class="rule"><b>Latest orders</b><span>${DB.orders.length} total</span></div>
  <div class="feed">
    ${DB.orders.slice(0,3).map(o=>`<div class="frow" onclick="openOrder('${o.id}')">
      <img src="${o.items[0]?MEDIA+IMG[DB.products.findIndex(p=>p.title===o.items[0][0])%IMG.length]:MEDIA+IMG[0]}" alt="">
      <div class="t"><b>${e(o.id)} · ${e(o.cust)}</b>
        <span>${e(o.date)} · ${o.items.length} item${o.items.length>1?"s":""}</span></div>
      <div class="r"><b>${m(o.total)}</b>${tag(o.pay==="paid"?"ok":"warn",o.pay)}</div></div>`).join("")}
  </div>`;
}

/* ══ CUSTOMERS ══ */
function vCustomers(){
  const q=S.q.toLowerCase();
  let list=DB.users.filter(u=>!q||u.name.toLowerCase().includes(q)||
    u.email.toLowerCase().includes(q)||(u.phone||"").toLowerCase().includes(q));
  if(S.seg==="blocked") list=list.filter(u=>u.blocked);
  if(S.seg==="vip") list=list.filter(u=>u.spent>600);
  if(S.seg==="new") list=list.filter(u=>u.orders===0);
  return `<div class="head"><div class="grow"><p>${DB.users.length} accounts ·
    ${DB.users.filter(u=>u.blocked).length} blocked</p></div>
    <button class="btn sm" onclick="newCustomer()">+ Add customer</button></div>
  <div class="search">🔍<input id="q1" placeholder="Search name, email or phone" value="${e(S.q)}"></div>
  <div class="chips">${[["all","All"],["new","Never ordered"],["vip","VIP"],["blocked","Blocked"]]
    .map(([k,l])=>`<button class="chip ${S.seg===k?"on":""}" data-seg="${k}">${l}</button>`).join("")}</div>
  <div class="card">${list.length?tbl([["Customer"],["Signed up","hsm"],["Last login","hsm"],
    ["Plan","hsm"],["State"]],list.map(u=>`<tr data-cust="${u.id}">
      <td><div class="row" style="flex-wrap:nowrap;gap:11px">
        <img src="${MEDIA+CATIMG[DB.users.indexOf(u)%CATIMG.length]}" width="36" height="36"
          style="border-radius:50%;object-fit:cover;flex:none" alt="">
        <div><div class="nm">${e(u.name)}</div><div class="sub">${e(u.email)}</div></div></div></td>
      <td class="hsm sub">${e(u.joined)}</td><td class="hsm sub">${e(u.last)}</td>
      <td class="hsm">${tag(u.plan==="free"?"mut":"vio",u.plan)}</td>
      <td>${u.blocked?tag("bad","Blocked"):tag("ok","Active")}</td></tr>`).join(""))
    :none("Nothing matches that search","Try part of an email, or clear the filter.",
      `<button class="btn ghost sm" onclick="S.q='';S.seg='all';render()">Clear filter</button>`)}</div>`;
}
function newCustomer(){
  form("Add customer","Creates an account that can sign in immediately.",[
    {k:"name",label:"Name",value:""},{k:"email",label:"Email",value:"",ph:"name@example.com"},
    {k:"plan",label:"Plan",value:"free",type:"select",options:["free","plus","premium","business"]}
  ],"Create account",v=>{
    DB.users.unshift({id:"u"+Date.now(),name:v.name||"Unnamed",email:v.email,joined:"today",
      last:"never",plan:v.plan,orders:0,spent:0,blocked:false,phone:"",addr:0,notes:[]});
    log("user.create",v.email,v.plan);toast("Customer created");});
}
function openCustomer(id){
  const u=DB.users.find(x=>x.id===id);
  if(!u){toast("That customer no longer exists");return;}
  $("#dTitle").textContent=u.name;$("#dSub").textContent=u.email;
  $("#dBody").innerHTML=`<div class="row" style="margin-bottom:15px">
      ${u.blocked?tag("bad","Blocked"):tag("ok","Active")}${tag(u.plan==="free"?"mut":"vio",u.plan)}
      ${u.notes.length?tag("warn",u.notes.length+" notes"):""}</div>
    ${kv("Signed up",u.joined)}${kv("Last login",u.last)}${kv("Phone",u.phone||"—")}
    ${kv("Orders",u.orders)}${kv("Lifetime spend",m(u.spent))}${kv("Addresses",u.addr)}
    <div class="up" style="margin:18px 0 9px">Support actions</div>
    <div style="display:grid;gap:8px">
      <button class="btn ghost" onclick="viewAs('${u.id}')">👁 View as customer — read only</button>
      <button class="btn ghost" onclick="resetPw('${u.id}')">✉ Send password reset</button>
      <button class="btn ghost" onclick="planUser('${u.id}')">★ Change plan — now ${e(u.plan)}</button>
      <button class="btn ghost" onclick="addNote('${u.id}')">✎ Add internal note</button>
      <button class="btn ghost" style="${u.blocked?"":"border-color:#5c2b24;color:#fb7185"}"
        onclick="askBlock('${u.id}')">${u.blocked?"✓ Unblock account":"⊗ Block account"}</button>
    </div>
    ${u.notes.length?`<div class="up" style="margin:18px 0 8px">Notes</div>
      ${u.notes.map(n=>`<div class="pick"><span>${e(n)}</span></div>`).join("")}`:""}`;
  $("#dFoot").innerHTML=`<button class="btn ghost full" onclick="closeDrawer()">Close</button>`;
  openDrawer();
}
function viewAs(id){S.viewAs=DB.users.find(x=>x.id===id);closeDrawer();
  log("user.impersonate",S.viewAs.email,"read-only");
  toast("Viewing as "+S.viewAs.name+" — read only");render();}
function resetPw(id){const u=DB.users.find(x=>x.id===id);closeDrawer();
  log("user.password_reset",u.email,"link sent");toast("Reset link sent to "+u.email);}
function planUser(id){
  const u=DB.users.find(x=>x.id===id);
  form("Change plan",u.email,[{k:"plan",label:"Plan",value:u.plan,type:"select",
    options:["free","plus","premium","business"]}],"Save plan",v=>{
    u.plan=v.plan;log("user.plan",u.email,v.plan);toast(u.name+" → "+v.plan);});
}
function addNote(id){
  const u=DB.users.find(x=>x.id===id);
  form("Internal note",u.email,[{k:"n",label:"Note",value:"",type:"area"}],"Add note",v=>{
    if(!v.n.trim())return;u.notes.unshift(v.n);log("user.note",u.email,v.n.slice(0,40));
    toast("Note added");});
}
function askBlock(id){
  const u=DB.users.find(x=>x.id===id);
  if(u.blocked){u.blocked=false;log("user.unblock",u.email,"");toast(u.name+" unblocked");
    closeDrawer();render();return;}
  form("Block "+u.name,"Their sessions end immediately and sign-in is refused.",[
    {k:"why",label:"Reason",value:"",type:"area"}],"Block account",v=>{
    u.blocked=true;log("user.block",u.email,v.why||"no reason");
    toast(u.name+" blocked · sessions ended");});
}

/* ══ PRODUCTS ══ */
function filteredProducts(){
  const q=S.q.toLowerCase();
  let list=DB.products.filter(p=>!q||p.title.toLowerCase().includes(q)||p.sku.toLowerCase().includes(q));
  if(S.filter==="low") list=list.filter(p=>p.stock<=10&&p.stock>0);
  if(S.filter==="out") list=list.filter(p=>p.stock===0);
  if(S.filter==="published") list=list.filter(p=>p.status==="published");
  if(S.filter==="draft") list=list.filter(p=>p.status!=="published");
  return list;
}
function vCatalog(){
  const list=filteredProducts();
  return `<div class="head"><div class="grow"><p>${DB.products.length} products ·
    ${DB.products.filter(p=>p.stock<=10).length} low stock</p></div>
    <button class="btn sm" onclick="newProduct()">+ Add product</button></div>
  <div class="search">🔍<input id="q2" placeholder="Search title or SKU" value="${e(S.q)}"></div>
  <div class="chips">${[["all","All"],["published","Published"],["draft","Draft"],
    ["low","Low stock"],["out","Out of stock"]].map(([k,l])=>
    `<button class="chip ${S.filter===k?"on":""}" data-pf="${k}">${l}</button>`).join("")}</div>
  <div class="card">${list.length?tbl([["Product"],["SKU","hsm"],["Price"],["Stock"],[""]],
    list.map(p=>`<tr data-prod="${p.id}">
      <td><div class="row" style="flex-wrap:nowrap;gap:11px">
        <img src="${p.img}" width="40" height="40" style="border-radius:11px;object-fit:cover;flex:none" alt="">
        <div style="min-width:0"><div class="nm" style="max-width:170px;overflow:hidden;
          text-overflow:ellipsis;white-space:nowrap">${e(p.title)}</div>
        <div class="sub">${e(p.cat)} · ${tag(p.status==="published"?"ok":"mut",p.status)}</div></div></div></td>
      <td class="hsm sub">${p.sku}</td><td class="nowrap"><b>${m(p.price)}</b></td>
      <td>${p.stock===0?tag("bad","Out"):p.stock<=10?tag("warn",p.stock+" left"):p.stock}</td>
      <td style="text-align:right"><span class="mini">›</span></td></tr>`).join(""))
    :none("No product matches","Change the filter or search for something else.",
      `<button class="btn ghost sm" onclick="S.q='';S.filter='all';render()">Clear</button>`)}</div>`;
}
function newProduct(){
  form("Add product","It appears in the catalogue and the storefront feeds.",[
    {k:"title",label:"Title",value:""},
    {k:"cat",label:"Category",value:"Electronics",type:"select",options:DB.cats.map(c=>c.name)},
    {k:"price",label:"Price",value:"0"},{k:"stock",label:"Stock",value:"0"}
  ],"Create product",v=>{
    const p={id:"p"+Date.now(),title:v.title||"Untitled",cat:v.cat,price:Number(v.price)||0,
      was:null,stock:Number(v.stock)||0,img:MEDIA+IMG[Math.floor(Math.random()*IMG.length)],
      sku:"FX-"+(1000+DB.products.length),status:"draft",desc:""};
    DB.products.unshift(p);log("catalog.create",p.title,p.sku);toast("Product created");});
}
function openProduct(id){
  const found=DB.products.find(p=>p.id===id);
  if(!found){toast("That product no longer exists");return;}
  S.prod=found;S.tab=0;renderProduct();
  $("#dTitle").textContent=S.prod.title;$("#dSub").textContent=S.prod.sku;openDrawer();
}
function renderProduct(){
  const p=S.prod,tabs=["Details","Pricing","Media","Placement"];
  $("#dBody").innerHTML=`<div class="tabs">${tabs.map((t,i)=>
    `<button class="tb ${S.tab===i?"on":""}" data-ptab="${i}">${t}</button>`).join("")}</div>
    ${S.tab===0?`<div class="fld"><label class="lab">Title</label>
        <input class="inp" id="p_title" value="${e(p.title)}"></div>
      <div class="fld"><label class="lab">Category</label>
        <select class="inp" id="p_cat">${DB.cats.map(c=>
        `<option ${c.name===p.cat?"selected":""}>${e(c.name)}</option>`).join("")}</select></div>
      <div class="fld"><label class="lab">Description</label>
        <textarea id="p_desc">${e(p.desc)}</textarea></div>
      <div class="row"><div class="grow"><div class="l">Published</div>
        <div class="d">Draft products stay hidden from the storefront.</div></div>
        <div class="sw ${p.status==="published"?"on":""}" id="p_pub"></div></div>`:""}
    ${S.tab===1?`<div class="fld"><label class="lab">Price</label>
        <input class="inp" id="p_price" value="${p.price}"></div>
      <div class="fld"><label class="lab">Compare at</label>
        <input class="inp" id="p_was" value="${p.was??""}" placeholder="optional"></div>
      <div class="fld"><label class="lab">Stock</label>
        <input class="inp" id="p_stock" value="${p.stock}"></div>${kv("SKU",p.sku)}`:""}
    ${S.tab===2?`<img src="${p.img}" style="width:100%;aspect-ratio:1;object-fit:cover;
        border-radius:16px" alt="">
      <div class="fld" style="margin-top:12px"><label class="lab">Image URL</label>
        <input class="inp" id="p_img" value="${e(p.img)}"></div>
      <p style="font-size:11px;color:var(--muted);line-height:1.65">Stored as a relative path and
      resolved when rendered, so changing host never breaks it.</p>`:""}
    ${S.tab===3?`<div class="up" style="margin-bottom:8px">Appears in</div>
      ${DB.docs[0].sections.filter(s=>s.type==="product_grid"||s.type==="product_carousel")
        .map(s=>`<div class="pick"><span>${e(s.heading)} · ${e(s.type)}</span></div>`).join("")}
      <p style="font-size:11px;color:var(--muted);line-height:1.65;margin-top:10px">
      Placement is decided by the page section's feed, not by the product. Edit the section to
      change which products show.</p>`:""}`;
  $("#dFoot").innerHTML=`<button class="btn full" id="pSave">Save changes</button>
    <button class="btn ghost" id="pDel" style="border-color:#5c2b24;color:#fb7185">Delete</button>`;
  $("#pSave").onclick=()=>{
    if(S.tab===0){p.title=$("#p_title").value;p.cat=$("#p_cat").value;p.desc=$("#p_desc").value;
      p.status=$("#p_pub").classList.contains("on")?"published":"draft";}
    if(S.tab===1){p.price=Number($("#p_price").value)||0;
      p.was=$("#p_was").value?Number($("#p_was").value):null;p.stock=Number($("#p_stock").value)||0;}
    if(S.tab===2){p.img=$("#p_img").value;}
    log("catalog.update",p.title,p.sku);toast("Product saved");closeDrawer();render();};
  $("#pDel").onclick=()=>confirmDo("Delete "+p.title,
    "This removes the product from the catalogue and every storefront feed. It cannot be undone.",
    "Delete product",()=>{DB.products=DB.products.filter(x=>x.id!==p.id);
      log("catalog.delete",p.title,p.sku);toast("Product deleted");});
}
