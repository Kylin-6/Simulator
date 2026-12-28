import type {TeamId} from '../types';
import atlas from './lineupArt.json';
import sheet from './lineupArt.webp';

// The atlas includes team colours and the actual armour number for each seat.
export function lineupPortrait(team:TeamId,slot:number,asset:string){
  const {columns,rows,keys}=atlas,index=keys.indexOf([team,slot,asset].join('|'));
  if(index<0)return;
  return {
    backgroundImage:'url('+sheet+')',backgroundSize:columns*100+'% '+rows*100+'%',
    backgroundPosition:(index%columns)*100/(columns-1)+'% '+Math.floor(index/columns)*100/(rows-1)+'%',
  };
}
