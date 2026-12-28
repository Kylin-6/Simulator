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
