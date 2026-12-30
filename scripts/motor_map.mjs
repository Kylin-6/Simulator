// Run from the project root with bun scripts/motor_map.mjs.
// Read the same built-in skins, split roller solids and motion nodes as the player.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Vector3} from 'three';
import {prepareRobotScene} from '../frontend/src/customModels.ts';
import {wheelChannels} from '../frontend/src/robotRig.ts';
import {playerHardware,gimbals} from '../frontend/src/player/formation.ts';
const load=p=>JSON.parse(readFileSync(p,'utf8'));
const player=playerHardware(load('player/catalog.json')['drive/models']).models;
const {robot_designs:designs,rulebook_2027}=load('config/rules.json');
// Use the match initializer's reference for both serial-leg designs.
const physics=readFileSync('simulation/src/physics.rs','utf8');
const balanceSpeed=Number(physics.split('pub(super) const BALANCE_SPEED: f64 = ')[1].split(';')[0]);
assert.ok(balanceSpeed>0);
assert.ok(physics.includes('season == 2027 && matches!(model, 305 | 2735)'));
const names=load('config/player_models_2027.json');
assert.deepEqual(Object.keys(player),Object.keys(names));
assert.deepEqual(Object.keys(designs),Object.keys(names));
const pages=[];
// Locate the 19T drive on its input plane, not at the moving knee.
// Compare with balance_chassis.mjs, balance_drive.mjs and balance_drive.test.cjs.
function hipDrivePoint(scene,id,side,dir){
  const origin=id===2735;
  const group=scene.getObjectByName(origin?(side>0?'RightHipDrive':'LeftHipDrive'):'Chassis_CAD');
  const scale=origin?60000/53:1000;
  const x=dir*(origin?94.74:94.74175426),y=origin?-35:265;
  const z=side*(origin?181.3-(dir>0?16.5:6):dir>0?166.5:159.5);
  const tips=new Set();
  let center;
  group.traverse(o=>{
    if(!o.isMesh)return;
    const p=o.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      if(Math.abs(p.getZ(i)*scale-z)>(origin?3:1.01))continue;
      const dx=p.getX(i)*scale-x,dy=p.getY(i)*scale-y;
      if(Math.abs(Math.hypot(dx,dy)-41.58)>=(origin?.002:.008))continue;
      tips.add(Math.round(Math.atan2(dy,dx)*1000));
      center=o.localToWorld(new Vector3(x,y,z).divideScalar(scale));
    }
  });
  assert.equal(tips.size,38);
  return center.toArray().map(n=>Math.round(n*10000)/10);
}
for(const id of Object.keys(player).map(Number)){
  const d=designs[id],air=d.drone,heavy=d.role==='heavy';
  assert.equal(d.friction_wheels,player[id].friction_wheels);
  for(const alternative of (id===2736||gimbals[id])?[false,true]:[false]){
    const national=id===2736&&alternative;
    const url=air?d.asset.replace('/robot-','/drone-'):national?'/assets/rm27/Taurus3National.glb':alternative?gimbals[id].alternate:player[id].asset;
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('frontend/public'+url)).buffer,'');
    const balance=id===305||id===2735;
    const hips=balance?[-1,1].map(side=>[1,-1].map(dir=>hipDrivePoint(scene,id,side,dir))):[];
    const rig=prepareRobotScene(scene,url,false);
    rig.updateMatrixWorld(true);
    function get(node){
      const o=rig.getObjectByName(node);
      assert.ok(o,id+' '+url+' '+node);
      return o;
    }
    const at=node=>get(node).getWorldPosition(new Vector3()).multiplyScalar(1000).toArray().map(n=>Math.round(n*10)/10);
    const rollers=alternative&&!national?3:d.friction_wheels;
    const label=id+' '+names[id].name+(id===2736?(national?' · 国赛':' · 分区赛'):gimbals[id]?(alternative?' · 三摩擦':' · 双摩擦'):'');
    const rows=[];
    // The position is a render joint datum, never an inferred motor centre.
    function add(group,site,model,axis,effect,ref,source,point){
      const nodes=ref?ref.split(' / '):[];
      for(const node of nodes)get(node);
      rows.push({group,site,model,axis,effect,ref,source,point:point??(ref?at(nodes[0]):null)});
    }
    const motion=(...r)=>add('机构',...r),aim=(...r)=>add('云台',...r);
    const arm=(...r)=>add('机械臂',...r);
    if(air){
      const n=d.drone_count;
      for(let i=0;i<n;i++){
        const x=i%2?75:-75,z=i<2?-75:75;
        add('机库','机位 '+(i+1)+' 底座','M2006','丝杆 → Y','双级套筒同步顶升 108 mm，决定出舱与回收高度','',
          '机库设计 · LiftDrive_'+i+' → DroneBay_'+i,[x+38,35,z]);
        for(let j=0;j<4;j++){
          const rotor='Rotor_'+j,[a,,b]=at(rotor);
          assert.equal(Math.sign(a*b),j%2?1:-1);
          add('飞行','第 '+(i+1)+' 架 · '+(a<0?'后':'前')+(b>0?'右':'左'),'致盈动力 1304',j%2?'绕 +Y':'绕 −Y',
            '总推力升降，前后差俯仰，左右差滚转，对角差偏航。当前求合推力和姿态力矩',rotor,'GitLab 飞机总装 · 旋向按渲染');
        }
      }
      for(let j=0;j<3;j++){
        const location=['进攻侧','外场侧','防守侧'][j],centre=[[129,44,0],[0,44,129],[-129,44,0]][j];
        for(const [name,axis] of [['偏航','局部 Y'],['俯仰','局部 X']])
          add('机库',location+'相机 · '+name,'TowerPro SG90 Digital',axis,'只调本路视线，指挥手切换视角时保留角度','',
            '仿真选型 · 4.8 V，60° / 0.1 s',centre);
      }
    }else{
      const corners=[];
      const wheels=Array.from({length:balance?2:4},(_,i)=>get((id===2711?'HCWheel':'Wheel_')+i));
      const channels=wheelChannels(rig,wheels);
      for(const [i,{name:wheel}] of wheels.entries()){
        const [x,,z]=at(wheel);
        const corner=(balance?'':x>0?'前':'后')+(z>0?'右':'左');
        corners.push(corner);
        const link=id===2711?{channel:i,forward:-1}:channels[i];
        const axle=new Vector3(0,0,1).transformDirection(get(wheel).matrixWorld);
        assert.equal(link.channel,(balance||x<0?0:2)+Number(z>0),label+' '+corner);
        assert.equal(link.forward,-Math.sign(axle.z),label+' '+wheel);
        add('轮驱',corner+'轮轴',d.chassis_type==='mecanum'?'M3508 P19':'M3508 268/17','前进 '+(link.forward===1?'+':'−')+'Z · 通道 '+link.channel,
          balance?'合力前后加速并稳住俯仰，左右差速转向':
          id===2712?'沿舵轮指向牵引，四轮合成平移和自转':
          (d.chassis_type==='omni'?'全向':'麦克纳姆')+'轮，前进与'+(x*z<0?'右移':'左移')+'同号，四轮差速自转',
          wheel,d.chassis_type==='mecanum'?'麦轮沿用原表':'用户确认 · 268/17');
        if(id===2712)motion(corner+'舵轴','GM6020','Y','改变该轮牵引方向，影响横移与自转','SteerModule_'+i,'用户');
        if(id===2734)motion(corner+'平行臂根部','MG5010-i36','局部 Z','轮架外展，降低车身并改变轮距','Shoulder'+i+' / Fork'+i,'用户');
        if(id===2738)motion(corner+'摆臂根部','DM4340','局部 Z','向外展开，改变车高与轴距，减震杆随动','Swing'+i,'用户选型');
      }
      assert.equal(new Set(corners).size,corners.length);
      if(balance)for(const [i,[side,prefix]] of [['左','LegL_'],['右','LegR_']].entries()){
        const source=(id===305?'平步图纸':'ORIGIN 按用户同构')+' · 19T 主动轮中心';
        motion(side+'髋部前侧 · 大腿支路','DM8009','Z','摆腿改变轮心前后位置，配合另一支路稳定重心',prefix+'Thigh',source,hips[i][0]);
        motion(side+'髋部后侧 · 小腿连杆支路','DM8009','Z','连杆改变膝部夹角，联动伸缩、跳跃和缓冲',prefix+'Shank',source,hips[i][1]);
      }
      if(id===2771)for(let i=0;i<2;i++)
        motion(corners[i]+'四连杆输入端','DM4340P','Z','改变后轮高度及底盘俯仰，前滑块随动','DriveLink_'+i,'狗腿底盘图纸');
      if(id===2776)for(const [place,node] of [['前左','LiftScrew'],['后右','RearLiftScrew']])
        motion(place+'丝杆','M2006','绕 Y → 升降','两丝杆同步下沉 128 mm，轴距从 400 展到 467.8 mm',node,'用户 · 模型联动');
      if(!heavy){
        const yaw={
          305:['DM-J4310P','平步图纸 · 带轮'],
          2734:['MG4010E-i10','Alliance 总装 · 后置同步带'],
          2735:['DM4310','用户 · 后置带传动'],
          2736:['DM4340P',national?'沿用旧步兵参数 · 国赛大 Yaw':'沿用旧步兵参数 · 华农分区赛等径带轮'],
          2737:['DM4310','总的1.0 · 140 mm S5M 60T 同步带'],
          2738:['GM6020','嘉庚麦轮总装 · 同步带'],
          2771:['DM-J4310','狗腿图纸 · 偏置带轮'],
          2774:['DM4310','用户特例 · VT03 随大轴'],
          2776:['DM4310','北理工模型 · 1∶1 带轮']
        }[id]??['DM4340P',id===2733?'图纸 · 48/48 带轮':'用户大轴通则'];
        aim('底盘上方 · 主 Yaw',yaw[0],'Y',id===2774?'带动背舱和固定相机，跟随小轴回中':'改变整个上装朝向，抵消底盘自转',
          id===2736&&!national?'TaurusYawMotor / YawMotorPulley / Turret':id===2734?'YawMG4010E / YawMotorPulley / Turret':id===2737?'Yaw4310 / YawMotorPulley / Turret':id===2738?'YawGM6020 / YawMotorPulley / Turret':'Turret',yaw[1]);
        if(id===2773||id===2775)aim('前置小 Yaw','DM4310','Y','先修正瞄准，大轴随后跟进。折叠时让位','SmallYaw',id===2773?'GitLab 哨兵 · 带轮':'用户');
        if(id===2774){
          aim('前端 Roll','DM4310','X','带动小轴和发射头侧倒 90°，背舱保持水平','TdtRollInput / Roll','TDT 模型 · 2∶1 带传动');
          aim('横滚架内小 Yaw','GM6020','局部 Y','微调发射方向，收折时轴随横滚架倾斜','TrimYaw','TDT 模型 · 直驱');
        }
        const fold={
          2733:['DM4340P','FoldArm','图纸 · 大 Pitch'],
          2773:['DM4310','FoldArm','GitLab 哨兵 · 大 Pitch'],
          2736:['DM4310','TaurusLiftMotor / ElevationLink','用户 · 下四连杆'],
          2775:['DM4310','TaurusLiftMotor / ElevationLink','用户 · 下四连杆'],
          2737:['DM4310','Fold4310 / ElevationLink','嘉庚 V2.1 · 下直驱'],
          2738:['DM4340P','Fold4340P / ElevationLink','嘉庚麦轮直驱折叠云台装配体']
        }[id];
        if(fold)aim('下支点 · 折叠 Pitch',fold[0],'Z','收放支臂，改变枪口高度和过洞包络',fold[1],fold[2]);
        const upper=id===2736||id===2775;
        aim(fold?'上支点 · 瞄准 Pitch':'发射头 · Pitch',id===305?'DM-J4310P':id===2734?'MG4010E-i10':'DM4310','局部 Z',
          '抬头或低头，改变弹道仰角'+(id===2774?'，VT03 不随动':''),
          upper?'TaurusPitchMotor / GunPitch':id===2734?'PitchMG4010E / PitchCrank / GunPitch':
          id===2737||id===2738?'Pitch4310 / GunPitch':id===2733?'PitchCrank / GunPitch':id===2774?'TdtPitchDrive / GunPitch':'GunPitch',
          ({305:'平步图纸 · 四连杆',2771:'狗腿原图 · 游戏共用平步头',2733:'图纸 · 连杆',2734:'Alliance 2.1.4 · 平行四连杆',2735:'用户 · 四连杆',2773:'GitLab 哨兵',2737:'嘉庚 V2.1',2738:'嘉庚麦轮总装'})[id]??'用户通则');
      }
      if(id===2711){
        arm('底座 · Yaw','DM4340P','Y','链传动，改变整臂和快换头方位','HCYawDrive / HCYaw','单臂图纸');
        arm('肩 · Pitch','DM8009P','Z','移动肘与腕，改变抓取高度和前伸距离','HCRootPitch','单臂图纸');
        arm('肘 · Pitch','DM4340P','Z','齿轮带动小臂或快换发射模块，改变末端仰角','HCEndPitch / HCPinion','单臂图纸 · 模型 17/30 齿');
        arm('前臂 · Roll','GM6020','X','转动腕架，改变手腕俯仰平面','HCInputRoll','用户更正');
        arm('腕 · Pitch','DM4310','Z','调整夹爪入射角','HCWristPitch','用户更正');
        arm('腕末端 · Roll','M2006','X','齿轮传动，调夹爪绕工具轴的方向','HCWristRoll / HCPulley','用户更正 · 渲染输入反转 2 倍');
        arm('掌内对中驱动','DM4310','沿 ±Y','一台带两指，改变开度和夹持状态','HCJaw0 / HCJaw1','用户 · HCSideGrip');
        for(const i of [0,1])
          motion(corners[i]+'四连杆输入端','DM8009P','Z','调整后轮高度，联动车身俯仰和撑杆。仿真随悬挂位移反算','HCDrive'+i,'用户更正');
      }
      if(id===2712){
        arm('腰部 · Yaw','DM8009P','Y','1∶1 链传动，转动上身和两臂','DualYawInput / Waist','双臂模型');
        arm('躯干根部','DM8009P','Z','躯干折展，肩架反向调平，改变两臂可达区','SpinePitch / ShoulderLevel','自拟');
        aim('胸前发射座','DM4310','Z','连杆驱动胸前模块俯仰','DualPitchInput / ChestModule','自拟');
        aim('后桅杆 · 视角偏航','DM4310','Y','水平转动观察相机','MastYaw','自拟');
        aim('后桅杆 · 视角俯仰','DM4310','Z','垂直转动观察相机','MastPitch','自拟');
        for(const [s,side] of [['Left','左'],['Right','右']]){
          for(const [i,[site,motor,axis,desc]] of [
            ['肩偏航','DM4340P','Y','下置驱动，20 齿带动 40 齿，双端支承'],['肩俯仰','DM8009P','Z','抬落大臂'],
            ['大臂滚转','DM4340P','X','改变肘平面'],['肘俯仰','DM4340P','Z','改变臂展'],
            ['前臂滚转','DM4310','X','调整腕部朝向'],['腕俯仰','DM4310','Z','控制插入倾角'],
            ['末端滚转','DM4310','X','旋正夹持面']
          ].entries()){
            const joint=s+'J'+(i+1);
            assert.deepEqual(get(joint).userData.axis,{X:[1,0,0],Y:[0,1,0],Z:[0,0,1]}[axis]);
            arm(side+'臂 · '+site,motor,axis,desc,
              i===0?s+'Shoulder4340P / '+s+'ShoulderPinion / '+joint:joint,
              i===0?'用户确认型号及下置驱动':'模型轴向 · 自拟型号');
          }
          get(s+'TCP');
          arm(side+'掌内对中驱动','DM4310','沿 ±Z','一台带两指，对中夹紧，连杆从动',s+'Pad0 / '+s+'Pad1','自拟 · '+s+'TCP');
        }
      }
      const taurus=id===2736&&!national;
      const feed=([2733,2737,2738,2771,2773].includes(id))?'M2006 P36':'M2006';
      add('供弹',id===2712?'腰部下供弹入口':id===2711?'后弹舱下方拨盘':'弹仓交拨处',feed,
        id===2711?'Y':'进弹 / 退弹','拨弹入管，决定供弹节拍，不决定出膛速度',
        taurus?'TaurusFeeder':id===2711?'HCFeedDisk':id===2712?'DualLowerFeed':'',taurus?'沿用旧步兵参数 · 华农分区赛拨盘位置':feed==='M2006'?'用户默认':'图纸 · 2738 共用上装');
      for(let i=0;i<rollers;i++){
        if(rollers===2){
          const pair=id===2734?['DriveLeft','DriveRight']:id===2735?['OriginLeftRoller','OriginRightRoller']:['LeftRoller','RightRoller'];
          add('摩擦轮',i?'右侧':'左侧','M3508 电机端',i?'头架 −Y':'头架 +Y','两轮对转，影响初速与左右偏差',pair[i],taurus?'华农分区赛 STEP · 72 mm 轴距':'平步胶圈 · 三摩擦预言电机端');
        }else{
          const tdt=id===2774;
          const position=(heavy?['上','左下','右下']:tdt?['上','右下','左下']:['右上','下','左上'])[i];
          const axis=heavy||tdt?'安装座局部 +Z':['(0,−√3/2,½)','(0,0,−1)','(0,√3/2,½)'][i];
          add('摩擦轮',position+' · '+(heavy?42:17)+' mm',heavy?'M3508 电机端':'M2006 电机端',axis,
            '相隔 120°，三处接触线速度共同向前。轮速差影响自旋和散布',
            (heavy?'HCSpin':tdt?'TdtFriction':'DoglegRoller')+i,
            heavy?'三摩擦预言 · 单工位复制':tdt?'用户':'三摩擦小头图纸');
        }
      }
    }
    const q=air||d,m=q.mass_kg;
    const reference=id===305||id===2735?Math.min(balanceSpeed,9085*2*Math.PI/60*17/268*d.wheel_radius_m):q.speed_reference_mps;
    const v=d.role==='infantry'?Math.min(reference,rulebook_2027.speed_limits.infantry_mps):reference;
    const stats={m,v,p:+(m*v).toFixed(3),e:+(m*v*v/2).toFixed(3),
      force:air?air.thrust_max_n:d.motor_force_max_n,brake:d.brake_force_max_n,torque:d.yaw_torque_max_nm,
      yaw:d.turret_yaw_rate_rad_s,pitch:d.turret_pitch_rate_rad_s,limits:d.pitch_limits_rad.map(x=>Math.round(x*180/Math.PI))};
    pages.push({id,label,url,rows,stats,role:d.role});
  }
}
const data=JSON.stringify(pages);
const sheet='docs/MOTORS_2027.views.js';
const identity=pages.map(p=>[p.url,p.rows.map(r=>[r.site,r.ref,r.point])]);
const stamp='// '+createHash('sha256').update(JSON.stringify(identity)).digest('hex');
if(process.argv.includes('--views')){
  const views=execFileSync('node',['scripts/motor_views.cjs',process.execPath],{input:data,encoding:'utf8',maxBuffer:16<<20,stdio:['pipe','pipe','inherit']});
  assert.equal(JSON.parse(views).length,pages.length);
  writeFileSync(sheet,stamp+'\nconst views='+views+';\n');
}
assert.equal(readFileSync(sheet,'utf8').split(/\r?\n/,1)[0],stamp,'模型参考点变化，请用 --views 重建定位图');
const csv=[['机型','分类','位置','电机','运动方向','影响','模型节点','依据','节点参考点 mm（X Y Z）','计入底盘功率','参考质量 kg','参考速度 m/s','整机平动动能 J','整机动量 kg·m/s'],
  ...pages.flatMap(p=>p.rows.map(r=>[p.label,r.group,r.site,r.model,r.axis,r.effect,r.ref,r.source,r.point?.join(' ')??'',
    p.role==='aerial'?'不适用':r.group==='轮驱'?'是':'否',p.stats.m,p.stats.v,p.stats.e,p.stats.p]))];
const output={
  'docs/MOTORS_2027.csv':'\ufeff'+csv.map(row=>row.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n',
  'docs/MOTORS_2027.html':readFileSync('scripts/motor_map.html','utf8').replace('/*DATA*/',()=>data)
};
for(const [path,text] of Object.entries(output)){
  if(process.argv.includes('--check'))assert.ok(readFileSync(path,'utf8').replaceAll('\r\n','\n')===text.replaceAll('\r\n','\n'),path+' 需重新生成');
  else writeFileSync(path,text);
}
console.log(pages.map(p=>p.id+' × '+p.rows.length).join('  '),csv.length-1);
