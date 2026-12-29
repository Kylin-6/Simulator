const {test,expect}=require('bun:test');
const {CollisionFlashes}=require('../frontend/src/collisionFlashes.ts');
test('sustained contact flashes once per robot and resets after separation or replay reset',()=>{
  const flashes=new CollisionFlashes();
  expect(flashes.start('a',0,.05)).toBe(true);
  for(let tick=1;tick<=200;tick+=1)expect(flashes.start('a',tick,.05)).toBe(false);
  expect(flashes.start('b',200,.05)).toBe(true);
  expect(flashes.start('a',203,.05)).toBe(false);
  expect(flashes.start('a',208,.05)).toBe(true);
  flashes.clear();
  expect(flashes.start('a',0,.05)).toBe(true);
});
