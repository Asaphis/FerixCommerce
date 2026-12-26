
/* ══ ORDERS ══ */
function vOrders(){
  const q=S.q.toLowerCase();
  const list=DB.orders.filter(o=>!q||o.id.toLowerCase().includes(q)||o.email.toLowerCase().includes(q));
  return `<div class="head"><div class="grow"><p>${DB.orders.length} orders ·
    ${m(DB.orders.reduce((s,o)=>s+o.total,0))} total</p></div></div>
  <div class="search">🔍<input id="q4" placeholder="Search order or email" value="${e(S.q)}"></div>
  <div class="feed">${list.map(o=>{
    const img=o.items[0]?MEDIA+IMG[Math.max(0,DB.products.findIndex(p=>p.title===o.items[0][0]))%IMG.length]
      :MEDIA+IMG[0];
    return `<div class="frow" onclick="openOrder('${o.id}')">
      <img src="${img}" alt="">
      <div class="t"><b>${e(o.id)} · ${e(o.cust)}</b>
        <span>${e(o.date)} · ${o.items.length} item${o.items.length>1?"s":""} · ${e(o.ful)}</span></div>
      <div class="r"><b>${m(o.total)}</b>${tag(o.pay==="paid"?"ok":"warn",o.pay)}</div></div>`;
  }).join("")}</div>`;
}
function openOrder(id){
  const o=DB.orders.find(x=>x.id===id);
  if(!o){toast("That order no longer exists");return;}
  $("#dTitle").textContent=o.id;$("#dSub").textContent=o.cust+" · "+o.date;
  $("#dBody").innerHTML=`<div class="row" style="margin-bottom:13px">
      ${tag(o.pay==="paid"?"ok":"warn",o.pay)}${tag("mut",o.ful)}</div>
    ${o.items.map(i=>`<div class="kv"><span class="k">${e(i[0])} ×${i[2]}</span>
      <span class="v">${m(i[1])}</span></div>`).join("")}
    ${kv("Delivery","Free")}${kv("Total",m(o.total),true)}
    <div class="up" style="margin:16px 0 8px">Timeline</div>
    ${o.log.map(([t,w])=>`<div class="trow"><div class="grow"><div class="l">${e(t)}</div>
      <div class="d">${e(w)}</div></div></div>`).join("")}
    <div class="up" style="margin:16px 0 8px">Actions</div>
    <div style="display:grid;gap:8px">
      ${o.ful==="processing"?`<button class="btn ghost"
        onclick="advance('${o.id}','shipped')">Mark shipped</button>`:""}
      ${o.ful==="shipped"?`<button class="btn ghost"
        onclick="advance('${o.id}','delivered')">Mark delivered</button>`:""}
      ${o.pay==="paid"?`<button class="btn ghost" onclick="refundFor('${o.id}')">
        ↩ Refund this order</button>`:""}
      ${o.ful!=="cancelled"&&o.pay!=="refunded"?`<button class="btn ghost"
        style="border-color:#5c2b24;color:#fb7185" onclick="cancelOrder('${o.id}')">
        Cancel order</button>`:""}
      <button class="btn ghost"
        onclick="toast('Confirmation sent to '+${JSON.stringify(o.email)})">Resend confirmation</button>
    </div>`;
  $("#dFoot").innerHTML=`<button class="btn ghost full" onclick="closeDrawer()">Close</button>`;
  openDrawer();
}
function advance(id,to){
  const o=DB.orders.find(x=>x.id===id);o.ful=to;
  o.log.push([to[0].toUpperCase()+to.slice(1),"just now"]);
  log("order."+to,o.id,"");toast("Order "+to);closeDrawer();render();
}
function cancelOrder(id){
  const o=DB.orders.find(x=>x.id===id);if(!o)return;
  confirmDo("Cancel "+o.id,"The order is cancelled and the customer is told.","Cancel order",()=>{
    o.ful="cancelled";o.log.push(["Cancelled","just now"]);log("order.cancel",o.id,"");
    toast("Order cancelled");});
}
function refundFor(id){
  const o=DB.orders.find(x=>x.id===id);
  if(!o){toast("That order no longer exists");return;}
  if(o.pay!=="paid"){toast("Never paid — nothing to refund");return;}
  const already=DB.refunds.filter(r=>r.order===o.id).reduce((s,r)=>s+r.amt,0);
  const left=Math.round((o.total-already)*100)/100;
  form("Refund "+o.id,m(o.total)+" paid · "+m(left)+" refundable",[
    {k:"amt",label:"Amount",value:String(left)},
    {k:"why",label:"Reason",value:"Arrived damaged",type:"area"}
  ],"Record refund",v=>{
    const amt=Number(v.amt)||0;
    if(amt<=0){toast("Enter an amount above zero");return;}
    if(amt>left+0.001){toast("That is more than is left to refund");return;}
    DB.refunds.unshift({id:"rfd_"+Date.now(),order:o.id,cust:o.cust,amt,why:v.why,
      state:"recorded",by:"asaphis.org@gmail.com",at:"just now"});
    if(already+amt>=o.total-0.001){o.pay="refunded";o.ful="cancelled";
      o.log.push(["Refunded","just now"]);}
    log("order.refund",o.id,m(amt)+" · "+(v.why||""));
    toast("Refund recorded — no money moved");});
}

/* ══ PAYMENTS ══ */
function anyProvider(){return Object.entries(DB.providers).find(([,p])=>p.connected);}
function vPayments(){
  const paid=DB.orders.filter(o=>o.pay==="paid").reduce((s,o)=>s+o.total,0);
  const prov=anyProvider();
  return `<div class="hero" style="min-height:170px">
    <img src="${MEDIA+BANNER[3]}" alt=""><div class="scrim"></div>
    <div class="in">
      <div class="pulse">${prov?prov[0]+" connected · "+prov[1].mode+" mode":"No provider connected"}</div>
      <h2>${m(paid)} <em>collected</em></h2>
      <p>${prov?"Checkout can take payment."
        :"Checkout is refused until a provider is connected. Nothing can be collected."}</p>
      <div class="acts">
        <button class="btn" onclick="S.stab='payments';go('settings')">
          ${prov?"Manage providers":"Connect a provider"}</button>
        ${prov?`<button class="btn ghost" onclick="disconnect('${prov[0]}')">Disconnect</button>`:""}
      </div>
    </div></div>
  <div class="rule"><b>Transactions</b><span>${DB.orders.length} orders</span></div>
  <div class="feed">${DB.orders.map(o=>{
    const img=o.items[0]?MEDIA+IMG[Math.max(0,DB.products.findIndex(p=>p.title===o.items[0][0]))%IMG.length]
      :MEDIA+IMG[0];
    return `<div class="frow" onclick="openOrder('${o.id}')">
      <img src="${img}" alt="">
      <div class="t"><b>${e(o.id)}</b><span>${e(o.cust)} · ${e(o.date)}</span></div>
      <div class="r"><b>${m(o.total)}</b>${tag(o.pay==="paid"?"ok":"warn",o.pay)}</div></div>`;
  }).join("")}</div>`;
}
function disconnect(name){
  confirmDo("Disconnect "+name,"Checkout will be refused until a provider is connected again.",
    "Disconnect",()=>{DB.providers[name]={connected:false,mode:"test",key:""};
    log("payments.disconnect",name,"");toast(name+" disconnected");});
}

/* ══ REFUNDS ══ */
function vRefunds(){
  const total=DB.refunds.reduce((s,r)=>s+r.amt,0);
  return `<div class="head"><div class="grow"><p>${DB.refunds.length} refunds · ${m(total)}</p></div>
    <button class="btn sm" onclick="pickRefundOrder()">+ Issue refund</button></div>
  ${DB.refunds.length?`<div class="feed">${DB.refunds.map(r=>`<div class="frow">
    <img src="${MEDIA+IMG[4]}" alt="">
    <div class="t"><b>${e(r.order)} · ${e(r.cust)}</b>
      <span>${e(r.why||"no reason")} · by ${e(r.by)}</span></div>
    <div class="r"><b>${m(r.amt)}</b>${tag("warn",r.state)}</div></div>`).join("")}</div>`
  :`<div class="card">${none("No refunds yet","Refund a paid order and it appears here.","")}</div>`}
  <p style="font-size:11.5px;color:var(--muted);line-height:1.75;margin-top:14px">
    Refunds are recorded. No money moves until a payment provider is connected.</p>`;
}
function pickRefundOrder(){
  const paid=DB.orders.filter(o=>o.pay==="paid");
  if(!paid.length){toast("No paid order to refund");return;}
  form("Issue a refund","Choose the paid order.",[
    {k:"id",label:"Order",value:paid[0].id,type:"select",options:paid.map(o=>o.id)}
  ],"Continue",v=>refundFor(v.id));
}

/* ══ PAYOUTS ══ */
function vPayouts(){
  const paid=DB.orders.filter(o=>o.pay==="paid").reduce((s,o)=>s+o.total,0);
  const out=DB.payouts.reduce((s,p)=>s+p.amt,0);
  return `<div class="hero" style="min-height:160px">
    <img src="${MEDIA+BANNER[5]}" alt=""><div class="scrim"></div>
    <div class="in"><div class="pulse">Balance available</div>
      <h2>${m(paid-out)}</h2>
      <p>${m(paid)} collected · ${m(out)} paid out · monthly cadence</p>
      <div class="acts"><button class="btn" onclick="newPayout()">Record payout</button></div>
    </div></div>
  <div class="rule"><b>Payout history</b><span>${DB.payouts.length} recorded</span></div>
  ${DB.payouts.length?`<div class="feed">${DB.payouts.map(p=>`<div class="frow">
    <img src="${MEDIA+IMG[9]}" alt="">
    <div class="t"><b>${e(p.ref)}</b><span>${e(p.method)} · ${e(p.at)}</span></div>
    <div class="r"><b>${m(p.amt)}</b></div></div>`).join("")}</div>`
  :`<div class="card">${none("No payout recorded",
    "Payouts to a bank account need a connected provider before they can be made.","")}</div>`}`;
}
function newPayout(){
  const balance=DB.orders.filter(o=>o.pay==="paid").reduce((s,o)=>s+o.total,0)
    -DB.payouts.reduce((s,p)=>s+p.amt,0);
  if(balance<=0){toast("Nothing available to pay out");return;}
  form("Record payout",m(balance)+" available",[
    {k:"amt",label:"Amount",value:String(balance)},
    {k:"method",label:"Method",value:"Bank transfer",type:"select",
      options:["Bank transfer","Provider payout"]}
  ],"Record",v=>{
    const amt=Number(v.amt)||0;
    if(amt<=0||amt>balance+0.001){toast("Amount must be within the balance");return;}
    DB.payouts.unshift({ref:"PO-"+String(DB.payouts.length+1).padStart(3,"0"),amt,
      method:v.method,at:"just now"});
    log("payout.record","PO-"+String(DB.payouts.length).padStart(3,"0"),m(amt));
    toast("Payout recorded");});
}

/* ══ ERRORS ══ */
function vErrors(){
  return `<div class="head"><div class="grow"><p>${DB.errors.length} recorded, with the account
    that triggered each.</p></div></div>
  ${DB.errors.length?`<div class="feed">${DB.errors.map(x=>`<div class="frow" onclick="openError('${x.id}')">
    <img src="${MEDIA+BANNER[2]}" alt="">
    <div class="t"><b>${e(x.msg)}</b><span>${e(x.route)} · ${e(x.who)}</span></div>
    <div class="r">${tag("bad",x.code)}<span>${e(x.at)}</span></div></div>`).join("")}</div>`
  :`<div class="card">${none("No errors recorded",
    "Anything that fails appears here with the account behind it.","")}</div>`}`;
}
function openError(id){
  const x=DB.errors.find(v=>v.id===id);
  if(!x){toast("That error was already resolved");return;}
  $("#dTitle").textContent=x.msg;$("#dSub").textContent=x.route+" · "+x.at;
  $("#dBody").innerHTML=`${kv("Status",x.code)}${kv("Route",x.route)}${kv("Triggered by",x.who)}
    <div class="up" style="margin:16px 0 8px">Stack</div>
    <pre style="background:#0b0c13;border:1px solid var(--line);border-radius:12px;padding:13px;
      font-size:10.5px;line-height:1.7;overflow:auto;color:#b9c39c;margin:0">${e(x.trace)}</pre>`;
  $("#dFoot").innerHTML=`<button class="btn ghost" onclick="closeDrawer()">Close</button>
    <button class="btn" onclick="resolveError('${x.id}')">Mark resolved</button>`;
  openDrawer();
}
function resolveError(id){
  const x=DB.errors.find(v=>v.id===id);
  DB.errors=DB.errors.filter(v=>v.id!==id);
  log("error.resolve",x.route,x.msg);toast("Error marked resolved");closeDrawer();render();
}

/* ══ SETTINGS ══ */
function vSettings(){
  const tabs=[["general","General"],["locale","Locale & currency"],["tax","Tax & shipping"],
    ["payments","Payment providers"],["email","Email"],["switches","Switches"],["team","Team"],
    ["audit","Audit"]];
  const st=DB.settings;let b="";
  if(S.stab==="general") b=`<div class="card"><div class="cb" style="padding:17px">
    ${kv("Platform name",st.name)}${kv("Support email",st.support)}${kv("Environment","Preview")}
    <button class="btn ghost full" style="margin-top:14px" onclick="editGeneral()">Edit</button></div></div>`;
  if(S.stab==="locale") b=`<div class="card"><div class="cb" style="padding:17px">
    ${kv("Currency",st.currency)}${kv("Locale",st.locale)}${kv("Price format",m(1299))}
    <button class="btn ghost full" style="margin-top:14px" onclick="editLocale()">Edit</button>
    <p style="font-size:11.5px;color:var(--muted);line-height:1.75;margin:12px 0 0">
    These drive every price on the storefront when a request is made.</p></div></div>`;
  if(S.stab==="tax") b=`<div class="card"><div class="cb" style="padding:17px">
    ${kv("Tax rate",st.tax+"%")}${kv("Free delivery over",m(st.freeOver))}
    ${kv("Standard delivery",m(st.standard))}${kv("Express delivery",m(st.express))}
    <button class="btn ghost full" style="margin-top:14px" onclick="editTax()">Edit</button></div></div>`;
  if(S.stab==="payments") b=`<div class="card"><div class="cb" style="padding:17px">
    <p style="font-size:12.5px;line-height:1.75;color:#c8c9da;margin:0 0 8px">
      Keys are stored encrypted and never shown again after saving.</p>
    ${Object.entries(DB.providers).map(([name,p])=>`<div class="trow">
      <div class="grow"><div class="l">${name[0].toUpperCase()+name.slice(1)}</div>
        <div class="d">${p.connected?"Connected · "+p.mode+" mode · key •••• "+p.key.slice(-4)
          :"Public key · secret key · webhook secret"}</div></div>
      ${p.connected?tag("ok","Connected"):tag("mut","Off")}
      <button class="btn ghost sm" onclick="connectProvider('${name}')">
        ${p.connected?"Update":"Connect"}</button></div>`).join("")}</div></div>`;
  if(S.stab==="email") b=`<div class="card"><div class="cb" style="padding:17px">
    ${kv("Provider",st.emailProvider)}${kv("Sender",st.sender||"—")}
    ${kv("Templates","Welcome · Reset · Order confirmation")}
    <button class="btn ghost full" style="margin-top:14px" onclick="editEmail()">Edit</button></div></div>`;
  if(S.stab==="switches") b=`<div class="card"><div class="cb">
    ${TOGGLEDEFS.map(([k,l,d])=>`<div class="trow"><div class="grow"><div class="l">${e(l)}</div>
      <div class="d">${e(d)}</div></div>
      <div class="sw ${DB.toggles[k]?"on":""}" data-sw="${k}"></div></div>`).join("")}</div></div>`;
  if(S.stab==="team") b=`<div class="card"><div class="ch"><h2>Team</h2>
    <button class="btn ghost sm" onclick="inviteStaff()">+ Invite</button></div>
    <div class="cb">${DB.team.map(t=>`<div class="trow">
      <div class="grow"><div class="l">${e(t.email)}</div>
        <div class="d">${e(t.role)}${t.protected?" · protected":""}</div></div>
      ${t.protected?tag("ok","Undeletable"):tag("mut",t.role)}
      ${t.protected?"":`<button class="mini" onclick="removeStaff('${t.id}')">×</button>`}</div>`).join("")}
    <p style="font-size:11.5px;color:var(--muted);line-height:1.75;margin:12px 0 0">
    The owner account cannot be deleted or downgraded from this console. Only SQL can remove it.</p>
    </div></div>`;
  if(S.stab==="audit") b=`<div class="card">${tbl([["When","hsm"],["Action"],["Target"],["By","hsm"]],
    DB.audit.map(a=>`<tr><td class="hsm sub nowrap">${e(a.at)}</td>
      <td><div class="nm">${e(a.act)}</div><div class="sub">${e(a.detail)}</div></td>
      <td class="sub">${e(a.target)}</td>
      <td class="hsm sub">asaphis.org@gmail.com</td></tr>`).join(""))}</div>`;
  return `<div class="head"><div class="grow"><p>Everything the shop reads from.</p></div></div>
  <div class="tabs">${tabs.map(([k,l])=>`<button class="tb ${S.stab===k?"on":""}"
    data-stab="${k}">${l}</button>`).join("")}</div>${b}`;
}
function editGeneral(){
  const st=DB.settings;
  form("General","",[{k:"name",label:"Platform name",value:st.name},
    {k:"support",label:"Support email",value:st.support}],"Save",v=>{
    st.name=v.name;st.support=v.support;log("settings.general",v.name,"");toast("Saved");});
}
function editLocale(){
  const st=DB.settings;
  form("Locale & currency","Changes prices across the storefront.",[
    {k:"currency",label:"Currency",value:st.currency,type:"select",
      options:["USD","NGN","GBP","EUR","GHS","KES"]},
    {k:"locale",label:"Locale",value:st.locale,type:"select",
      options:["en-US","en-GB","en-NG","fr-FR","de-DE"]}
  ],"Save",v=>{st.currency=v.currency;st.locale=v.locale;
    log("settings.locale",v.currency,v.locale);toast("Storefront currency set to "+v.currency);});
}
function editTax(){
  const st=DB.settings;
  form("Tax & shipping","Applied to every cart.",[
    {k:"tax",label:"Tax rate %",value:String(st.tax)},
    {k:"freeOver",label:"Free delivery over",value:String(st.freeOver)},
    {k:"standard",label:"Standard delivery",value:String(st.standard)},
    {k:"express",label:"Express delivery",value:String(st.express)}
  ],"Save",v=>{st.tax=Number(v.tax)||0;st.freeOver=Number(v.freeOver)||0;
    st.standard=Number(v.standard)||0;st.express=Number(v.express)||0;
    log("settings.commerce",v.tax+"%",m(Number(v.freeOver)));toast("Commerce settings saved");});
}
function editEmail(){
  const st=DB.settings;
  form("Email","",[{k:"provider",label:"Provider",value:st.emailProvider,type:"select",
    options:["Resend","SES","Postmark"]},
    {k:"sender",label:"Sender",value:st.sender,ph:"orders@ferixas.com"}],"Save",v=>{
    st.emailProvider=v.provider;st.sender=v.sender;
    log("settings.email",v.provider,v.sender);toast("Saved");});
}
function connectProvider(name){
  const p=DB.providers[name];
  form("Connect "+name,"Keys are stored encrypted and never displayed again.",[
    {k:"key",label:"Secret key",value:p.key,ph:"sk_live_..."},
    {k:"mode",label:"Mode",value:p.mode,type:"select",options:["test","live"]}
  ],"Save connection",v=>{
    if(!v.key.trim()){toast("A key is required");return;}
    Object.keys(DB.providers).forEach(k=>{if(k!==name)DB.providers[k].connected=false;});
    DB.providers[name]={connected:true,mode:v.mode,key:v.key};
    log("payments.connect",name,v.mode);toast(name+" connected in "+v.mode+" mode");});
}
function inviteStaff(){
  form("Invite operator","",[{k:"email",label:"Email",value:""},
    {k:"role",label:"Role",value:"ops",type:"select",options:["admin","content","ops"]}],
    "Send invite",v=>{if(!v.email.trim())return;
    DB.team.push({id:"t"+Date.now(),email:v.email,role:v.role,protected:false});
    log("team.invite",v.email,v.role);toast("Invite sent to "+v.email);});
}
function removeStaff(id){
  const t=DB.team.find(x=>x.id===id);
  if(t.protected){toast("This account cannot be removed");return;}
  confirmDo("Remove "+t.email,"They lose access to this console immediately.","Remove",()=>{
    DB.team=DB.team.filter(x=>x.id!==id);log("team.remove",t.email,"");toast("Removed");});
}

/* ══ render + events ══ */
const VIEWS={overview:vOverview,customers:vCustomers,catalog:vCatalog,categories:vCategories,
  brands:vBrands,inventory:vInventory,pages:vPages,"pages-edit":vPageEditor,media:vMedia,
  campaigns:vCampaigns,orders:vOrders,payments:vPayments,refunds:vRefunds,payouts:vPayouts,
  errors:vErrors,settings:vSettings};

function render(){
  $("#view").innerHTML=(VIEWS[S.route]||vOverview)();
  $("#title").textContent=TITLE[S.route]||"Overview";
  $("#crumb").textContent=CRUMB[S.route]||"Platform";
  $("#side").innerHTML=`<div class="logo" style="margin-bottom:24px;padding:0 8px">
      <div class="logo-mark">F</div><div class="logo-txt">Ferixas</div></div>
    ${NAV.map(([g,items])=>`<div class="ngroup"><span class="up">${g}</span>
      ${items.map(([id,l,ic])=>`<div class="nitem ${S.route===id?"on":""}" data-go="${id}">
        <span class="ic">${ic}</span><span>${l}</span></div>`).join("")}</div>`).join("")}
    <button class="btn ghost full" style="margin-top:6px;height:38px;font-size:11.5px"
      onclick="location.reload()">Sign out</button>`;
  $("#tabs").innerHTML=[["overview","Home","◉"],["customers","People","◍"],
    ["catalog","Catalogue","▤"],["pages","Content","▢"],["orders","Orders","▭"],
    ["settings","Settings","⚙"]].map(([id,l,ic])=>`<button class="tab ${S.route===id?"on":""}"
      data-go="${id}"><i>${ic}</i>${l}</button>`).join("");
  ["q1","q2","q3","q4"].forEach(id=>{
    const el=$("#"+id);
    if(el) el.oninput=ev=>{const v=ev.target.value,p=ev.target.selectionStart;
      S.q=v;render();const n=$("#"+id);if(n){n.focus();n.setSelectionRange(p,p);}};});
  $("#vbar").innerHTML=S.viewAs?`<div class="vbar">Viewing as ${e(S.viewAs.name)} — read only
    <button onclick="S.viewAs=null;render()">Stop viewing</button></div>`:"";
}

document.addEventListener("click",ev=>{
  const t=ev.target;
  const g=t.closest("[data-go]");if(g){go(g.dataset.go);return;}
  const sg=t.closest("[data-seg]");if(sg){S.seg=sg.dataset.seg;render();return;}
  const pf=t.closest("[data-pf]");if(pf){S.filter=pf.dataset.pf;render();return;}
  const inv=t.closest("[data-inv]");if(inv){S.inv=inv.dataset.inv;render();return;}
  const sb=t.closest("[data-stab]");if(sb){S.stab=sb.dataset.stab;render();return;}
  const pt=t.closest("[data-ptab]");if(pt){S.tab=Number(pt.dataset.ptab);renderProduct();return;}
  const p2=t.closest("[data-ptab2]");if(p2){S.ptab=Number(p2.dataset.ptab2);render();return;}
  const se=t.closest("[data-sec]");
  if(se&&S.doc){S.sec=S.doc.sections.find(s=>s.id===se.dataset.sec)||S.sec;S.ptab=0;render();return;}
  const cu=t.closest("[data-cust]");if(cu){openCustomer(cu.dataset.cust);return;}
  const pr=t.closest("[data-prod]");if(pr){openProduct(pr.dataset.prod);return;}
  const er=t.closest("[data-err]");if(er){openError(er.dataset.err);return;}
  const sw=t.closest("[data-sw]");
  if(sw){const k=sw.dataset.sw;DB.toggles[k]=!DB.toggles[k];
    log("toggle.set",k,DB.toggles[k]?"on":"off");
    sw.classList.toggle("on",DB.toggles[k]);
    toast(TOGGLEDEFS.find(x=>x[0]===k)[1]+(DB.toggles[k]?" on":" off"));return;}
  const pb=t.closest("#p_pub");if(pb){pb.classList.toggle("on");return;}
});
$("#dClose").onclick=closeDrawer;
$("#scrim").onclick=closeDrawer;
document.addEventListener("keydown",ev=>{if(ev.key==="Escape")closeDrawer();});
$("#loginform").onsubmit=ev=>{ev.preventDefault();
  $("#login").style.display="none";$("#app").classList.add("on");S.route="overview";render();};
