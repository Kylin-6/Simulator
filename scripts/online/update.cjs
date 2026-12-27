'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const version = '0.8.1';
const publicKey = fs.readFileSync(path.join(__dirname,'public.pem'));
const product = 'ARTINX-Soul Online';

function newer(latest, current) {
  const valid = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
  if (typeof latest !== 'string' || !valid.test(latest) || !valid.test(current)) throw Error('版本信息有误');
  const local = current.split('.').map(Number);
  for (const [i,value] of latest.split('.').map(Number).entries()) {
    if (value!==local[i]) return value>local[i];
  }
  return false;
}

function verify(info, key=publicKey) {
  const body = Buffer.from(JSON.stringify({product,version:info.version}));
  if (info.product!==product || !crypto.verify(null,body,key,Buffer.from(info.signature,'base64')))
    throw Error('版本签名不正确');
  return info.version;
}

function install(app, ses, origin, getWindow, dialog=require('electron').dialog) {
  let busy=false, checked=false;
  const say=message=>dialog.showMessageBox(getWindow(),{message,buttons:['知道了']});
  async function check(manual=false) {
    if (busy) return;
    busy=true;
    try {
      const resp=await ses.fetch(origin+'/api/room/desktop/release.json',{
        redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)
      });
      if (resp.status!==200 || Number(resp.headers.get('content-length'))>4096) throw Error('读取版本失败');
      const latest=verify(await resp.json());
      if (getWindow().isDestroyed()) return;
      checked=true;
      if (!newer(latest,version)) {
        if (manual) await say('当前桌面版本 '+version+' 已是最新版。');
        return;
      }
      const {response}=await dialog.showMessageBox(getWindow(),{
        type:'question',title:'ARTINX-Soul',message:'发现新版本 '+latest+'，是否更新？',
        detail:'当前桌面版本 '+version,buttons:['是','否'],defaultId:0,cancelId:1
      });
      if (response===0) await say('下载页面尚未开放，当前版本可以继续使用。');
    } catch (error) {
      console.warn('Desktop version',error.message);
      if (manual && !getWindow().isDestroyed()) await say('未能检查版本，请稍后重试。');
    } finally { busy=false; }
  }
  getWindow().webContents.on('did-finish-load',()=>{
    if (!checked && getWindow().webContents.getURL()===origin+'/') void check();
  });
  return {label:'检查桌面更新 · '+version,click:()=>check(true)};
}
module.exports={install,verify,newer,version,product};
