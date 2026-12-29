import {gameUrl} from '../mobile/device';
import {characterNames,type Character} from './crew';

export function characterName(id:Character){return characterNames[id];}
export function CrewArt({character}:{character:Character}){
  return <img src={gameUrl(character==='mecha'?'/assets/crew/mecha.png':'/assets/crew/'+character+'.webp')} alt={characterName(character)} draggable={false}/>;
}
