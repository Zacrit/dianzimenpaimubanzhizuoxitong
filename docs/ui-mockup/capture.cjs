const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const tasks = [
  { html: 'local.html', out: '本地制作模式.png' },
  { html: 'ai.html', out: 'AI智能生成模式.png' },
];

async function run() {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: false },
  });
  win.setContentSize(1920, 1080);

  for (const t of tasks) {
    await win.loadFile(path.join(__dirname, t.html));
    await new Promise((r) => setTimeout(r, 600));
    const image = await win.webContents.capturePage();
    const buf = image.toPNG();
    fs.writeFileSync(path.join(__dirname, t.out), buf);
    console.log('saved', t.out, JSON.stringify(image.getSize()), buf.length, 'bytes');
  }
  app.quit();
}

app.whenReady().then(run);
app.on('window-all-closed', () => app.quit());
