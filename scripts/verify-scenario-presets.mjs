import { createRequire } from 'node:module';
const require = createRequire('/Users/blitz/ai产品新想法/content-factory/');
const puppeteer = require('puppeteer');

const results = [];
const ok = (name, cond, extra = '') => {
  results.push({ name, pass: !!cond });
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
const clickAria = (aria) =>
  page.evaluate((a) => {
    const el = document.querySelector(`[aria-label="${a}"]`);
    if (!el) return false;
    el.click();
    return true;
  }, aria);
const scenarioOptionCount = () =>
  page.evaluate(() => {
    const el = document.querySelector('select[aria-label="典型工况预设"]');
    return el ? el.querySelectorAll('option').length - 1 : -1;
  });
const scenarioValue = () =>
  page.evaluate(
    () => document.querySelector('select[aria-label="典型工况预设"]')?.value,
  );
const setInputByLabel = (labelText, value) =>
  page.evaluate(
    (t, v) => {
      const labels = [...document.querySelectorAll('label')].filter(
        (l) =>
          l.offsetParent !== null &&
          l.textContent.includes(t) &&
          l.querySelector('input'),
      );
      const input = labels[0]?.querySelector('input');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set;
      setter.call(input, v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    labelText,
    value,
  );

await page.goto('http://localhost:5174/', {
  waitUntil: 'networkidle2',
  timeout: 60000,
});
await page.waitForFunction(
  () => document.body.innerText.includes('电感与母线电容寄生参数'),
  { timeout: 20000 },
);
// 清掉历史 localStorage，保证从出厂库开始
await page.evaluate(() => localStorage.removeItem('powercalc-scenario-preset-library'));
await page.reload({ waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.body.innerText.includes('电感与母线电容寄生参数'));

ok('出厂工况下拉含 4 个预设', (await scenarioOptionCount()) === 4);

// 打开管理弹窗
ok('点击管理预设按钮', await clickAria('管理典型工况预设'));
await page.waitForFunction(() => document.body.innerText.includes('典型工况预设库'));
ok('弹窗标题与计数', (await bodyText()).includes('4 个预设'));
ok('列表显示使用中标记', (await bodyText()).includes('使用中'));

// 新建预设：以当前配置为起点
ok('点击新建预设', await clickButton('新建预设'));
await page.waitForFunction(() => document.body.innerText.includes('以当前工况与器件配置为起点'));
ok('新建默认名', await page.evaluate(() => {
  const labels = [...document.querySelectorAll('label')].filter(
    (l) => l.textContent.includes('预设名称') && l.querySelector('input'),
  );
  return labels[0]?.querySelector('input')?.value === '自定义工况 1';
}));
ok('修改名称', await setInputByLabel('预设名称', '验证工况 60V→30V'));
ok('修改输出功率', await setInputByLabel('输出功率 P_out', '1800'));
ok('修改高压侧电压', await setInputByLabel('高压侧 V_H', '60'));
ok('点击创建预设', await clickButton('创建预设'));
await page.waitForFunction(() => document.body.innerText.includes('5 个预设'));
ok('保存后计数 5', true);
ok('快照区存在', (await bodyText()).includes('器件与散热配置快照'));

// 应用到当前工况
ok('点击应用到当前工况', await clickButton('应用到当前工况'));
await new Promise((r) => setTimeout(r, 400));
const txt = await bodyText();
ok('应用后 toast', txt.includes('已加载典型工况：验证工况 60V→30V'));
ok('下拉选中新预设', (await scenarioValue())?.startsWith('user-'));
ok('弹窗已关闭', !(await bodyText()).includes('典型工况预设库'));

// 刷新验证持久化
await page.reload({ waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.body.innerText.includes('电感与母线电容寄生参数'));
ok('刷新后下拉仍含 5 个预设', (await scenarioOptionCount()) === 5);
ok('localStorage 已写入', await page.evaluate(() =>
  (localStorage.getItem('powercalc-scenario-preset-library') ?? '').includes('验证工况 60V→30V'),
));

// 先通过下拉应用自定义工况，使其成为使用中预设
const userId = await page.evaluate(() => {
  const el = document.querySelector('select[aria-label="典型工况预设"]');
  return [...el.options].find((o) => o.textContent.includes('验证工况 60V→30V'))?.value;
});
await page.evaluate((v) => {
  const el = document.querySelector('select[aria-label="典型工况预设"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setter.call(el, v);
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, userId);
await new Promise((r) => setTimeout(r, 300));

// 重命名 + 删除
ok('再次打开管理弹窗', await clickAria('管理典型工况预设'));
await page.waitForFunction(() => document.body.innerText.includes('典型工况预设库'));
ok('悬停出现重命名按钮', await page.evaluate(() => {
  const btn = document.querySelector('[aria-label="重命名 验证工况 60V→30V"]');
  if (!btn) return false;
  btn.click();
  return true;
}));
ok('输入新名称', await page.evaluate(() => {
  const input = document.querySelector('input[aria-label="重命名预设"]');
  if (!input) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, '验证工况改名');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}));
await page.keyboard.press('Enter');
await new Promise((r) => setTimeout(r, 200));
ok('重命名生效', (await bodyText()).includes('验证工况改名'));

ok('点击删除按钮', await page.evaluate(() => {
  const btn = document.querySelector('[aria-label="删除 验证工况改名"]');
  if (!btn) return false;
  btn.click();
  return true;
}));
await page.waitForFunction(() => document.body.innerText.includes('确认删除该预设？'));
ok('确认删除', await clickButton('删除'));
await page.waitForFunction(() => document.body.innerText.includes('4 个预设'));
ok('删除后计数 4', true);
ok('删除使用中的预设后回到自定义工况', (await scenarioValue()) === '');

// 恢复出厂
ok('点击恢复出厂预设库', await clickButton('恢复出厂预设库'));
await page.waitForFunction(() => document.body.innerText.includes('覆盖当前预设库？'));
ok('确认覆盖', await clickButton('确认'));
await new Promise((r) => setTimeout(r, 1700));
ok('恢复出厂后计数 4', (await bodyText()).includes('4 个预设'));

// 编辑既有预设并保存
ok('选中出厂预设', await page.evaluate(() => {
  const items = [...document.querySelectorAll('div')].filter(
    (d) => d.textContent.trim().startsWith('48V→12V 2kW 四相 Buck') && d.className.includes('cursor-pointer'),
  );
  if (!items[0]) return false;
  items[0].click();
  return true;
}));
ok('修改描述', await setInputByLabel('描述（应用场景', '编辑验证描述'));
ok('保存修改按钮可用', await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === '保存修改' && !b.disabled,
  );
  if (!btn) return false;
  btn.click();
  return true;
}));
await new Promise((r) => setTimeout(r, 200));
ok('保存后出现已保存', (await bodyText()).includes('已保存'));
ok('关闭弹窗', await clickAria('关闭预设管理'));

ok('无页面 JS 错误', pageErrors.length === 0, pageErrors.join(' ; ').slice(0, 300));

await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);