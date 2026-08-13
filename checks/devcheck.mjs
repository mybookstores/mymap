import { base, isBeaconNoise, launch, reporter } from './_harness.mjs';

// 最便宜的一道关：这页打不打得开。
// HTTP 200 不等于没事——SSR 抛错会给 500，但 hydration 崩、maplibre 起不来
// 这类问题连状态码都不会变。所以除了状态码，还收 console.error / pageerror /
// requestfailed，再确认地图实例和底部控件条真的在。
//
// 默认打 dev server（3000）。all.mjs 会把静态 out/ 的地址传进来，
// 于是同一个脚本两边都能用。
const B = base('http://localhost:3000');

const browser = await launch();
const { ok, done } = reporter();

const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
// isBeaconNoise 放过访问统计那条必然的 404（理由见 _harness.mjs）
const errs = [];
p.on(
  'console',
  (m) => m.type() === 'error' && !isBeaconNoise(m) && errs.push('console: ' + m.text()),
);
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
p.on(
  'requestfailed',
  (r) => !isBeaconNoise(r.url()) && errs.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`),
);

const resp = await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(12000);

const st = await p.evaluate(() => ({
  map: Boolean(window.__map),
  layers: window.__map ? window.__map.getStyle().layers.length : 0,
  bg: window.__map ? window.__map.getPaintProperty('bg', 'background-color') : null,
  theme: document.documentElement.dataset.theme,
  bar: Boolean(document.querySelector('a[href="/guides/"]')),
}));
console.log(`${B} → HTTP ${resp.status()}`, st);

ok(resp.status() === 200, `HTTP 200（实到 ${resp.status()}）`);
ok(st.map, '地图实例挂上了（__map 存在）');
ok(st.layers >= 10, `图层齐（${st.layers} 层）`);
ok(Boolean(st.bar), '底部控件条在');
if (errs.length) console.log('\n错误：\n' + errs.join('\n'));
ok(errs.length === 0, `无 console/page 错误（实到 ${errs.length}）`);

await p.screenshot({ path: 'shots/devcheck.png' });
await browser.close();
done();
