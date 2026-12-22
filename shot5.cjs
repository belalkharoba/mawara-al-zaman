const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1265, height: 900, deviceScaleFactor: 1 });
  await page.goto('http://localhost:8099/', { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1000));
  await page.evaluate(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='الحلقات'); if(b) b.click(); });
  await new Promise(r => setTimeout(r, 700));
  await page.screenshot({ path: '/downloads/ep-list-desktop.png', fullPage: true });
  await browser.close();
})();
