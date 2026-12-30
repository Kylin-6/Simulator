import type {Camera,Group} from 'three';
export function gameDeck(team:string,multiDraw?:boolean):{
 root:Group;
 selectDetail:(camera:Camera,height:number,driverFar?:boolean)=>void;
 pads:{platform:Group}[];
 pose:(t:number,states:number[][],pan?:number,pitch?:number)=>void;
 dispose:()=>void;
};
export function assistHeight(t:number):number;
