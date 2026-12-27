'use strict';
// Loaded by the legacy desktop package only. Keep its original entry intact.
const {app, dialog} = require('electron');
app.whenReady().then(() => {
  const choice = dialog.showMessageBoxSync({
    title:'ARTINX-Soul', message:'选择游戏模式',
    buttons:['云房间 · 自动更新','原版主菜单','退出'], defaultId:0, cancelId:2
  });
  if (choice === 0) require('./main.cjs');
  else if (choice === 1) require('../main.cjs');
  else app.quit();
});
