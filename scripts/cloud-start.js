'use strict';
// Runs only in the authenticated cloud player document.
(async () => {
  const template = document.getElementById('game-resources');
  function start() {
    for (const tag of template.content.children) {
      const copy = document.createElement(tag.localName);
      for (const attr of tag.attributes) copy.setAttribute(attr.name, attr.value);
      document.head.append(copy);
    }
    template.remove();
  }
  if (!('serviceWorker' in navigator) || !window.caches || !crypto.subtle) return start();
  const panel = document.querySelector('#root > div');
  panel.style.alignContent = 'center';
  panel.style.gap = '18px';
  const label = document.createElement('div');
  label.role = 'status';
  label.textContent = '正在检查游戏资源';
  const bar = document.createElement('progress');
  bar.style.cssText = 'width:min(320px,80vw);height:10px;accent-color:#afff00';
  panel.append(label, bar);
  try {
    const response = await fetch('/api/room/release', {cache:'no-store', redirect:'error'});
    if (!response.ok) throw Error('release');
    const {files} = await response.json();
    await navigator.serviceWorker.register('/cloud-cache.js', {updateViaCache:'none'});
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(reject, 8000);
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          clearTimeout(timer);
          resolve();
        }, {once:true});
      });
    }
    const cache = await caches.open('artinx-files-v1');
    const keys = new Set((await cache.keys()).map(k => new URL(k.url).pathname));
    const paths = {};
    const pending = new Map();
    for (const [name, [hash, size]] of Object.entries(files)) {
      if (!name.startsWith('assets/')) continue;
      const url = new URL('/' + name, location.origin).pathname;
      const key = '/__artinx/' + hash;
      paths[url] = key;
      if (!keys.has(key)) pending.set(key, {url, hash, size});
    }
    const queue = [...pending.entries()];
    const total = queue.reduce((n, [, file]) => n + file.size, 0);
    const mb = n => (n / 1000000).toFixed(1);
    let done = 0;
    bar.max = total || 1;
    function show() {
      bar.value = done;
      label.textContent = '正在准备游戏资源  ' + mb(done) + ' / ' + mb(total) + ' MB';
    }
    if (total) show();
    async function fill() {
      while (queue.length) {
        const [key, {url, hash, size}] = queue.shift();
        const local = await window.artinxPack?.read(hash);
        const result = local ? null : await fetch(url + '?download=' + hash, {cache:'no-store', redirect:'error'});
        if (result && result.status !== 200) throw Error('download');
        const bytes = local?.bytes ?? await result.arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        if (bytes.byteLength !== size || Array.from(digest, n => n.toString(16).padStart(2,'0')).join('') !== hash)
          throw Error('integrity');
        await cache.put(key, new Response(bytes, {headers:{
          'Content-Type':local?.type ?? result.headers.get('Content-Type'),
          'Content-Length':String(size), 'X-Content-Type-Options':'nosniff'
        }}));
        done += size;
        show();
      }
    }
    const results = await Promise.allSettled([fill(), fill(), fill()]);
    const failure = results.find(r => r.status === 'rejected');
    if (failure) throw failure.reason;
    const channel = new MessageChannel();
    await new Promise((resolve, reject) => {
      const timer = setTimeout(reject, 10000);
      channel.port1.onmessage = ({data}) => {
        clearTimeout(timer);
        data === true ? resolve() : reject();
      };
      navigator.serviceWorker.controller.postMessage({paths}, [channel.port2]);
    });
    channel.port1.close();
    label.textContent = '正在进入云房间';
    start();
  } catch (error) {
    console.warn('Cloud resources', error);
    bar.remove();
    label.textContent = '资源准备失败，请检查网络和剩余空间';
    for (const [text, action] of [['重试', () => location.reload()], ['本次按需加载', start]]) {
      const button = document.createElement('button');
      button.textContent = text;
      button.style.cssText = 'padding:10px 24px;background:#402580;color:white;border:1px solid #afff00;border-radius:6px;cursor:pointer';
      button.onclick = action;
      panel.append(button);
    }
  }
})();
