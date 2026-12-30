import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {assemble} from '../frontend/src/as4Rig.mjs'
export * from '../frontend/src/as4Rig.mjs'
const source=await new GLTFLoader().parseAsync(Uint8Array.from(atob(window.aircraft),x=>x.charCodeAt(0)).buffer,'')
export function createBay(sc){return assemble(sc,source)}
