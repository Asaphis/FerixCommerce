/* ══ data: the real seeded platform, real local photographs ══ */
const MEDIA="/media/demo/";
const IMG=["headphones-1-900x900.jpg","tablet-1-900x900.jpg","airfryer-1-900x900.jpg",
  "bedding-1-900x900.jpg","runningshoe-1-900x900.jpg","sneaker-1-900x900.jpg",
  "television-1-900x900.jpg","serum-1-900x900.jpg","drill-1-900x900.jpg",
  "tshirt-1-900x900.jpg","smartwatch-1-900x900.jpg","coffee-1-900x900.jpg"];
const BANNER=["hero-main-1600x700.jpg","home-refresh-1600x700.jpg","tech-desk-1600x700.jpg",
  "value-picks-1600x700.jpg","new-season-1600x700.jpg","ferixas-store-1600x700.jpg"];
const SLIM="hero-slim-1600x300.jpg";
const CATIMG=["phones-tablets-900x900.jpg","sofa-interior-900x900.jpg","clothing-rack-900x900.jpg",
  "cosmetics-bottles-900x900.jpg","running-track-900x900.jpg","market-produce-900x900.jpg"];
const BRANDIMG=["brand-adidas-900x900.jpg","brand-bosch-900x900.jpg","brand-lg-900x900.jpg",
  "brand-nike-900x900.jpg","brand-nivea-900x900.jpg","brand-philips-900x900.jpg",
  "brand-samsung-900x900.jpg","brand-sony-900x900.jpg"];

/* ══ the section contract, taken from the storefront's own renderer ══
   board.tsx: hero_banner → BoardHero, promo_strip → BoardPromo + chips,
   category_grid → BoardDepartments, product_grid/product_carousel → BoardProductGrid,
   brand_carousel → BoardBrands, featured_stores → BoardStores, hero_slim → BoardBanner,
   promo_slots → handled by page.tsx. Each field below is one the storefront reads. */
const SECTION_SPEC={
  hero_banner:{name:"Hero banner",render:"BoardHero",family:"Editorial",
    fields:[["heading","Headline"],["body","Sub-heading"],["ctaLabel","Button text"],
      ["ctaHref","Button link"],["image","Background photo"]],
    desc:"Full-width photo with a headline, sub-heading and one button."},
  promo_strip:{name:"Promo strip",render:"BoardPromo + chips",family:"Promo",
    fields:[["heading","Strip text"],["body","Secondary text"]],
    desc:"A thin announcement bar. The storefront also draws the department chips under it."},
  category_grid:{name:"Departments",render:"BoardDepartments",family:"Catalogue",
    fields:[["heading","Title"],["body","Note beside title"]],
    desc:"The department cards. Content comes from the live category list, not from here."},
  product_grid:{name:"Product grid",render:"BoardProductGrid",family:"Catalogue",
    fields:[["heading","Title"],["body","Note"],["source","Feed"],["limit","How many"]],
    desc:"Products pulled from an automatic feed."},
  product_carousel:{name:"Product carousel",render:"BoardProductGrid",family:"Catalogue",
    fields:[["heading","Title"],["body","Note"],["source","Feed"],["limit","How many"]],
    desc:"Same feed as the grid, laid out as a rail."},
  brand_carousel:{name:"Brands",render:"BoardBrands",family:"Catalogue",
    fields:[["heading","Title"]],
    desc:"Circular brand badges. Content comes from the brand list."},
  featured_stores:{name:"Featured stores",render:"BoardStores",family:"Seller",
    fields:[["heading","Title"]],
    desc:"The featured seller card."},
  hero_slim:{name:"Slim banner",render:"BoardBanner",family:"Editorial",
    fields:[["heading","Headline"],["body","Sub-heading"],["image","Photo"]],
    desc:"A short wide banner between sections."},
  promo_slots:{name:"Promo slots",render:"page.tsx",family:"Promo",
    fields:[["heading","Title"]],
    desc:"The pair of promotional slots near the foot of the page."}
};
const FEEDS=["best_sellers","newest_arrivals","on_sale","related"];

const SECTION_TYPES=Object.keys(SECTION_SPEC);

/* ══ state ══ */
const DB={
  products:[
    ["WH-1000XM5 Wireless Headphones","Electronics",379,429,42],
    ["Galaxy Tab S9 11-inch","Electronics",649,699,18],
    ["AirFryer XXL 7.2L","Home & Living",219,259,26],
    ["Linen Bedding Set — King","Home & Living",149,null,31],
    ["Air Zoom Pegasus 41","Sports & Outdoor",139,165,54],
    ["Ultraboost Light","Sports & Outdoor",189,220,37],
    ["OLED evo C4 55-inch","Electronics",1299,1499,7],
    ["Hydrating Face Serum 30ml","Beauty & Care",29,35,120],
    ["Cordless Drill 18V","Home & Living",129,149,23],
    ["Everyday Cotton Tee","Fashion",34,null,88],
    ["Smart Watch Series 9","Electronics",429,479,15],
    ["Ceramic Pour-Over Set","Home & Living",59,69,3]
  ].map((p,i)=>({id:"p"+i,title:p[0],cat:p[1],price:p[2],was:p[3],stock:p[4],img:MEDIA+IMG[i],
    sku:"FX-"+(1000+i),status:"published",
    desc:"Premium "+p[0].toLowerCase()+" from the Ferixas catalogue."})),

  cats:[{slug:"electronics",name:"Electronics",visible:true,img:MEDIA+CATIMG[0]},
    {slug:"home-living",name:"Home & Living",visible:true,img:MEDIA+CATIMG[1]},
    {slug:"fashion",name:"Fashion",visible:true,img:MEDIA+CATIMG[2]},
    {slug:"beauty",name:"Beauty & Care",visible:true,img:MEDIA+CATIMG[3]},
    {slug:"sports",name:"Sports & Outdoor",visible:true,img:MEDIA+CATIMG[4]},
    {slug:"groceries",name:"Groceries",visible:false,img:MEDIA+CATIMG[5]}],

  brands:["Adidas","Bosch","LG","Nike","Nivea","Philips","Samsung","Sony"]
    .map((b,i)=>({id:"b"+i,name:b,visible:true,img:MEDIA+BRANDIMG[i]})),

  docs:[{id:"doc0",title:"Homepage",path:"/",status:"published"},
    {id:"doc1",title:"Explore & search",path:"/browse",status:"published"},
    {id:"doc2",title:"Product page",path:"/product",status:"published"},
    {id:"doc3",title:"Storefront",path:"/store",status:"published"},
    {id:"doc4",title:"About",path:"/about",status:"published"},
    {id:"doc5",title:"Contact",path:"/contact",status:"published"},
    {id:"doc6",title:"FAQ",path:"/faq",status:"published"},
    {id:"doc7",title:"Help",path:"/help",status:"published"},
    {id:"doc8",title:"Returns policy",path:"/returns",status:"published"},
    {id:"doc9",title:"Shipping policy",path:"/shipping",status:"published"},
    {id:"doc10",title:"Privacy policy",path:"/privacy",status:"published"},
    {id:"doc11",title:"Terms",path:"/terms",status:"published"}],

  users:[
    {id:"u1",name:"Hussenitolani",email:"hussenitolani5@gmail.com",joined:"25 Dec 2026",
     last:"just now",plan:"free",orders:0,spent:0,blocked:false,phone:"",addr:0,notes:[]},
    {id:"u2",name:"Asaphis",email:"asaphis.org@gmail.com",joined:"25 Dec 2026",last:"2 hours ago",
     plan:"business",orders:3,spent:1284,blocked:false,phone:"+234 801 234 5678",addr:2,notes:[]},
    {id:"u3",name:"Ada Lovelace",email:"ada@example.com",joined:"18 Dec 2026",last:"3 days ago",
     plan:"plus",orders:6,spent:942.5,blocked:false,phone:"",addr:1,notes:[]},
    {id:"u4",name:"Grace Hopper",email:"grace@example.com",joined:"12 Dec 2026",last:"1 week ago",
     plan:"free",orders:1,spent:149,blocked:false,phone:"",addr:1,notes:[]},
    {id:"u5",name:"Chinedu Okafor",email:"chinedu@example.com",joined:"2 Nov 2026",
     last:"2 weeks ago",plan:"free",orders:0,spent:0,blocked:true,phone:"+234 809 111 2233",
     addr:0,notes:[]}
  ],

  orders:[
    {id:"FX-1001",cust:"Ada Lovelace",email:"ada@example.com",total:379,pay:"paid",ful:"delivered",
     date:"22 Dec",items:[["WH-1000XM5 Wireless Headphones",379,1]],log:[["Placed","22 Dec"]]},
    {id:"FX-1002",cust:"Asaphis",email:"asaphis.org@gmail.com",total:868,pay:"paid",ful:"shipped",
     date:"23 Dec",items:[["Galaxy Tab S9 11-inch",649,1],["AirFryer XXL 7.2L",219,1]],
     log:[["Placed","23 Dec"],["Shipped","24 Dec · FX-TRK-9912"]]},
    {id:"FX-1003",cust:"Grace Hopper",email:"grace@example.com",total:149,pay:"paid",ful:"processing",
     date:"24 Dec",items:[["Linen Bedding Set — King",149,1]],log:[["Placed","24 Dec"]]},
    {id:"FX-1004",cust:"Ada Lovelace",email:"ada@example.com",total:59,pay:"pending",ful:"processing",
     date:"25 Dec",items:[["Ceramic Pour-Over Set",59,1]],log:[["Placed","25 Dec"]]}
  ],

  refunds:[{id:"rfd_1",order:"FX-0998",cust:"Ada Lovelace",amt:120,why:"Arrived damaged",
    state:"recorded",by:"asaphis.org@gmail.com",at:"20 Dec"}],
  payouts:[], campaigns:[],
  media:[...IMG.map((f,i)=>({id:"m"+i,name:f,url:MEDIA+f})),
    ...BANNER.map((f,i)=>({id:"b"+i,name:f,url:MEDIA+f})),
    ...BRANDIMG.map((f,i)=>({id:"br"+i,name:f,url:MEDIA+f}))],

  errors:[
    {id:"e1",at:"25 Dec 14:02",route:"/catalog/products",code:500,msg:"Catalogue feed timeout",
     who:"hussenitolani5@gmail.com",
     trace:"Traceback (most recent call last)\n  File \"app.py\", line 812, in catalog\n    rows = feed(db)\nTimeoutError: catalogue feed exceeded 8s"},
    {id:"e2",at:"24 Dec 09:11",route:"/checkout/place",code:503,msg:"Provider not configured",
     who:"ada@example.com",
     trace:"CheckoutError: no payment provider configured\n  at checkout.place()"},
    {id:"e3",at:"23 Dec 18:40",route:"/admin/media/upload",code:500,msg:"Unsupported image type",
     who:"asaphis.org@gmail.com",trace:"ValueError: unsupported image type 'image/heic'"}
  ],

  audit:[["25 Dec 14:20","user.block","chinedu@example.com","abuse"],
    ["25 Dec 14:05","order.refund","FX-0998","120.00 damaged"],
    ["24 Dec 16:32","toggle.set","payments.transfer","off"],
    ["24 Dec 11:02","catalog.update","OLED evo C4","price"],
    ["23 Dec 09:15","user.impersonate","ada@example.com","support"]
  ].map(a=>({at:a[0],act:a[1],target:a[2],detail:a[3]})),

  settings:{name:"Ferixas",support:"help@ferixas.com",currency:"USD",locale:"en-US",
    tax:7.5,freeOver:120,standard:6.5,express:14,emailProvider:"Resend",sender:""},
  providers:{paystack:{connected:false,mode:"test",key:""},
    flutterwave:{connected:false,mode:"test",key:""},stripe:{connected:false,mode:"test",key:""}},
  team:[{id:"t1",email:"asaphis.org@gmail.com",role:"owner",protected:true}],
  toggles:{checkout:true,promotions:true,"payments.card":true,"payments.transfer":false,
    reviews:true,new_signups:true}
};

/* the nine real homepage sections, with the fields the storefront actually reads */
DB.docs[0].sections=[
  {id:"sec_home_hero",type:"hero_banner",visible:true,position:0,
   heading:"Everything you need, from people you trust",
   body:"Shop the platform's own catalogue alongside verified independent stores. Every listing shows who sells it.",
   ctaLabel:"Shop the sale",ctaHref:"/browse",image:MEDIA+BANNER[0]},
  {id:"sec_home_strip",type:"promo_strip",visible:true,position:1,
   heading:"Free delivery over $120",body:"On every order, every store"},
  {id:"sec_home_departments",type:"category_grid",visible:true,position:2,
   heading:"Departments",body:"Six departments, one cart"},
  {id:"sec_home_picks",type:"product_grid",visible:true,position:3,
   heading:"Ferixas picks",body:"Hand-picked by our team",source:"best_sellers",limit:"8"},
  {id:"sec_home_slim",type:"hero_slim",visible:true,position:4,
   heading:"Refresh the home",body:"New season, new prices",image:MEDIA+SLIM},
  {id:"sec_home_carousel",type:"product_carousel",visible:true,position:5,
   heading:"Just arrived",body:"New this week",source:"newest_arrivals",limit:"8"},
  {id:"sec_home_brands",type:"brand_carousel",visible:true,position:6,
   heading:"Brands we carry",body:"Eight brands, all verified"},
  {id:"sec_home_stores",type:"featured_stores",visible:true,position:7,
   heading:"Featured stores",body:""},
  {id:"sec_home_slot",type:"promo_slots",visible:true,position:8,
   heading:"More to explore",body:""}
];
["doc1","doc2","doc3","doc4","doc5","doc6","doc7"].forEach((id,n)=>{
  DB.docs.find(d=>d.id===id).sections=[
    {id:id+"_hero",type:"hero_banner",visible:true,position:0,heading:DB.docs.find(d=>d.id===id).title,
     body:"",ctaLabel:"Browse",ctaHref:"/browse",image:MEDIA+BANNER[(n+1)%BANNER.length]},
    {id:id+"_grid",type:"product_grid",visible:true,position:1,heading:"Products",body:"",
     source:"newest_arrivals",limit:"8"}
  ];
});
["doc8","doc9","doc10","doc11"].forEach(id=>{
  DB.docs.find(d=>d.id===id).sections=[
    {id:id+"_strip",type:"promo_strip",visible:true,position:0,heading:"Policy",body:""}
  ];
});

const TOGGLEDEFS=[
  ["checkout","Checkout","Let customers place orders. Off refuses checkout with a clear message."],
  ["promotions","Promotions","Show flash sales and campaign prices on the storefront."],
  ["payments.card","Card payments","Offer card at checkout."],
  ["payments.transfer","Bank transfer","Offer bank transfer at checkout."],
  ["reviews","Product reviews","Let customers read and write reviews."],
  ["new_signups","New sign-ups","Allow new customers to register."]
];

/* ══ view state ══ */
const S={route:"overview",q:"",seg:"all",tab:0,stab:"general",viewAs:null,
  doc:null,sec:null,ptab:0,prod:null,filter:"all",inv:"low",vp:"mobile"};

const $=s=>document.querySelector(s);
const e=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const m=n=>"$"+Number(n).toLocaleString("en-US",{maximumFractionDigits:2});
let tt;
function toast(x){const t=$("#toast");t.textContent=x;t.classList.add("on");
  clearTimeout(tt);tt=setTimeout(()=>t.classList.remove("on"),2400);}
function log(act,target,detail){
  const d=new Date();
  DB.audit.unshift({at:d.toLocaleDateString("en-GB",{day:"2-digit",month:"short"})+" "+
    d.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"}),act,target,detail:detail||""});
}

/* ══ drawer, form, confirm ══ */
function openDrawer(){$("#drawer").classList.add("on");$("#scrim").classList.add("on");}
function closeDrawer(){$("#drawer").classList.remove("on");$("#scrim").classList.remove("on");}
function form(title,sub,fields,cta,onSave){
  $("#dTitle").textContent=title;$("#dSub").textContent=sub||"";
  $("#dBody").innerHTML=fields.map(f=>{
    const id="f_"+f.k;
    if(f.type==="area") return `<div class="fld"><label class="lab">${e(f.label)}</label>
      <textarea id="${id}">${e(f.value)}</textarea></div>`;
    if(f.type==="select") return `<div class="fld"><label class="lab">${e(f.label)}</label>
      <select class="inp" id="${id}">${f.options.map(o=>
      `<option ${o===f.value?"selected":""}>${e(o)}</option>`).join("")}</select></div>`;
    return `<div class="fld"><label class="lab">${e(f.label)}</label>
      <input class="inp" id="${id}" value="${e(f.value)}" placeholder="${e(f.ph||"")}"></div>`;
  }).join("");
  $("#dFoot").innerHTML=`<button class="btn full" id="fSave">${e(cta)}</button>`;
  $("#fSave").onclick=()=>{
    const v={};fields.forEach(f=>{const el=$("#f_"+f.k);v[f.k]=el?el.value:"";});
    onSave(v);closeDrawer();render();};
  openDrawer();
}
function confirmDo(title,body,cta,onYes){
  $("#dTitle").textContent=title;$("#dSub").textContent="";
  $("#dBody").innerHTML=`<p style="font-size:12.5px;line-height:1.75;color:#c8c9da;margin:0">${e(body)}</p>`;
  $("#dFoot").innerHTML=`<button class="btn ghost" onclick="closeDrawer()">Cancel</button>
    <button class="btn" id="cYes">${e(cta)}</button>`;
  $("#cYes").onclick=()=>{onYes();closeDrawer();render();};
  openDrawer();
}
