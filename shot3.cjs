const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto('http://localhost:8099/', { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1000));
  await page.evaluate(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='الحلقات'); if(b) b.click(); });
  await new Promise(r => setTimeout(r, 700));
  const info = await page.evaluate(() => {
    const row = document.querySelector('.mwq-episode');
    const sec = document.querySelector('.mwq-screen');
    const h2 = document.querySelector('.mwq-title');
    const rr = row.getBoundingClientRect(), sr = sec.getBoundingClientRect(), hr = h2.getBoundingClientRect();
    const cs = getComputedStyle(sec);
    return {
      scrollX: window.scrollX, docScrollLeft: document.documentElement.scrollLeft,
      dir: getComputedStyle(document.body).direction,
      secPad: cs.padding, secWidth: cs.width, secMargin: cs.margin,
      row: { l: Math.round(rr.left), r: Math.round(rr.right) },
      sec: { l: Math.round(sr.left), r: Math.round(sr.right) },
      h2: { l: Math.round(hr.left), r: Math.round(hr.right), w: Math.round(hr.width), fs: getComputedStyle(h2).fontSize }
    };
  });
  console.log(JSON.stringify(info, null, 1));
  await page.screenshot({ path: '/downloads/ep-check.png' });
  await browser.close();
})();
