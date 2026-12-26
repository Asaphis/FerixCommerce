
/* ══ sheets ══ */
const modal = () => document.getElementById("modal");
const sheetBox = () => document.getElementById("sheet");

function closeSheet(){ modal().classList.remove("on"); S.pickFor = null; }

let toastTimer;
function toast(msg){
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 2400);
}

function wire(kind){
  const bar = (w,h,extra="") => `<span class="wf-bar" style="width:${w};height:${h};${extra}"></span>`;
  const box = (w,h,extra="") => `<span class="wf-img" style="width:${w};height:${h};${extra}"></span>`;
  if(kind === "photo") return `<span class="wf-row">${box("72%","100%")}</span>`;
  if(kind === "gallery") return `<span class="wf-row">${box("22%","80%")}${box("22%","80%")}${box("22%","80%")}</span>`;
  if(kind === "heading") return `<span class="wf-row">${bar("60%","9px")}</span>`;
  if(kind === "paragraph") return `<span class="wf-row" style="flex-direction:column;gap:3px">${bar("80%","4px")}${bar("70%","4px")}${bar("50%","4px")}</span>`;
  if(kind === "button") return `<span class="wf-row">${bar("34px","9px","border-radius:99px;background:#8e9b86")}</span>`;
  if(kind === "products") return `<span class="wf-row">${box("22%","80%")}${box("22%","80%")}${box("22%","80%")}</span>`;
  if(kind === "departments") return `<span class="wf-row">${box("26%","80%","border-radius:4px")}${box("26%","80%","border-radius:4px")}${box("26%","80%","border-radius:4px")}</span>`;
  if(kind === "brands") return `<span class="wf-row"><span class="wf-circle" style="width:16px;height:16px"></span><span class="wf-circle" style="width:16px;height:16px"></span><span class="wf-circle" style="width:16px;height:16px"></span></span>`;
  if(kind === "blank") return `<span class="wf-row" style="border:1px dashed #cfd7c8;border-radius:4px;width:100%;height:100%"></span>`;
  if(kind === "banner") return `<span class="wf-row" style="position:relative">${box("100%","100%")}${bar("40%","5px","position:absolute;bottom:8px;left:6px;background:#fff")}</span>`;
  if(kind === "text") return `<span class="wf-row" style="flex-direction:column;gap:3px">${bar("50%","7px")}${bar("80%","4px")}${bar("64%","4px")}</span>`;
  return `<span class="wf-row">${bar("70%","6px")}</span>`;
}

function openAddContent(){
  const s = cur();
  sheetBox().innerHTML = `
    <div class="sheet-head"><div style="flex:1">
      <h3>What would you like to add?</h3>
      <p class="s">Pick one. It drops into "${esc(s.name)}" and you can change it straight away.</p>
    </div><button class="iconbtn" data-close>✕</button></div>
    <div class="tiles">${Object.keys(KINDS).map(k => `
      <button class="tile" data-kind="${k}">
        <span class="wf">${wire(k)}</span>
        <b>${KINDS[k].name}</b><span>${KINDS[k].about}</span>
      </button>`).join("")}</div>`;
  modal().classList.add("on");
}

function openAddSection(){
  sheetBox().innerHTML = `
    <div class="sheet-head"><div style="flex:1">
      <h3>Add a section</h3>
      <p class="s">A section is one band of the page. Pick a starting point — you can change everything after.</p>
    </div><button class="iconbtn" data-close>✕</button></div>
    <div class="tiles">${SECTIONS_ADD.map((x,i) => `
      <button class="tile" data-newsection="${i}">
        <span class="wf">${wire(i===0?"blank":i===1?"banner":i===2?"text":i===3?"products":i===4?"gallery":"departments")}</span>
        <b>${x.name}</b><span>${x.about}</span>
      </button>`).join("")}</div>`;
  modal().classList.add("on");
}

function openPhotoPicker(target){
  S.pickFor = target;
  const isGallery = target.indexOf("g:") === 0;
  sheetBox().innerHTML = `
    <div class="sheet-head"><div style="flex:1">
      <h3>Choose a picture</h3>
      <p class="s">${isGallery?"This adds one more picture to the gallery.":"This replaces the picture in the section."}
      Hit one to use it.</p>
    </div><button class="iconbtn" data-close>✕</button></div>
    <div class="photogrid">${ALLPHOTOS.map(f => `
      <button data-img="${f}"><img src="${u(f)}" alt=""></button>`).join("")}</div>`;
  modal().classList.add("on");
}

/* ══ actions ══ */
function selectSection(id){ S.sel = id; render(); }

function toggleVisible(id){
  const s = sec(id); if(!s) return;
  s.visible = !s.visible;
  toast(s.name + (s.visible ? " is showing again" : " is hidden from the site"));
  render();
}

function moveSection(id, dir){
  const i = PAGE.sections.findIndex(x => x.id === id), j = i + dir;
  if(i < 0 || j < 0 || j >= PAGE.sections.length) return;
  const [x] = PAGE.sections.splice(i, 1);
  PAGE.sections.splice(j, 0, x);
  toast("Moved " + (dir < 0 ? "up" : "down"));
  render();
}

function duplicateSection(id){
  const s = sec(id); if(!s) return;
  const copy = {...s, id:nid("s"), name:s.name + " (copy)",
    blocks:s.blocks.map(b => ({...b, id:nid("b"),
      srcs:b.srcs ? [...b.srcs] : undefined}))};
  const i = PAGE.sections.indexOf(s);
  PAGE.sections.splice(i + 1, 0, copy);
  S.sel = copy.id;
  toast("Duplicated — the copy is right below");
  render();
}

function deleteSection(id){
  const s = sec(id); if(!s) return;
  if(!confirm('Delete the section "' + s.name + '"? Everything inside it goes too.')) return;
  const i = PAGE.sections.indexOf(s);
  PAGE.sections.splice(i, 1);
  S.sel = (PAGE.sections[Math.min(i, PAGE.sections.length-1)] || {}).id;
  toast("Section deleted");
  render();
}

function addSection(index){
  const spec = SECTIONS_ADD[index];
  const fresh = {id:nid("s"), name:spec.name, layout:spec.layout, visible:true,
    pad:"medium", blocks:[]};
  if(index === 1){
    fresh.name = "Banner";
    fresh.blocks = [
      {id:nid("b"), kind:"photo", src:u("home-refresh-1600x700.jpg"), size:"full"},
      {id:nid("b"), kind:"heading", text:"A headline goes here", size:"l"},
      {id:nid("b"), kind:"button", text:"Shop now", href:"/browse", size:"s"}
    ];
  }
  if(index === 2){
    fresh.name = "Heading and text";
    fresh.blocks = [
      {id:nid("b"), kind:"heading", text:"A heading goes here", size:"m"},
      {id:nid("b"), kind:"paragraph", text:"A sentence or two about what you're showing.", size:"s"}
    ];
  }
  if(index === 3){
    fresh.name = "Product row";
    fresh.blocks = [
      {id:nid("b"), kind:"heading", text:"Our products", size:"m"},
      {id:nid("b"), kind:"products", pick:"best", count:4}
    ];
  }
  if(index === 4){
    fresh.name = "Photo gallery";
    fresh.blocks = [
      {id:nid("b"), kind:"heading", text:"Gallery", size:"m"},
      {id:nid("b"), kind:"gallery", cols:3,
        srcs:[u("tech-desk-1600x700.jpg"), u("value-picks-1600x700.jpg"), u("new-season-1600x700.jpg")]}
    ];
  }
  if(index === 5){
    fresh.name = "Shop by department";
    fresh.blocks = [
      {id:nid("b"), kind:"heading", text:"Shop by department", size:"m"},
      {id:nid("b"), kind:"departments", count:6}
    ];
  }
  const after = PAGE.sections.indexOf(cur());
  PAGE.sections.splice(after + 1, 0, fresh);
  S.sel = fresh.id;
  closeSheet();
  toast("Section added — it's right below the one you were on");
  render();
}

function addContent(kind){
  const s = cur(); if(!s) return;
  const b = {id:nid("b"), kind};
  if(kind === "photo"){ b.src = u("tech-desk-1600x700.jpg"); b.size = "full"; }
  if(kind === "gallery"){ b.cols = 3; b.srcs = [u("value-picks-1600x700.jpg"),
    u("home-refresh-1600x700.jpg"), u("new-season-1600x700.jpg")]; }
  if(kind === "heading"){ b.text = "Your heading"; b.size = "m"; }
  if(kind === "paragraph"){ b.text = "Your text goes here. Write what you want people to read."; b.size = "s"; }
  if(kind === "button"){ b.text = "Shop now"; b.href = "/browse"; b.size = "s"; }
  if(kind === "products"){ b.pick = "best"; b.count = 4; }
  if(kind === "departments"){ b.count = 6; }
  if(kind === "brands"){ b.count = 4; }
  s.blocks.push(b);
  closeSheet();
  toast(KINDS[kind].name + " added to " + s.name);
  render();
}

function moveBlock(id, dir){
  const s = cur(), i = s.blocks.findIndex(b => b.id === id), j = i + dir;
  if(i < 0 || j < 0 || j >= s.blocks.length) return;
  const [x] = s.blocks.splice(i, 1);
  s.blocks.splice(j, 0, x);
  render();
}

function deleteBlock(id){
  const s = cur();
  s.blocks = s.blocks.filter(b => b.id !== id);
  toast("Removed");
  render();
}

function setSize(id, val){
  const b = blk(id); if(!b) return;
  if(b.kind === "gallery") b.cols = Number(val);
  else if(b.kind === "products" || b.kind === "departments" || b.kind === "brands")
    b.count = Number(val);
  else b.size = val;
  render();
}

function assignPhoto(file){
  const t = S.pickFor;
  if(!t) return;
  if(t.indexOf("g:") === 0){
    const [id, i] = t.slice(2).split(":");
    const b = blk(id);
    if(b){ if(i === "new") b.srcs.push(u(file)); else b.srcs[Number(i)] = u(file); }
  } else {
    const b = blk(t);
    if(b) b.src = u(file);
  }
  closeSheet();
  toast("Picture updated");
  render();
}

/* ══ events ══ */
document.addEventListener("click", ev => {
  const hit = sel => ev.target.closest(sel);

  if(ev.target.closest("[data-close]") || ev.target === modal()){ closeSheet(); return; }

  const go = hit("[data-sel]") || hit("[data-psel]");
  if(go){ selectSection(go.dataset.sel || go.dataset.psel); return; }

  const dev = hit("[data-dev]");
  if(dev){ S.dev = dev.dataset.dev; render(); return; }

  if(hit("[data-addsection]")){ openAddSection(); return; }
  if(hit("[data-addcontent]")){ openAddContent(); return; }

  const ns = hit("[data-newsection]");
  if(ns){ addSection(Number(ns.dataset.newsection)); return; }

  const kind = hit("[data-kind]");
  if(kind){ addContent(kind.dataset.kind); return; }

  const hide = hit("[data-hide]");
  if(hide){ toggleVisible(hide.dataset.hide); return; }

  const mv = hit("[data-move]");
  if(mv){ const [id, d] = mv.dataset.move.split(":"); moveBlock(id, Number(d)); return; }

  const del = hit("[data-del]");
  if(del){ deleteBlock(del.dataset.del); return; }

  const sz = hit("[data-size]");
  if(sz){ const [id, v] = sz.dataset.size.split(":"); setSize(id, v); return; }

  const p2 = hit("[data-pick2]");
  if(p2){ const [id, v] = p2.dataset.pick2.split(":"); const b = blk(id);
    if(b){ b.pick = v; render(); } return; }

  const ph = hit("[data-photo]");
  if(ph){ openPhotoPicker(ph.dataset.photo); return; }

  const gp = hit("[data-gpic]");
  if(gp){ openPhotoPicker("g:" + gp.dataset.gpic); return; }

  const im = hit("[data-img]");
  if(im){ assignPhoto(im.dataset.img); return; }

  const pad = hit("[data-pad]");
  if(pad){ const [id, v] = pad.dataset.pad.split(":"); const s = sec(id);
    if(s){ s.pad = v; render(); } return; }

  const sm = hit("[data-secmove]");
  if(sm){ const [id, d] = sm.dataset.secmove.split(":"); moveSection(id, Number(d)); return; }

  const sd = hit("[data-secdup]");
  if(sd){ duplicateSection(sd.dataset.secdup); return; }

  const sdel = hit("[data-secdel]");
  if(sdel){ deleteSection(sdel.dataset.secdel); return; }

  if(hit("#publishBtn")){
    PAGE.status = "Live";
    toast("Published — your changes are on the site now");
    render(); return;
  }
  if(hit("#viewSite")){ toast("Opening the storefront in a new tab"); return; }
  if(hit("[data-closehowto]")){ const b = document.getElementById("howto");
    if(b) b.style.display = "none"; return; }
});

document.addEventListener("input", ev => {
  const t = ev.target;
  if(t.id === "secname"){
    const s = cur(); if(!s) return;
    s.name = t.value || "Untitled section";
    document.getElementById("rail").innerHTML = railHTML();
    return;
  }
  if(t.dataset.text){
    const b = blk(t.dataset.text); if(!b) return;
    b.text = t.value;
    refreshPreview();
    return;
  }
  if(t.dataset.href){
    const b = blk(t.dataset.href); if(!b) return;
    b.href = t.value;
  }
});

document.addEventListener("keydown", ev => { if(ev.key === "Escape") closeSheet(); });

render();
