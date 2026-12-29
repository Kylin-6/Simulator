import {gameUrl} from '../mobile/device';
import {tr} from './options';
import type {Character} from './crew';

export function characterName(id:Character){
  switch(id){
    case 'mecha':return tr('机娘','機娘','Mecha','機娘');
    case 'pilot':return tr('领航员','領航員','Pilot','パイロット');
    case 'engineer':return tr('机械师','機械師','Mechanic','メカニック');
    case 'console':return tr('调试员','調試員','Technician','技術員');
    case 'signal':return tr('引导员','引導員','Marshal','誘導員');
    case 'stand':return tr('应援员','應援員','Supporter','応援団員');
  }
}
export function CrewArt({character}:{character:Character}){
  return <img src={gameUrl(character==='mecha'?'/assets/crew/mecha.png':'/assets/crew/'+character+'.webp')} alt={characterName(character)} draggable={false}/>;
}
