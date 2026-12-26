// Build the separate two-infantry driving course, using the reviewed source frames.
// The full demo and game keep their own output directories.
import {build} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const out=new URL('../../build/infantry-trial/',import.meta.url)
const source=new URL('../../build/tunnel-trio/',import.meta.url)
const read=url=>readFileSync(url,'utf8')
const {njust,ecust}=JSON.parse(read(new URL('frames.json',source)))
const poses=JSON.parse(read(new URL('matched.json',source)))
const app=await build({entryPoints:[fileURLToPath(new URL('./app.mjs',import.meta.url))],
 define:{TWO_INFANTRY:'true'},write:false,bundle:true,minify:true,format:'iife',target:'es2022',charset:'utf8'})
const script='const FRAMES='+JSON.stringify({njust,ecust})+',MATCHES='+JSON.stringify([poses[0],[],poses[2]])+';'+app.outputFiles[0].text
const html=read(new URL('./index.html',import.meta.url))
 .replace('ARTINX · 越隧试车场','ARTINX · 双步兵越隧试车场')
 .replace('/*BUNDLE*/',()=>script.replaceAll('</script','<\\/script'))
mkdirSync(out,{recursive:true})
writeFileSync(new URL('index.html',out),html)
console.log('Two infantry',html.length,'bytes',njust.length,ecust.length,'frames')
