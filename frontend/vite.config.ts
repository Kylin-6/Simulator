import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig(({mode})=>({root:path.resolve('frontend'),plugins:[react()],base:mode==='phone'?'/phone/':'/',publicDir:mode==='phone'?false:'public',build:{
  outDir:mode==='phone'?'phone':'dist',emptyOutDir:true,
  rollupOptions:{input:{index:path.resolve('frontend/index.html'),
    ...(mode==='player'?{}:{host:path.resolve('frontend/host.html'),client:path.resolve('frontend/client.html'),
      referee:path.resolve('frontend/assets/referee.html')})}},
},server:{host:'127.0.0.1',port:5173,proxy:{'/api':{target:'http://127.0.0.1:8765',ws:true}}}}));
