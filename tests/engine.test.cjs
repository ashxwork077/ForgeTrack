const assert=require('node:assert/strict');const E=require('../dist/engine.js');
const s=E.seed();assert.equal(s.machines.length,4);assert.equal(s.alerts.length,0);
const m=s.machines[0];const old=m.health;assert.equal(E.inject(s,m.id,'blockage'),true);
assert.ok(m.telemetry.pressure>7.5);assert.ok(m.telemetry.flow<12);assert.ok(m.health<old);assert.equal(s.alerts.length,1);assert.equal(s.alerts[0].level,'critical');
E.tick(s);assert.equal(s.alerts.length,1);E.clear(s,m.id);assert.equal(m.fault,null);assert.equal(m.health,100);assert.equal(s.alerts[0].status,'Resolved');assert.equal(E.inject(s,'FT-04','heat'),false);
for (const key of ['heat','vibration','shortage']) {assert.equal(E.inject(s,m.id,key),true);assert.ok(m.health<100);E.clear(s,m.id);}
const project=s.projects[0],layers=project.layers;E.tick(s);assert.ok(project.layers>layers);
assert.ok(E.oee(s)>=0&&E.oee(s)<=100);
console.log('PASS: 4 fault scenarios, deduplication, health recovery, project progress, offline guard, and OEE range');
