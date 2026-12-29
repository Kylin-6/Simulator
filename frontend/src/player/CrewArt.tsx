import {gameUrl} from '../mobile/device';
import {characterNames,type Character} from './crew';

export type AwardCharacter=Character|'anonymous';
export function characterName(id:AwardCharacter){return id==='anonymous'?'AI':characterNames[id];}
export function CrewArt({character}:{character:AwardCharacter}){
  return <img src={gameUrl(character==='anonymous'?'/assets/crew/anonymous.png':character==='mecha'?'/assets/crew/mecha.png':'/assets/crew/'+character+'.webp')} alt={characterName(character)} draggable={false}/>;
}
