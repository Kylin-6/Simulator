import * as THREE from 'three';
import type {Frame,MatchEvent,Robot,TeamId} from './types';

type TargetMark={x:number;y:number;width:number;height:number};
type InstrumentPanel=(pitch:number,heading:number,target:TargetMark|null)=>void;
const guidedPeriodMs=1000/30;
type Screen={
  ctx:CanvasRenderingContext2D;eye:THREE.PerspectiveCamera;ready:boolean;
  guided:boolean;nextFrame:number;contact?:{event:MatchEvent;body?:THREE.Object3D};frozen:boolean;
  instruments?:InstrumentPanel;pitch:number;heading:number;
};

// Rulebook fig. 4-13: [1] is the strike plate between the two [2] sensors.
// The separate [3] green beacon sits below it. In the STEP export the plate
// shares a mesh with the housing, while both strips share a second mesh.
function detectorFace(base:THREE.Object3D){
  const detector=base.getObjectByName('DartDetector');
  const body=detector?.getObjectByName('DartReceiver');
  const strips=detector?.getObjectByName('ReceiverSensorLights');
  if(!(body instanceof THREE.Mesh)||!(strips instanceof THREE.Mesh))return;
  const {position,color}=body.geometry.attributes;
  if(!color?.normalized||color.itemSize!==4)return;
  // The plate rim in base-crown-rmuc2027.glb is linear RGBA8 (16,17,22,255).
  // Retain its actual sloped profile. A box around the whole carriage would
  // also cover the lamp bracket, side guards and rail.
  const rim:THREE.Vector3[]=[];
  for(let i=0;i<position.count;i++){
    const j=i*4,c=color.array;
    if(c[j]===16&&c[j+1]===17&&c[j+2]===22&&c[j+3]===255)
      rim.push(new THREE.Vector3().fromBufferAttribute(position,i));
  }
  const sides=[new THREE.Box3(),new THREE.Box3()];
  const vertices=strips.geometry.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const v=new THREE.Vector3().fromBufferAttribute(vertices,i);
    sides[v.z<0?0:1].expandByPoint(v);
  }
  if(!rim.length||sides.some(side=>side.isEmpty()))return;
  return {body,strips,rim,centres:sides.map(side=>side.getCenter(new THREE.Vector3()))};
}

// Several static court meshes span the entire field. Their bounding spheres
// intersect both sensor rays even when the whole surface lies behind the base.
// Cache local bounds for short runs of triangles, shared by both rays and shots.
const blockSize=48*3;
const blocks=new WeakMap<THREE.BufferGeometry,{
  position:THREE.BufferAttribute;index:THREE.BufferAttribute|null;
  vertices:number;indices?:number;boxes:THREE.Box3[];
}>();
const localRay=new THREE.Ray(),inverse=new THREE.Matrix4(),vertex=new THREE.Vector3();
const sphere=new THREE.Sphere(),segment=new THREE.Box3();
function checkCover(mesh:THREE.Mesh,sight:THREE.Raycaster,hits:THREE.Intersection[]){
  const g=mesh.geometry,{index,drawRange}=g,position=g.attributes.position;
  const count=index?.count??position?.count;
  if(mesh.raycast!==THREE.Mesh.prototype.raycast||mesh instanceof THREE.SkinnedMesh||
    !(position instanceof THREE.BufferAttribute)||count<blockSize*8||Array.isArray(mesh.material)||
    g.morphAttributes.position||drawRange.start!==0||drawRange.count<count){
    mesh.raycast(sight,hits);
    return;
  }
  if(!g.boundingSphere)g.computeBoundingSphere();
  sphere.copy(g.boundingSphere!).applyMatrix4(mesh.matrixWorld);
  if(!sight.ray.intersectsSphere(sphere))return;
  inverse.copy(mesh.matrixWorld).invert();
  localRay.copy(sight.ray).applyMatrix4(inverse);
  sight.ray.at(sight.far,vertex).applyMatrix4(inverse);
  segment.makeEmpty().expandByPoint(localRay.origin).expandByPoint(vertex).expandByScalar(1e-6);
  if(g.boundingBox&&!segment.intersectsBox(g.boundingBox))return;
  let cache=blocks.get(g);
  if(!cache||cache.position!==position||cache.index!==index||cache.vertices!==position.version||cache.indices!==index?.version){
    const boxes:THREE.Box3[]=[];
    for(let i=0;i<count;i+=blockSize){
      const box=new THREE.Box3(),end=Math.min(count,i+blockSize);
      for(let j=i;j<end;j++)box.expandByPoint(vertex.fromBufferAttribute(position,index?index.getX(j):j));
      boxes.push(box.expandByScalar(1e-6));
    }
    blocks.set(g,cache={position,index,vertices:position.version,indices:index?.version,boxes});
  }
  // Keep Three's exact triangle, material side and near/far tests. Restore
  // the shared draw range before the next sensor or any render pass.
  const original=drawRange.count;
  try{
    for(let i=0;i<cache.boxes.length;i++){
      const box=cache.boxes[i];
      if(!segment.intersectsBox(box)||!localRay.intersectsBox(box))continue;
      g.setDrawRange(i*blockSize,blockSize);
      mesh.raycast(sight,hits);
      if(hits.length)break;
    }
  }finally{
    g.setDrawRange(0,original);
  }
}

// One small lens per in-flight dart. Reuse the court's WebGL context and depth
// buffer. The HUD copies each exposure before the main station view is drawn.
export class DartCamera {
  private screens=new Map<number,Screen>();
  private look=new THREE.Vector3();
  private face?:ReturnType<typeof detectorFace>;
  private projection=new THREE.Vector3();
  private world=new THREE.Vector3();
  private viewProjection=new THREE.Matrix4();
  private sight=new THREE.Raycaster();
  private hits:THREE.Intersection[]=[];
  private viewport=new THREE.Vector4();
  private scissor=new THREE.Vector4();
  constructor(readonly team:TeamId){}

  connect(fired:number,canvas:HTMLCanvasElement,filter:string,instruments?:InstrumentPanel){
    canvas.hidden=true;
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)return;
    // Apply the optics before the launch exposure, at sensor resolution.
    if('filter' in ctx)ctx.filter=filter||'none';
    else canvas.style.filter=filter||'none';
    const eye=new THREE.PerspectiveCamera(64,canvas.width/canvas.height,.01,80);
    this.screens.set(fired,{ctx,eye,guided:!!filter,nextFrame:0,ready:false,frozen:false,instruments,pitch:0,heading:0});
    return ()=>{
      canvas.hidden=true;
      this.screens.delete(fired);
      if(!this.screens.size)this.face=undefined;
    };
  }

  // The render loop may skip the impact tick. The HUD also supplies the
  // same decision from the match log. Render it once, in either order.
  finish(event:MatchEvent,body?:THREE.Object3D){
    if(event.team!==this.team||event.fired==null||(event.type!=='dart_hit'&&event.type!=='dart_miss'))return;
    const screen=this.screens.get(event.fired);
    if(!screen||screen.frozen||screen.contact&&!body)return;
    screen.contact={event,body};
  }

  // The mesh origin is the nose. Its interpolated world-space axis is
  // horizontal at the apex. A zero launch sample has no bearing yet.
  track(fired:number,tip:THREE.Vector3,axis:THREE.Vector3){
    const screen=this.screens.get(fired);
    if(!screen)return;
    screen.ready=axis.lengthSq()>0;
    screen.contact=undefined;
    screen.frozen=false;
    if(screen.ready)this.orient(screen,tip,axis);
  }

  private orient(screen:Screen,tip:THREE.Vector3,axis:THREE.Vector3){
    screen.eye.position.copy(tip);
    screen.eye.lookAt(this.look.addVectors(tip,axis));
    // World X/Z are field X/Y. Positive heading turns clockwise on the
    // tactical map and positive pitch points above the horizon.
    screen.pitch=THREE.MathUtils.radToDeg(Math.atan2(axis.y,Math.hypot(axis.x,axis.z)));
    screen.heading=THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(Math.atan2(axis.z,axis.x)),360);
  }

  private targetMark(scene:THREE.Scene,{eye}:Screen):TargetMark|null{
    if(!this.face){
      const base=scene.getObjectByName(this.team==='red'?'StepBase_blue':'StepBase_red');
      if(base)this.face=detectorFace(base);
    }
    if(!this.face)return null;
    const {body,strips,rim,centres}=this.face;
    if(!body.visible||!strips.visible)return null;
    for(let node:THREE.Object3D|null=strips;node!==scene;node=node.parent){
      if(!node?.visible)return null;
    }
    // The 520 nm view suppresses the team-coloured strips. Test their two
    // sight lines in the 3D scene independently of the filtered image.
    const p=this.projection,view=this.viewProjection.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
    const {sight,hits}=this;
    let left=1,right=-1,top=-1,bottom=1;
    for(const centre of centres){
      this.world.copy(centre).applyMatrix4(strips.matrixWorld);
      p.copy(this.world).applyMatrix4(view);
      if(Math.abs(p.x)>1||Math.abs(p.y)>1||Math.abs(p.z)>1)return null;
      left=Math.min(left,p.x);right=Math.max(right,p.x);
      sight.ray.origin.copy(eye.position);
      sight.ray.direction.subVectors(this.world,eye.position);
      sight.near=eye.near;sight.far=sight.ray.direction.length();
      sight.ray.direction.normalize();
      hits.length=0;
      scene.traverseVisible(node=>{
        if(hits.length||node===body||node.parent===body||node===strips||!(node instanceof THREE.Mesh)||!node.layers.test(eye.layers))return;
        const m=node.material;
        if(!Array.isArray(m)&&(!m.visible||!m.depthWrite||m.opacity===0))return;
        checkCover(node,sight,hits);
      });
      if(hits.length)return null;
    }
    view.multiply(body.matrixWorld);
    for(const v of rim){
      p.copy(v).applyMatrix4(view);
      if(Math.abs(p.z)>1)return null;
      left=Math.min(left,p.x);right=Math.max(right,p.x);
      bottom=Math.min(bottom,p.y);top=Math.max(top,p.y);
    }
    return {x:(left+right+2)/4,y:(2-top-bottom)/4,width:(right-left)/2,height:(top-bottom)/2};
  }

  draw(gl:THREE.WebGLRenderer,scene:THREE.Scene,frame:Frame,hangar:Robot,now:number,prepareScene?:()=>void){
    if(!this.screens.size)return;
    const darts=frame.darts?.[this.team];
    const blocked=hangar.team!==this.team||hangar.red_card||!darts||darts.phase==='disabled'||
      (hangar.fpv_blocked_until??0)>frame.time;
    for(const [fired,screen] of this.screens){
      const {ctx,eye}=screen,{canvas}=ctx;
      if(blocked||!screen.ready){
        if(!canvas.hidden)canvas.hidden=true;
        continue;
      }
      if(screen.frozen)continue;
      if(screen.contact){
        // The referee records a point inside the detector or airframe.
        // Stop up to 18 cm short along the last visible segment to keep
        // the impact in view, including after a dropped snapshot.
        const {x,y,z}=screen.contact.event;
        if(x==null||y==null||z==null){screen.frozen=true;continue;}
        const tip=this.world.set(x-frame.court.width/2,z,y-frame.court.height/2);
        const axis=this.projection.subVectors(tip,eye.position),distance=axis.length();
        if(distance>0)this.orient(screen,tip.addScaledVector(axis,-Math.min(.18,distance)/distance),axis);
      }else if(!darts.flights.some(f=>f.fired===fired)){
        canvas.hidden=true;
        continue;
      }else if(screen.guided){
        // Each feed starts immediately. Skip missed exposures without drifting
        // with the display refresh rate. The final contact still always wins.
        if(canvas.hidden)screen.nextFrame=now;
        if(now+.001<screen.nextFrame)continue;
        screen.nextFrame+=(1+Math.floor((now+.001-screen.nextFrame)/guidedPeriodMs))*guidedPeriodMs;
      }
      prepareScene?.();
      prepareScene=undefined;
      if(!this.capture(gl,scene,ctx,eye,screen.contact?.body))continue;
      const detect=screen.guided&&screen.pitch<=0;
      screen.instruments?.(screen.pitch,screen.heading,detect?this.targetMark(scene,screen):null);
      if(screen.contact)screen.frozen=true;
      if(canvas.hidden)canvas.hidden=false;
    }
  }

  private capture(gl:THREE.WebGLRenderer,scene:THREE.Scene,ctx:CanvasRenderingContext2D,eye:THREE.PerspectiveCamera,body?:THREE.Object3D){
    const source=gl.domElement,ratio=gl.getPixelRatio(),{canvas}=ctx;
    const scale=Math.min(1,source.width/canvas.width,source.height/canvas.height);
    const w=Math.round(canvas.width*scale),h=Math.round(canvas.height*scale);
    if(!w||!h)return false;
    gl.getViewport(this.viewport);
    gl.getScissor(this.scissor);
    const test=gl.getScissorTest();
    const visible=body?.visible;
    try{
      if(body)body.visible=false;
      gl.setScissorTest(true);
      gl.setViewport(0,0,w/ratio,h/ratio);
      gl.setScissor(0,0,w/ratio,h/ratio);
      gl.render(scene,eye);
      ctx.drawImage(source,0,source.height-h,w,h,0,0,canvas.width,canvas.height);
      return true;
    }finally{
      if(body)body.visible=visible!;
      gl.setScissorTest(test);
      gl.setViewport(this.viewport);
      gl.setScissor(this.scissor);
    }
  }
}
