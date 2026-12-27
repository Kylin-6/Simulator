import * as T from 'three'

// SM01 bodies 3 and 18 sit 1.70 mm below the side rails. Clip the
// diffuser to the opening between bodies 11 and 16, keeping the bolt clear.
export function speedWindows17(halfWidth:number){
  const path=[[-97.69,-3],[-16.55,-3],[-15.45,-2.75],[-14.15,-1.75],
    [-13.83,-.89],[-11.06,5.54],[-13.56,7.77],[-14.48,8],[-97.69,8]]
  const outline=path.map(([x,y])=>new T.Vector2(x,y))
  const bolt=Array.from({length:16},(_,i)=>new T.Vector2(
    -17.126+2.215*Math.cos(i*Math.PI/8),.7+2.215*Math.sin(i*Math.PI/8)))
  const triangles=T.ShapeUtils.triangulateShape(outline,[bolt])
  const vertices=outline.concat(bolt),positions:number[]=[]
  for(const side of [-1,1])for(const [a,b,c] of triangles){
    for(const i of (side>0?[a,b,c]:[c,b,a]))positions.push(vertices[i].x,vertices[i].y,side*halfWidth)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.computeVertexNormals()
  return g
}

// CAD exports with the detector baked into GunPitch. Coordinates measured
// on the two lamp covers in that joint, independent of the simulated reach.
const mounts=new Map([
  ['balance',[214.7,0,0,22.7]],
  ['dogleg',[214.7,0,0,22.7]],
  ['omni',[190.79,0,-.99934,22.7]],
  ['A234',[219.33,-.05,-13.9,21.7]],
])
export function installSpeedWindows(scene:T.Object3D){
  const mount=mounts.get(scene.getObjectByName('Chassis')?.userData.rm27)
  if(!mount)return
  const pitch=scene.getObjectByName('GunPitch')
  if(!pitch||pitch.getObjectByName('SM01Windows'))return
  const [x,y,z,w]=mount
  const g=speedWindows17(w+.05).translate(x,y,z).scale(.001,.001,.001)
  const lamp=new T.MeshStandardMaterial({name:'TeamGlow',emissive:0xffffff,toneMapped:false})
  const mesh=new T.Mesh(g,lamp)
  mesh.name='SM01Windows'
  pitch.add(mesh)
}
