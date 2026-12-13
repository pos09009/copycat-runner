/**
 * build_pdf.js — slides.html 을 slides/발표자료.pdf 로 만든다 (1280×720, 16:9)
 *
 * 실행: node etc/slides_source/build_pdf.js      (필요: npm i playwright 또는 설치된 Playwright)
 * 한글 글꼴: 나눔바른고딕·나눔스퀘어 (없으면 기본 고딕으로 대체)
 */
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const root = path.join(__dirname, '..', '..');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto('file://' + path.join(__dirname, 'slides.html'));
  await page.waitForLoadState('networkidle');
  await page.pdf({ path: path.join(root, 'slides', '발표자료.pdf'), width: '1280px', height: '720px', printBackground: true });
  await browser.close();
  console.log('saved slides/발표자료.pdf');
})();
