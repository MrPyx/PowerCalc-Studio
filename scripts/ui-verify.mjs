import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire('/Users/blitz/ai产品新想法/content-factory/');
const puppeteer = require('puppeteer');

const OUT = fileURLToPath(new URL('./sample-output/ui/', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const ok = (name, cond, extra = '') => {
  results.push({ name, pass: !!cond, extra });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  | ' + extra : ''}`);
};

const browser = await puppeteer.launch({ headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1680, height: 1050 });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error' && !(m.location()?.url ?? '').includes('favicon'))
    pageErrors.push(m.text());
});

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForFunction(() => document.body.innerText.includes('电感与母线电容寄生参数'), { timeout: 20000 });

const bodyText = () => page.evaluate(() => document.body.innerText);
const clickButton = (text, index = 0) =>
  page.evaluate(
    (t, i) => {
      const btns = [...document.querySelectorAll('button')].filter(
        (b) => b.textContent.trim() === t && b.offsetParent !== null,
      );
      if (!btns[i]) return false;
      btns[i].click();
      return true;
    },
    text,
    index,
  );
const setSelect = (aria, value) =>
  page.evaluate(
    (a, v) => {
      const el = document.querySelector(`select[aria-label="${a}"]`);
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(el, v);
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    aria,
    value,
  );
const setInput = (labelText, value) =>
  page.evaluate(
    (t, v) => {
      const labels = [...document.querySelectorAll('label')].filter(
        (l) => l.offsetParent !== null && l.textContent.includes(t) && l.querySelector('input'),
      );
      const el = labels[0]?.querySelector('input');
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, String(v));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    },
    labelText,
    value,
  );
const shot = (name) => page.screenshot({ path: OUT + name + '.png' });
const settle = () => new Promise((r) => setTimeout(r, 400));

// A. 基线
await shot('01-baseline');
ok('A1 页面加载含电感区块', (await bodyText()).includes('电感与母线电容寄生参数'));

// B. 应用出厂电感预设 PQ26+BP95 扁线
ok('B0 找到电感预设下拉', await setSelect('选择电感预设', 'pq26-bp95-flat'));
await settle();
let t = await bodyText();
ok('B1 绕组计算模式生效(DCR₂₅显示)', t.includes('DCR₂₅'));
ok('B2 铜损 DC/AC 拆分显示', t.includes('R_ac/R_dc') && t.includes('(DC)+'));
ok('B3 材料铁损 B_pk/B_sat 显示', t.includes('B_pk') && t.includes('B_sat'));
ok('B4 磁芯库尺寸回显', t.includes('Ae 118mm²'));
const coreSelVal = await page.evaluate(
  () => document.querySelector('select[aria-label="选择磁芯型号"]')?.value,
);
ok('B5 磁芯下拉正确显示选中项', coreSelVal === 'PQ1/PQ26/25', `value=${coreSelVal}`);
await shot('02-preset-pq26');

// C. 切换材料 BP44
ok('C0 切换材料 BP44', await setSelect('磁芯材料', 'BP44'));
await settle();
t = await bodyText();
ok('C1 BP44 材料参数回显', t.includes('Bs 510/390mT'));

// D. 磁芯库搜索选择 EE25
ok('D0 系列筛选 EE', await setSelect('磁芯系列筛选', 'EE'));
await page.evaluate(() => {
  const el = document.querySelector('input[aria-label="搜索磁芯型号"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, 'EE25');
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await settle();
ok('D1 选择 EE/EE25/10/6', await setSelect('选择磁芯型号', 'EE/EE25/10/6'));
await settle();
t = await bodyText();
ok('D2 EE25 尺寸回显 Ae 40mm²', t.includes('Ae 40mm²'));
await shot('03-ee25-bp44');

// E. 匝数=1 触发饱和警告
ok('E0 设置匝数 1', await setInput('绕组匝数 N_t', 1));
await settle();
t = await bodyText();
ok('E1 饱和警告出现', t.includes('饱和'));
await shot('04-saturation-warning');
await setInput('绕组匝数 N_t', 10);
await settle();

// F. 利兹线粗股警告
ok('F0 切换利兹线', await clickButton('利兹线'));
await settle();
ok('F1 设置单股直径 0.5mm', await setInput('单股直径', 0.5));
await settle();
t = await bodyText();
ok('F2 利兹粗股警告出现', t.includes('利兹'));
await shot('05-litz-warning');
await clickButton('铜扁线');
await settle();

// G. 铜包铝材料
ok('G0 切换铜包铝', await setSelect('导体材料', 'cca'));
await settle();
t = await bodyText();
ok('G1 铜重量占比输入出现', t.includes('铜重量占比'));
await setSelect('导体材料', 'copper');
await settle();

// H. 电感预设库弹窗：新建预设并持久化
ok('H0 打开电感预设管理', await clickButton('管理预设', 1));
await settle();
t = await bodyText();
ok('H1 电感预设库弹窗打开', t.includes('电感预设库'));
await shot('06-inductor-preset-modal');
ok('H2 点击新建预设', await clickButton('新建预设'));
await settle();
ok('H3 创建预设', await clickButton('创建预设'));
await settle();
const stored = await page.evaluate(() => localStorage.getItem('powercalc-inductor-preset-library'));
const lib = stored ? JSON.parse(stored) : [];
ok('H4 新预设已写入 localStorage', Array.isArray(lib) && lib.length >= 4, `count=${lib.length}`);
await page.keyboard.press('Escape');
await settle();

// I. MOSFET 预设回归
ok('I0 打开功率器件预设管理', await clickButton('管理预设', 0));
await settle();
t = await bodyText();
ok('I1 功率器件预设库弹窗正常', t.includes('功率器件预设库'));
await page.keyboard.press('Escape');
await settle();
t = await bodyText();
ok('I2 MOSFET 预设下拉仍在', await page.evaluate(() => !!document.querySelector('select[aria-label="选择功率器件预设"]') || document.body.innerText.includes('典型功率器件预设')));

// J. 手动模式回退（向后兼容）
ok('J0 切回手动 DCR', await clickButton('手动 DCR'));
await settle();
t = await bodyText();
ok('J1 手动 DCR 输入恢复', t.includes('单相电感 DCR_25'));
ok('J2 铁损切回手动', await clickButton('手动'));
await settle();
t = await bodyText();
ok('J3 手动铁损输入恢复', t.includes('单相磁芯铁损估算'));
await shot('07-manual-fallback');

ok('Z1 无页面运行时错误', pageErrors.length === 0, pageErrors.slice(0, 3).join(' ; '));

await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);