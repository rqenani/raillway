
let TOKEN=null, ME=null;
let MODE=null; // "dm" | "room"
let PEER=null, ROOM=null;
let WS_NOTIFY=null, WS_DM=null, WS_ROOM=null;
const qs = (s)=>document.querySelector(s);
const auth = qs("#auth"), app = qs("#app");
const authMsg = qs("#authMsg");
const statusEl = qs("#status");
const usersEl = qs("#users"), dialogsEl=qs("#dialogs");
const topicEl = qs("#topic"), msgsEl = qs("#msgs"), sendForm = qs("#send"), msgInput=qs("#msg");
const beep = qs("#beep");

function setStatus(t){ statusEl.textContent=t; }

async function fetchJSON(url, opts={}){
  const headers = opts.headers || {};
  if (TOKEN) headers["Authorization"] = "Bearer " + TOKEN;
  if (opts.body && !(opts.body instanceof FormData)) headers["Content-Type"]="application/json";
  const res = await fetch(url, {...opts, headers});
  if (!res.ok) throw new Error(await res.text());
  return await res.json();
}

function showAuth(){ auth.style.display="block"; app.style.display="none"; }
function showApp(){ auth.style.display="none"; app.style.display="flex"; }

async function loginFlow(u,p){
  try{
    const r = await fetchJSON("/api/login",{method:"POST", body: JSON.stringify({username:u,password:p})});
    TOKEN = r.token; ME = r.username;
    try{ await Notification.requestPermission(); }catch{}
    setStatus("Identifikuar si " + ME);
    showApp();
    connectNotify();
    loadDialogs();
  }catch(e){ authMsg.textContent = "Login dështoi: " + e.message; }
}

async function signupFlow(u,p){
  try{
    const r = await fetchJSON("/api/signup",{method:"POST", body: JSON.stringify({username:u,password:p,display_name:u})});
    TOKEN = r.token; ME = r.username;
    try{ await Notification.requestPermission(); }catch{}
    setStatus("Krijuar dhe hyrë si " + ME);
    showApp();
    connectNotify();
    loadDialogs();
  }catch(e){ authMsg.textContent = "Signup dështoi: " + e.message; }
}

qs("#loginBtn").onclick = ()=>{
  const u=qs("#username").value.trim(), p=qs("#password").value.trim();
  loginFlow(u,p);
};
qs("#signupBtn").onclick = ()=>{
  const u=qs("#username").value.trim(), p=qs("#password").value.trim();
  signupFlow(u,p);
};

async function loadDialogs(){
  dialogsEl.innerHTML = "";
  const r = await fetchJSON("/api/dialogs");
  const items = r.items || {};
  for (const k of Object.keys(items)){
    const it = items[k];
    const d = document.createElement("div");
    d.className="pill";
    d.textContent = it.type==="dm" ? ("dm:"+it.id) : ("room:"+it.id);
    d.onclick = ()=>{
      if (it.type==="dm") openDM(it.id);
      else openRoom(it.id);
    };
    dialogsEl.appendChild(d);
  }
}

async function searchUsers(){
  usersEl.innerHTML="";
  const q = qs("#q").value.trim();
  const r = await fetchJSON(`/api/search-users?q=${encodeURIComponent(q)}`);
  (r.results||[]).forEach(u=>{
    const d = document.createElement("div");
    d.className="row";
    const btn = document.createElement("button");
    btn.textContent = "DM";
    btn.onclick = ()=>openDM(u.username);
    d.appendChild(btn);
    const sp = document.createElement("span");
    sp.textContent = `${u.username} (${u.display_name})`;
    d.appendChild(sp);
    usersEl.appendChild(d);
  });
}
qs("#searchBtn").onclick = searchUsers;

function appendMessage({from_user,from,text,ts}){
  const who = from || from_user || "?";
  const div = document.createElement("div");
  div.className = "msg " + (who===ME? "me":"other");
  div.textContent = `[${new Date(ts).toLocaleTimeString()}] ${who}: ${text}`;
  msgsEl.appendChild(div);
  msgsEl.scrollTop = msgsEl.scrollHeight;
}

function notify(title, body){
  try { if (beep) { beep.currentTime=0; beep.play(); } } catch {}
  if ("Notification" in window && Notification.permission==="granted"){
    try{ new Notification(title||"Mesazh i ri", { body: body||"", icon:"/static/favicon.ico" }); }catch{}
  }
}

function connectNotify(){
  if (WS_NOTIFY) try{ WS_NOTIFY.close(); }catch{}
  const proto = location.protocol==="https:"? "wss":"ws";
  WS_NOTIFY = new WebSocket(`${proto}://${location.host}/ws/notify?token=${encodeURIComponent(TOKEN)}`);
  WS_NOTIFY.onopen = ()=> setStatus("Connected");
  WS_NOTIFY.onmessage = (ev)=>{
    try{
      const msg = JSON.parse(ev.data);
      if (msg.type==="message") notify("Mesazh nga "+msg.from, msg.text);
      if (msg.type==="room") notify(`[${msg.room}] ${msg.from}`, msg.text);
    }catch{}
  };
  WS_NOTIFY.onclose = ()=> setStatus("Disconnected");
}

function openDM(peer){
  MODE="dm"; PEER=peer; ROOM=null;
  topicEl.textContent = "DM me " + peer;
  msgsEl.innerHTML="";
  if (WS_DM) try{ WS_DM.close(); }catch{}
  const proto = location.protocol==="https:"? "wss":"ws";
  WS_DM = new WebSocket(`${proto}://${location.host}/ws/dm/${encodeURIComponent(peer)}?token=${encodeURIComponent(TOKEN)}`);
  WS_DM.onmessage = (ev)=>{ try{ appendMessage(JSON.parse(ev.data)); }catch{} };
  // history
  fetchJSON(`/api/dm?with=${encodeURIComponent(peer)}&limit=200`).then(rows=>{
    rows.forEach(r=>appendMessage(r));
  });
}
function openRoom(room){
  MODE="room"; ROOM=room; PEER=null;
  topicEl.textContent = "Room: " + room;
  msgsEl.innerHTML="";
  if (WS_ROOM) try{ WS_ROOM.close(); }catch{}
  const proto = location.protocol==="https:"? "wss":"ws";
  WS_ROOM = new WebSocket(`${proto}://${location.host}/ws/room/${encodeURIComponent(room)}?token=${encodeURIComponent(TOKEN)}`);
  WS_ROOM.onmessage = (ev)=>{ try{ appendMessage(JSON.parse(ev.data)); }catch{} };
  fetchJSON(`/api/room?room=${encodeURIComponent(room)}&limit=200`).then(rows=>{
    rows.forEach(r=>appendMessage(r));
  });
}

qs("#joinRoom").onclick = ()=>{
  const r = qs("#roomName").value.trim().toLowerCase();
  if (r) openRoom(r);
};

sendForm.onsubmit = (e)=>{
  e.preventDefault();
  const t = msgInput.value.trim();
  if (!t) return;
  const payload = { text: t };
  if (MODE==="dm" && WS_DM && WS_DM.readyState===1) WS_DM.send(JSON.stringify(payload));
  if (MODE==="room" && WS_ROOM && WS_ROOM.readyState===1) WS_ROOM.send(JSON.stringify(payload));
  msgInput.value="";
};
