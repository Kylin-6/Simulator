/** From the repository root: bun scripts/arm_show/build.mjs */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Play,Pause,Maximize,Minimize,RotateCcw,Box,Scan,Move3d,Repeat,Pointer} from 'lucide-react';
import {Mark,Signature} from '../../frontend/src/player/Identity';
import {HEAVY_CONCEPT} from '../../frontend/src/heavyConcept';

const result=await Bun.build({entrypoints:['scripts/arm_show/show.mjs'],target:'browser',format:'esm',minify:true});
if(!result.success)throw new AggregateError(result.logs);
const js=await result.outputs[0].text();
const model=gzipSync(readFileSync('frontend/public'+HEAVY_CONCEPT),{level:9}).toString('base64');
const icons={Mark,Signature,Play,Pause,Maximize,Minimize,RotateCcw,Box,Scan,Move3d,Repeat,Pointer};
const html=readFileSync('scripts/arm_show/index.html','utf8')
  .replace(/@icon\((\w+)\)/g,(_,key)=>renderToStaticMarkup(createElement(icons[key])))
  .replace('@model',()=>model)
  .replace('@bundle',()=>js.replaceAll('</script','<\\/script'));
const licenses=['three','fflate','lucide-react'].map(pkg=>readFileSync('node_modules/'+pkg+'/LICENSE','utf8'));
mkdirSync('build',{recursive:true});
const out='build/ARTINX-2711.html';
writeFileSync(out,html+'\n<!-- '+licenses.join('\n')+' -->\n');
console.log(out, (Buffer.byteLength(html)/1048576).toFixed(2),'MiB');
