import {useThree} from '@react-three/fiber';
import {useRef} from 'react';
import * as THREE from 'three';
import {lobScope} from './scope';
import {sightSlope} from './lobSight';

// Advance once before posing the selected robot. Hold the glass on axis
// until the zoom has run down, including when R is tapped twice.
export function advanceSight(dt:number){
  const extend=lobScope.active||lobScope.optic>.03;
  lobScope.sight=THREE.MathUtils.clamp(lobScope.sight+(extend?dt/.26:-dt/.1),0,1);
}

function apertureRadius(fovDeg:number){
  return .5*sightSlope/Math.tan(fovDeg*Math.PI/360);
}
const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// One pass over the rendered frame: inside the aperture the frame is resampled `uZoom` times larger,
// outside it passes straight through. The edge is a percent and a half wide and the whole effect fades
// with `uMix` after the glass reaches its seat.
const FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uAspect;
  uniform float uRadius;
  uniform float uZoom;
  uniform float uMix;
  varying vec2 vUv;

  void main(){
    vec3 plain = texture2D(tDiffuse, vUv).rgb;
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
    float r = length(p);
    float mask = 1.0 - smoothstep(uRadius * 0.985, uRadius, r);
    vec3 lens = texture2D(tDiffuse, 0.5 + (p / uZoom) / vec2(uAspect, 1.0)).rgb;
    gl_FragColor = vec4(mix(plain, lens, mask * uMix), 1.0);
    #include <colorspace_fragment>
  }
`;

type Pass = {target: THREE.WebGLRenderTarget; quad: THREE.Mesh; scene: THREE.Scene; camera: THREE.OrthographicCamera; size: [number, number]};

/**
 * Draws one frame. With the sight on the eye the scene goes into a render target and the lens pass
 * composites the magnified disc over the plain view; otherwise it is a normal render. No extra scene
 * pass and no reticle texture — the crosshair is DOM above the canvas.
 */
export function useSightRenderer() {
  const gl = useThree(s => s.gl);
  const pass = useRef<Pass | null>(null);
  const optics = useRef({mix: 0, at: 0});
  const build = () => {
    const target = new THREE.WebGLRenderTarget(1, 1, {depthBuffer: true, stencilBuffer: false});
    target.texture.minFilter = THREE.LinearFilter;
    target.texture.magFilter = THREE.LinearFilter;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: {value: target.texture},
        uAspect: {value: 1},
        uRadius: {value: 0.29},
        uZoom: {value: lobScope.zoom},
        uMix: {value: 0},
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    pass.current = {target, quad, scene, camera, size: [0, 0]};
    return pass.current;
  };
  return (scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number, fov: number, enabled: boolean) => {
    // The glass has to be square on the eye before the glass can magnify, so the optics run their own
    // 0.18 s ramp once the flip has landed, and fold out before the carrier leaves.
    const o = optics.current;
    const now = performance.now();
    const dt = Math.min(0.1, (now - (o.at || now)) / 1000);
    o.at = now;
    const want = enabled && lobScope.active && lobScope.sight === 1 ? 1 : 0;
    o.mix = Math.max(0, Math.min(1, o.mix + Math.sign(want - o.mix) * Math.min(dt / 0.18, Math.abs(want - o.mix))));
    lobScope.optic = o.mix;
    const mix = o.mix * o.mix * (3 - 2 * o.mix);
    if (mix <= 0.002) {
      gl.setRenderTarget(null);
      gl.render(scene, camera);
      return;
    }
    const p = pass.current ?? build();
    const pixelRatio = gl.getPixelRatio();
    const w = Math.max(2, Math.round(width * pixelRatio));
    const h = Math.max(2, Math.round(height * pixelRatio));
    if (p.size[0] !== w || p.size[1] !== h) {
      p.target.setSize(w, h);
      p.size = [w, h];
    }
    gl.setRenderTarget(p.target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    const material = p.quad.material as THREE.ShaderMaterial;
    material.uniforms.uAspect.value = width / Math.max(1, height);
    material.uniforms.uRadius.value = apertureRadius(fov);
    material.uniforms.uZoom.value = 1 + (lobScope.zoom - 1) * mix;
    material.uniforms.uMix.value = mix;
    gl.render(p.scene, p.camera);
  };
}
