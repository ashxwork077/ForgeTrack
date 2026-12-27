"""ForgeTrack local demonstration server. Synthetic telemetry only; bind to loopback."""
from __future__ import annotations
import asyncio, json, math, random, sqlite3, time, uuid
from contextlib import asynccontextmanager
from pathlib import Path
from datetime import datetime, timezone
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "backend" / "forgetrack.sqlite3"
DEFS = {
 "pressure":(5.3,.24,3.5,7.5),"flow":(20,1.5,12,28),"speed":(95,6,45,140),
 "layer":(20,1,16,24),"temperature":(54,1.9,10,75),"vibration":(2.1,.3,0,4.5),
 "material":(72,0,15,100),"power":(11.8,.8,2,18),"ambient":(30,.5,5,45)
}
FAULTS={"blockage":{"pressure":10.2,"flow":7},"heat":{"temperature":91},"vibration":{"vibration":7.2},"shortage":{"material":8}}
clients: set[WebSocket] = set()
state: dict|None = None
def save():
    if state is None: return
    with sqlite3.connect(DB) as db:
        db.execute("CREATE TABLE IF NOT EXISTS demo_state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
        db.execute("INSERT INTO demo_state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",(json.dumps(state),))
def load():
    with sqlite3.connect(DB) as db:
        db.execute("CREATE TABLE IF NOT EXISTS demo_state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
        row=db.execute("SELECT payload FROM demo_state WHERE id=1").fetchone()
        return json.loads(row[0]) if row else None
def advance(s):
    s["tick"] += 1
    for i,m in enumerate(s["machines"]):
        active=m["status"]=="Running" or m.get("fault")
        phase=s["tick"]*.15+i+1
        v={k:round(base+math.sin(phase+base)*noise+random.random()*noise*.35,1) for k,(base,noise,_,_) in DEFS.items()}
        v["material"]=round(m["material"],1)
        if not active:
            for k in ("pressure","flow","speed","power","vibration"):v[k]=0
            v["temperature"]=round(30+random.random()*2,1)
        if m.get("fault") in FAULTS:
            for k,value in FAULTS[m["fault"]].items():v[k]=round(value+math.sin(s["tick"]*.2)*.15,1)
        m["telemetry"]=v
        exceeds=[k for k,value in v.items() if value<s["thresholds"][k]["low"] or value>s["thresholds"][k]["high"]] if active else []
        m["health"]=0 if m["status"]=="Offline" else max(0,100-len(exceeds)*12-(12 if m.get("fault") else 0))
        if active and not m.get("fault"):
            for k in exceeds:
                key="threshold-"+k
                if not any(a["machine"]==m["id"] and a["key"]==key and a["status"]!="Resolved" for a in s["alerts"]):
                    s["alerts"].insert(0,{"id":str(uuid.uuid4()),"machine":m["id"],"key":key,"title":k.capitalize()+" outside threshold","level":"warning","message":"Review operating conditions and configured limits.","time":datetime.now(timezone.utc).isoformat(),"status":"Open"})
        m["history"]=(m.get("history",[])+[{"t":int(time.time()*1000),**v}])[-80:]
        if m["status"]!="Offline":
            m["uptime"]+=1
            if m["status"]=="Running" and not m.get("fault"):
                m["runTime"]+=1
                m["hours"]+=1/1800
                m["material"]=max(0,m["material"]-.012)
                p=next((p for p in s["projects"] if p["machine"]==m["id"] and p["status"]=="Printing"),None)
                if p:
                    p["layers"]=min(p["total"],p["layers"]+.09)
                    p["used"]=min(p["budget"]*1.1,p["used"]+.25)
                    m["progress"]=p["layers"]/p["total"]*100
                    if p["layers"]>=p["total"]:
                        p["status"]="Completed";m["status"]="Idle"
    return s
def valid(s):
    # The local demo accepts whole state updates from its single operator.
    # Reject malformed or excessively large data before touching persistent storage.
    try:
        if not isinstance(s,dict) or len(json.dumps(s))>1_000_000 or len(s["machines"])!=4 or set(s["thresholds"])!=set(DEFS):return False
        if not isinstance(s["tick"],int) or not all(isinstance(s[k],list) and len(s[k])<=2000 for k in ("projects","alerts","maintenance")):return False
        ids={m["id"] for m in s["machines"]}
        if ids!={"FT-01","FT-02","FT-03","FT-04"}:return False
        for m in s["machines"]:
            if m["status"] not in ("Running","Idle","Offline") or m.get("fault") not in [None,*FAULTS]:return False
            if not all(isinstance(m[k],(int,float)) and math.isfinite(m[k]) for k in ("hours","material","uptime","runTime","progress")):return False
            if not isinstance(m.get("history"),list) or len(m["history"])>80:return False
        for p in s["projects"]:
            if p["machine"] not in ids or p["total"]<=0 or p["budget"]<=0 or not all(math.isfinite(p[k]) for k in ("total","budget","used","layers","cost")):return False
        for lim in s["thresholds"].values():
            if not (math.isfinite(lim["low"]) and math.isfinite(lim["high"]) and lim["low"]<lim["high"]):return False
        return True
    except (KeyError,ValueError,TypeError,OverflowError):return False
async def broadcast():
    if state is None:return
    for c in list(clients):
        try: await c.send_json({"type":"state","state":state})
        except Exception:clients.discard(c)
async def loop():
    while True:
        await asyncio.sleep(2)
        if state is not None:
            try:advance(state);save();await broadcast()
            except Exception as exc: print("Telemetry loop error:",type(exc).__name__)
@asynccontextmanager
async def lifespan(app):
    global state
    state=load()
    task=asyncio.create_task(loop())
    yield
    task.cancel()
    try:await task
    except asyncio.CancelledError:pass
    save()
app=FastAPI(title="ForgeTrack Local Demo API",lifespan=lifespan)
@app.get("/api/health")
def health():return {"service":"forgetrack","simulation":True,"storage":"SQLite","initialized":state is not None}
@app.get("/api/state")
def get_state():return {"simulation":True,"state":state}
@app.websocket("/ws")
async def ws_endpoint(ws:WebSocket):
    global state
    await ws.accept()
    clients.add(ws)
    try:
        if state is not None:await ws.send_json({"type":"state","state":state})
        else:await ws.send_json({"type":"initialize"})
        while True:
            msg=await ws.receive_json()
            if msg.get("type")=="replace" and valid(msg.get("state")):
                state=msg["state"];save();await broadcast()
            elif msg.get("type")=="replace":await ws.send_json({"type":"error","message":"Invalid state"})
    except (WebSocketDisconnect,ValueError):pass
    finally:clients.discard(ws)
app.mount("/",StaticFiles(directory=ROOT/"dist",html=True),name="frontend")
