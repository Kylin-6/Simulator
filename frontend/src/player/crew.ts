import type {Metadata,Robot} from '../types';

export const characters=['mecha','pilot','engineer','console','signal','stand'] as const;
export type Character=typeof characters[number];
export type Crew={style:'portrait';operator:Character;developer?:Character};
export const defaultCrew:Crew={style:'portrait',operator:'mecha',developer:'engineer'};
const storageKey='soul.player.crew.v1';
const isCharacter=(value:unknown):value is Character=>characters.some(id=>id===value);

// Only preset IDs cross the network. Old records have no crew.
export function readCrew(value:unknown):Crew|undefined{
  if(!value||typeof value!=='object'||!('style' in value)||!('operator' in value))return;
  const {style,operator}=value;
  if(style!=='portrait'||!isCharacter(operator))return;
  return 'developer' in value&&isCharacter(value.developer)?{style,operator,developer:value.developer}:{style,operator};
}
export function savedCrew():Crew{
  try{return readCrew(JSON.parse(localStorage.getItem(storageKey)??'null'))??defaultCrew;}
  catch{return defaultCrew;}
}
export function saveCrew(crew:Crew){
  try{localStorage.setItem(storageKey,JSON.stringify(crew));}catch{/* Keep the session selection. */}
}

// The immutable starting roster, never the viewing client or the current lobby.
export function awardCrew(metadata:Metadata|null,robot:Pick<Robot,'team'|'slot'>){
  const players=metadata?.driver?.players;
  if(!Array.isArray(players))return;
  const seats=players.filter(p=>p?.team===robot.team&&p.slot===robot.slot);
  if(seats.length!==1)return;
  const {name,crew}=seats[0],selection=readCrew(crew);
  if(selection)return {name:typeof name==='string'?name:'',...selection};
}
