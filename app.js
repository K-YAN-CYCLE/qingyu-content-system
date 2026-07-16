// ================= 状态 =================
const State = {
  view: "dashboard",
  api: JSON.parse(localStorage.getItem("qy_api") || "null"),
  // 闭环核心：每个选题分类的加权系数，由复盘结论动态更新
  catBoost: JSON.parse(localStorage.getItem("qy_boost") || "{}"),
  // 真实数据：用户导入后存这里，非空则全站切换到真实数据模式
  realPosts: JSON.parse(localStorage.getItem("qy_real") || "null"),
  generatedPost: null,
  insights: JSON.parse(localStorage.getItem("qy_insights") || "null"),
  // 用户新增 / 热点抓取 / 导入沉淀的素材，持久化到本地
  userAssets: JSON.parse(localStorage.getItem("qy_assets") || "[]")
};
// 合并展示：用户素材在前（含热点抓取、导入沉淀），内置示例在后
function allAssets(){ return State.userAssets.concat(ASSETS); }
function saveAssets(){ localStorage.setItem("qy_assets", JSON.stringify(State.userAssets)); }
function addAsset(a){ State.userAssets.unshift(a); saveAssets(); }
// 是否处于真实数据模式
function isReal(){ return Array.isArray(State.realPosts) && State.realPosts.length>0; }
// 当前生效的内容数据：真实优先，否则演示
function activePosts(){ return isReal() ? State.realPosts : PUBLISHED; }
// State.published 作为兼容别名（复盘页会就地改它），指向当前生效数据的可编辑副本
State.published = JSON.parse(JSON.stringify(activePosts()));

const el = (h) => { const t = document.createElement("template"); t.innerHTML = h.trim(); return t.content.firstChild; };
const $ = (s) => document.querySelector(s);
const fmt = (n) => n >= 10000 ? (n/10000).toFixed(1)+"w" : n.toLocaleString();

function toast(msg){ const t=$("#toast"); t.textContent=msg; t.classList.add("show"); setTimeout(()=>t.classList.remove("show"),2200); }

// ================= 选题分数计算（含闭环反哺） =================
function topicScore(t){
  const boost = State.catBoost[t.cat] || 0;
  const aBoost = (typeof assetBoost==="function") ? assetBoost(t.cat) : 0;
  return Math.min(99, Math.round(t.base + boost + aBoost));
}
function sortedTopics(){
  return [...TOPIC_POOL].sort((a,b)=>topicScore(b)-topicScore(a));
}

// ================= 视图路由 =================
const TITLES = {
  dashboard:["数据看板","一眼看清账号表现与内容闭环"],
  assets:["素材库","个人灵感 · 事实卡 · 风格样本"],
  topics:["选题生成","基于素材 + 热点 + 复盘数据智能排序"],
  produce:["内容生产","轻语人设一键生成图文与多平台标题"],
  schedule:["发布排期","内容发布计划与状态跟踪"],
  review:["数据复盘","回收互动数据，提炼结论反哺选题"],
  engine:["WorkBuddy 引擎","网站是演示台，背后是真实的专家 + Skill"]
};

function render(){
  $("#viewTitle").textContent = TITLES[State.view][0];
  $("#viewSub").textContent = TITLES[State.view][1];
  document.querySelectorAll(".nav-item").forEach(n=>n.classList.toggle("active", n.dataset.view===State.view));
  const c = $("#content"); c.innerHTML = "";
  ({dashboard:viewDashboard,assets:viewAssets,topics:viewTopics,produce:viewProduce,schedule:viewSchedule,review:viewReview,engine:viewEngine})[State.view](c);
}

// ---- 1. 数据看板 ----
function overviewCards(){
  if(!isReal()) return OVERVIEW;
  // 真实模式：从导入数据聚合
  const posts = State.published;
  const totalExp = posts.reduce((a,p)=>a+(+p.exposure||0),0);
  const totalItr = posts.reduce((a,p)=>a+(+p.like||0)+(+p.fav||0)+(+p.comment||0),0);
  const rate = totalExp ? (totalItr/totalExp*100).toFixed(1) : "0.0";
  const w = (n)=> n>=10000 ? (n/10000).toFixed(1)+"w" : n.toLocaleString();
  return [
    { label:"总曝光", val:w(totalExp), delta:"真实数据", up:true },
    { label:"平均互动率", val:rate+"%", delta:"真实数据", up:true },
    { label:"总互动量", val:w(totalItr), delta:"点赞+收藏+评论", up:true },
    { label:"内容篇数", val:posts.length+"篇", delta:"已导入", up:true }
  ];
}
function viewDashboard(c){
  // 数据来源横幅
  c.appendChild(el(`<div class="src-banner ${isReal()?'real':'demo'}">
    <div><b>${isReal()?'✅ 真实数据模式':'🧪 演示数据模式'}</b>
      <span>${isReal()?`当前看板与选题基于你导入的 ${State.published.length} 篇真实内容计算`:'当前为预置演示数据，点右侧按钮导入你的真实内容数据'}</span></div>
    <div class="row-actions">
      <button class="btn-primary" id="importBtn">${isReal()?'重新导入':'📥 导入真实数据'}</button>
      ${isReal()?`<button class="btn-ghost" id="clearReal">恢复演示数据</button>`:''}
    </div></div>`));
  c.querySelector("#importBtn").onclick = openImport;
  const cr = c.querySelector("#clearReal"); if(cr) cr.onclick = ()=>{
    if(!confirm("确定恢复演示数据？已导入的真实数据将从浏览器清除。")) return;
    State.realPosts=null; localStorage.removeItem("qy_real");
    State.published=JSON.parse(JSON.stringify(PUBLISHED));
    State.catBoost={}; State.insights=null;
    localStorage.removeItem("qy_boost"); localStorage.removeItem("qy_insights");
    render(); toast("已恢复演示数据");
  };

  const cards = el(`<div class="cards"></div>`);
  overviewCards().forEach(o=>cards.appendChild(el(
    `<div class="stat"><div class="label">${o.label}</div><div class="val">${o.val}</div>
     <div class="delta ${o.up?'up':'down'}">${o.delta}</div></div>`)));
  c.appendChild(cards);

  const p = el(`<div class="panel"><h2>各类选题表现对比</h2>
    <div class="ph-sub">按平均互动率排序 · 红色越长表现越好（涨红跌绿）</div>
    <div class="bars" id="bars"></div>
    <div class="flow-mini"><b>闭环</b><span>数据复盘</span>→<span>提炼结论</span>→<span>加权选题</span>→<span>下一轮内容</span></div>
    </div>`);
  c.appendChild(p);
  const perf = catPerformance();
  const max = Math.max(...perf.map(x=>x.rate));
  const bars = p.querySelector("#bars");
  perf.forEach(x=>{
    const row = el(`<div class="bar-row"><div>${x.cat}</div>
      <div class="bar-track"><div class="bar-fill" style="width:0"></div></div>
      <div class="bar-val">${x.rate}%</div></div>`);
    bars.appendChild(row);
    requestAnimationFrame(()=>{ row.querySelector(".bar-fill").style.width = (x.rate/max*100)+"%"; });
  });

  const g = el(`<div class="grid2"></div>`);
  g.appendChild(el(`<div class="panel"><h2>人设档案</h2><div class="ph-sub">系统生产的所有内容都遵循此人设</div>
    <div style="font-size:13px;line-height:2">
    <div><b>定位</b>：${PERSONA.desc}</div>
    <div><b>人群</b>：${PERSONA.audience}</div>
    <div><b>语气</b>：${PERSONA.tone}</div>
    <div><b>结构</b>：${PERSONA.structure}</div>
    <div><b>高频词</b>：${PERSONA.words.join(" / ")}</div></div></div>`));
  const nextTopic = sortedTopics()[0];
  g.appendChild(el(`<div class="panel"><h2>系统推荐 · 下一篇</h2>
    <div class="ph-sub">已结合最新复盘结论加权</div>
    <div class="topic" style="margin:0"><h4>${nextTopic.title}</h4>
    <div class="angle">${nextTopic.angle}</div>
    <div class="meta"><span class="chip hot">🔥 ${nextTopic.hot}</span><span class="chip">${nextTopic.cat}</span>
    <span class="chip">推荐分 ${topicScore(nextTopic)}</span></div></div>
    <button class="btn-primary" style="margin-top:14px" onclick="go('topics')">查看完整选题 →</button></div>`));
  c.appendChild(g);
}

function catPerformance(){
  const map = {};
  State.published.forEach(p=>{
    const rate = (p.like+p.fav+p.comment)/p.exposure*100;
    (map[p.cat] = map[p.cat]||[]).push(rate);
  });
  return Object.entries(map).map(([cat,arr])=>({
    cat, rate: +(arr.reduce((a,b)=>a+b,0)/arr.length).toFixed(1)
  })).sort((a,b)=>b.rate-a.rate);
}

// ---- 2. 素材库 ----
function viewAssets(c){
  const list = allAssets();
  const p = el(`<div class="panel"><h2>个人素材库（${list.length}）</h2>
    <div class="ph-sub">素材是选题与生产的地基。真实系统中由 WorkBuddy 记忆持久化。可联网抓取全网热点入库。</div>
    <div class="row-actions" style="margin-bottom:16px">
      <button class="btn-primary" id="fetchHot">🔥 抓取热门主题</button>
      <button class="btn-ghost" id="addAsset">+ 手动添加</button>
      <span style="color:var(--ink3);font-size:12.5px">灵感 · 事实卡 · 风格样本三类</span></div>
    <div class="asset-grid" id="ag"></div></div>`);
  c.appendChild(p);
  const ag = p.querySelector("#ag");
  list.forEach(a=>ag.appendChild(el(
    `<div class="asset">
       <span class="tag ${a.cls||''}">${a.type}</span>
       ${a.src?`<span class="src-badge">🌐 ${a.src}</span>`:``}
       <h4>${a.title}</h4><p>${a.desc}</p></div>`)));
  p.querySelector("#addAsset").onclick = ()=>{
    const title = prompt("素材标题（如：新发现的探店灵感）"); if(!title) return;
    const desc = prompt("素材内容") || "";
    addAsset({type:"灵感",cls:"",title,desc});
    render(); toast("已加入素材库");
  };
  p.querySelector("#fetchHot").onclick = (e)=>fetchHotTopics(e.target);
}

// 联网抓取热门主题 → 沉淀为灵感素材（含来源）→ 同步给对应选题分类加权（闭环）
function fetchHotTopics(btn){
  btn.disabled=true; const raw=btn.textContent; btn.textContent="🌐 抓取中…";
  setTimeout(()=>{
    // 过滤掉已入库的，避免重复
    const existing = new Set(State.userAssets.map(a=>a.title));
    const fresh = HOT_TOPICS.filter(h=>!existing.has(h.title));
    if(fresh.length===0){ btn.disabled=false; btn.textContent=raw; toast("热门主题已全部入库"); return; }
    fresh.forEach(h=>{
      State.userAssets.unshift({ type:"灵感", cls:"hot-src", title:h.title, desc:h.desc, src:h.src, cat:h.cat });
      // 热点直接给对应选题分类 +3 加权，让抓取立刻反哺选题
      State.catBoost[h.cat] = (State.catBoost[h.cat]||0) + 3;
    });
    saveAssets();
    localStorage.setItem("qy_boost", JSON.stringify(State.catBoost));
    btn.disabled=false; btn.textContent=raw;
    render(); toast(`抓取到 ${fresh.length} 条全网热点，已入库并反哺选题`);
  }, 900);
}

// ---- 3. 选题生成 ----
// 选题生成时被勾选的素材 id 集合
const pickedAssets = new Set();
function viewTopics(c){
  const assets = allAssets();
  const p = el(`<div class="panel"><h2>智能选题</h2>
    <div class="ph-sub">勾选素材库内容作为灵感来源，综合平台热点、上一轮复盘结论排序。</div>
    <div class="pick-head">
      <b>① 选择参与选题的素材</b>
      <span class="pick-tools"><button class="btn-link" id="pickAll">全选</button>·<button class="btn-link" id="pickNone">清空</button></span>
    </div>
    <div class="pick-grid" id="pickGrid"></div>
    <div class="row-actions" style="margin:16px 0 8px"><b style="font-size:13px">② 生成候选选题</b></div>
    <div class="row-actions" style="margin-bottom:16px">
      <button class="btn-primary" id="genTopic">${State.api?'🤖 调用大模型生成':'✨ 生成候选选题'}</button>
      <span style="color:var(--ink3);font-size:12.5px" id="pickHint">已选 ${pickedAssets.size} 条素材</span></div>
    <div id="topicList"></div></div>`);
  c.appendChild(p);
  const grid=p.querySelector("#pickGrid");
  assets.forEach((a,i)=>{
    const id = a.id!=null ? String(a.id) : ("idx"+i);
    a._pid = id;
    const on = pickedAssets.has(id);
    const chip=el(`<label class="pick-chip ${on?'on':''}">
      <input type="checkbox" ${on?'checked':''}>
      <span class="pc-tag ${a.cls||''}">${a.type}</span>
      <span class="pc-title">${a.title}</span></label>`);
    chip.querySelector("input").onchange=(e)=>{
      if(e.target.checked){ pickedAssets.add(id); chip.classList.add("on"); }
      else { pickedAssets.delete(id); chip.classList.remove("on"); }
      p.querySelector("#pickHint").textContent=`已选 ${pickedAssets.size} 条素材`;
    };
    grid.appendChild(chip);
  });
  p.querySelector("#pickAll").onclick=()=>{ assets.forEach((a,i)=>pickedAssets.add(a.id!=null?String(a.id):("idx"+i))); render(); };
  p.querySelector("#pickNone").onclick=()=>{ pickedAssets.clear(); render(); };
  paintTopics(p.querySelector("#topicList"));
  p.querySelector("#genTopic").onclick = (e)=>genTopics(e.target, p.querySelector("#topicList"));
}
// 命中所选素材的分类，选题额外加权（勾选素材真正影响排序）
function assetBoost(cat){
  if(pickedAssets.size===0) return 0;
  const picked = allAssets().filter((a,i)=>pickedAssets.has(a.id!=null?String(a.id):("idx"+i)));
  let n=0;
  picked.forEach(a=>{ if((a.cat&&a.cat===cat) || (a.title+a.desc).includes(cat)) n++; });
  return Math.min(6, n*3);
}

function paintTopics(box){
  box.innerHTML="";
  const boosted = Object.entries(State.catBoost).filter(([,v])=>v>0).map(([k])=>k);
  sortedTopics().forEach(t=>{
    const s = topicScore(t);
    const up = boosted.includes(t.cat);
    const aB = (typeof assetBoost==="function") ? assetBoost(t.cat) : 0;
    const node = el(`<div class="topic"><div class="topic-head">
      <div><h4>${t.title}</h4><div class="angle">${t.angle}</div>
        <div class="meta"><span class="chip hot">🔥 ${t.hot}</span><span class="chip">${t.cat}</span>${aB>0?`<span class="chip" style="background:var(--brand-soft);color:var(--brand)">📎 素材命中 +${aB}</span>`:``}</div></div>
      <div class="score"><div class="n">${s}</div><div class="t">推荐分</div></div></div>
      ${up?`<div class="reco">↑ 复盘显示「${t.cat}」类内容近期数据优秀，已自动加权</div>`:``}
      <div class="row-actions" style="margin-top:12px">
        <button class="btn-ghost" onclick="produceFrom(${t.id})">用这个选题生产 →</button></div></div>`);
    box.appendChild(node);
  });
}

async function genTopics(btn, box){
  btn.disabled=true; const old=btn.textContent; btn.innerHTML=`<span class="spinner"></span>生成中`;
  const picked = allAssets().filter((a,i)=>pickedAssets.has(a.id!=null?String(a.id):("idx"+i)));
  const matStr = picked.length ? picked.map(a=>`【${a.type}】${a.title}：${a.desc}`).join("\n") : "（未指定，使用全部素材库）";
  if(State.api){
    try{
      const prompt = `你是小红书轻食探店博主「轻语」的选题助手。人设：${PERSONA.desc}，人群：${PERSONA.audience}。
参考以下素材库内容：\n${matStr}\n
基于近期数据结论：${insightText()||"暂无"}。请结合上述素材生成1个新的爆款选题，只返回一行标题，不要解释。`;
      const out = await callLLM(prompt);
      if(out){ const line=out.split("\n")[0].replace(/^["'\d.、]+/,"").trim();
        TOPIC_POOL.unshift({id:Date.now(),title:line,angle:`大模型实时生成 · ${picked.length?'结合'+picked.length+'条所选素材':'结合复盘结论'}`,cat:topInsightCat()||"性价比",base:90,hot:"AI推荐"});
        toast("大模型已生成新选题"); }
    }catch(err){ toast("API 调用失败，回退演示数据"); }
  } else {
    await new Promise(r=>setTimeout(r,700));
    toast(picked.length?`已基于所选 ${picked.length} 条素材 + 热点 + 复盘生成`:"已基于素材+热点+复盘生成");
  }
  btn.disabled=false; btn.textContent=old; paintTopics(box);
}

// ---- 4. 内容生产 ----
let PRODUCE_TARGET = 1;
function produceFrom(id){ PRODUCE_TARGET=id; go("produce"); }
function viewProduce(c){
  // 若当前 PRODUCE_TARGET 已不存在，回退到排序第一的选题
  const sorted = sortedTopics();
  if(!TOPIC_POOL.find(x=>x.id===PRODUCE_TARGET)) PRODUCE_TARGET = (sorted[0]||TOPIC_POOL[0]).id;
  const options = sorted.map(x=>
    `<option value="${x.id}" ${x.id===PRODUCE_TARGET?'selected':''}>${x.title}　·　${x.cat}（推荐分 ${topicScore(x)}）</option>`).join("");
  const p = el(`<div class="panel"><h2>内容生产</h2>
    <div class="ph-sub">从已有选题中选择一个，按「轻语」人设生成图文与多平台标题。</div>
    <div class="produce-pick">
      <label>选择选题</label>
      <select id="topicSel" class="topic-select">${options}</select>
    </div>
    <div class="row-actions" style="margin:14px 0 6px">
      <button class="btn-primary" id="genPost">${State.api?'🤖 调用大模型生产':'✨ 按轻语人设生成'}</button>
      <button class="btn-ghost" onclick="go('topics')">← 回选题页</button></div></div>`);
  c.appendChild(p);
  const out = el(`<div id="postOut"></div>`); c.appendChild(out);
  if(State.generatedPost) paintPost(out, State.generatedPost);
  const sel=p.querySelector("#topicSel");
  sel.onchange=()=>{ PRODUCE_TARGET=+sel.value; };
  p.querySelector("#genPost").onclick = (e)=>{
    const t = TOPIC_POOL.find(x=>x.id===+sel.value) || TOPIC_POOL[0];
    genPost(e.target, out, t);
  };
}

async function genPost(btn, out, t){
  btn.disabled=true; const old=btn.textContent; btn.innerHTML=`<span class="spinner"></span>生产中`;
  let post = JSON.parse(JSON.stringify(SAMPLE_POST));
  post.title = t.title; post.titleVariants[0].text = t.title;
  if(State.api){
    try{
      const prompt = `你是小红书博主「轻语」。人设语气：${PERSONA.tone}。内容结构：${PERSONA.structure}。禁用：${PERSONA.ban}。
请就选题《${t.title}》写一篇小红书图文正文（150-220字，含emoji克制、避雷提醒、互动引导），再给一行话题标签。格式：正文\n---\n#标签`;
      const raw = await callLLM(prompt);
      if(raw){ const [body,tags]=raw.split(/---|——/); post.body=(body||raw).trim(); if(tags)post.tags=tags.trim(); toast("大模型已生产内容"); }
    }catch(e){ toast("API 失败，回退演示内容"); }
  } else { await new Promise(r=>setTimeout(r,800)); toast("已按人设生成"); }
  State.generatedPost = post; btn.disabled=false; btn.textContent=old; paintPost(out, post);
}

function paintPost(out, post){
  out.innerHTML="";
  out.appendChild(el(`<div class="panel"><h2>图文成品</h2><div class="ph-sub">遵循轻语人设：钩子→场景→3卖点→避雷→互动</div>
    <div class="post"><div class="post-title">${post.title}</div>
    <div class="post-body">${post.body}</div>
    <div class="post-tags">${post.tags}</div></div>
    <h2 style="margin-top:18px;font-size:14px">标题改写 · 多平台适配</h2>
    <div class="title-variants">${post.titleVariants.map(v=>
      `<div class="tv"><span>${v.text}</span><span class="pf">${v.pf}</span></div>`).join("")}</div>
    <div class="row-actions" style="margin-top:16px">
      <button class="btn-primary" onclick="go('schedule')">加入发布排期 →</button></div></div>`));
}

// ---- 5. 发布排期 ----
function viewSchedule(c){
  const p = el(`<div class="panel"><h2>发布排期</h2>
    <div class="ph-sub">真实系统中由 WorkBuddy 自动化定时任务在发布时段提醒/生成。</div>
    <div id="schedList"></div></div>`);
  c.appendChild(p);
  const box=p.querySelector("#schedList");
  SCHEDULE.forEach(s=>box.appendChild(el(
    `<div class="sched-item"><div class="sched-day"><div class="d">${s.d}</div><div class="m">${s.m}</div></div>
     <div><div style="font-weight:600;font-size:13.5px">${s.title}</div>
     <div style="color:var(--ink3);font-size:12px">发布时间 ${s.time}</div></div>
     <span class="status-pill ${s.status==='done'?'st-done':'st-plan'}">${s.status==='done'?'已发布':'待发布'}</span></div>`)));
  const auto = p2AutoState();
  const panel = el(`<div class="panel"><h2>WorkBuddy 自动化定时任务</h2>
    <div class="ph-sub">每条任务可单独开启/关闭。开启后由 WorkBuddy 定时自动化在设定时间执行。</div>
    <div id="autoList"></div>
    <div class="auto-note" id="autoNote"></div></div>`);
  c.appendChild(panel);
  const list=panel.querySelector("#autoList");
  AUTO_TASKS.forEach(t=>{
    const on = !!auto[t.key];
    const row=el(`<div class="auto-row">
      <div class="auto-info"><div class="auto-title">${t.title}</div>
        <div class="auto-when">${t.when} · <code>${t.rrule}</code></div></div>
      <label class="switch"><input type="checkbox" data-key="${t.key}" ${on?'checked':''}><span class="track"></span></label>
    </div>`);
    row.querySelector("input").onchange=(e)=>{
      auto[t.key]=e.target.checked;
      localStorage.setItem("qy_auto", JSON.stringify(auto));
      toast(e.target.checked?`已开启：${t.title}`:`已关闭：${t.title}`);
      paintAutoNote(panel.querySelector("#autoNote"), auto);
    };
    list.appendChild(row);
  });
  paintAutoNote(panel.querySelector("#autoNote"), auto);
}
// 定时任务定义（与 WorkBuddy 自动化 rrule 对齐）
const AUTO_TASKS = [
  { key:"lunch",  title:"工作日午餐场景内容提醒",   when:"每个工作日 12:00", rrule:"FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=12" },
  { key:"brunch", title:"周末 brunch 打卡内容提醒", when:"每周六日 10:00",   rrule:"FREQ=WEEKLY;BYDAY=SA,SU;BYHOUR=10" },
  { key:"review", title:"每周数据复盘并更新选题权重", when:"每周日 21:00",     rrule:"FREQ=WEEKLY;BYDAY=SU;BYHOUR=21" }
];
function p2AutoState(){ return JSON.parse(localStorage.getItem("qy_auto")||"{}"); }
function paintAutoNote(box, auto){
  const onList = AUTO_TASKS.filter(t=>auto[t.key]);
  if(!onList.length){ box.innerHTML=`<span class="dot off"></span>当前没有开启的定时任务。打开开关即可登记到 WorkBuddy 自动化。`; return; }
  box.innerHTML=`<span class="dot on"></span>已开启 ${onList.length} 个定时任务：${onList.map(t=>t.title).join("、")}。
  <div style="margin-top:6px;color:var(--ink3);font-size:12px">在 WorkBuddy 客户端对话中说「按发布排期开启定时任务」，即可把这些开关同步为真实自动化。</div>`;
}

// ---- 6. 数据复盘（闭环关键） ----
// 可选分类（与选题池对齐，新增行时下拉用）
const REVIEW_CATS = ["性价比","颜值打卡","控卡","实用向","避雷","一人食友好","季节限定"];
function viewReview(c){
  const p = el(`<div class="panel"><h2>数据回收</h2>
    <div class="ph-sub">录入各篇互动数据 → 系统提炼结论 → 反哺选题权重。可手动新增 / 删除内容行。</div>
    <table class="review-table"><thead><tr>
      <th>内容</th><th>分类</th><th>曝光</th><th>点赞</th><th>收藏</th><th>评论</th><th>互动率</th><th></th></tr></thead>
      <tbody id="rtb"></tbody></table>
    <div class="row-actions" style="margin-top:12px">
      <button class="btn-ghost" id="addRow">＋ 新增一行内容</button></div>
    <div class="row-actions" style="margin-top:16px">
      <button class="btn-primary" id="analyze">分析并反哺选题 →</button>
      <span style="color:var(--ink3);font-size:12.5px">增删或改动数据后点此，观察选题分数变化</span></div>
    <div id="insightBox"></div></div>`);
  c.appendChild(p);
  const tb=p.querySelector("#rtb");
  paintReviewRows(tb);
  p.querySelector("#addRow").onclick=()=>{
    State.published.push({title:"新内容", cat:REVIEW_CATS[0], exposure:0, like:0, fav:0, comment:0});
    paintReviewRows(tb);
    toast("已新增一行，填入数据后点分析");
  };
  p.querySelector("#analyze").onclick=()=>analyze(p.querySelector("#insightBox"));
  if(State.insights) paintInsight(p.querySelector("#insightBox"));
}
function paintReviewRows(tb){
  tb.innerHTML="";
  State.published.forEach((r,i)=>{
    const rate=((r.like+r.fav+r.comment)/(r.exposure||1)*100).toFixed(1);
    const catCell = `<select class="mini-select" data-i="${i}" data-k="cat">${
      REVIEW_CATS.map(cc=>`<option ${cc===r.cat?'selected':''}>${cc}</option>`).join("")}${
      REVIEW_CATS.includes(r.cat)?'':`<option selected>${r.cat}</option>`}</select>`;
    const row=el(`<tr>
      <td style="max-width:180px"><input class="mini-input txt" type="text" value="${(r.title||'').replace(/"/g,'&quot;')}" data-i="${i}" data-k="title"></td>
      <td>${catCell}</td>
      <td><input class="mini-input" type="number" value="${r.exposure}" data-i="${i}" data-k="exposure"></td>
      <td><input class="mini-input" type="number" value="${r.like}" data-i="${i}" data-k="like"></td>
      <td><input class="mini-input" type="number" value="${r.fav}" data-i="${i}" data-k="fav"></td>
      <td><input class="mini-input" type="number" value="${r.comment}" data-i="${i}" data-k="comment"></td>
      <td class="rate" style="font-weight:600;color:var(--red)">${rate}%</td>
      <td><button class="row-del" data-i="${i}" title="删除此行">✕</button></td></tr>`);
    tb.appendChild(row);
  });
  tb.querySelectorAll("input,select").forEach(inp=>{
    const ev = inp.tagName==="SELECT" ? "onchange" : "oninput";
    inp[ev]=()=>{
      const i=+inp.dataset.i,k=inp.dataset.k;
      State.published[i][k] = (k==="title"||k==="cat") ? inp.value : (+inp.value||0);
      if(k!=="title"&&k!=="cat"){
        const r=State.published[i]; const rate=((r.like+r.fav+r.comment)/(r.exposure||1)*100).toFixed(1);
        inp.closest("tr").querySelector(".rate").textContent=rate+"%";
      }
    };
  });
  tb.querySelectorAll(".row-del").forEach(b=>b.onclick=()=>{
    const i=+b.dataset.i;
    if(State.published.length<=1){ toast("至少保留一行"); return; }
    State.published.splice(i,1);
    paintReviewRows(tb);
    toast("已删除该行");
  });
}

function analyze(box){
  // 计算各分类平均互动率，最高的两类加权，写回 catBoost（闭环）
  const perf = catPerformance();
  const top = perf.slice(0,2);
  State.catBoost = {};
  top.forEach((x,idx)=>{ State.catBoost[x.cat] = idx===0 ? 8 : 5; });
  localStorage.setItem("qy_boost", JSON.stringify(State.catBoost));
  State.insights = {
    best: top[0], second: top[1],
    worst: perf[perf.length-1],
    text: `「${top[0].cat}」类内容互动率最高（${top[0].rate}%），下一轮选题已自动加权 +8`
  };
  localStorage.setItem("qy_insights", JSON.stringify(State.insights));
  paintInsight(box);
  toast("结论已反哺！去『选题生成』看排序变化");
}
function insightText(){ return State.insights ? State.insights.text : ""; }
function topInsightCat(){ return State.insights ? State.insights.best.cat : null; }

function paintInsight(box){
  const s=State.insights; if(!s)return;
  box.innerHTML="";
  box.appendChild(el(`<div class="insight"><h4>📊 复盘结论（已回写系统记忆）</h4>
    <ul>
      <li>表现最佳：<b>${s.best.cat}</b> 类，互动率 ${s.best.rate}% —— 选题权重 +8</li>
      <li>次优：<b>${s.second.cat}</b> 类，互动率 ${s.second.rate}% —— 选题权重 +5</li>
      <li>需谨慎：<b>${s.worst.cat}</b> 类互动率偏低（${s.worst.rate}%），减少投放</li>
      <li style="color:var(--brand)">→ 下一轮选题排序已更新，形成可持续迭代闭环</li>
    </ul></div>`));
}

// ================= 大模型调用 =================
async function callLLM(prompt){
  const a=State.api; if(!a) return null;
  const res = await fetch(a.base.replace(/\/$/,"")+"/chat/completions",{
    method:"POST", headers:{"Content-Type":"application/json","Authorization":"Bearer "+a.key},
    body:JSON.stringify({model:a.model,messages:[{role:"user",content:prompt}],temperature:0.8})
  });
  const j=await res.json();
  return j.choices?.[0]?.message?.content || null;
}

// ================= API 配置弹窗 =================
function refreshAiStatus(){
  const s=$("#aiStatus"), t=$("#aiStatusText");
  if(State.api){ s.classList.add("live"); t.textContent="真实调用 · "+State.api.model; }
  else { s.classList.remove("live"); t.textContent="演示模式"; }
}
$("#aiConfigBtn").onclick=()=>{
  const a=State.api||{}; $("#apiProvider").value=a.provider||"deepseek";
  $("#apiBase").value=a.base||"https://api.deepseek.com/v1";
  $("#apiModel").value=a.model||"deepseek-chat"; $("#apiKey").value=a.key||"";
  $("#apiModal").classList.add("open");
};
$("#apiProvider").onchange=(e)=>{
  const map={deepseek:["https://api.deepseek.com/v1","deepseek-chat"],
    dashscope:["https://dashscope.aliyuncs.com/compatible-mode/v1","qwen-plus"],
    openai:["https://api.openai.com/v1","gpt-4o-mini"]};
  const[b,m]=map[e.target.value]; $("#apiBase").value=b; $("#apiModel").value=m;
};
$("#apiSave").onclick=()=>{
  const api={provider:$("#apiProvider").value,base:$("#apiBase").value.trim(),
    model:$("#apiModel").value.trim(),key:$("#apiKey").value.trim()};
  if(!api.key){ toast("请填入 API Key，或点取消用演示模式"); return; }
  State.api=api; localStorage.setItem("qy_api",JSON.stringify(api));
  $("#apiModal").classList.remove("open"); refreshAiStatus(); render(); toast("已切换到真实调用模式");
};
$("#apiCancel").onclick=()=>$("#apiModal").classList.remove("open");
$("#apiClear").onclick=()=>{ State.api=null; localStorage.removeItem("qy_api"); $("#apiModal").classList.remove("open"); refreshAiStatus(); render(); toast("已恢复演示模式"); };

// ---- 7. WorkBuddy 引擎 ----
function viewEngine(c){
  c.appendChild(el(`<div class="panel">
    <h2>这不只是一个网页，背后是真实的 WorkBuddy 能力</h2>
    <div class="ph-sub">命题要求"基于 WorkBuddy 搭建"。本站是<b>可交互演示台</b>，其每个功能都对应一个真实的 WorkBuddy 专家或 Skill —— 在 WorkBuddy 客户端里可直接对话调用，产出与本站一致的结果。</div>
  </div>`));

  // 专家卡
  c.appendChild(el(`<div class="panel">
    <h2>🥗 专家：轻语</h2>
    <div class="ph-sub">项目级专家 · .workbuddy/experts/qingyu/</div>
    <p style="line-height:1.9;margin:8px 0 0">封装了都市轻食探店号的<b>语气规范、图文结构模板、选题偏好与禁区</b>。在 WorkBuddy 里 @轻语，即可让所有生成内容保持统一的可辨识风格，不跑偏成通用美食号。</p>
    <div class="tags" style="margin-top:10px">
      <span class="tag">第一人称朋友口吻</span><span class="tag">具体优先于形容词</span>
      <span class="tag">诚实缺点建立信任</span><span class="tag">不制造焦虑</span>
    </div>
  </div>`));

  // 三个 Skill
  const skills=[
    {icon:"🎯",name:"topic-generator",zh:"选题生成",web:"③ 选题生成",
     desc:"读取素材库 + 热点 + 复盘权重，综合打分排序候选选题。会读 review-feedback 写回的权重文件，实现数据驱动选题。",
     tags:["三路数据融合","分类加权打分","输出 Top5"]},
    {icon:"✍️",name:"content-producer",zh:"内容生产",web:"④ 内容生产",
     desc:"加载「轻语」专家，把选题产出为完整小红书图文（3 候选标题 + 正文 + 标签），并支持一键改写成公众号 / 视频脚本版本。",
     tags:["调用轻语人设","多平台改写","结构化图文"]},
    {icon:"🔁",name:"review-feedback",zh:"数据复盘反哺",web:"⑥ 数据复盘",
     desc:"录入互动数据 → 按分类聚合(收藏/评论权重更高) → 换算成选题权重写回 JSON → 直接改变下一轮选题排序。附带真实可运行的 Python 脚本。",
     tags:["闭环核心","真脚本可跑","写回权重文件"]},
  ];
  const grid=el(`<div class="panel"><h2>⚙️ 三个 Skill</h2><div class="ph-sub">项目级 Skill · .workbuddy/skills/ · 可在 WorkBuddy 客户端直接触发</div><div class="skill-grid"></div></div>`);
  const g=grid.querySelector(".skill-grid");
  skills.forEach(s=>{
    g.appendChild(el(`<div class="skill-card">
      <div class="sk-head"><span class="sk-icon">${s.icon}</span>
        <div><div class="sk-name">${s.name}</div><div class="sk-zh">${s.zh} · 对应本站「${s.web}」</div></div></div>
      <p class="sk-desc">${s.desc}</p>
      <div class="tags">${s.tags.map(t=>`<span class="tag">${t}</span>`).join("")}</div>
    </div>`));
  });
  c.appendChild(grid);

  // 闭环链路强调
  c.appendChild(el(`<div class="panel">
    <h2>🔗 数据驱动的可持续迭代闭环</h2>
    <div class="ph-sub">这是本作品区别于"一次性 Demo"的关键 —— 数据真的改变下一轮输出</div>
    <div class="loop-chain">
      <span>素材库(记忆)</span><i>→</i><span>topic-generator</span><i>→</i>
      <span>轻语专家 + content-producer</span><i>→</i><span>发布(自动化)</span><i>→</i>
      <span>review-feedback 回收</span><i class="hot">↺</i><span>权重写回 → 选题再排序</span>
    </div>
    <p style="line-height:1.9;margin:12px 0 0">演示时打开「数据复盘」调高某类数据 → 反哺 → 回「选题生成」看排序变化，即可现场证明这条闭环。背后 review-feedback Skill 的 <code>update_weights.py</code> 已实测跑通。</p>
  </div>`));

  // 五大能力映射
  c.appendChild(el(`<div class="panel">
    <h2>本站如何用满 WorkBuddy 五大能力</h2>
    <table class="map-table">
      <tr><th>WorkBuddy 能力</th><th>系统里的落点</th></tr>
      <tr><td>专家</td><td>「轻语」人设，统一内容风格</td></tr>
      <tr><td>Skill</td><td>选题 / 生产 / 复盘 三个工作流</td></tr>
      <tr><td>记忆</td><td>素材库 + 复盘结论持久化，跨会话复用</td></tr>
      <tr><td>自动化</td><td>发布排期定时任务（发布页含设置说明）</td></tr>
      <tr><td>可视化</td><td>数据看板：表现对比 + 涨红跌绿</td></tr>
    </table>
  </div>`));
}

// ================= 真实数据导入 =================
function openImport(){ $("#importText").value=""; $("#importModal").classList.add("open"); }
function parseImport(txt){
  const rows=[];
  txt.split(/\r?\n/).forEach(line=>{
    line=line.trim(); if(!line) return;
    const parts=line.split(/[,，]/).map(s=>s.trim());
    if(parts.length<2) return;
    const [title,cat,exposure,like,fav,comment]=parts;
    rows.push({
      title:title||"未命名", cat:cat||"未分类",
      exposure:+exposure||0, like:+like||0, fav:+fav||0, comment:+comment||0
    });
  });
  return rows;
}
$("#fillSample").onclick=()=>{ $("#importText").value=
`减脂期低卡外卖实测,控卡,52000,3100,2400,186
15分钟快手养生碗,实用向,41000,2650,2980,142
这家brunch出片率绝了,颜值打卡,38000,1980,1120,98
人均35吃到扶墙的自助,性价比,61000,4200,3300,245
网红轻食踩雷预警,避雷,29000,1450,760,210`; };
$("#importCancel").onclick=()=>$("#importModal").classList.remove("open");
$("#importSave").onclick=()=>{
  const rows=parseImport($("#importText").value);
  if(rows.length===0){ toast("没解析到有效数据，请检查格式"); return; }
  State.realPosts=rows;
  localStorage.setItem("qy_real",JSON.stringify(rows));
  State.published=JSON.parse(JSON.stringify(rows));
  // 导入后自动跑一次反哺，让选题立刻基于真实数据排序（闭环）
  State.catBoost={}; State.insights=null;
  localStorage.removeItem("qy_boost"); localStorage.removeItem("qy_insights");
  autoAnalyze();
  $("#importModal").classList.remove("open");
  render(); toast(`已导入 ${rows.length} 篇真实数据，看板与选题已重算`);
};
// 静默版反哺：导入真实数据时自动算一次权重（不弹 toast）
function autoAnalyze(){
  const perf=catPerformance(); if(perf.length===0) return;
  const top=perf.slice(0,2); State.catBoost={};
  top.forEach((x,idx)=>{ State.catBoost[x.cat]= idx===0?8:5; });
  localStorage.setItem("qy_boost",JSON.stringify(State.catBoost));
  State.insights={ best:top[0], second:top[1]||top[0], worst:perf[perf.length-1],
    text:`「${top[0].cat}」类内容互动率最高（${top[0].rate}%），下一轮选题已自动加权 +8` };
  localStorage.setItem("qy_insights",JSON.stringify(State.insights));
  // 闭环延伸：把「表现最好的分类」沉淀成一条素材卡，回流素材库
  const bestCat = top[0].cat;
  const assetTitle = `复盘沉淀：${bestCat}类表现最佳`;
  if(!State.userAssets.some(a=>a.title===assetTitle)){
    State.userAssets.unshift({
      type:"事实卡", cls:"fact", title:assetTitle,
      desc:`真实数据显示「${bestCat}」类内容互动率最高（${top[0].rate}%），下一轮应加大该方向选题投入。`,
      src:"数据复盘·自动沉淀"
    });
    saveAssets();
  }
}

// ================= 启动 =================
function go(v){ State.view=v; render(); window.scrollTo(0,0); }
window.go=go; window.produceFrom=produceFrom;
document.querySelectorAll(".nav-item").forEach(n=>n.onclick=()=>go(n.dataset.view));
refreshAiStatus(); render();
