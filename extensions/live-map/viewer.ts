// Live viewer page (self-contained HTML; Mermaid is loaded from a CDN).
export const VIEWER_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Live agent</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  :root{color-scheme:dark light;--bg:#0f1115;--fg:#e6e6e6;--mut:#8b93a1;--card:#171a21;--bd:#262b36;--edit:#f59e0b;--read:#38bdf8;--ok:#22c55e}
  @media (prefers-color-scheme:light){:root{--bg:#f6f7f9;--fg:#1b1f27;--mut:#667085;--card:#fff;--bd:#e3e6ec}}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif;display:grid;grid-template-columns:1fr 340px;height:100vh}
  main{padding:16px;overflow:auto}aside{border-left:1px solid var(--bd);padding:16px;overflow:auto;background:var(--card)}
  h1{font-size:15px;margin:0 0 4px}h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--mut);margin:18px 0 6px}
  .sub{color:var(--mut);font-size:12px}.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--mut);margin-right:6px}
  .dot.on{background:var(--ok);animation:p 1.2s infinite}@keyframes p{50%{opacity:.35}}
  .note{font-size:15px;margin:8px 0}
  ul{list-style:none;padding:0;margin:0}li{padding:4px 0;display:flex;gap:8px;align-items:baseline}
  li .c{color:var(--mut);font-size:12px}li.doing{font-weight:600}li.done{color:var(--mut)}li.blocked{color:#ef4444}
  .chip{display:inline-block;border:1px solid var(--bd);border-radius:999px;padding:1px 9px;margin:2px 4px 2px 0;font-size:12px}
  .chip.edit{border-color:var(--edit);color:var(--edit)}.chip.read{border-color:var(--read);color:var(--read)}
  #map{background:var(--card);border:1px solid var(--bd);border-radius:10px;padding:12px;min-height:200px}
  #map svg{max-width:100%;height:auto}.empty{color:var(--mut);padding:24px;text-align:center}
  .node.edit rect,.node.edit polygon,.node.edit path,.node.edit circle,.node.edit ellipse{stroke:var(--edit)!important;stroke-width:4px!important;filter:drop-shadow(0 0 8px var(--edit))}
  .node.read rect,.node.read polygon,.node.read path,.node.read circle,.node.read ellipse{stroke:var(--read)!important;stroke-width:3px!important}
  .node.seen rect,.node.seen polygon,.node.seen path{stroke-dasharray:none}
  #tabs{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 8px}#tabs button{font:inherit;font-size:12px;background:var(--card);color:var(--mut);border:1px solid var(--bd);border-radius:6px;padding:3px 10px;cursor:pointer}#tabs button.on{color:var(--fg);background:var(--bd)}#tabs button .b{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--edit);margin-left:6px}
  .log{font-size:12px;color:var(--mut)}.log div{padding:2px 0;border-bottom:1px dashed var(--bd)}
  @media(max-width:900px){body{grid-template-columns:1fr;height:auto}aside{border-left:0;border-top:1px solid var(--bd)}}
</style></head><body>
<main><h1 id="title">Live agent</h1><div class="sub" id="sub"></div>
<div id="tabs"></div><div id="map"><div class="empty">Loading…</div></div></main>
<aside>
  <div><span class="dot" id="dot"></span><b id="status">—</b></div>
  <div class="note" id="note"></div>
  <h2>Plan</h2><ul id="plan"></ul>
  <h2>Components</h2><div id="chips"></div>
  <h2>Activity</h2><div class="log" id="log"></div>
</aside>
<script type="module">
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
const dark = matchMedia('(prefers-color-scheme: dark)').matches;
mermaid.initialize({startOnLoad:false,theme:dark?'dark':'default',securityLevel:'strict'});
const $ = id => document.getElementById(id);
let lastKey = null, state = null, n = 0, sel = null, lastView = null;
const ICON = {pending:'○',doing:'▶',done:'✔',blocked:'✖'};
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
async function drawMap(src){
  const box = $('map');
  if(!src){box.innerHTML='<div class="empty">This repo has no <code>.agents/system-map.md</code>.<br>Ask the agent to create it (system-map skill).</div>';return}
  try{const {svg}=await mermaid.render('m'+(++n),src);box.innerHTML=svg}
  catch(e){box.innerHTML='<div class="empty">Could not draw the map: '+esc(e.message||e)+'</div>'}
}
function paint(){
  if(!state)return;
  $('title').textContent = state.project || 'Live agent';
  $('sub').textContent = (state.profile? state.profile+' · ':'')+state.cwd;
  $('dot').className = 'dot'+(state.busy?' on':'');
  $('status').textContent = state.busy ? 'Working' : 'Idle';
  $('note').textContent = state.note || '';
  $('plan').innerHTML = (state.plan||[]).map(p=>'<li class="'+p.status+'"><span>'+ICON[p.status]+'</span><span>'+esc(p.step)+(p.components&&p.components.length?' <span class="c">['+p.components.map(esc).join(', ')+']</span>':'')+'</span></li>').join('') || '<li class="c">No plan published</li>';
  const now = Date.now(), hot = {};
  for(const [id,t] of Object.entries(state.touched||{})){ hot[id] = (now - t.ts < 45000) ? t.mode : 'seen'; }
  for(const id of state.focus||[]) hot[id] = 'edit';
  $('chips').innerHTML = Object.entries(hot).map(([id,m])=>'<span class="chip '+m+'">'+esc(id)+(m==='edit'?' ✎':m==='read'?' 👁':'')+'</span>').join('') || '<span class="sub">None yet</span>';
  tabs(hot);
  $('log').innerHTML = (state.log||[]).slice().reverse().map(l=>'<div>'+esc(l)+'</div>').join('');
  document.querySelectorAll('#map .node').forEach(g=>{
    const m = /flowchart-(.+)-\\d+$/.exec(g.id); const id = m && m[1];
    g.classList.remove('edit','read','seen'); if(id && hot[id]) g.classList.add(hot[id]);
    const col = {edit:'#f59e0b',read:'#38bdf8',seen:''}[id && hot[id]] || '';
    g.querySelectorAll('rect,polygon,path,circle,ellipse').forEach(sh=>{
      if(col){sh.style.setProperty('stroke',col,'important');sh.style.setProperty('stroke-width',hot[id]==='edit'?'4px':'3px','important');sh.style.setProperty('filter',hot[id]==='edit'?'drop-shadow(0 0 8px '+col+')':'none')}
      else{sh.style.removeProperty('stroke');sh.style.removeProperty('stroke-width');sh.style.removeProperty('filter')}
    });
  });
}
function maps(){ return (state.maps&&state.maps.length)?state.maps:(state.map?[{id:'system',title:'System',source:state.map}]:[]) }
function pick(){
  const ms = maps();
  if(state.view && state.view !== lastView){ lastView = state.view; if(ms.some(m=>m.id===state.view)) sel = state.view; }
  if(!ms.some(m=>m.id===sel)) sel = ms.length ? ms[0].id : null;
  return ms.find(m=>m.id===sel) || null;
}
function tabs(hot){
  const ms = maps(), box = $('tabs');
  if(ms.length<2){ box.innerHTML=''; return }
  box.innerHTML = ms.map(m=>{
    const act = /^\\s*(flowchart|graph)/i.test(m.source||'') && Object.keys(hot).some(id=>/^[\\w-]+$/.test(id) && new RegExp('(^|[^\\\\w-])'+id+'(?![\\\\w-])').test(m.source));
    return '<button data-id="'+esc(m.id)+'" class="'+(m.id===sel?'on':'')+'">'+esc(m.title)+(act?'<span class="b"></span>':'')+'</button>';
  }).join('');
  box.querySelectorAll('button').forEach(b=>b.onclick=async()=>{ sel=b.dataset.id; await refresh(); });
}
async function refresh(){
  const cur = pick();
  const key = cur ? cur.id+'|'+cur.source : '';
  if(key !== lastKey){ lastKey = key; await drawMap(cur ? cur.source : null); }
  paint();
}
const es = new EventSource('/events');
es.onmessage = async e => {
  state = JSON.parse(e.data);
  await refresh();
};
setInterval(paint, 5000);
</script></body></html>`;
