const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto('http://localhost:8099/', { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1000));
  const chain = await page.evaluate(() => {
    let el = document.querySelector('button');
    const out = [];
    while (el) { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); out.push({ tag: el.tagName, cls: el.className && String(el.className).slice(0,40), pad: cs.padding, l: Math.round(r.left), r: Math.round(r.right) }); el = el.parentElement; }
    return out;
  });
  console.log(JSON.stringify(chain, null, 1));
  await page.screenshot({ path: '/downloads/ep-menu-390.png' });
  await browser.close();
})();
