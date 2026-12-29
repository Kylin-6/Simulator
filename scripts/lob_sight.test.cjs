const test=require('node:test'),assert=require('node:assert/strict');
const {createLensPass}=require('../frontend/src/sight.tsx');

test('lob scope reuses the centered canvas crop without rendering the arena offscreen',async()=>{
  const lens=createLensPass();
  let w=1921,h=1081,texture,compiled,disposed=0;
  const gl={
    autoClear:true,
    compileAsync(scene){compiled=scene;},
    getDrawingBufferSize(out){return out.set(w,h);},
    copyFramebufferToTexture(image,origin){
      assert.ok(image.isFramebufferTexture);
      assert.equal(origin.x*2+image.image.width,w);
      assert.equal(origin.y*2+image.image.height,h);
      assert.ok(image.image.width*image.image.height<w*h/4);
      if(image!==texture)image.addEventListener('dispose',()=>disposed++);
      texture=image;
    },
    render(scene){
      assert.equal(scene,compiled);
      assert.equal(this.autoClear,false);
      const uniforms=scene.children[0].material.uniforms;
      assert.equal(uniforms.tDiffuse.value,texture);
      assert.equal(uniforms.uZoom.value,3);
    }
  };
  await lens.warm(gl);
  lens.draw(gl,64,1);
  const first=texture;
  lens.draw(gl,64,1);
  assert.equal(texture,first);
  assert.equal(gl.autoClear,true);
  w=844;h=390;
  lens.draw(gl,64,1);
  assert.equal(disposed,1);
  gl.autoClear=false;
  gl.render=()=>{throw Error('interrupted frame')};
  assert.throws(()=>lens.draw(gl,64,1),/interrupted frame/);
  assert.equal(gl.autoClear,false);
  lens.dispose();
  assert.equal(disposed,2);
});
