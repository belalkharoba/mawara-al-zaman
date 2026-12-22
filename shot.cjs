const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto('http://localhost:8099/', { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1500));
  await page.screenshot({ path: '/downloads/ep-menu.png', fullPage: true });
  const clicked = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'الحلقات');
    if (b) { b.click(); return true; } return false;
  });
  await new Promise(r => setTimeout(r, 900));
  await page.screenshot({ path: '/downloads/ep-list.png', fullPage: true });
  const rows = await page.evaluate(() => [...document.querySelectorAll('.mwq-episode')].map(a => ({
    label: a.querySelector('.mwq-episode-label').textContent,
    title: a.querySelector('.mwq-episode-title').textContent,
    href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel')
  })));
  let newUrl = null;
  browser.on('targetcreated', async t => { try { if (t.type() === 'page') newUrl = t.url(); } catch (e) {} });
  await page.evaluate(() => { document.querySelector('.mwq-episode').click(); });
  await new Promise(r => setTimeout(r, 3000));
  const pages = (await browser.pages()).map(p => p.url());
  console.log(JSON.stringify({ clicked, rows, newUrl, pages }, null, 1));
  await browser.close();
})();
