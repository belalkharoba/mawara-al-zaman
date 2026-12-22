const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto('http://localhost:8099/', { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1000));
  await page.evaluate(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='الحلقات'); if(b) b.click(); });
  await new Promise(r => setTimeout(r, 600));
  const m = await page.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      return { sel, left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width),
        scrollW: el.scrollWidth, clientW: el.clientWidth, whiteSpace: cs.whiteSpace, textAlign: cs.textAlign, pad: cs.padding, margin: cs.margin, fs: cs.fontSize };
    };
    return {
      viewport: window.innerWidth,
      docScrollW: document.documentElement.scrollWidth,
      docClientW: document.documentElement.clientWidth,
      bodyScrollW: document.body.scrollWidth,
      scrollX: window.scrollX,
      items: ['.mwq-title', '.mwq-lead', '.mwq-episodes', '.mwq-episode', '.mwq-episode-label', '.mwq-episode-title', '.mwq-cta'].map(pick),
      offenders: [...document.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.right > window.innerWidth + 0.5 || r.left < -0.5; }).slice(0, 8).map(e => ({ tag: e.tagName, cls: String(e.className).slice(0, 30), l: Math.round(e.getBoundingClientRect().left), r: Math.round(e.getBoundingClientRect().right) }))
    };
  });
  console.log(JSON.stringify(m, null, 1));
  await browser.close();
})();
