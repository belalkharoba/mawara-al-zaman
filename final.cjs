const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto('http://localhost:8099/', { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: '/downloads/menu-390-full.png', fullPage: true });
  await page.evaluate(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='الحلقات'); if(b) b.click(); });
  await new Promise(r => setTimeout(r, 600));
  const m = await page.evaluate(() => {
    const r = (s) => { const el=document.querySelector(s); if(!el) return null; const b=el.getBoundingClientRect(); return {l:Math.round(b.left), r:Math.round(b.right), w:Math.round(b.width)}; };
    return {
      vw: window.innerWidth, docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth,
      title: r('.mwq-title'), lead: r('.mwq-lead'), list: r('.mwq-episodes'), row: r('.mwq-episode'), back: r('.mwq-cta'),
      offenders: [...document.querySelectorAll('*')].filter(e => { const b=e.getBoundingClientRect(); return b.right > window.innerWidth + 0.5 || b.left < -0.5; }).length
    };
  });
  console.log(JSON.stringify(m));
  await page.screenshot({ path: '/downloads/episodes-390-full.png', fullPage: true });
  await browser.close();
})();
