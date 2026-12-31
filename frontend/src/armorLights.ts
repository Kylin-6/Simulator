import * as THREE from 'three';

const blackoutSeconds=.1;
// The simulator rounds substep times to nanoseconds.
const epsilon=1e-9;

// The newest snapshot may already include the next round. Until its contact
// time, keep displaying the previous hit on that face, including in replays.
export function armorBlackout(time:number,hits?:number[],previous?:number[]){
  let mask=0;
  if(!hits)return mask;
  for(let face=0;face<hits.length;face++){
    const hit=hits[face]<=time+epsilon?hits[face]:previous?.[face];
    if(hit!==undefined&&hit<=time+epsilon&&time-hit<blackoutSeconds-epsilon)mask|=1<<face;
  }
  return mask;
}

// physics::armor_axes maps +X, +Y, -X, -Y to Three +X, +Z, -X, -Z.
export const armorFace=(x:number,z:number)=>Math.abs(x)>Math.abs(z)?x>0?0:2:z>0?1:3;

// Keep the opaque lens in the depth buffer. A shared GLB material may also
// illuminate a gun, an arm or the dart receiver, so isolate only the lenses.
export function armorLights(root:THREE.Object3D){
  const mask={value:0};
  const materials=new Map<THREE.Material,THREE.MeshStandardMaterial>();
  function bind(mesh:THREE.Mesh,layout:'mount'|'chassis'|'structure'|'crown',rigFace?:number){
    const source=mesh.material;
    if(!(source instanceof THREE.MeshStandardMaterial))return;
    let material=materials.get(source);
    if(!material){
      material=source.clone();
      materials.set(source,material);
      material.customProgramCacheKey=()=>'armor-light-'+layout+(rigFace??'');
      material.onBeforeCompile=shader=>{
        shader.uniforms.uArmorMask=mask;
        shader.uniforms.uArmorRoot={value:root.matrixWorld};
        const point=layout==='mount'?`
          #ifdef USE_INSTANCING
            vec2 plate=instanceMatrix[3].xz;
          #else
            vec2 plate=((modelMatrix[3].xyz-uArmorRoot[3].xyz)*mat3(uArmorRoot)).xz;
          #endif`:'vec2 plate=position.xz;';
        const face=layout==='structure'||layout==='crown'
          ?'plate.x*1.73205081>abs(plate.y)?0:(plate.y>0.?1:2)'
          :'abs(plate.x)>abs(plate.y)?(plate.x>0.?0:2):(plate.y>0.?1:3)';
        const varying='varying float vArmorOff;\n';
        shader.vertexShader=varying+'uniform int uArmorMask; uniform mat4 uArmorRoot;\n'+
          shader.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            ${point}
            int face=(${rigFace??face})+${layout==='crown'?3:0};
            vArmorOff=float((uArmorMask >> face) & 1);`);
        shader.fragmentShader=varying+shader.fragmentShader.replace('#include <opaque_fragment>',`
          if(vArmorOff>.5)outgoingLight=vec3(0.);
          #include <opaque_fragment>`);
      };
    }
    mesh.material=material;
  }
  root.addEventListener('removed',()=>materials.forEach(m=>m.dispose()));
  return {mask,bind};
}

// The three lower base faces and the rotating outpost are numbered 0..2
// in their own frames. The fixed upper base faces are 3..5.
export function structureArmorLights(root:THREE.Object3D){
  const lights=armorLights(root);
  const crown=root.getObjectByName('UpperPlateLights');
  const rotor=root.getObjectByName('ArmorRotor')?.getObjectByName('ArmorLights');
  if(crown instanceof THREE.Mesh)lights.bind(crown,'crown');
  if(rotor instanceof THREE.Mesh)lights.bind(rotor,'structure');
  root.getObjectByName('StepLowerArmour')?.traverse(o=>{
    if(o instanceof THREE.Mesh&&o.material.name==='TeamGlow')lights.bind(o,'structure');
  });
  return lights.mask;
}
