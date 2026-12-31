import {useEffect,useState} from 'react';
import {activeRigs,roomRigs,seatKey,validate,type Rig} from './privateRig';
import {formation,newPlan,sides,type Catalog,type Rules} from './formation';
import type {TeamId} from '../types';

async function library(save?:Rig,remove?:string):Promise<Rig[]>{
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('artinx.private.1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('rigs',{keyPath:'name'});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('rigs','readwrite'),store=tx.objectStore('rigs');
      if(save)store.put(save);
      if(remove)store.delete(remove);
      const all=store.getAll();
      tx.oncomplete=()=>{db.close();resolve(all.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}

export function exportRig(rig:Rig){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(validate(rig))],{type:'application/octet-stream'}));
  a.download=rig.name+'.soulrig';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

export type StoredRig=Rig & {baseModel:number};
const ready=(r:Rig):r is StoredRig=>r.baseModel!==undefined;
let snapshot:Rig[]=[];
const listeners=new Set<(items:Rig[])=>void>();
export async function refreshGarage(save?:Rig,remove?:string){
  snapshot=await library(save,remove);
  for(const [key,r] of activeRigs){
    const next=snapshot.find(item=>item.name===r.name);
    if(next&&next.baseModel===r.baseModel)activeRigs.set(key,next);
    else activeRigs.delete(key);
  }
  listeners.forEach(fn=>fn(snapshot));
}
export function useGarage(){
  const [items,setItems]=useState(snapshot);
  useEffect(()=>{
    listeners.add(setItems);
    const reload=()=>void refreshGarage().catch(()=>{ /* The import dialog reports storage errors. */ });
    reload();window.addEventListener('focus',reload);
    return()=>{listeners.delete(setItems);window.removeEventListener('focus',reload);};
  },[]);
  return {items,stored:items.filter(ready)};
}
function id(rules:Rules,team:TeamId,slot:number,model:number){
  return [rules.map??'rmuc2027',team,slot,model].join('/');
}
export function equipped(rules:Rules,team:TeamId,slot:number,model:number){
  return activeRigs.get(id(rules,team,slot,model));
}
export function equip(rules:Rules,team:TeamId,slot:number,rig?:Rig){
  for(const model of rules.legal_models)activeRigs.delete(id(rules,team,slot,model));
  if(rig?.baseModel!==undefined)activeRigs.set(id(rules,team,slot,rig.baseModel),rig);
}

export function testDrive(catalog:Catalog,rig:StoredRig){
  const plan=newPlan(catalog),rules=catalog.seasons[plan.season],teams=plan.squads[plan.season];
  const slot=rules.slots.find(n=>rules.roles[n]===catalog.models[rig.baseModel].role)!;
  const pilot=teams[plan.team];
  pilot.seat=slot;pilot.lineup[slot]=rig.baseModel;
  for(const team of sides)for(const n of rules.slots)teams[team].modes[n]=n===slot?'idle':'off';
  const config={...formation(plan,catalog),test_drive:true};
  roomRigs.set(config,new Map([[seatKey(plan.team,slot),rig]]));
  return config;
}
