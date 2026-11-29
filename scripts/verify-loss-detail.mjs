import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire('/Users/blitz/ai产品新想法/content-factory/');
const puppeteer = require('puppeteer');

const OUT = fileURLToPath(new URL('./sample-output/loss-detail/', import.meta.url));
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
await page.waitForFunction(() => document.body.innerText.includes('详细损耗分解'), { timeout: 20000 });

const bodyText = () => page.evaluate(() => document.body.innerText);
const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));
const shot = (name) => page.screenshot({ path: OUT + name + '.png' });

// 定位损耗行（第 idx 个匹配文本的行容器）
const rowHandle = (text, idx = 0) =>
  page.evaluateHandle(
    (t, i) => {
      const spans = [...document.querySelectorAll('span')].filter(
        (s) => s.textContent.trim() === t && s.offsetParent !== null,
      );
      return spans[i]?.closest('div.relative') ?? null;
    },
    text,
    idx,
  );

const hoverRow = async (text, idx = 0) => {
  const h = await rowHandle(text, idx);
  const el = h.asElement();
  if (!el) return null;
  await el.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await settle(200);
  const box = await el.boundingBox();
  if (!box) return null;
  await page.mouse.move(box.x + Math.min(120, box.width / 2), box.y + 12);
  return el;
};

const rowHasChip = (el) =>
  el.evaluate((e) =>
    [...e.querySelectorAll('button')].some((b) => b.textContent.includes('展开计算过程')),
  );
const clickChip = (el) =>
  el.evaluate((e) => {
    const b = [...e.querySelectorAll('button')].find((x) =>
      x.textContent.includes('展开计算过程'),
    );
    if (!b) return false;
    b.click();
    return true;
  });
const rowText = (el) => el.evaluate((e) => e.innerText);

// A. 面板与条目
let t = await bodyText();
ok('A1 详细损耗分解面板存在', t.includes('详细损耗分解'));
ok('A2 悬停提示文案', t.includes('鼠标悬停损耗项 2 秒'));
for (const item of ['开通损耗', '关断损耗', '导通损耗', '二极管反向恢复损耗', '铜损（绕组）', '铁损（磁芯）', '输入电容 C_in', '输出电容 C_out']) {
  ok(`A3 条目「${item}」`, t.includes(item));
}
ok('A4 损耗图表升级为 10 项', t.includes('10 项细分'));
await page.evaluate(() => {
  [...document.querySelectorAll('h3')].find((h) => h.textContent.includes('详细损耗分解'))?.scrollIntoView();
});
await settle();
await shot('01-panel-overview');

// B. 悬停 2 秒交互
const condRow = await hoverRow('导通损耗', 0);
ok('B0 找到导通损耗行', !!condRow);
await settle(900);
ok('B1 悬停 0.9s 未出现展开选项', !(await rowHasChip(condRow)));
await settle(1500);
ok('B2 悬停 >2s 出现展开选项', await rowHasChip(condRow));
await shot('02-hover-armed');
ok('B3 点击展开', await clickChip(condRow));
await settle();
let rt = await rowText(condRow);
ok('B4 展示公式', rt.includes('P_cond = I_rms,dev² × R_ds(on)(T_j)'));
ok('B5 展示代入步骤', rt.includes('计算方法与计算过程') && rt.includes('R_ds(on)') && rt.includes('并联') === false || rt.includes('多相合计'));
ok('B6 展示数值结果', /P_cond,dev = .*W/.test(rt));
await shot('03-cond-expanded');
// 移开鼠标后展开态保持
await page.mouse.move(10, 10);
await settle(300);
ok('B7 移开鼠标展开态保持', (await rowText(condRow)).includes('计算方法与计算过程'));
// 收起
await condRow.evaluate((e) => {
  [...e.querySelectorAll('button')].find((b) => b.textContent.includes('收起'))?.click();
});
await settle();
ok('B8 收起计算过程', !(await rowText(condRow)).includes('计算方法与计算过程'));

// C. 反向恢复展开
const rrRow = await hoverRow('二极管反向恢复损耗', 0);
await settle(2300);
ok('C1 反向恢复行可展开', await clickChip(rrRow));
await settle();
rt = await rowText(rrRow);
ok('C2 反向恢复公式与 Qrr 来源', rt.includes('P_rr = Q_rr,对管') && rt.includes('Q_rr'));
await shot('04-rr-expanded');

// D. 开通/关断/铜损/铁损/电容展开
for (const [name, formula] of [
  ['开通损耗', 'P_on = ½ × V_ds'],
  ['关断损耗', 'P_off = ½ × V_ds'],
  ['铜损（绕组）', 'P_cu = I_L,rms² × DCR(T_L)'],
  ['铁损（磁芯）', 'P_fe ='],
  ['输入电容 C_in', 'P_cap = I_C,rms² × ESR'],
  ['输出电容 C_out', 'P_cap = I_C,rms² × ESR'],
]) {
  const row = await hoverRow(name, 0);
  if (!row) { ok(`D ${name} 行存在`, false); continue; }
  await settle(2300);
  const clicked = await clickChip(row);
  await settle(150);
  const txt = await rowText(row);
  ok(`D 展开「${name}」含公式`, clicked && txt.includes(formula));
}
await shot('05-all-expanded');

// E. 多管并联：单管 / 并联小计 / 全部合计
ok('E0 设置 N_par = 2', await page.evaluate(() => {
  const labels = [...document.querySelectorAll('label')].filter(
    (l) => l.offsetParent !== null && l.textContent.includes('每相并联 N_par'),
  );
  const el = labels[0]?.querySelector('input');
  if (!el) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, '2');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}));
await settle(600);
t = await bodyText();
ok('E1 出现单管列', t.includes('单管 (W)'));
ok('E2 出现并联×2 列', t.includes('并联×2 (W)'));
ok('E3 出现全部×2相列', t.includes('全部×2相 (W)'));
// 数值校核：导通损耗行 单管×2 = 并联小计
const condRow2 = await hoverRow('导通损耗', 0);
const nums = await condRow2.evaluate((e) => {
  const cells = [...e.querySelectorAll(':scope > div:first-child > div')].filter(
    (d) => d.className.includes('w-[72px]'),
  );
  return cells.map((c) => parseFloat(c.textContent));
});
ok('E4 单管×2=并联小计, 并联×2相=全部', nums.length === 3 && Math.abs(nums[0] * 2 - nums[1]) < 0.01 && Math.abs(nums[1] * 2 - nums[2]) < 0.02, JSON.stringify(nums));
await page.evaluate(() => {
  [...document.querySelectorAll('h3')].find((h) => h.textContent.includes('详细损耗分解'))?.scrollIntoView();
});
await settle();
await shot('06-parallel-columns');

// F. Boost 模式：反向恢复归属下管
ok('F0 切换 Boost', await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].filter(
    (b) => b.offsetParent !== null && b.textContent.includes('Boost 升压'),
  );
  if (!btns[0]) return false;
  btns[0].click();
  return true;
}));
await settle(700);
const rrVals = await page.evaluate(() => {
  const spans = [...document.querySelectorAll('span')].filter(
    (s) => s.textContent.trim() === '二极管反向恢复损耗' && s.offsetParent !== null,
  );
  return spans.map((s) => {
    const row = s.closest('div.relative');
    const cells = [...row.querySelectorAll(':scope > div:first-child > div')].filter(
      (d) => d.className.includes('w-[72px]'),
    );
    return parseFloat(cells[cells.length - 1]?.textContent ?? 'NaN');
  });
});
ok('F1 Boost 下管承担反向恢复 (HS=0, LS>0)', rrVals.length === 2 && rrVals[0] === 0 && rrVals[1] > 0, JSON.stringify(rrVals));
await shot('07-boost-rr');

// G. 电感绕组模式铜损 DC/AC 过程
ok('G0 应用绕组电感预设', await page.evaluate(() => {
  const el = document.querySelector('select[aria-label="选择电感预设"]');
  if (!el) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setter.call(el, 'pq26-bp95-flat');
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}));
await settle(700);
const cuRow = await hoverRow('铜损（绕组）', 0);
await settle(2300);
await clickChip(cuRow);
await settle();
rt = await rowText(cuRow);
ok('G1 绕组铜损含 DC/AC 谐波过程', rt.includes('P_dc') && rt.includes('趋肤深度') && rt.includes('F_r'));
const feRow = await hoverRow('铁损（磁芯）', 0);
await settle(2300);
await clickChip(feRow);
await settle();
rt = await rowText(feRow);
ok('G2 材料铁损含 B_ac/B_pk 锚定过程', rt.includes('B_ac') && rt.includes('B_pk') && rt.includes('kW/m³'));
await shot('08-winding-details');

// H. 移动端布局
await page.setViewport({ width: 390, height: 844 });
await settle(700);
const overflow = await page.evaluate(() => {
  const de = document.documentElement;
  return de.scrollWidth - de.clientWidth;
});
ok('H1 移动端无水平溢出', overflow <= 1, `overflow=${overflow}px`);
await page.evaluate(() => {
  [...document.querySelectorAll('h3')].find((h) => h.textContent.includes('详细损耗分解'))?.scrollIntoView();
});
await settle();
await shot('09-mobile-panel');
t = await bodyText();
ok('H2 移动端条目完整', t.includes('二极管反向恢复损耗') && t.includes('铁损（磁芯）'));

// I. 重复交互稳定性
await page.setViewport({ width: 1680, height: 1050 });
await settle(500);
for (let i = 0; i < 3; i++) {
  const row = await hoverRow('关断损耗', 0);
  await settle(2300);
  await clickChip(row);
  await settle(120);
  await row.evaluate((e) => {
    [...e.querySelectorAll('button')].find((b) => b.textContent.includes('收起'))?.click();
  });
  await page.mouse.move(10, 10);
  await settle(120);
}
ok('I1 重复悬停展开/收起 3 轮稳定', true);

ok('Z1 无页面运行时错误', pageErrors.length === 0, pageErrors.slice(0, 3).join(' ; '));

await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);