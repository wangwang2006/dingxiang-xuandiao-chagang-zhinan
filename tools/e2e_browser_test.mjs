// 端到端浏览器回归：需要本地网站已启动（默认 http://127.0.0.1:8765/）。
// 自动启动无头 Chrome、执行检查、结束后关闭浏览器并清理临时 profile。
// 用法：node tools/e2e_browser_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';

const SITE = process.env.XD_URL || 'http://127.0.0.1:8765/';
const CHROME = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
].filter(Boolean).find(candidate => fs.existsSync(candidate));
if (!CHROME) {
  console.error('未找到 Chrome，请设置 CHROME_PATH');
  process.exit(2);
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const getText = url => new Promise((resolve, reject) => {
  const request = http.get(url, response => {
    let body = '';
    response.setEncoding('utf8');
    response.on('data', chunk => { body += chunk; });
    response.on('end', () => {
      if ((response.statusCode || 500) >= 400) reject(new Error(`HTTP ${response.statusCode}`));
      else resolve(body);
    });
  });
  request.setTimeout(2500, () => request.destroy(new Error('request timeout')));
  request.on('error', reject);
});
const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port;
    server.close(() => resolve(port));
  });
});

try {
  const html = await getText(SITE);
  if (!html.includes('选调罗盘')) throw new Error('返回页面不是选调罗盘');
} catch (error) {
  console.error(`本地网站不可访问：${SITE}（请先运行 启动网站.bat 或 server.py）`);
  process.exit(2);
}

const port = await freePort();
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'xd_e2e_'));
const child = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
  '--window-size=1440,1050', SITE
], { stdio: 'ignore', windowsHide: true });

let socket;
let failed = 0;
let checks = 0;
const exceptions = [];
const check = (name, condition, detail = '') => {
  checks++;
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!condition) failed++;
};

try {
  let page;
  for (let attempt = 0; attempt < 60 && !page; attempt++) {
    await sleep(250);
    try {
      const pages = JSON.parse(await getText(`http://127.0.0.1:${port}/json`));
      page = pages.find(item => item.type === 'page');
    } catch { /* 浏览器尚未就绪 */ }
  }
  if (!page) throw new Error('无头 Chrome 未提供可调试页面');

  socket = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails?.text || 'unknown exception');
    }
  };
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const ev = async expression => {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  const setValue = async (id, value, eventName) => {
    await ev(`(() => { const el = document.getElementById(${JSON.stringify(id)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event(${JSON.stringify(eventName)}, {bubbles:true})); })()`);
    await sleep(350);
  };
  const click = async id => {
    await ev(`document.getElementById(${JSON.stringify(id)}).click(); true`);
    await sleep(450);
  };
  const setHonors = async values => {
    await ev(`(() => {
      const keep = new Set(${JSON.stringify(values)});
      document.querySelectorAll('input[name="honor"]').forEach(el => { el.checked = keep.has(el.value); });
      document.getElementById('profileForm').dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(450);
  };
  const resetSeedView = async () => {
    await click('resetBtn');
    await sleep(150);
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1050, deviceScaleFactor: 1, mobile: false });
  await send('Page.reload', { ignoreCache: true });
  await sleep(2200);

  const base = await ev(`(() => ({
    hero: document.getElementById('heroCount').textContent,
    total: document.getElementById('catalogTotal').textContent,
    provinces: document.getElementById('catalogProvinceCount').textContent,
    seedRows: document.querySelectorAll('#jobsBody tr').length,
    seedSub: document.getElementById('resultSubtitle').textContent,
    firstId: document.querySelector('#jobsBody tr')?.dataset.id,
    poolCatalogActive: document.getElementById('poolCatalogBtn').classList.contains('active'),
    poolSeedActive: document.getElementById('poolSeedBtn').classList.contains('active'),
    seedToggleHidden: document.getElementById('seedExpandToggle').hidden,
    coverage: document.querySelectorAll('.coverage-item').length,
    coverageSummary: document.getElementById('coverageSummary').textContent.trim(),
    showAll: document.getElementById('showAllSeed').checked
  }))()`);
  check('总库6,522条、18个省级地区', base.hero === '6,522' && base.total === '6,522' && base.provinces === '18', JSON.stringify(base));
  const defaults = await ev(`({
    school: document.getElementById('school').value,
    degree: document.getElementById('degree').value,
    major: document.getElementById('major').value,
    targetYear: document.getElementById('targetYear').value,
    gender: document.querySelector('input[name="gender"]:checked')?.value,
    politics: document.getElementById('politics').value,
    cadre: document.getElementById('cadre').value,
    rank: document.getElementById('rank').value,
    honors: [...document.querySelectorAll('input[name="honor"]:checked')].map(el => el.value),
    military: document.getElementById('military').checked,
    legalA: document.getElementById('legalA').checked,
    legalC: document.getElementById('legalC').checked
  })`);
  check('默认画像：男、中山大学、物理学类本科、前10%、仅国家奖学金，其他条件保持原默认',
    defaults.school === '中山大学' && defaults.degree === 'bachelor' && defaults.major === '0702'
    && defaults.targetYear === '2028' && defaults.gender === 'male' && defaults.politics === 'party'
    && defaults.cadre === 'unknown' && defaults.rank === 'top10'
    && defaults.honors.length === 1 && defaults.honors[0] === 'national_scholarship'
    && defaults.military === false && defaults.legalA === false && defaults.legalC === false,
    JSON.stringify(defaults));
  check('主榜默认从总库筛出577个候选并取前50条，首条为GD-0003，保持相对分档',
    base.seedRows === 50 && base.poolCatalogActive && !base.poolSeedActive
    && base.firstId === 'GD-0003' && !base.showAll && base.seedToggleHidden
    && base.seedSub.includes('全国岗位总库')
    && base.seedSub.includes('577 个候选岗位') && base.seedSub.includes('结构化校验通过 491')
    && base.seedSub.includes('含待核项 86')
    && base.seedSub.includes('前 50 条') && base.seedSub.includes('冲刺 20 · 稳妥 15 · 保底 15')
    && base.seedSub.includes('前50条中 8 个含待核项'),
    JSON.stringify(base));
  check('默认主榜50行均来自总库，不混入P开头种子ID', await ev(`[...document.querySelectorAll('#jobsBody tr')].every(tr => !/^P\\d+$/.test(tr.dataset.id))`));
  const verifiedMajors = await ev(`(() => {
    const t = window.__COMPASS_TEST__;
    const find = id => SELECTION_CATALOG.jobs.find(job => job.id === id);
    const evaluation = id => t.evaluateCatalogJob(find(id), t.DEFAULT_PROFILE);
    const result = t.evaluateCatalogProfile(t.DEFAULT_PROFILE, SELECTION_CATALOG.jobs);
    return {
      excluded: ['GD-0014', 'HLJ-0007', 'HUN-0169', 'HUN-0124', 'SC-0298', 'XJ-0039', 'YN-0374', 'YN-0471'].every(id => !evaluation(id)),
      hunanScience: evaluation('HUN-0170')?.status,
      hunanScienceType: evaluation('HUN-0170')?.major.matchType,
      yunnanCorrection: evaluation('YN-0541')?.status,
      pending: result.candidates.filter(item => item.status === 'conditional').map(item => item.position.id).sort()
    };
  })()`);
  check('官方专业目录核实：广东信息电子/黑龙江法学/湖南工学/云南法医等明确剔除，湖南理学与云南更正条款核实通过；默认86条待核含北京、天津信息缺口',
    verifiedMajors.excluded && verifiedMajors.hunanScience === 'eligible' && verifiedMajors.hunanScienceType === 'official-category'
    && verifiedMajors.yunnanCorrection === 'eligible'
    && verifiedMajors.pending.length === 86
    && verifiedMajors.pending.includes('BJ-0125') && verifiedMajors.pending.includes('TJ-0004'),
    JSON.stringify(verifiedMajors));
  check('31省覆盖清单18已入库／13待补', base.coverage === 31 && base.coverageSummary === '18 / 31');
  const schoolScopeLinks = await ev(`({ csv: document.querySelectorAll('a[href="学校范围校验清单.csv"]').length, json: document.querySelectorAll('a[href="school-source-manifest.json"]').length })`);
  check('学校范围 SHA256 清单 CSV／JSON 入口可见', schoolScopeLinks.csv === 1 && schoolScopeLinks.json === 1, JSON.stringify(schoolScopeLinks));
  const ageReference = await ev(`(() => {
    const details = document.querySelector('.age-reference');
    return {
      exists: !!details,
      rows: details ? details.querySelectorAll('tbody tr').length : 0,
      summary: details ? details.querySelector('summary').textContent.trim() : '',
      text: details ? details.textContent : ''
    };
  })()`);
  check('年龄条件参考：7行，含2027/2028口径与不自动筛选提示', ageReference.exists && ageReference.rows === 7
    && ageReference.text.includes('2028届公告的年龄上限／出生日期通常相应顺延一年')
    && ageReference.text.includes('本工具不按出生日期自动筛选'), JSON.stringify({ rows: ageReference.rows, summary: ageReference.summary }));
  const profileGaps = await ev(`(() => {
    const t = window.__COMPASS_TEST__;
    const find = id => SELECTION_CATALOG.jobs.find(job => job.id === id);
    const withProfile = (id, patch) => {
      const result = t.evaluateCatalogJob(find(id), { ...t.DEFAULT_PROFILE, ...patch });
      return result ? result.status : 'excluded';
    };
    return {
      legalC: withProfile('YN-0471', { legalC: true }),
      bjTwoYears: withProfile('BJ-0125', { cadre: 'gte2' }),
      bjOneYear: withProfile('BJ-0125', { cadre: '1to2' }),
      legalCField: !!document.getElementById('legalC'),
      legalCDefault: document.getElementById('legalC').checked
    };
  })()`);
  check('个人信息缺口可定向解除：C证可解除云南2条，北京2年干部经历可解除，1–2年不满足2年要求',
    profileGaps.legalC === 'eligible' && profileGaps.bjTwoYears === 'eligible' && profileGaps.bjOneYear === 'excluded'
    && profileGaps.legalCField && profileGaps.legalCDefault === false,
    JSON.stringify(profileGaps));
  await ev(`document.getElementById('legalC').click(); true`);
  await sleep(450);
  const legalCUi = await ev(`({ subtitle: document.getElementById('resultSubtitle').textContent, legalC: document.getElementById('legalC').checked })`);
  check('勾选法律职业资格C证后，总库候选由577增至579（云南2条C证岗位恢复）',
    legalCUi.legalC && legalCUi.subtitle.includes('579 个候选岗位')
    && legalCUi.subtitle.includes('结构化校验通过 493') && legalCUi.subtitle.includes('含待核项 86'),
    JSON.stringify(legalCUi));
  await ev(`document.getElementById('legalC').click(); true`);
  await sleep(450);
  const quotaInfo = await ev(`({
    quotaTotal: document.getElementById('catalogQuotaTotal').textContent,
    quotaLabel: document.getElementById('catalogQuotaTotal').nextElementSibling.textContent.trim(),
    heroLabel: document.getElementById('heroCount').nextElementSibling.textContent.trim()
  })`);
  check('总库口径：合计计划10,797，与6,522条职位表记录分列', quotaInfo.quotaTotal === '10,797' && quotaInfo.quotaLabel === '合计计划' && quotaInfo.heroLabel === '已入库职位记录', JSON.stringify(quotaInfo));
  await sleep(500);
  const aiConfig = await ev(`fetch('/api/config', {cache:'no-store'}).then(response => response.json())`);
  const aiPanel = await ev(`({
    panel: !!document.getElementById('aiPanel'),
    status: document.getElementById('aiStatus').textContent,
    statusClass: document.getElementById('aiStatus').className,
    settingsHidden: document.getElementById('aiSettings').hidden,
    consent: document.getElementById('aiConsent').checked,
    generateLabel: document.getElementById('aiGenerateBtn').textContent.trim()
  })`);
  check('AI辅助解读面板可见，配置状态与 /api/config 一致，默认不勾选知情同意',
    aiPanel.panel && aiPanel.consent === false && aiPanel.generateLabel.includes('生成')
    && ((aiConfig.serverConfigured && aiPanel.status.includes('服务端已配置') && aiPanel.settingsHidden && aiPanel.statusClass.includes('ok'))
      || (!aiConfig.serverConfigured && aiPanel.status.includes('尚未配置') && !aiPanel.settingsHidden && aiPanel.statusClass.includes('warn'))),
    JSON.stringify({ config: aiConfig, panel: aiPanel }));
  const aiPayload = await ev(`(() => {
    const payload = window.__COMPASS_TEST__.buildAiPayload();
    return {
      jobs: payload.jobs.length,
      first: payload.jobs[0],
      profile: payload.profile,
      pool: payload.pool,
      matchedCount: payload.matchedCount,
      hasApiKey: 'apiKey' in payload,
      keys: Object.keys(payload)
    };
  })()`);
  check('AI请求只带当前榜单前10条总库推荐岗位与画像摘要，不直接携带API密钥或完整总库',
    aiPayload.jobs === 10 && aiPayload.first.rank === 1 && aiPayload.first.code === '19900012791003'
    && aiPayload.profile.school === '中山大学' && aiPayload.profile.major.includes('物理学类')
    && !aiPayload.hasApiKey && aiPayload.matchedCount === 577
    && aiPayload.keys.includes('pool') && aiPayload.keys.includes('profile') && aiPayload.keys.includes('jobs')
    && 'education' in aiPayload.first && 'majorUndergrad' in aiPayload.first
    && aiPayload.profile.legalC === false
    && aiPayload.pool === 'catalog',
    JSON.stringify({ jobs: aiPayload.jobs, first: aiPayload.first.code, profile: aiPayload.profile, matched: aiPayload.matchedCount, keys: aiPayload.keys }));
  await click('aiGenerateBtn');
  const aiConsentFeedback = await ev(`document.getElementById('aiFeedback').textContent`);
  check('AI生成前必须勾选知情同意，未勾选不会发起请求', aiConsentFeedback.includes('请先勾选知情同意'), aiConsentFeedback);
  await click('aiClearOutputBtn');
  await ev(`document.querySelector('#jobsBody tr').click(); true`);
  await sleep(450);
  const catalogModal = await ev(`({
    kicker: document.querySelector('#modalContent .modal-kicker')?.textContent || '',
    text: document.getElementById('modalContent').innerText,
    hasRaw: !!document.querySelector('#modalContent .modal-raw'),
    hasSource: !!document.querySelector('#modalContent .modal-source')
  })`);
  check('总库推荐详情：展示序位、规则初筛逐项结果、职位表原文摘要与来源，并说明相对分档',
    catalogModal.kicker.includes('总库推荐榜第 1 位')
    && catalogModal.text.includes('规则初筛逐项结果')
    && catalogModal.text.includes('职位表原文（摘要）')
    && catalogModal.text.includes('学历要求') && catalogModal.text.includes('本科专业要求')
    && catalogModal.text.includes('信息来源（可回到原始附件）')
    && catalogModal.text.includes('结构化校验通过')
    && catalogModal.text.includes('冲／稳／保为相对分档，不是官方评价或录取概率')
    && catalogModal.hasRaw && catalogModal.hasSource,
    JSON.stringify({ kicker: catalogModal.kicker, hasRaw: catalogModal.hasRaw, hasSource: catalogModal.hasSource }));
  await click('modalClose');
  const yunnanIncrement = await ev(`(() => {
    const jobs = SELECTION_CATALOG.jobs.filter(job => job.province === '云南');
    const e = jobs.filter(job => job.category === 'E');
    const counts = school => {
      const out = { pass: 0, fail: 0, unknown: 0 };
      for (const job of jobs) {
        const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, school);
        out[key] = (out[key] || 0) + 1;
      }
      return out;
    };
    return {
      total: jobs.length,
      plans: jobs.reduce((sum, job) => sum + Number(job.quotaNum || 0), 0),
      e: e.length,
      ePlans: e.reduce((sum, job) => sum + Number(job.quotaNum || 0), 0),
      tsinghua: counts('清华大学'),
      zhongda: counts('中山大学')
    };
  })()`);
  check('云南清华版E类36条/43个计划：清华860条可报；中大官方版仅824条、E类36条明确不在计划内',
    yunnanIncrement.total === 860 && yunnanIncrement.plans === 1400
    && yunnanIncrement.e === 36 && yunnanIncrement.ePlans === 43
    && yunnanIncrement.tsinghua.pass === 860 && yunnanIncrement.tsinghua.fail === 0 && yunnanIncrement.tsinghua.unknown === 0
    && yunnanIncrement.zhongda.pass === 824 && yunnanIncrement.zhongda.fail === 36 && yunnanIncrement.zhongda.unknown === 0,
    JSON.stringify(yunnanIncrement));

  await click('catalogGenderProfile');
  check('性别初筛：男性画像筛出5,429条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 5,429 条');
  await click('catalogGenderProfile');

  await click('catalogPoliticsProfile');
  await setValue('politics', 'league', 'change');
  check('政治面貌初筛：团员画像筛出4,052条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 4,052 条');
  await setValue('politics', 'party', 'change');
  await click('catalogPoliticsProfile');

  await click('catalogRankProfile');
  check('排名初筛：本科前10%满足江苏132条本科前50%门槛，仍筛出6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await setValue('rank', 'bottom50', 'change');
  check('排名初筛：江苏132条本科前50%门槛，后50%筛出6,390条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,390 条');
  await setValue('catalogProvince', '江苏', 'change');
  check('排名初筛：江苏132条均要求本科前50%，后50%筛出0条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 0 条');
  await setValue('catalogProvince', 'all', 'change');
  await setValue('rank', 'top10', 'change');
  await click('catalogRankProfile');

  const legal = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs) {
      const key = window.__COMPASS_TEST__.legalARequirement(job);
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('法律A证条款分类：308条硬性／17条法学专业附加／6条优先', legal.required_A === 308 && legal.conditional_A === 17 && legal.preferred_A === 6, JSON.stringify(legal));

  await click('catalogLegalAProfile');
  check('法律A证初筛：未持A证筛出6,214条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,214 条');
  await setValue('catalogProvince', '北京', 'change');
  check('法律A证初筛：北京剔除15条硬性后保留302条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 302 条');
  await setValue('catalogSearch', '219900101', 'input');
  const conditionalRow = await ev(`({ count: document.getElementById('catalogCount').textContent, rows: document.querySelectorAll('#catalogBody tr').length })`);
  check('法学专业附加A证条件保留待核（北京219900101）', conditionalRow.count === '筛出 1 条' && conditionalRow.rows === 1, JSON.stringify(conditionalRow));
  await setValue('catalogSearch', '', 'input');
  await setValue('catalogProvince', '上海', 'change');
  check('法律A证初筛：上海剔除19条硬性后保留216条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 216 条');
  await setValue('catalogSearch', '27010055', 'input');
  const preferredRow = await ev(`({ count: document.getElementById('catalogCount').textContent, rows: document.querySelectorAll('#catalogBody tr').length })`);
  check('A证优先岗位不被误删（上海27010055）', preferredRow.count === '筛出 1 条' && preferredRow.rows === 1, JSON.stringify(preferredRow));
  await setValue('catalogSearch', '', 'input');
  await setValue('catalogProvince', 'all', 'change');
  await ev(`document.getElementById('legalA').click(); true`);
  await sleep(450);
  check('填写已取得A证后法律A证初筛恢复6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await ev(`document.getElementById('legalA').click(); true`);
  await sleep(450);
  check('取消A证后法律A证初筛回到6,214条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,214 条');
  await click('catalogLegalAProfile');
  check('关闭法律A证初筛恢复6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');

  const altCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs) {
      const key = window.__COMPASS_TEST__.anhuiAlternativeRequirement(job);
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('安徽择一条款分类：115条三选一／86条党员加二选一／1条本硕混合', altCounts.party_or_cadre_or_honor === 115 && altCounts.party_and_cadre_or_honor === 86 && altCounts.degree_mixed === 1, JSON.stringify(altCounts));

  await click('catalogAlternativeProfile');
  check('党员形象开启择一初筛仍为6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await setValue('politics', 'league', 'change');
  await setValue('cadre', 'none', 'change');
  await setHonors([]);
  check('团员无干部经历且无荣誉：筛出6,320条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,320 条');
  await setValue('catalogProvince', '安徽', 'change');
  check('团员无干部经历且无荣誉：安徽仅保留4条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 4 条');
  await setValue('catalogProvince', 'all', 'change');
  await setValue('cadre', 'lt1', 'change');
  check('团员仅有不足1学年干部经历：筛出6,436条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,436 条');
  await setValue('catalogProvince', '安徽', 'change');
  check('团员仅有不足1学年干部经历：安徽保留120条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 120 条');
  await setValue('catalogProvince', 'all', 'change');
  await setValue('politics', 'party', 'change');
  await setValue('cadre', 'none', 'change');
  await setHonors(['scholarship_first']);
  check('党员且无干部经历、有校级奖学金：恢复6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await setHonors(['college_honor']);
  check('仅院系级荣誉不计入校级及以上表彰：筛出6,436条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,436 条');
  await resetSeedView();
  check('重置画像后党员默认画像仍为6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await click('catalogAlternativeProfile');
  check('关闭党员／干部／表彰初筛恢复6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');

  const cadreCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs) {
      const key = window.__COMPASS_TEST__.cadreDurationRequirement(job);
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('干部任职时长条款：江苏132条（名校优生106＋乡镇26）与北京2年经历1条', cadreCounts.cadre_1year === 132 && cadreCounts.cadre_2year === 1, JSON.stringify(cadreCounts));
  await click('catalogCadreDurationProfile');
  check('干部任职时长初筛：时长待核不误剔除，仍为6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await setValue('cadre', 'none', 'change');
  check('干部任职时长初筛：无经历剔除江苏132条和北京1条，筛出6,389条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,389 条');
  await setValue('catalogProvince', '江苏', 'change');
  check('干部任职时长初筛：江苏乡镇岗位也要求满1学年，无经历筛出0条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 0 条');
  await setValue('catalogProvince', 'all', 'change');
  await setValue('cadre', 'lt1', 'change');
  check('干部任职时长初筛：不足1学年仍剔除133条，筛出6,389条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,389 条');
  await setValue('cadre', '1to2', 'change');
  check('干部任职时长初筛：满1学年未满2年只保留北京2年岗位，筛出6,521条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,521 条');
  await setValue('cadre', 'unknown', 'change');
  check('干部任职时长初筛：切回时长待核仍保留6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await click('catalogCadreDurationProfile');
  check('关闭干部任职时长初筛恢复6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');

  const schoolCounts = await ev(`(() => {
    const schools = ['中山大学', '清华大学', '北京理工大学', '华南理工大学', '吉林大学', '华东师范大学', '东北大学', '华中科技大学', '北京大学', '中国科学技术大学', '武汉大学', '东南大学'];
    const out = {};
    for (const school of schools) {
      const counts = { pass: 0, fail: 0, unknown: 0 };
      for (const job of SELECTION_CATALOG.jobs) {
        const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, school);
        counts[key] = (counts[key] || 0) + 1;
      }
      out[school] = counts;
    }
    return out;
  })()`);
  check('院校范围分类：中大6,298/186/38；清华6,443/41/38；北理5,152/184/1,186；华南理工4,880/250/1,392；吉林6,233/251/38；华东师大4,892/238/1,392；东北4,252/878/1,392；华中科大5,242/94/1,186；北大5,290/46/1,186；中科大4,887/89/1,546；武大5,252/84/1,186；东南5,255/81/1,186',
    schoolCounts['中山大学'].pass === 6298 && schoolCounts['中山大学'].fail === 186 && schoolCounts['中山大学'].unknown === 38
    && schoolCounts['清华大学'].pass === 6443 && schoolCounts['清华大学'].fail === 41 && schoolCounts['清华大学'].unknown === 38
    && schoolCounts['北京理工大学'].pass === 5152 && schoolCounts['北京理工大学'].fail === 184 && schoolCounts['北京理工大学'].unknown === 1186
    && schoolCounts['华南理工大学'].pass === 4880 && schoolCounts['华南理工大学'].fail === 250 && schoolCounts['华南理工大学'].unknown === 1392
    && schoolCounts['吉林大学'].pass === 6233 && schoolCounts['吉林大学'].fail === 251 && schoolCounts['吉林大学'].unknown === 38
    && schoolCounts['华东师范大学'].pass === 4892 && schoolCounts['华东师范大学'].fail === 238 && schoolCounts['华东师范大学'].unknown === 1392
    && schoolCounts['东北大学'].pass === 4252 && schoolCounts['东北大学'].fail === 878 && schoolCounts['东北大学'].unknown === 1392
    && schoolCounts['华中科技大学'].pass === 5242 && schoolCounts['华中科技大学'].fail === 94 && schoolCounts['华中科技大学'].unknown === 1186
    && schoolCounts['北京大学'].pass === 5290 && schoolCounts['北京大学'].fail === 46 && schoolCounts['北京大学'].unknown === 1186
    && schoolCounts['中国科学技术大学'].pass === 4887 && schoolCounts['中国科学技术大学'].fail === 89 && schoolCounts['中国科学技术大学'].unknown === 1546
    && schoolCounts['武汉大学'].pass === 5252 && schoolCounts['武汉大学'].fail === 84 && schoolCounts['武汉大学'].unknown === 1186
    && schoolCounts['东南大学'].pass === 5255 && schoolCounts['东南大学'].fail === 81 && schoolCounts['东南大学'].unknown === 1186,
    JSON.stringify(schoolCounts));
  const tibetEligibility = await ev(`(() => {
    const jobs = SELECTION_CATALOG.jobs.filter(job => job.province === '西藏');
    const schools = SELECTION_DATA.universities.map(university => university.name);
    const pass = [], fail = [], other = [];
    for (const school of schools) {
      const counts = { pass: 0, fail: 0, unknown: 0 };
      for (const job of jobs) {
        const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, school);
        counts[key] = (counts[key] || 0) + 1;
      }
      if (counts.pass === 50 && counts.fail === 0) pass.push(school);
      else if (counts.fail === 50 && counts.pass === 0) fail.push(school);
      else other.push(school);
    }
    return { total: jobs.length, pass, fail, other, official40: window.__COMPASS_TEST__.XZ_2027_OFFICIAL_40.length };
  })()`);
  check('西藏官方40所名单：29所985可报50条、10所985不可报50条（中大/吉大/东北/华东师大/华南理工不在名单）',
    tibetEligibility.total === 50 && tibetEligibility.official40 === 40
    && tibetEligibility.pass.length === 29 && tibetEligibility.fail.length === 10 && tibetEligibility.other.length === 0
    && ['中山大学', '吉林大学', '东北大学', '华东师范大学', '华南理工大学'].every(school => tibetEligibility.fail.includes(school))
    && ['清华大学', '北京大学', '北京理工大学', '华中科技大学', '中国科学技术大学'].every(school => tibetEligibility.pass.includes(school)),
    JSON.stringify(tibetEligibility));
  const jluScopes = await ev(`(() => {
    const countProvince = province => {
      const counts = { pass: 0, fail: 0, unknown: 0 };
      for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === province)) {
        const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '吉林大学');
        counts[key] = (counts[key] || 0) + 1;
      }
      return counts;
    };
    return { yunnan: countProvince('云南'), shanxi: countProvince('山西') };
  })()`);
  check('吉林大学云南824条、山西288条可报（云南E类36条按吉大官方版不在计划内）',
    jluScopes.yunnan.pass === 824 && jluScopes.yunnan.fail === 36 && jluScopes.yunnan.unknown === 0
    && jluScopes.shanxi.pass === 288 && jluScopes.shanxi.fail === 0 && jluScopes.shanxi.unknown === 0,
    JSON.stringify(jluScopes));
  const newSchoolScopes = await ev(`(() => {
    const out = {};
    const countProvince = (province, school) => {
      const counts = { pass: 0, fail: 0, unknown: 0 };
      for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === province)) {
        const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, school);
        counts[key] = (counts[key] || 0) + 1;
      }
      return counts;
    };
    out.shanxiTsinghua = countProvince('山西', '清华大学');
    for (const school of ['清华大学', '中山大学', '北京理工大学', '华中科技大学', '吉林大学']) {
      out['安徽-' + school] = countProvince('安徽', school);
    }
    return out;
  })()`);
  check('山西院校范围：清华大学288条全部可报',
    newSchoolScopes.shanxiTsinghua.pass === 288 && newSchoolScopes.shanxiTsinghua.fail === 0 && newSchoolScopes.shanxiTsinghua.unknown === 0,
    JSON.stringify(newSchoolScopes.shanxiTsinghua));
  check('安徽院校范围：清华A/B/C/T全部206条可报；中大/北理/华科/吉大A/B/C 205条可报、T类1条不可报',
    newSchoolScopes['安徽-清华大学'].pass === 206 && newSchoolScopes['安徽-清华大学'].fail === 0
    && ['中山大学', '北京理工大学', '华中科技大学', '吉林大学'].every(school =>
      newSchoolScopes['安徽-' + school].pass === 205 && newSchoolScopes['安徽-' + school].fail === 1
      && newSchoolScopes['安徽-' + school].unknown === 0),
    JSON.stringify(newSchoolScopes));
  const anhuiAGroup = await ev(`(() => {
    const out = {};
    for (const school of ['北京大学', '中国科学技术大学', '武汉大学', '东南大学']) {
      const counts = { pass: 0, fail: 0, unknown: 0 };
      for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '安徽')) {
        const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, school);
        counts[key] = (counts[key] || 0) + 1;
      }
      out[school] = counts;
    }
    return out;
  })()`);
  check('安徽A组四校官网公告：北京大学/中国科学技术大学/武汉大学/东南大学均可报A/B/C/T全部206条',
    ['北京大学', '中国科学技术大学', '武汉大学', '东南大学'].every(school =>
      anhuiAGroup[school].pass === 206 && anhuiAGroup[school].fail === 0 && anhuiAGroup[school].unknown === 0),
    JSON.stringify(anhuiAGroup));
  const tianjinCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '天津')) {
      const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '中山大学');
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('天津院校范围：81条全国双一流岗位可报／17条天津市一流学科岗位不可报', tianjinCounts.pass === 81 && tianjinCounts.fail === 17, JSON.stringify(tianjinCounts));
  const xinjiangCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '新疆')) {
      const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '中山大学');
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('新疆院校范围：349条岗位对985全部可报', xinjiangCounts.pass === 349, JSON.stringify(xinjiangCounts));
  const ningxiaCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '宁夏')) {
      const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '中山大学');
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('宁夏院校范围：186条含类别1岗位可报／3条仅类别4岗位不可报', ningxiaCounts.pass === 186 && ningxiaCounts.fail === 3, JSON.stringify(ningxiaCounts));
  const beijingCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '北京')) {
      const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '中山大学');
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('北京院校范围：定向选调317条对985全部可报', beijingCounts.pass === 317, JSON.stringify(beijingCounts));
  const shandongCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '山东')) {
      const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '中山大学');
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('山东院校范围：第二批定向238条对985全部可报', shandongCounts.pass === 238, JSON.stringify(shandongCounts));
  const shanxiCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '山西')) {
      const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '中山大学');
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('山西院校范围：面向中山大学专场288条全部可报', shanxiCounts.pass === 288, JSON.stringify(shanxiCounts));
  const zjShortageCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '浙江' && job.category === '2027年度浙江省定向紧缺专业选调职位计划表')) {
      const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '中山大学');
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('浙江定向紧缺：中山大学2条通过／66条明确不可报／38条待核', zjShortageCounts.pass === 2 && zjShortageCounts.fail === 66 && zjShortageCounts.unknown === 38, JSON.stringify(zjShortageCounts));
  const zjConcurrentCounts = await ev(`(() => {
    const counts = {};
    for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '浙江' && ['同时面向5所政法大学', '市直机关同时面向15所省内高校'].includes(job.category))) {
      const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, '中山大学');
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  })()`);
  check('浙江同时面向类别：中山大学106条全部通过', zjConcurrentCounts.pass === 106 && !zjConcurrentCounts.fail, JSON.stringify(zjConcurrentCounts));
  const sichuanCounts = await ev(`(() => {
    const out = {};
    for (const school of ['清华大学', '中国科学技术大学']) {
      const counts = { pass: 0, fail: 0, unknown: 0 };
      for (const job of SELECTION_CATALOG.jobs.filter(job => job.province === '四川')) {
        const key = window.__COMPASS_TEST__.catalogSchoolEligibility(job, school);
        counts[key] = (counts[key] || 0) + 1;
      }
      out[school] = counts;
    }
    return out;
  })()`);
  check('四川院校范围：清华360条可报／中科大360条待核', sichuanCounts['清华大学'].pass === 360 && sichuanCounts['中国科学技术大学'].unknown === 360, JSON.stringify(sichuanCounts));
  await click('catalogSchoolProfile');
  check('院校初筛：中山大学筛出6,336条（已剔除云南E类36条）', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,336 条');
  const schoolSummary = await ev(`document.getElementById('catalogSchoolSummary').textContent`);
  check('院校范围统计：中山大学6,298可报／186不可报／38待核', schoolSummary.includes('已核可报 6,298 条') && schoolSummary.includes('明确不可报 186 条') && schoolSummary.includes('待核 38 条'), schoolSummary);
  await setValue('catalogProvince', '江苏', 'change');
  check('院校初筛：江苏保留119条（132减13条类别II）', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 119 条');
  await setValue('catalogProvince', '安徽', 'change');
  check('院校初筛：安徽保留205条（206减1条T类）', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 205 条');
  await setValue('catalogProvince', 'all', 'change');
  await setValue('school', '清华大学', 'change');
  check('清华大学院校初筛：筛出6,481条（剔除已核实不可报41条）', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,481 条');
  const schoolSummary2 = await ev(`document.getElementById('catalogSchoolSummary').textContent`);
  check('清华院校统计：6,443可报／41不可报／38待核', schoolSummary2.includes('已核可报 6,443 条') && schoolSummary2.includes('明确不可报 41 条') && schoolSummary2.includes('待核 38 条'), schoolSummary2);
  await setValue('catalogProvince', '江苏', 'change');
  check('清华院校范围：江苏保留119条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 119 条');
  await setValue('catalogProvince', 'all', 'change');
  await setValue('school', '北京理工大学', 'change');
  check('北京理工大学院校初筛：筛出6,338条（剔除已核实不可报184条）', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,338 条');
  const schoolSummary3 = await ev(`document.getElementById('catalogSchoolSummary').textContent`);
  check('北理院校统计：5,152可报／184不可报／1,186待核', schoolSummary3.includes('已核可报 5,152 条') && schoolSummary3.includes('明确不可报 184 条') && schoolSummary3.includes('待核 1,186 条'), schoolSummary3);
  await setValue('school', '东北大学', 'change');
  check('东北大学院校初筛：筛出5,644条（剔除已核实不可报878条）', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 5,644 条');
  const schoolSummary4 = await ev(`document.getElementById('catalogSchoolSummary').textContent`);
  check('东北大学院校统计：4,252可报／878不可报／1,392待核', schoolSummary4.includes('已核可报 4,252 条') && schoolSummary4.includes('明确不可报 878 条') && schoolSummary4.includes('待核 1,392 条'), schoolSummary4);
  await setValue('school', '中山大学', 'change');
  check('切回中山大学：维持6,336条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,336 条');
  await resetSeedView();
  check('重置画像后院校初筛仍为6,336条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,336 条');
  await click('catalogSchoolProfile');
  check('关闭院校初筛恢复6,522条', (await ev(`document.getElementById('catalogSchoolProfile').checked === false && document.getElementById('catalogCount').textContent === '筛出 6,522 条'`)) === true);

  const zjMapping = await ev(`(() => {
    const mapping = window.__COMPASS_TEST__.ZJ_SHORTAGE_MAJOR_SCHOOLS;
    return {
      keys: Object.keys(mapping),
      mathHasZhongda: mapping['0701'].includes('中山大学'),
      physicsHasZhongda: mapping['0702'].includes('中山大学'),
      physicsCount: mapping['0702'].length
    };
  })()`);
  check('浙江定向紧缺专业映射：7类，数学含中大、物理不含中大', zjMapping.keys.length === 7 && zjMapping.mathHasZhongda && !zjMapping.physicsHasZhongda && zjMapping.physicsCount === 8, JSON.stringify(zjMapping));
  await click('catalogZJShortageProfile');
  check('浙江定向紧缺学校＋专业：中大物理剔除38条，筛出6,484条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,484 条');
  const zjSummary = await ev(`document.getElementById('catalogZJShortageSummary').textContent`);
  check('浙江定向紧缺汇总：中大物理38条不符合', zjSummary.includes('38条中符合 0 条') && zjSummary.includes('不符合 38 条'), zjSummary);
  await setValue('catalogProvince', '浙江', 'change');
  check('浙江定向紧缺学校＋专业：浙江保留689条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 689 条');
  await setValue('catalogProvince', 'all', 'change');
  await setValue('major', '0701', 'change');
  check('数学类在附件6名单：38条通过，恢复6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await setValue('major', '0809', 'change');
  check('未接入专业类（计算机类）：38条待核，仍为6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');
  await setValue('major', '0702', 'change');
  check('切回物理学：6,484条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,484 条');
  await click('catalogSchoolProfile');
  check('院校初筛与学校＋专业核对双开：中大物理6,298条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,298 条');
  await click('catalogZJShortageProfile');
  check('关闭学校＋专业核对：仅院校初筛6,336条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,336 条');
  await click('catalogSchoolProfile');
  check('关闭院校初筛恢复6,522条', (await ev(`document.getElementById('catalogCount').textContent`)) === '筛出 6,522 条');

  await ev(`document.querySelector('#catalogQuickFilters button[data-q="学生干部"]').click(); true`);
  await sleep(350);
  const quick = await ev(`({ value: document.getElementById('catalogSearch').value, count: document.getElementById('catalogCount').textContent })`);
  check('常用条件快捷词：学生干部命中821条', quick.value === '学生干部' && quick.count === '筛出 821 条', JSON.stringify(quick));
  await ev(`document.querySelector('#catalogQuickFilters button[data-q="学生干部"]').click(); true`);
  await sleep(350);
  await setValue('catalogSearch', '', 'input');

  await click('poolSeedBtn');
  const seedView = await ev(`({
    rows: document.querySelectorAll('#jobsBody tr').length,
    firstId: document.querySelector('#jobsBody tr')?.dataset.id,
    sub: document.getElementById('resultSubtitle').textContent,
    seedActive: document.getElementById('poolSeedBtn').classList.contains('active'),
    toggleHidden: document.getElementById('seedExpandToggle').hidden
  })`);
  check('切换到种子核验：默认前50条、首条P01、匹配85条，扩展开关恢复可见',
    seedView.rows === 50 && seedView.firstId === 'P01' && seedView.seedActive && !seedView.toggleHidden
    && seedView.sub.includes('已核实种子库共匹配 85 个岗位') && seedView.sub.includes('前 50 个展示'),
    JSON.stringify(seedView));
  await click('showAllSeed');
  const expanded = await ev(`({ rows: document.querySelectorAll('#jobsBody tr').length, shown: document.getElementById('statShown').textContent, sub: document.getElementById('resultSubtitle').textContent })`);
  check('扩展备选池：展开85条', expanded.rows === 85 && expanded.shown === '85' && expanded.sub.includes('已展开全部 85 条'), JSON.stringify(expanded));
  await setValue('searchInput', '27010194', 'input');
  const found = await ev(`({ rows: document.querySelectorAll('#jobsBody tr').length, code: document.querySelector('#jobsBody tr td:nth-child(5)')?.textContent.trim() })`);
  check('扩展备选池：可搜索P59', found.rows === 1 && found.code === '27010194', JSON.stringify(found));
  await ev(`document.querySelector('#jobsBody tr').click(); true`);
  await sleep(450);
  const modalText = await ev(`document.getElementById('modalContent').innerText`);
  check('扩展备选池：P59详情显示优先项', modalText.includes('优先条件（不影响资格与排序）') && modalText.includes('土木、水利、环境、城市管理、城乡规划、风景园林等专业优先'));
  await click('modalClose');
  await setValue('searchInput', '', 'input');
  await click('poolCatalogBtn');
  const catalogRestored = await ev(`({
    rows: document.querySelectorAll('#jobsBody tr').length,
    firstId: document.querySelector('#jobsBody tr')?.dataset.id,
    catalogActive: document.getElementById('poolCatalogBtn').classList.contains('active'),
    toggleHidden: document.getElementById('seedExpandToggle').hidden,
    sub: document.getElementById('resultSubtitle').textContent
  })`);
  check('切回总库推荐：恢复前50条、首条GD-0003，扩展开关隐藏',
    catalogRestored.rows === 50 && catalogRestored.firstId === 'GD-0003'
    && catalogRestored.catalogActive && catalogRestored.toggleHidden
    && catalogRestored.sub.includes('577 个候选岗位'),
    JSON.stringify(catalogRestored));

  const csv = await ev(`(() => {
    const t = window.__COMPASS_TEST__.buildCatalogCSV(SELECTION_CATALOG.jobs.slice(0, 2));
    const lines = t.replace(/^\\uFEFF/, '').split('\\r\\n');
    const header = lines[0].replace(/^"|"$/g, '').split('","');
    const injection = window.__COMPASS_TEST__.buildCatalogCSV([{ province: '测试', unit: '=1+1', title: 'a"b' }]).replace(/^\\uFEFF/, '').split('\\r\\n')[1];
    return { bom: t.charCodeAt(0) === 0xFEFF, lines: lines.length, columns: header.length, first: lines[1].startsWith('"上海"'), injection };
  })()`);
  check('CSV构建：BOM／19列／两行数据', csv.bom && csv.lines === 3 && csv.columns === 19 && csv.first, JSON.stringify({ bom: csv.bom, lines: csv.lines, columns: csv.columns }));
  check('CSV构建：公式注入置于单引号内', csv.injection.includes("'=1+1") && csv.injection.includes('a""b'));

  await resetSeedView();
  const reset = await ev(`({ rows: document.querySelectorAll('#jobsBody tr').length, showAll: document.getElementById('showAllSeed').checked, total: document.getElementById('catalogCount').textContent, firstId: document.querySelector('#jobsBody tr')?.dataset.id, poolCatalog: document.getElementById('poolCatalogBtn').classList.contains('active'), rank: document.getElementById('rank').value, honors: [...document.querySelectorAll('input[name="honor"]:checked')].map(el => el.value) })`);
  check('重置后回到默认总库50条（首条GD-0003）与全部6,522条，并恢复前10%、仅国家奖学金', reset.rows === 50 && !reset.showAll && reset.total === '筛出 6,522 条' && reset.firstId === 'GD-0003' && reset.poolCatalog && reset.rank === 'top10' && reset.honors.length === 1 && reset.honors[0] === 'national_scholarship', JSON.stringify(reset));

  check('页面未产生未捕获JavaScript异常', exceptions.length === 0, exceptions.join(' | '));

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 1000, deviceScaleFactor: 1, mobile: true });
  await send('Page.reload', { ignoreCache: true });
  await sleep(1800);
  const mobile = await ev(`(() => ({ docSW: document.documentElement.scrollWidth, client: document.documentElement.clientWidth, coverage: document.querySelectorAll('.coverage-item').length, poolWidth: document.querySelector('.pool-switch').getBoundingClientRect().width, labels: [...document.querySelectorAll('.catalog-profile-filter')].map(el => ({ text: el.textContent.trim(), width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height })) }))()`);
  check('移动端无整页横向溢出、总库／种子切换与8个画像开关可见、覆盖台账31项', mobile.docSW <= mobile.client && mobile.coverage === 31 && mobile.poolWidth > 250 && mobile.labels.length === 8 && mobile.labels.every(label => label.width > 300 && label.height > 15), JSON.stringify(mobile));
} catch (error) {
  console.error('E2E ERROR', error?.stack || error);
  failed++;
} finally {
  try { socket?.close(); } catch { /* ignore */ }
  await sleep(150);
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
  }
  await sleep(250);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); } catch { /* ignore */ }
}

console.log(failed ? `\nFAILED ${failed} OF ${checks} E2E CHECKS` : `\nALL ${checks} E2E BROWSER CHECKS PASSED`);
process.exit(failed ? 1 : 0);
