import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {gm6020} from './gm6020.mjs'
import {rollPlate} from './roll_plate.mjs'

test('GM6020 retains its CAD envelope and open shaft through roll',()=>{
  const fixed=new T.Group(),moving=new T.Group()
  const material=new T.MeshBasicMaterial({side:T.DoubleSide})
  gm6020(fixed,moving,{black:material,edge:material,steel:material})
  fixed.add(moving)
  for(let i=0;i<12;i++){
    moving.rotation.y=i*Math.PI/6
    fixed.updateMatrixWorld(true)
    const box=new T.Box3().setFromObject(fixed,true)
    const size=box.getSize(new T.Vector3())
    assert.ok(Math.abs(size.y-45)<.001)
    if(!i)assert.ok(Math.abs(size.x-66.7)<.001&&Math.abs(size.z-66.7)<.001)
    for(const [x,open] of [[0,true],[8.8,true],[10,false]]){
      const ray=new T.Raycaster(new T.Vector3(x,40,0),new T.Vector3(0,-1,0))
      assert.equal(ray.intersectObject(fixed,true).length===0,open)
    }
  }
})

test('H01 adapter leaves the pilot clear and bridges 9.4 mm to both cheeks',()=>{
  const plate=rollPlate()
  plate.material.side=T.DoubleSide
  for(const z of [0,.01,-.01,.043,-.043]){
    const ray=new T.Raycaster(new T.Vector3(-.03,0,z),new T.Vector3(1,0,0))
    const hits=ray.intersectObject(plate)
    if(Math.abs(z)<.011)assert.equal(hits.length,0)
    else{
      assert.ok(Math.abs(hits[0].point.x-.0014)<1e-7)
      assert.ok(Math.abs(hits.at(-1).point.x-.0108)<1e-7)
    }
  }
})
