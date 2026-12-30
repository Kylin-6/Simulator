import * as T from 'three'
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// HCInputRoll coordinates in mm. The motor face and the machined ends
// of the cheeks are 1.4 and 10.8 respectively. Local +X faces the wrist.
export function rollPlate(){
  const parts=[],tau=2*Math.PI
  const alloy=0x90949e,edge=0x555967,black=0x20232a,bright=0xc6c8cc
  function add(g,tint){
    const a=g.index?g.toNonIndexed():g
    a.deleteAttribute('uv')
    const rgb=new T.Color(tint),colors=new Float32Array(a.attributes.position.count*3)
    for(let i=0;i<colors.length;i+=3)rgb.toArray(colors,i)
    a.setAttribute('color',new T.BufferAttribute(colors,3))
    parts.push(a)
  }
  // Draw the end view in (-Z,Y), then extrude along X.
  function circle(y,z,r){
    const p=new T.Path()
    p.absarc(-z,y,r,0,tau,true)
    return p
  }
  function extrude(shape,x,h,tint){
    add(new T.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false,curveSegments:10})
      .rotateY(Math.PI/2).translate(x,0,0),tint)
  }
  function axial(x,y,z,r,h,tint,n=24){
    add(new T.CylinderGeometry(r,r,h,n).rotateZ(-Math.PI/2).translate(x+h/2,y,z),tint)
  }
  function washer(x,y,z,r,bore,h,tint){
    const s=new T.Shape()
    s.absarc(-z,y,r,0,tau,false)
    s.holes.push(circle(y,z,bore))
    extrude(s,x,h,tint)
  }
  // Drive_55 is clocked 2.34 degrees from the drawing, then rotated
  // -90 degrees about Z. These are the CAD hole centres after that turn.
  const motor=[[19.98,-.81],[-9.29,17.71],[-10.70,-16.90]]
  const pin=[10.69,16.90]
  const cheeks=[-41,41].flatMap(z=>[-20,20].map(y=>[y,z]))
  const outline=[[48,30],[42,36],[32,36],[22,30],[15,30],[8,33],
    [-8,33],[-15,30],[-22,30],[-32,36],[-42,36],[-48,30]]
  const profile=new T.Shape([...outline,...outline.map(([z,y])=>[-z,-y])].map(([z,y])=>new T.Vector2(z,y)))
  profile.holes.push(circle(0,0,11.1),circle(...pin,2.05))
  for(const [y,z] of [...motor,...cheeks])profile.holes.push(circle(y,z,1.65))
  for(const sign of [-1,1]){
    // Windows leave solid pads behind both pairs of cheek screws.
    const slot=new T.Path(),u=sign*30
    slot.absarc(u,12,3.5,0,Math.PI,false)
    slot.absarc(u,-12,3.5,Math.PI,tau,false)
    slot.closePath()
    profile.holes.push(slot)
  }
  extrude(profile,1.4,9.4,alloy)
  washer(10.8,0,0,15.5,11.1,1.2,edge)
  washer(12,0,0,13,11.1,.4,bright)
  axial(-2.4,...pin,2,13.6,bright)
  // M3 x 14 with 1 mm washer gives 3.6 mm engagement in the rotor.
  for(const [y,z] of motor){
    axial(-2.2,y,z,1.5,14,edge)
    washer(10.8,y,z,3.4,1.55,1,bright)
    axial(11.8,y,z,2.75,3,black)
    axial(14.8,y,z,1.45,.08,edge,6)
  }
  for(const [y,z] of cheeks){
    axial(.6,y,z,1.5,16,edge)
    washer(.6,y,z,3.75,1.55,.8,edge)
    axial(-2.4,y,z,2.75,3,bright)
    axial(-2.48,y,z,1.45,.08,black,6)
  }
  const geometry=mergeVertices(mergeGeometries(parts),1e-5).scale(.001,.001,.001)
  const plate=new T.Mesh(geometry,new T.MeshStandardMaterial({
    name:'RollAdapter',vertexColors:true,metalness:.57,roughness:.36}))
  plate.name='HCRollPlate'
  return plate
}
