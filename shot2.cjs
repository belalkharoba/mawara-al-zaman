const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto('http://localhost:8099/', { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1200));
  await page.evaluate(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='الحلقات'); if(b) b.click(); });
  await new Promise(r => setTimeout(r, 700));
  const m = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    titleBox: (() => { const h=document.querySelector('.mwq-title'); const r=h.getBoundingClientRect(); return {left:Math.round(r.left), right:Math.round(r.right), width:Math.round(r.width), text:h.textContent}; })(),
    sectionBox: (() => { const s=document.querySelector('.mwq-episodes'); const r=s.getBoundingClientRect(); return {left:Math.round(r.left),right:Math.round(r.right),width:Math.round(r.width)}; })()
  }));
  console.log(JSON.stringify(m));
  await page.screenshot({ path: '/downloads/ep-list-top.png' });
  await browser.close();
})();
