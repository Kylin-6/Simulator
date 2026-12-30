const test=require('node:test');
const assert=require('node:assert/strict');
const {characters,characterNames,awardCrew,readCrew}=require('../frontend/src/player/crew.ts');
const {trainingSetup}=require('../frontend/src/mobile/training.ts');

const red={team:'red',slot:1,name:'R',crew:{style:'portrait',operator:'mecha',developer:'engineer'}};
const blue={team:'blue',slot:1,name:'B',crew:{style:'portrait',operator:'console',developer:'stand'}};
const ai={name:'',style:'portrait',operator:'anonymous',developer:'programmer'};
const roster=(...players)=>({driver:{players}});

test('award belongs to the unique starting team and slot even when two players share a slot number',()=>{
  const metadata=roster(blue,{...red,slot:2,crew:blue.crew},red);
  assert.deepEqual(awardCrew(metadata,red),{name:'R',...red.crew});
  assert.deepEqual(awardCrew(metadata,blue),{name:'B',...blue.crew});
  assert.deepEqual(awardCrew(metadata,{team:'blue',slot:2}),ai);
  assert.equal(awardCrew(roster(red,red),red),undefined);
});

test('old games, missing seats and bad IDs do not use a viewer preset',()=>{
  for(const metadata of [null,{},roster(),roster({...red,crew:null}),roster({...red,slot:'1'}),
    roster({...red,crew:{...red.crew,operator:'Mecha'}})])assert.equal(awardCrew(metadata,red),undefined);
  assert.equal(readCrew({style:'mini',operator:'mecha'}),undefined);
  assert.equal(readCrew({style:'portrait',operator:'../file'}),undefined);
  assert.deepEqual(readCrew({...red.crew,developer:'unknown',name:'other',url:'file'}),
    {style:'portrait',operator:'mecha'});
});

test('all nine characters work in either role and can leave the partner empty',()=>{
  assert.deepEqual(characters,['mecha','pilot','engineer','console','signal','stand','programmer','hyj','hope']);
  assert.deepEqual(characters.map(id=>characterNames[id]),
    ['小南娘','命苦队长','可爱の机械师','工程王牌操作手','A队最帅的男人','被AI性转的神秘长发男','通子不吃压力','或许他真的是hyj','生活充满希望']);
  for(const operator of characters)for(const developer of [...characters,undefined]){
    const crew={style:'portrait',operator,...(developer?{developer}:{})};
    assert.deepEqual(readCrew(crew),crew);
  }
});

test('same slot across teams keeps each new portrait with its own player',()=>{
  const a={...red,crew:{style:'portrait',operator:'hyj',developer:'hope'}};
  const b={...blue,crew:{style:'portrait',operator:'hope',developer:'hyj'}};
  const metadata=roster(b,a);
  for(const seat of [a,b])assert.deepEqual(awardCrew(metadata,seat),{name:seat.name,...seat.crew});
});

test('offline training records only the human seat',()=>{
  const lineup={1:1},modes={red:{},blue:{}};
  const {metadata}=trainingSetup({...blue,season:'2027',lineup,opponent_lineup:lineup,modes,red_skins:{},blue_skins:{}},
    {seasons:{2027:{slots:[1]}},skins:[]});
  assert.deepEqual(awardCrew(metadata,blue),{name:'本地玩家',...blue.crew});
  assert.deepEqual(awardCrew(metadata,red),ai);
});

test('spectator games show AI artwork on either team',()=>{
  const metadata={driver:{spectate:true,players:[]}};
  for(const robot of [red,blue])assert.deepEqual(awardCrew(metadata,robot),ai);
});
