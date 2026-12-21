// Electron-рендерер картинок: electron render.js jobs.json
// job: { url, out, w, h, js (выполнить перед снимком, может вернуть Promise), wait }
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const local = (p) => path.isAbsolute(p) ? p : path.resolve(ROOT, p);
app.commandLine.appendSwitch('force-device-scale-factor', '2');
app.on('window-all-closed', () => {}); // окна закрываем сами по одному — приложение не должно выходить
app.whenReady().then(async () => {
  const jobs = JSON.parse(fs.readFileSync(process.argv[process.argv.length - 1], 'utf8'));
  for (const j of jobs) {
    const w = new BrowserWindow({ width: j.w, height: j.h, show: false, frame: false, useContentSize: true, paintWhenInitiallyHidden: true, webPreferences: { backgroundThrottling: false, offscreen: false } });
    for (let k = 0; ; k++) {
      try { if (j.file) await w.loadFile(local(j.file), { query: j.query || {} }); else await w.loadURL(j.url); break; }
      catch (e) { if (k >= 3) throw e; await new Promise(r => setTimeout(r, 500)); }
    }
    await new Promise(r => setTimeout(r, j.wait || 1200));
    if (j.js) await w.webContents.executeJavaScript(j.js);
    await w.webContents.executeJavaScript('document.fonts.ready.then(()=>{document.getAnimations().forEach(a=>{try{a.finish()}catch{}});return 1})');
    await new Promise(r => setTimeout(r, 400));
    const img = await w.webContents.capturePage();
    fs.writeFileSync(local(j.out), img.toPNG());
    console.log('ok', j.out, img.getSize());
    w.destroy();
  }
  app.quit();
});
