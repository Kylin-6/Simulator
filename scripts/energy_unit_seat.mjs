import * as T from 'three';

// Origin at the open end of the seated unit. Match the Ø36 core pin to
// the Ø40 x 100 blind bore in techCoreGeometry, leaving 2 mm at the end.
export function energyUnitPost(parent,x,y,z,material,tapered=false){
  // Both bear on the end annulus. ARTINX has a tapered nose and
  // the dual-arm reference has a hollow, chamfered post.
  const profile=tapered
    ?[[22,0],[18,4],[18,24],[11,94],[8,98],[0,98]]
    :[[22,0],[18,4],[18,93],[15,98],[12,98],[12,0]];
  const post=new T.Mesh(new T.LatheGeometry(
    profile.map(([r,h])=>new T.Vector2(r*.001,h*.001)),20),material);
  post.position.set(x,y,z);
  parent.add(post);
}
