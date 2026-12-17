import assert from 'node:assert/strict';
import {test} from 'node:test';
import {guestImprovement,localSave,type Save} from '../src/account';
import {careerDay} from '../src/career';

test('changing skin, role or recent battles alone does not justify replacing a cloud save',()=>{
  const cloud=localSave(null),guest=localSave(null);
  guest.skin=3;
  guest.role='guardian';
  guest.career.recent.push({key:'run:1',time:0,wave:0,score:0,xp:0});
  assert.equal(guestImprovement(cloud,guest),undefined);
  cloud.career.xp=6000;
  cloud.online.record={score:46300,wave:15,time:500};
  assert.equal(guestImprovement(cloud,guest),undefined);
  guest.career.xp=6100;
  assert.equal(guestImprovement(cloud,guest),undefined);
  guest.online.record={score:47500,wave:16,time:530};
  assert.ok(guestImprovement(cloud,guest));
  assert.equal(guestImprovement(guest,guest),undefined);
});

test('higher guest XP cannot erase other cloud progress or saved builds',()=>{
  const improvements:Record<string,(save:Save)=>void>={
    badge:s=>s.career.completed=3,
    solo:s=>s.solo.record.score=900,
    wave:s=>s.online.record.wave=5,
    eclipse:s=>s.online.eclipseUnlocked=true,
    survival:s=>s.online.eclipseBest[1]=300,
    challenge:s=>s.online.challengeBest[3]=700,
    sector:s=>s.online.sectorBest.tenths=100,
    yard:s=>s.online.yardBest.passes=3,
    race:s=>s.online.raceBest[2]={ms:500,splits:[50,100,200,300]},
    preset:s=>s.online.favorites.assault={role:'assault',mods:[0,0,0],modules:[],talents:[]},
  };
  for(const [label,improve] of Object.entries(improvements)){
    const cloud=localSave(null),guest=localSave(null);
    guest.career.xp=100;
    improve(cloud);
    assert.equal(guestImprovement(cloud,guest),undefined,label);
    improve(guest);
    assert.ok(guestImprovement(cloud,guest),label);
  }
});

test('a faster race is an improvement, but cannot offset lost experience within a level',()=>{
  const cloud=localSave(null),guest=localSave(null);
  cloud.online.raceBest[2]={ms:500,splits:[50,100,200,300]};
  guest.online.raceBest[2]={ms:490,splits:[50,100,200,300]};
  assert.ok(guestImprovement(cloud,guest));
  assert.equal(guestImprovement(guest,cloud),undefined);
  cloud.career.xp=5;
  assert.equal(guestImprovement(cloud,guest),undefined);
});

test('protect the current daily task without blocking a transfer after it expires',()=>{
  const now=new Date(2026,11,17),cloud=localSave(null),guest=localSave(null);
  cloud.career.date=careerDay(now);
  cloud.career.today=1;
  guest.career.xp=100;
  assert.equal(guestImprovement(cloud,guest,now),undefined);
  assert.ok(guestImprovement(cloud,guest,new Date(2026,11,18)));
});
