// Run after node scripts/test_private_rig.cjs --2774 --tunnel.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectArmor} from '../frontend/src/player/privateArmor';
import {validate,type Rig} from '../frontend/src/player/privateRig';
import {tdtAxes,tdtEye} from '../frontend/src/tdt';

const r:Rig=validate(JSON.parse(readFileSync('build/private-2774/ARTINX-2774-V.soulrig','utf8')));
function joint(name:string){
  const link=r.links.find(l=>l.joint.name===name);
  assert(link,name);
  return link.joint;
}
const sight=joint('TdtSightYaw'),deck=joint('Chassis'),yaw=joint('Turret');
for(const i of [0,1,2])assert(Math.abs(sight.xyz[i]+yaw.xyz[i]+deck.xyz[i]-tdtEye.toArray()[i])<1e-9);
const expected=inspectArmor(r);
for(const i of [1,3])assert(Math.abs(expected[i][2]-.108-.009*Math.sin(Math.PI/12))<1e-9);
function inspect(angle:number,stroke:number){
  const {major,roll,trim,pitch}=tdtAxes(angle,0,stroke);
  yaw.rpy[1]=major;
  joint('Roll').rpy[0]=roll;
  joint('TrimYaw').rpy[1]=trim;
  joint('TdtRollInput').rpy[0]=2*roll;
  for(const name of ['GunPitch','TdtPitchDrive','TdtPitchOutput'])joint(name).rpy[2]=pitch;
  joint('TdtPitchLink').rpy[2]=-pitch;
  assert.deepEqual(inspectArmor(r),expected);
}
for(let i=0;i<24;i++)inspect(i*Math.PI/12,0);
for(let i=0;i<=12;i++)inspect(0,i/12);
// A solid cover spanning the entire detector must block the cone even
// when all its vertices lie outside that cone.
r.links[0].visuals.push({kind:'box',color:[0,0,0],size:[.01,.6,.4],xyz:[.32,0,.18],rpy:[0,0,0]});
assert.throws(()=>inspectArmor(r),/S133/);
console.log('TDT: 24 yaw poses, 13 folding poses, four stationary detectors and S133 rejection passed.');
