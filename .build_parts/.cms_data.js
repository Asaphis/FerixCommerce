/* ══════════════════════════════════════════════════════════════
   Every name in this file that a shopkeeper sees is plain English.
   Nothing technical is shown in the interface on purpose.
   ══════════════════════════════════════════════════════════════ */
const MEDIA = "/media/demo/";

const SCENES = ["hero-main-1600x700.jpg","home-refresh-1600x700.jpg","tech-desk-1600x700.jpg",
  "value-picks-1600x700.jpg","new-season-1600x700.jpg","hero-two-1600x700.jpg",
  "hero-three-1600x700.jpg","ferixas-store-1600x700.jpg","hero-slim-1600x300.jpg"];

const CATS = [
  {n:"Electronics", img:"phones-tablets-900x900.jpg"},
  {n:"Home & Living", img:"sofa-interior-900x900.jpg"},
  {n:"Fashion", img:"clothing-rack-900x900.jpg"},
  {n:"Beauty & Care", img:"cosmetics-bottles-900x900.jpg"},
  {n:"Sports & Outdoor", img:"running-track-900x900.jpg"},
  {n:"Groceries", img:"market-produce-900x900.jpg"}
];

const BRANDS = [
  {n:"Nike", img:"brand-nike-900x900.jpg"},{n:"Adidas", img:"brand-adidas-900x900.jpg"},
  {n:"Sony", img:"brand-sony-900x900.jpg"},{n:"Samsung", img:"brand-samsung-900x900.jpg"},
  {n:"LG", img:"brand-lg-900x900.jpg"},{n:"Bosch", img:"brand-bosch-900x900.jpg"},
  {n:"Philips", img:"brand-philips-900x900.jpg"},{n:"Nivea", img:"brand-nivea-900x900.jpg"}
];

const PRODUCTS = [
  {n:"Wireless Headphones", p:379, img:"headphones-1-900x900.jpg"},
  {n:"Tablet S9 11-inch", p:649, img:"tablet-1-900x900.jpg"},
  {n:"AirFryer XXL", p:219, img:"airfryer-1-900x900.jpg"},
  {n:"Linen Bedding Set", p:149, img:"bedding-1-900x900.jpg"},
  {n:"Running Shoes", p:139, img:"runningshoe-1-900x900.jpg"},
  {n:"Lifestyle Sneaker", p:189, img:"sneaker-1-900x900.jpg"},
  {n:"OLED Television 55", p:1299, img:"television-1-900x900.jpg"},
  {n:"Face Serum 30ml", p:29, img:"serum-1-900x900.jpg"},
  {n:"Cordless Drill 18V", p:129, img:"drill-1-900x900.jpg"},
  {n:"Cotton Tee", p:34, img:"tshirt-1-900x900.jpg"},
  {n:"Smart Watch S9", p:429, img:"smartwatch-1-900x900.jpg"},
  {n:"Pour-Over Set", p:59, img:"coffee-1-900x900.jpg"}
];

const ALLPHOTOS = [...SCENES,
  ...PRODUCTS.map(p => p.img),
  ...CATS.map(c => c.img),
  ...BRANDS.map(b => b.img),
  "ferixas-logo-900x900.jpg"];

const u = f => MEDIA + f;

/* ── the page being edited ─────────────────────────────────── */
let seq = 0;
const nid = p => p + (++seq);

const PAGE = {
  title: "Homepage",
  path: "/",
  status: "Live",
  sections: [
    {id:nid("s"), name:"Top banner", layout:"cover", visible:true, pad:"medium", blocks:[
      {id:nid("b"), kind:"photo", src:u("hero-main-1600x700.jpg"), size:"full"},
      {id:nid("b"), kind:"heading", text:"Everything you need, from people you trust", size:"l"},
      {id:nid("b"), kind:"paragraph",
        text:"Shop our own catalogue alongside verified independent stores.", size:"s"},
      {id:nid("b"), kind:"button", text:"Shop the sale", href:"/browse", size:"s"}
    ]},
    {id:nid("s"), name:"Announcement bar", layout:"stack", visible:true, pad:"none", blocks:[
      {id:nid("b"), kind:"heading", text:"Free delivery on orders over $120", size:"s"}
    ]},
    {id:nid("s"), name:"Shop by department", layout:"stack", visible:true, pad:"medium", blocks:[
      {id:nid("b"), kind:"heading", text:"Shop by department", size:"m"},
      {id:nid("b"), kind:"paragraph", text:"Six departments, one basket.", size:"s"},
      {id:nid("b"), kind:"departments", count:6}
    ]},
    {id:nid("s"), name:"Ferixas picks", layout:"stack", visible:true, pad:"medium", blocks:[
      {id:nid("b"), kind:"heading", text:"Ferixas picks", size:"m"},
      {id:nid("b"), kind:"products", pick:"best", count:4}
    ]},
    {id:nid("s"), name:"Wide banner", layout:"cover", visible:true, pad:"medium", blocks:[
      {id:nid("b"), kind:"photo", src:u("hero-slim-1600x300.jpg"), size:"full"},
      {id:nid("b"), kind:"heading", text:"Refresh the home", size:"m"},
      {id:nid("b"), kind:"paragraph", text:"New season, new prices.", size:"s"}
    ]},
    {id:nid("s"), name:"Just arrived", layout:"stack", visible:true, pad:"medium", blocks:[
      {id:nid("b"), kind:"heading", text:"Just arrived", size:"m"},
      {id:nid("b"), kind:"products", pick:"new", count:4}
    ]},
    {id:nid("s"), name:"Brands we carry", layout:"stack", visible:true, pad:"medium", blocks:[
      {id:nid("b"), kind:"heading", text:"Brands we carry", size:"m"},
      {id:nid("b"), kind:"brands", count:4}
    ]},
    {id:nid("s"), name:"Featured shop", layout:"stack", visible:true, pad:"medium", blocks:[
      {id:nid("b"), kind:"photo", src:u("ferixas-store-1600x700.jpg"), size:"full"},
      {id:nid("b"), kind:"heading", text:"Ferixas Official", size:"m"},
      {id:nid("b"), kind:"paragraph", text:"Our own store, 12 products.", size:"s"}
    ]},
    {id:nid("s"), name:"Two pictures side by side", layout:"stack", visible:true, pad:"medium", blocks:[
      {id:nid("b"), kind:"heading", text:"More to explore", size:"m"},
      {id:nid("b"), kind:"gallery", cols:2,
        srcs:[u("home-refresh-1600x700.jpg"), u("new-season-1600x700.jpg")]}
    ]}
  ]
};

/* ── what a person can add ─────────────────────────────────── */
const KINDS = {
  photo:      {name:"Photo",        about:"One picture, on its own."},
  gallery:    {name:"Photo gallery",about:"Several pictures in a row."},
  heading:    {name:"Heading",      about:"A title line, big or small."},
  paragraph:  {name:"Text",         about:"A few lines of writing."},
  button:     {name:"Button",       about:"A link people can tap."},
  products:   {name:"Product row",  about:"Products straight from your catalogue."},
  departments:{name:"Department cards", about:"Your categories, as pictures."},
  brands:     {name:"Brand logos",  about:"Brands you carry, as circles."}
};

const SECTIONS_ADD = [
  {name:"Blank section", about:"An empty space you fill yourself.", layout:"stack"},
  {name:"Banner with photo", about:"A big picture with words on top.", layout:"cover"},
  {name:"Heading and text", about:"A title with a paragraph under it.", layout:"stack"},
  {name:"Product row", about:"A grid of products from the catalogue.", layout:"stack"},
  {name:"Photo gallery", about:"A wall of pictures.", layout:"stack"},
  {name:"Department cards", about:"Your categories as pictures.", layout:"stack"}
];

/* ── state ─────────────────────────────────────────────────── */
const S = { sel: PAGE.sections[0].id, dev:"phone", pickFor:null };

/* ── helpers ───────────────────────────────────────────────── */
const esc = s => String(s == null ? "" : s)
  .replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const money = n => "$" + Number(n).toLocaleString("en-US");
const sec = id => PAGE.sections.find(s => s.id === id) || null;
const blk = id => { for(const s of PAGE.sections){ const b = s.blocks.find(x=>x.id===id); if(b) return b; } return null; };
const cur = () => sec(S.sel) || PAGE.sections[0];

function summary(s){
  const pics = s.blocks.reduce((n,b) => n + (b.kind==="photo"?1:0) +
    (b.kind==="gallery"?b.srcs.length:0), 0);
  const texts = s.blocks.filter(b => b.kind==="heading" || b.kind==="paragraph").length;
  const feeds = s.blocks.filter(b => ["products","departments","brands"].includes(b.kind)).length;
  const bits = [];
  if(pics) bits.push(pics + (pics>1?" photos":" photo"));
  if(texts) bits.push(texts + (texts>1?" texts":" text"));
  if(feeds) bits.push(feeds + (feeds>1?" lists":" list"));
  if(s.blocks.some(b=>b.kind==="button")) bits.push("button");
  return bits.length ? bits.join(" · ") : "empty";
}
function thumb(s){
  const p = s.blocks.find(b => b.kind==="photo");
  if(p) return p.src;
  const g = s.blocks.find(b => b.kind==="gallery");
  if(g && g.srcs.length) return g.srcs[0];
  const d = s.blocks.find(b => b.kind==="departments");
  if(d) return u(CATS[0].img);
  const br = s.blocks.find(b => b.kind==="brands");
  if(br) return u(BRANDS[0].img);
  return u("hero-slim-1600x300.jpg");
}
const padFor = p => p==="none" ? "0px" : p==="large" ? "18px 0" : "11px 0";

/* ══ left: the sections on this page ══ */
function railHTML(){
  const shown = PAGE.sections.filter(s => s.visible).length;
  return `<h3>Sections on this page</h3>
    <p class="hint">Top to bottom, exactly as visitors see it. Tap one to change what's inside.</p>
    <div class="sec-list">${PAGE.sections.map(s => `
      <div class="sec-item ${s.id===S.sel?"on":""} ${s.visible?"":"dim"}" data-sel="${s.id}">
        <img class="th" src="${thumb(s)}" alt="">
        <div style="flex:1;min-width:0">
          <div class="nm">${esc(s.name)}</div>
          <div class="mt">${esc(summary(s))}</div>
        </div>
        <button class="iconbtn" data-hide="${s.id}"
          title="${s.visible?"Hide from the site":"Show on the site"}">${s.visible?"◉":"◌"}</button>
      </div>`).join("")}</div>
    <button class="addbtn" style="margin-top:12px" data-addsection>+ Add a section</button>
    <p class="hint" style="margin:12px 0 0">${shown} of ${PAGE.sections.length} showing on the site.</p>`;
}

/* ══ middle: the page itself ══ */
function stageHTML(){
  const live = PAGE.sections.filter(s => s.visible);
  return `<div class="stage-head">
      <div><div class="sh-title">Live preview</div>
        <div class="sh-sub">Tap any part of the page to edit it.</div></div>
      <div class="devices">
        <button data-dev="phone" class="${S.dev==="phone"?"on":""}">Phone</button>
        <button data-dev="desktop" class="${S.dev==="desktop"?"on":""}">Desktop</button>
      </div>
    </div>
    <div class="preview-wrap ${S.dev}">
      <div class="phone">
        <div class="notch"><i></i></div>
        <div class="pv-body">${live.length ? live.map(pvSection).join("")
          : `<div class="pv-empty">Nothing is showing yet.<br>Add a section, or switch one back on.</div>`}</div>
      </div>
    </div>`;
}

function pvSection(s){
  const on = s.id === S.sel ? " sel" : "";
  const badge = `<span class="badge">Editing</span>`;
  if(s.layout === "cover"){
    const bg = s.blocks.find(b => b.kind === "photo");
    const rest = s.blocks.filter(b => b !== bg && b.kind !== "photo");
    return `<div class="pv-sec${on}" data-psel="${s.id}">${badge}
      <div class="pv-hero">
        ${bg?`<img class="bgimg" src="${bg.src}" alt="">`:""}
        <div class="scrim"></div>
        <div class="pv-hero-in">${rest.map(pvBlock).join("")}</div>
      </div></div>`;
  }
  return `<div class="pv-sec pv-stack${on}" data-psel="${s.id}">${badge}
    <div class="pv-inner" style="padding:${padFor(s.pad)}">${s.blocks.map(pvBlock).join("") ||
      `<div class="pv-empty">This section is empty.<br>Add something to it.</div>`}</div></div>`;
}

function pvBlock(b){
  if(b.kind === "photo") return `<img class="pv-img ${b.size==="half"?"half":""}" src="${b.src}" alt="">`;
  if(b.kind === "gallery")
    return `<div class="gal c${b.cols}">${b.srcs.map(x=>`<img src="${x}" alt="">`).join("")}</div>`;
  if(b.kind === "heading") return `<div class="pv-h fs-${b.size}">${esc(b.text)}</div>`;
  if(b.kind === "paragraph") return `<p class="pv-p fs-${b.size}">${esc(b.text)}</p>`;
  if(b.kind === "button") return `<div><span class="pv-btn">${esc(b.text||"Button")}</span></div>`;
  if(b.kind === "products"){
    const list = b.pick === "new" ? [...PRODUCTS].reverse() : PRODUCTS;
    return `<div class="pv-prods">${list.slice(0, b.count).map(p => `
      <div class="prod"><img src="${u(p.img)}" alt=""><b>${esc(p.n)}</b><span>${money(p.p)}</span></div>`).join("")}</div>`;
  }
  if(b.kind === "departments")
    return `<div class="pv-cats">${CATS.slice(0, b.count).map(c => `
      <div><img src="${u(c.img)}" alt=""><span>${esc(c.n)}</span></div>`).join("")}</div>`;
  if(b.kind === "brands")
    return `<div class="pv-brands">${BRANDS.slice(0, b.count).map(x => `
      <div><img src="${u(x.img)}" alt=""></div>`).join("")}</div>`;
  return "";
}

/* ══ right: what's inside the chosen section ══ */
function sizeOptions(b){
  if(b.kind === "heading" || b.kind === "paragraph")
    return [{v:"s",l:"Small"},{v:"m",l:"Medium"},{v:"l",l:"Large"}].map(o=>
      ({...o, on: b.size === o.v}));
  if(b.kind === "photo")
    return [{v:"full",l:"Full width"},{v:"half",l:"Half width"}].map(o=>({...o, on: b.size === o.v}));
  if(b.kind === "gallery")
    return [2,3,4].map(n=>({v:n, l:n+" across", on: b.cols === n}));
  if(b.kind === "button")
    return [{v:"s",l:"Normal"},{v:"m",l:"Large"}].map(o=>({...o, on: (b.size||"s") === o.v}));
  if(b.kind === "products")
    return [{v:4,l:"4 products"},{v:8,l:"8 products"},{v:12,l:"12 products"}]
      .map(o=>({...o, on: b.count === o.v}));
  if(b.kind === "departments")
    return [{v:3,l:"3 cards"},{v:6,l:"6 cards"}].map(o=>({...o, on: b.count === o.v}));
  if(b.kind === "brands")
    return [{v:4,l:"4 logos"},{v:8,l:"8 logos"}].map(o=>({...o, on: b.count === o.v}));
  return [];
}

function blockLine(b){
  if(b.kind === "photo") return b.src.split("/").pop();
  if(b.kind === "gallery") return b.srcs.length + " pictures";
  if(b.kind === "products") return (b.pick === "new" ? "Newest products" : "Best sellers") + " · " + b.count;
  if(b.kind === "departments") return b.count + " department cards";
  if(b.kind === "brands") return b.count + " brand logos";
  return b.text || "empty — type something";
}

function blockIcon(b){
  if(b.kind === "heading") return `<b style="font-size:15px;color:#7b8275">H</b>`;
  if(b.kind === "paragraph") return `<span style="font-size:9px;line-height:1.1;color:#7b8275">≡</span>`;
  if(b.kind === "button") return `<span style="width:18px;height:8px;border-radius:99px;background:#b9c4b2;display:block"></span>`;
  if(b.kind === "products") return `<span style="font-size:9px;color:#7b8275">▦</span>`;
  if(b.kind === "departments") return `<span style="font-size:9px;color:#7b8275">▩</span>`;
  if(b.kind === "brands") return `<span style="font-size:9px;color:#7b8275">◎</span>`;
  return `<span style="font-size:9px;color:#7b8275">▣</span>`;
}

function blkHTML(b, i, total){
  const k = KINDS[b.kind] || {name:b.kind};
  const isPic = (b.kind === "photo" || b.kind === "gallery");
  const thumbCell = isPic
    ? `<img src="${b.kind==="photo" ? b.src : (b.srcs[0]||"")}" alt="">`
    : blockIcon(b);
  let editor = "";
  if(b.kind === "heading")
    editor = `<input data-text="${b.id}" value="${esc(b.text)}" placeholder="Type your heading">`;
  if(b.kind === "paragraph")
    editor = `<textarea data-text="${b.id}" rows="2" placeholder="Type your text">${esc(b.text)}</textarea>`;
  if(b.kind === "button") editor = `<input data-text="${b.id}" value="${esc(b.text)}" placeholder="Button label">
    <input data-href="${b.id}" value="${esc(b.href||"")}" placeholder="Where it goes, e.g. /browse">`;
  if(b.kind === "photo")
    editor = `<button class="btn ghost sm" style="margin-top:8px" data-photo="${b.id}">Change picture</button>`;
  if(b.kind === "gallery")
    editor = `<div class="sizebar">${b.srcs.map((src,gi) => `
      <button style="padding:0;border:2px solid #e4e8dd;border-radius:9px;overflow:hidden;width:40px;height:40px"
        data-gpic="${b.id}:${gi}"><img src="${src}" style="width:100%;height:100%;object-fit:cover"></button>`).join("")}
      <button class="btn ghost sm" style="height:40px" data-gpic="${b.id}:new">+ Add</button></div>`;
  if(b.kind === "products")
    editor = `<div class="sizebar">
      <button class="${b.pick==="best"?"on":""}" data-pick2="${b.id}:best">Best sellers</button>
      <button class="${b.pick==="new"?"on":""}" data-pick2="${b.id}:new">Newest</button></div>`;
  return `<div class="blk">
    <div class="top">
      <div class="thumb">${thumbCell}</div>
      <div class="info"><b>${k.name}</b><span>${esc(blockLine(b))}</span></div>
      <div class="ctl">
        <button class="iconbtn" data-move="${b.id}:-1" ${i===0?"disabled style=opacity:.3":""}>↑</button>
        <button class="iconbtn" data-move="${b.id}:1" ${i===total-1?"disabled style=opacity:.3":""}>↓</button>
        <button class="iconbtn" data-del="${b.id}">✕</button>
      </div>
    </div>
    ${editor}
    ${(cur().layout === "cover" && b.kind === "photo") ? "" :
      `<div class="sizebar">${sizeOptions(b).map(o => `
      <button class="${o.on?"on":""}" data-size="${b.id}:${o.v}">${o.l}</button>`).join("")}</div>`}
  </div>`;
}

function panelHTML(){
  const s = cur();
  if(!s) return `<div class="panel-body"><p style="font-size:12.5px;color:var(--muted)">
    This page has no sections yet. Add one on the left to begin.</p></div>`;
  const idx = PAGE.sections.indexOf(s);
  return `<div class="panel-head">
      <input class="secname" id="secname" value="${esc(s.name)}" placeholder="Name this section">
      <div class="pmeta">Section ${idx+1} of ${PAGE.sections.length} ·
        ${s.visible?"showing on the site":"hidden from the site"}</div>
    </div>
    <div class="panel-body">
      <span class="lbl">What's inside this section</span>
      ${s.blocks.map((b,i) => blkHTML(b, i, s.blocks.length)).join("") ||
        `<p style="font-size:12px;color:var(--muted);margin:0 0 10px">
          Nothing yet. Add a photo, some words, or a product row.</p>`}
      <button class="addbtn" data-addcontent>+ Add content to this section</button>

      <span class="lbl">Section settings</span>
      <div class="rowline">
        <div><div class="l">Show on the site</div>
          <div class="d">Switch off to hide it without deleting anything.</div></div>
        <div class="switch ${s.visible?"on":""}" data-hide="${s.id}"></div>
      </div>
      <div class="rowline">
        <div><div class="l">Space above and below</div>
          <div class="d">How much air this section gets.</div></div>
      </div>
      <div class="sizebar" style="margin:-4px 0 4px">
        ${[["none","Tight"],["medium","Normal"],["large","Roomy"]].map(([v,l]) =>
          `<button class="${s.pad===v?"on":""}" data-pad="${s.id}:${v}">${l}</button>`).join("")}
      </div>
      <div class="rowline" style="border-top:0">
        <div><div class="l">Order on the page</div>
          <div class="d">Move it up or down the page.</div></div>
      </div>
      <div class="orderbtns">
        <button class="btn ghost sm" data-secmove="${s.id}:-1">↑ Move up</button>
        <button class="btn ghost sm" data-secmove="${s.id}:1">↓ Move down</button>
        <button class="btn ghost sm" data-secdup="${s.id}">Duplicate</button>
        <button class="btn ghost sm" data-secdel="${s.id}"
          style="color:#b4453a">Delete section</button>
      </div>
    </div>`;
}

function render(){
  document.getElementById("rail").innerHTML = railHTML();
  document.getElementById("stage").innerHTML = stageHTML();
  document.getElementById("panel").innerHTML = panelHTML();
  const chip = document.getElementById("pagechip");
  if(chip) chip.textContent = PAGE.title + " · " + PAGE.status;
}
function refreshPreview(){
  const body = document.querySelector(".pv-body");
  const live = PAGE.sections.filter(s => s.visible);
  if(body) body.innerHTML = live.length ? live.map(pvSection).join("")
    : `<div class="pv-empty">Nothing is showing yet.</div>`;
}
