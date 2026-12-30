// Run from the repository root with bun scripts/build_as4_detail.mjs
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
for(const variant of ['detail','flight']){
const result=await Bun.build({entrypoints:[`scripts/as4_${variant}.mjs`],target:'browser',format:'esm',minify:true})
if(!result.success)throw new AggregateError(result.logs)
const code=await result.outputs[0].text()
const html=readFileSync(`docs/AS4-2764-${variant}.template.html`,'utf8')
const drone=readFileSync('frontend/public/assets/drone-2764-spec2027.glb').toString('base64')
const license=readFileSync('node_modules/three/LICENSE','utf8')
mkdirSync('build',{recursive:true})
writeFileSync(`build/AS4-2764-${variant}.html`,html.replace('__GLB__',()=>drone).replace('__JS__',()=>code.replaceAll('</script','<\\/script'))+'\n<!-- '+license+' -->\n')
}
