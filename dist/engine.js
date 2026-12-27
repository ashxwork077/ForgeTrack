/* ForgeTrack simulation engine: synthetic sensor telemetry, deterministic bounds, and rule-based alerts. */
(function(root){
const definitions=[
 {key:"pressure",label:"Extrusion pressure",unit:"bar",base:5.3,noise:.24,low:3.5,high:7.5},
 {key:"flow",label:"Material flow",unit:"L/min",base:20,noise:1.5,low:12,high:28},
 {key:"speed",label:"Print speed",unit:"mm/s",base:95,noise:6,low:45,high:140},
 {key:"layer",label:"Layer height",unit:"mm",base:20,noise:1,low:16,high:24},
 {key:"temperature",label:"Motor temperature",unit:"°C",base:54,noise:1.9,low:10,high:75},
 {key:"vibration",label:"Motor vibration",unit:"mm/s",base:2.1,noise:.3,low:0,high:4.5},
 {key:"material",label:"Hopper level",unit:"%",base:72,noise:0,low:15,high:100},
 {key:"power",label:"Power consumption",unit:"kW",base:11.8,noise:.8,low:2,high:18},
 {key:"ambient",label:"Ambient temperature",unit:"°C",base:30,noise:.5,low:5,high:45}
];
const faults={
 blockage:{name:"Nozzle blockage",level:"critical",keys:["pressure","flow"],values:{pressure:10.2,flow:7},action:"Inspect the nozzle and material feed system."},
 heat:{name:"Motor overheating",level:"critical",keys:["temperature"],values:{temperature:91},action:"Pause the print and inspect the motor cooling system."},
 vibration:{name:"Excessive vibration",level:"warning",keys:["vibration"],values:{vibration:7.2},action:"Inspect bearings, mounting and alignment."},
 shortage:{name:"Low material level",level:"warning",keys:["material"],values:{material:8},action:"Replenish material before resuming the print."}
};
const round=x=>Math.round(x*10)/10,uid=()=>globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+Math.random().toString(36).slice(2);
const makeMachine=(id,name,status,progress,material)=>({id,name,status,progress,material,fault:null,health:100,telemetry:{},history:[],hours:id==="FT-01"?268:146,uptime:0,runTime:0,quality:.98,selection:"",lastAlert:null});
function seed(){let s={machines:[makeMachine("FT-01","Cobra R-01","Running",68,72),makeMachine("FT-02","Cobra R-02","Running",41,58),makeMachine("FT-03","Atlas A-03","Idle",0,90),makeMachine("FT-04","Atlas A-04","Offline",0,82)],projects:[{id:"P-1001",name:"Pedestrian bridge",type:"Infrastructure",machine:"FT-01",total:300,layers:204,budget:1200,used:820,cost:9.5,status:"Printing",model:""},{id:"P-1002",name:"Modular shelter",type:"Construction",machine:"FT-02",total:240,layers:98,budget:1550,used:632,cost:9.5,status:"Printing",model:""},{id:"P-1003",name:"Facade prototype",type:"Prototype",machine:"FT-03",total:140,layers:0,budget:420,used:0,cost:9.5,status:"Queued",model:""}],alerts:[],maintenance:[{id:"M-101",machine:"FT-03",task:"Nozzle calibration",date:new Date().toISOString().slice(0,10),status:"Scheduled",notes:"Check extrusion path and nozzle clearance."}],thresholds:Object.fromEntries(definitions.map(d=>[d.key,{low:d.low,high:d.high}])),selected:"FT-01",tick:0,events:[],role:"Engineer"};
 for(let i=0;i<50;i++)tick(s,false);return s;
}
function pushAlert(s,m,key){let f=faults[key];if(!f)return;let existing=s.alerts.find(a=>a.machine===m.id&&a.key===key&&a.status!=="Resolved");if(!existing){s.alerts.unshift({id:uid(),machine:m.id,key,title:f.name,level:f.level,message:f.action,time:new Date().toISOString(),status:"Open"});s.events.unshift({time:new Date().toISOString(),text:m.id+" • "+f.name});}}
function tick(s,advance=true){s.tick++;for(let m of s.machines){let active=m.status==="Running"||m.fault;let values={};for(let d of definitions){const phase=s.tick*.15+Number(m.id.slice(-2));values[d.key]=round(d.base+Math.sin(phase+d.base)*d.noise+Math.random()*d.noise*.35)}values.material=round(m.material);if(!active){["pressure","flow","speed","power","vibration"].forEach(k=>values[k]=0);values.temperature=round(30+Math.random()*2)}if(m.fault){let f=faults[m.fault];Object.keys(f.values).forEach(k=>{values[k]=round(f.values[k]+Math.sin(s.tick*.2)*.15)});pushAlert(s,m,m.fault);}m.telemetry=values;
 let exceeded=active?definitions.filter(d=>values[d.key]<s.thresholds[d.key].low||values[d.key]>s.thresholds[d.key].high):[];
 m.health=m.status==="Offline"?0:Math.max(0,100-exceeded.length*12-(m.fault?12:0));
 if(active&&!m.fault)for(let d of exceeded){let key="threshold-"+d.key;if(!s.alerts.some(a=>a.machine===m.id&&a.key===key&&a.status!=="Resolved"))s.alerts.unshift({id:uid(),machine:m.id,key,title:d.label+" outside threshold",level:"warning",message:"Review operating conditions and configured limits.",time:new Date().toISOString(),status:"Open"});}
 m.history.push({t:Date.now(),...values});if(m.history.length>80)m.history.shift();if(advance&&m.status!=="Offline"){m.uptime++;if(m.status==="Running"&&!m.fault){m.runTime++;m.hours+=1/1800;m.material=Math.max(0,m.material-.012);let p=s.projects.find(p=>p.machine===m.id&&p.status==="Printing");if(p){p.layers=Math.min(p.total,p.layers+.09);p.used=Math.min(p.budget*1.1,p.used+.25);m.progress=p.layers/p.total*100;if(p.layers>=p.total){p.status="Completed";m.status="Idle";}}}}
 }return s;}
function inject(s,id,key){let m=s.machines.find(x=>x.id===id);if(!m||!faults[key]||m.status==="Offline")return false;m.fault=key;pushAlert(s,m,key);tick(s,false);return true;}
function clear(s,id){let m=s.machines.find(x=>x.id===id);if(!m)return false;let old=m.fault;m.fault=null;if(old==="shortage")m.material=72;s.alerts.filter(a=>a.machine===id&&a.key===old&&a.status!=="Resolved").forEach(a=>{a.status="Resolved";a.resolvedAt=new Date().toISOString()});tick(s,false);return true}
function status(m){return m.fault?"Fault":m.status}
function oee(s){let a=s.machines.filter(m=>m.status!=="Offline");if(!a.length)return 0;let availability=a.filter(m=>m.status==="Running"&&!m.fault).length/a.length;let performance=a.filter(m=>m.status==="Running"&&!m.fault).map(m=>Math.min(1,m.telemetry.speed/110));let p=performance.length?performance.reduce((x,y)=>x+y,0)/performance.length:0;return Math.round(availability*p*.98*100)}
const api={definitions,faults,seed,tick,inject,clear,status,oee,uid,round};
root.ForgeEngine=api;if(typeof module!=="undefined")module.exports=api;
})(globalThis);
