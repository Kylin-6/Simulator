// The static site and the APK share local simulation. Only the APK forces touch input.
declare const __SOUL_WEB__:boolean;
export const webBuild=typeof __SOUL_WEB__!=='undefined'&&__SOUL_WEB__;
const apk=typeof document!=='undefined'&&!!document.querySelector('meta[name="soul-training"]');
export const nativeHandset=typeof document!=='undefined'&&!!document.querySelector('meta[name="soul-handset"]');
export const offline=webBuild||apk;
export const touch=apk||nativeHandset||(typeof window!=='undefined'&&window.matchMedia?.('(pointer: coarse)').matches===true);
if(touch&&typeof document!=='undefined')document.documentElement.classList.add('handset');

// Asset paths are also simulation identifiers. Resolve them only when requesting a file.
export function gameUrl(path:string){
  return webBuild&&path.startsWith('/')&&!path.startsWith('//')?'.'+path:path;
}

export function playerWindow(){
  return window.frameElement?.id==='soul-landscape'?window.parent:window;
}
