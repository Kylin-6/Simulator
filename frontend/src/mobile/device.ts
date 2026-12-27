// Only the APK's local document carries this tag. Room pages use the normal LAN transport.
export const offline=typeof document!=='undefined'&&!!document.querySelector('meta[name="soul-training"]');
export const touch=offline||(typeof window!=='undefined'&&window.matchMedia?.('(pointer: coarse)').matches===true);
if(touch&&typeof document!=='undefined')document.documentElement.classList.add('handset');

export function playerWindow(){
  return window.frameElement?.id==='soul-landscape'?window.parent:window;
}
