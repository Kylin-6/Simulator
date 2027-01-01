export const languages={'zh-CN':'简体中文','zh-TW':'繁體中文',en:'English',ja:'日本語'};
export type Language=keyof typeof languages;
export const graphics=['performance','balanced','high'] as const;
export type Quality=typeof graphics[number];
export const robotDetails=['low','high'] as const;
export const effectLevels=['low','medium','high'] as const;
export const motionLevels=['off','light','standard'] as const;
export const actions=['KeyW','KeyS','KeyA','KeyD','ShiftLeft','KeyC','KeyX','Space','KeyZ','KeyF','KeyQ','KeyE','KeyU','KeyO','KeyH',
  'KeyI','KeyJ','KeyR','KeyY','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'] as const;
export type Action=typeof actions[number];
export type Keys=Record<Action,string>;
export const choices:readonly string[]=[...actions,'KeyB','KeyG','KeyK','KeyL','KeyM','KeyN','KeyT','KeyV'];
export const defaults=Object.fromEntries(actions.map(code=>[code,code])) as Keys;
type Options={language:Language;quality:Quality;robotDetail:typeof robotDetails[number];effects:typeof effectLevels[number];motionBlur:typeof motionLevels[number];keys:Keys;detailedMechanisms:boolean};
const storage='soul.player.options.v1';
export function decodeOptions(value:Partial<Options>|null):Options{
  const language=value?.language,quality=value?.quality;
  // Fill new actions without discarding layouts saved by earlier versions.
  const keys={...defaults,...value?.keys};
  const robotDetail=value?.robotDetail,effects=value?.effects,motionBlur=value?.motionBlur;
  return {
    detailedMechanisms:value?.detailedMechanisms===true,
    language:typeof language==='string'&&Object.hasOwn(languages,language)?language:'zh-CN',
    quality:quality&&graphics.includes(quality)?quality:'balanced',
    robotDetail:robotDetail&&robotDetails.includes(robotDetail)?robotDetail:'high',
    effects:effects&&effectLevels.includes(effects)?effects:'high',
    motionBlur:motionBlur&&motionLevels.includes(motionBlur)?motionBlur:'standard',
    keys:actions.every(a=>choices.includes(keys[a]))&&new Set(actions.map(a=>keys[a])).size===actions.length?keys:defaults
  };
}
function read(){
  try{return decodeOptions(JSON.parse(localStorage.getItem(storage)??'null'));}
  catch{return decodeOptions(null);}
}
export let options=read();
export function saveOptions(next:Options){
  options=next;
  try{localStorage.setItem(storage,JSON.stringify(next));return true;}catch{return false;}
}
export function assign(keys:Keys,action:Action,code:string){
  if(!choices.includes(code))return keys;
  const other=actions.find(a=>keys[a]===code);
  return {...keys,...(other?{[other]:keys[action]}:{}),[action]:code};
}
// Touch controls already emit logical commands. Only physical keys use the layout.
export function driveCode(event:Pick<KeyboardEvent,'isTrusted'|'code'>){
  if(!event.isTrusted)return event.code;
  const code=event.code==='ShiftRight'?'ShiftLeft':event.code;
  if(!choices.includes(code))return code;
  return actions.find(a=>options.keys[a]===code)??'';
}
const symbols:Record<string,string>={ShiftLeft:'Shift',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→'};
export function codeLabel(code:string){
  return code==='Space'?tr('空格','空白鍵','Space','スペース'):symbols[code]??code.slice(3);
}
export function keyLabel(action:Action){
  return codeLabel(options.keys[action]);
}
export function aimKeys(){
  return (['ArrowUp','ArrowLeft','ArrowDown','ArrowRight'] as const).map(keyLabel).join(' ');
}
export function movement(){
  return (['KeyW','KeyA','KeyS','KeyD'] as const).map(keyLabel).join(' ');
}
export function tr(cn:string,tw:string,en:string,ja:string){
  switch(options.language){
    case 'zh-TW':return tw;
    case 'en':return en;
    case 'ja':return ja;
    default:return cn;
  }
}
export function readMusic(){
  try{
    const volume=Number(localStorage.getItem('rmuc-bgm-volume-v1')??'0.6');
    return Number.isFinite(volume)?Math.max(0,Math.min(1,volume)):.6;
  }catch{return .6;}
}
