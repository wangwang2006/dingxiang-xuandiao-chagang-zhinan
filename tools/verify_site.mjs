// 可重复执行的站点数据校验；不联网、不修改交付文件。
// 用法：node tools/verify_site.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
let skipped = 0;
const check = (name, condition, detail = '') => {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!condition) failed++;
};
const skip = (name, detail = '') => {
  console.log(`SKIP ${name}${detail ? ` — ${detail}` : ''}`);
  skipped++;
};
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const loadWindow = (file, name) => {
  const context = { window: {} };
  vm.runInNewContext(read(file), context, { filename: file });
  return context.window[name];
};
const attachmentsRoot = path.join(ROOT, '..', '附件');
const hasArchiveEvidence = fs.existsSync(path.join(attachmentsRoot, '核实依据_页面留档'));
const hasRawAttachments = fs.existsSync(path.join(attachmentsRoot, '原始下载'));

const data = loadWindow('data.js', 'SELECTION_DATA');
const catalog = loadWindow('catalog.js', 'SELECTION_CATALOG');
const coverage = loadWindow('coverage.js', 'SELECTION_COVERAGE');
const html = read('index.html');
const jobs = catalog.jobs;
const meta = catalog.meta;

check('种子岗位库仍为85条', data.meta.verifiedCount === 85 && data.positions.length === 85, `${data.positions.length}`);
check('高校39所 / 专业类92个', data.universities.length === 39 && data.majors.length === 92, `${data.universities.length}/${data.majors.length}`);
check('总库6,522条 / 18个省级地区', jobs.length === 6522 && meta.totalRows === 6522 && meta.ingestedProvinces.length === 18);
check('总库ID唯一', new Set(jobs.map(job => job.id)).size === jobs.length);
check('总库计数、来源汇总与岗位数一致',
  Object.values(meta.counts).reduce((a, b) => a + b, 0) === jobs.length
  && catalog.sources.reduce((sum, source) => sum + Number(source.rows || 0), 0) === jobs.length,
  `${Object.values(meta.counts).reduce((a, b) => a + b, 0)}/${catalog.sources.reduce((sum, source) => sum + Number(source.rows || 0), 0)}`
);
check('每条岗位均有单位、标题、代码/序号、来源、名额',
  jobs.every(job => job.unit && job.title && String(job.code ?? '').trim() && job.source && Number(job.quotaNum) > 0)
);
const educationCount = text => jobs.filter(job => {
  const edu = String(job.education || '');
  return text === 'bachelor'
    ? edu.includes('本科') && !edu.includes('研究生（专业栏未列本科）')
    : /硕士|博士|研究生/.test(edu) || /本科(?:及以上|以上)/.test(edu);
}).length;
check('本科可报/研究生可报口径固定为3,929 / 5,970', educationCount('bachelor') === 3929 && educationCount('master') === 5970,
  `${educationCount('bachelor')}/${educationCount('master')}`);

const sichuan = jobs.filter(job => job.province === '四川');
const adjustment = (meta.adjustments || []).find(item => item.province === '四川');
check('四川有效岗位360条 / 690人', sichuan.length === 360 && sichuan.reduce((sum, job) => sum + job.quotaNum, 0) === 690);
check('四川官方调整台账完整', adjustment?.originalPositions === 372 && adjustment?.originalQuota === 705
  && adjustment?.canceledPositions === 12 && adjustment?.canceledQuota === 14
  && adjustment?.reducedPositions === 1 && adjustment?.reducedQuota === 1
  && adjustment?.activePositions === 360 && adjustment?.finalQuota === 690
  && adjustment?.details?.length === 22
);
const canceledCodes = new Set((adjustment?.details || []).filter(item => item.after === 0).map(item => item.code));
check('四川12个取消职位未进入岗位表', canceledCodes.size === 12 && sichuan.every(job => !canceledCodes.has(job.code)));
check('四川调减职位保留并标明原名额', sichuan.some(job => job.code === '26190025' && job.quotaNum === 1 && job.quotaText.includes('原2人')));

const expectedProvinces = [
  '北京', '天津', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江',
  '上海', '江苏', '浙江', '安徽', '福建', '江西', '山东',
  '河南', '湖北', '湖南', '广东', '广西', '海南',
  '重庆', '四川', '贵州', '云南', '西藏', '陕西', '甘肃', '青海', '宁夏', '新疆'
];
const coverageItems = coverage.items || [];
const ingested = coverageItems.filter(item => item.status === 'ingested');
const pending = coverageItems.filter(item => item.status === 'pending');
check('覆盖台账含全部31个内地省级行政区',
  coverageItems.length === 31 && new Set(coverageItems.map(item => item.province)).size === 31
  && expectedProvinces.every(province => coverageItems.some(item => item.province === province))
);
check('覆盖台账18已入库 / 13待补', ingested.length === 18 && pending.length === 13);
check('覆盖台账已入库省份与总库计数逐项一致',
  ingested.every(item => meta.counts[item.province] > 0)
  && ingested.every(item => meta.counts[item.province] !== undefined)
  && ingested.length === meta.ingestedProvinces.length
);
check('覆盖台账未入库省份不计入总库', pending.every(item => meta.counts[item.province] === undefined));
check('每个未入库项均有状态及官方依据说明',
  pending.every(item => item.statusLabel && item.note && item.note.length >= 12)
);

check('页面引用data/major-reference/catalog/coverage/app五个本地脚本',
  ['data.js', 'major-reference.js', 'catalog.js', 'coverage.js', 'app.js'].every(file => html.includes(`<script src="${file}"></script>`))
  && html.indexOf('src="data.js"') < html.indexOf('src="major-reference.js"')
  && html.indexOf('src="major-reference.js"') < html.indexOf('src="app.js"')
);
check('官方专业目录参考已接入：广东/黑龙江/湖南、778个本科具体专业与3份SHA256来源',
  read('major-reference.js').includes('window.SELECTION_MAJOR_REFERENCE =')
  && read('major-reference.js').includes('"specificUndergradCount": 778')
  && read('major-reference.js').includes('18f94766fc53fc5c46c28a4a36590b56ab08c9c98ef110ffede784b541439ce4')
  && read('major-reference.js').includes('"广东"') && read('major-reference.js').includes('"黑龙江"') && read('major-reference.js').includes('"湖南"')
  && read('major-reference.js').includes('"其他理工类"')
  && read('major-reference.js').includes('"建筑学": "0828"') && read('major-reference.js').includes('"食品质量与安全": "0827"')
  && ['majorOfficialCategoryVerdict', 'majorTokenClassCode', 'majorRequirementText', 'catalogMajorField'].every(name => read('app.js').includes(name))
);
check('总库主榜支持法律职业资格C证及以上录入与匹配，并保留A/C证区分',
  html.includes('id="legalC"') && html.includes('法律职业资格 C 证')
  && read('app.js').includes('function catalogLegalCRequirement')
  && read('app.js').includes("profile.legalA || profile.legalC")
  && read('app.js').includes("legalC: Boolean(profile.legalC)")
);
check('页面为全国选调生岗位总库且总览为6,522 / 18',
  html.includes('全国选调生岗位总库') && html.includes('id="heroCount">6,522<') && html.includes('id="catalogProvinceCount">18<')
);
check('页面包含31省覆盖清单挂载点', html.includes('id="coverageGrid"') && html.includes('id="coverageSummary"'));
check('总库包含导出筛选结果按钮', html.includes('id="catalogExportBtn"') && read('app.js').includes('function buildCatalogCSV'));
check('总库包含按性别初筛开关与受限逻辑', html.includes('id="catalogGenderProfile"') && read('app.js').includes('function genderRestriction'));
check('总库包含按政治面貌初筛开关与受限逻辑', html.includes('id="catalogPoliticsProfile"') && read('app.js').includes('function partyRequirement'));
check('总库全文搜索与常用条件入口存在', html.includes('id="catalogQuickFilters"') && read('app.js').includes('function catalogSearchText'));
check('总库包含按排名初筛开关与受限逻辑', html.includes('id="catalogRankProfile"') && read('app.js').includes('function rankRequirement'));
check('总库包含按法律A证初筛开关与分句识别逻辑',
  html.includes('id="catalogLegalAProfile"') && read('app.js').includes('function legalARequirement')
  && html.includes('308条') && html.includes('A证优先6条') && html.includes('附加A证条件17条')
);
check('总库包含按党员／干部／表彰初筛开关与安徽择一条款识别',
  html.includes('id="catalogAlternativeProfile"') && read('app.js').includes('function anhuiAlternativeRequirement')
  && read('app.js').includes('function alternativeEligibility')
  && html.includes('安徽202条') && html.includes('115条三选一') && html.includes('86条党员且干部或表彰二选一')
);
check('总库包含按学生干部任职时长初筛开关：江苏132条与北京2年经历1条',
  html.includes('id="catalogCadreDurationProfile"') && read('app.js').includes('function cadreDurationRequirement')
  && read('app.js').includes('function cadreDurationEligibility')
  && html.includes('106条名校优生＋26条乡镇（街道）') && html.includes('担任学生干部满1学年')
  && html.includes('北京共青团市委1条')
);
check('总库包含按院校初筛开关、已核实范围统计与中山大学排除项',
  html.includes('id="catalogSchoolProfile"') && read('app.js').includes('function catalogSchoolEligibility')
  && html.includes('id="catalogSchoolSummary"')
  && html.includes('6,298条') && html.includes('明确不可报186条') && html.includes('待核38条（浙江定向紧缺38条') && html.includes('云南E类36条')
  && html.includes('6,443条') && html.includes('6,233条') && html.includes('待核38条') && html.includes('205条可报') && html.includes('山西面向中大288条')
  && html.includes('西藏官方附件1的40所名单含29所985')
  && html.includes('浙江定向紧缺68条') && html.includes('同时面向5所政法大学')
  && read('app.js').includes('JS_ELITE_985') && html.includes('浙江常规选调按36所')
  && html.includes('天津81条') && html.includes('17条“天津市一流学科、一流培育学科”岗位不含985')
  && html.includes('宁夏186条') && html.includes('新疆') && html.includes('北京（定向选调317条')
  && html.includes('山东（第二批定向238条')
);
check('表单明确总库推荐实际使用的结构化条件、未结构化边界与年龄参考',
  html.includes('class="rule-usage-note"') && html.includes('推荐榜实际使用的结构化条件')
  && html.includes('主榜默认从6,522条全国岗位总库中按画像筛选并排序取前50条')
  && html.includes('种子核验85条保留为人工核验参考')
  && html.includes('年龄、荣誉／奖学金、参军入伍经历以及其他未逐岗结构化条件不会自动淘汰')
  && html.includes('冲／稳／保是总库50条内的相对分档')
  && html.includes('排名（江苏132条）') && html.includes('法律A证／C证')
  && html.includes('广东、黑龙江、湖南的专业要求按官方专业参考目录匹配')
  && html.includes('年龄条件参考（2027届公告口径 · 仅参考，不自动筛选）')
  && html.includes('本工具不按出生日期自动筛选')
  && html.includes('年龄不参与当前初筛结果')
);
check('主榜默认从总库筛选前50条，保留种子核验入口与扩展备选开关',
  html.includes('id="poolCatalogBtn"') && html.includes('id="poolSeedBtn"') && html.includes('id="poolHint"')
  && html.includes('id="poolCatalogBtn" class="pool-btn active" aria-pressed="true"')
  && html.includes('id="showAllSeed"') && html.includes('id="seedExpandToggle"') && html.includes('显示扩展备选')
  && read('app.js').includes("recommendMode: 'catalog'") && read('app.js').includes("state.recommendMode = 'seed'")
  && read('app.js').includes('state.showAllSeed') && read('app.js').includes('state.catalogMatches')
  && read('app.js').includes('function updateRecommendModeUI')
);
check('总库推荐引擎覆盖学历／专业／院校／政治／性别与分级排序，并明确待核标记',
  read('app.js').includes('const CATALOG_EDUCATION_LEVELS')
  && read('app.js').includes('function catalogEducationEligibility')
  && read('app.js').includes('function catalogMajorEligibility')
  && read('app.js').includes('function catalogPlatformScore')
  && read('app.js').includes('function catalogTierForIndex')
  && read('app.js').includes('function evaluateCatalogJob')
  && read('app.js').includes('function evaluateCatalogProfile')
  && read('app.js').includes('function catalogUnresolvedNotes')
  && read('app.js').includes('function openCatalogModal')
  && read('app.js').includes('function catalogServiceObligation')
  && read('app.js').includes('function hunanPoliticalAlternative')
  && read('app.js').includes('function sichuanTenItemAlternative')
  && read('app.js').includes('function isCatalogPoliticalTemplate')
  && read('app.js').includes('CATALOG_MAJOR_TEXT_CORRECTIONS')
  && read('app.js').includes('YN_2027_E_EXCLUDED_985')
  && read('app.js').includes('candidates.slice(0, 50)')
  && read('app.js').includes('主榜来源：全国岗位总库')
  && read('app.js').includes("catalog ? '含待核项' : '条件待核'")
  && read('app.js').includes("catalog ? '结构化校验通过' : '资格明确'")
  && read('server.py').includes('"pool": data.get("pool")')
);
check('6条种子岗位优先项保留在种子详情规则中',
  data.positions.filter(position => position.rules.preferred && position.rules.preferred.length).length === 6
  && read('app.js').includes('function preferenceAssessment')
  && read('app.js').includes('优先条件（不影响资格与排序）')
);
check('学位、政治面貌、高校范围关键字段无空白',
  jobs.every(job => String(job.degree || '').trim() && String(job.political || '').trim() && String(job.schoolScope || '').trim())
);
check('总库口径：6,522条职位表记录合计10,797个计划，名额字段均为正数',
  jobs.length === 6522 && jobs.every(job => Number(job.quotaNum) > 0)
  && jobs.reduce((sum, job) => sum + Number(job.quotaNum), 0) === 10797
  && html.includes('id="catalogQuotaTotal"') && html.includes('合计计划')
);
const yunnanJobs = jobs.filter(job => job.province === '云南');
const yunnanE = yunnanJobs.filter(job => job.category === 'E');
check('云南清华版E类增量：36条/43个计划，云南860条/1,400个计划',
  yunnanJobs.length === 860 && yunnanJobs.reduce((sum, job) => sum + Number(job.quotaNum), 0) === 1400
  && yunnanE.length === 36 && yunnanE.reduce((sum, job) => sum + Number(job.quotaNum), 0) === 43
  && yunnanE.every(job => String(job.source).includes('清华大学官方版'))
  && yunnanE.every(job => String(job.schoolScope).includes('清华大学官方版'))
);
check('云南/山西/安徽新增院校资格规则已接入',
  read('app.js').includes("const AH_2027_ABC_985 = ['中山大学', '北京大学', '清华大学', '中国科学技术大学', '武汉大学', '东南大学', '北京理工大学', '华中科技大学', '吉林大学']")
  && read('app.js').includes("const AH_2027_T_985 = ['清华大学', '北京大学', '中国科学技术大学', '武汉大学', '东南大学']")
  && read('app.js').includes("const SX_2027_VERIFIED_985 = ['中山大学', '清华大学', '吉林大学']")
  && read('app.js').includes("const YN_2027_COMMON_985 = ['中山大学', '清华大学', '吉林大学']")
  && read('app.js').includes("const YN_2027_E_985 = ['清华大学']")
);
const archiveText = name => fs.readFileSync(path.join(ROOT, '..', '附件', '核实依据_页面留档', name), 'utf8')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, '');
if (hasArchiveEvidence) {
  check('四校安徽官方公告类别表述留档可核（清华A/B/C/T；北理/华科/吉大A/B/C）',
    archiveText('安徽_2027_面向清华大学公告_清华就业网.html').includes('职位分A、B、C、T四类')
    && archiveText('安徽_2027_面向北京理工大学公告_北理就业网.html').includes('职位分A、B、C三类')
    && archiveText('安徽_2027_面向华中科技大学公告_华科就业网.html').includes('职位分A、B、C三类')
    && archiveText('安徽_2027_面向吉林大学公告_吉大就业网.html').includes('职位分A、B、C三类')
  );
} else {
  skip('四校安徽官方公告类别表述留档可核', '未提供仓库外的 ../附件/核实依据_页面留档');
}
const anhuiAGroupPages = [
  ['北京大学', '安徽_2027_面向北京大学公告_北大就业网.html'],
  ['中国科学技术大学', '安徽_2027_面向中国科学技术大学公告_中科大就业网.html'],
  ['武汉大学', '安徽_2027_面向武汉大学公告_武大就业网.html'],
  ['东南大学', '安徽_2027_面向东南大学公告_东南大学就业网.html'],
];
const anhuiGroupCore = read('app.js').includes("const AH_2027_T_985 = ['清华大学', '北京大学', '中国科学技术大学', '武汉大学', '东南大学'];")
  && html.includes('41条来源') && html.includes('北京大学、中国科学技术大学、武汉大学、东南大学');
if (hasArchiveEvidence) {
  check('安徽A组四校官方公告：北京大学/中国科学技术大学/武汉大学/东南大学均明确A/B/C/T四类',
    anhuiAGroupPages.every(([school, file]) =>
      archiveText(file).includes('职位分A、B、C、T四类') && archiveText(file).includes('面向' + school))
    && anhuiGroupCore
  );
} else {
  check('安徽A组四校官方核验结果与页面规则已接入（原始公告页面未随仓库提供）', anhuiGroupCore);
  skip('安徽A组四校官方公告原文对照', '未提供仓库外的 ../附件/核实依据_页面留档');
}
const manifest = JSON.parse(read('source-manifest.json'));
const manifestCsv = read('来源校验清单.csv');
check('官方附件 SHA256 清单覆盖28条来源/29份文件',
  manifest.sourceCount === catalog.sources.length && manifest.sources.length === catalog.sources.length
  && manifest.fileCount === 29
  && manifest.sources.every(source => source.localFiles.length > 0
    && source.localFiles.every(file => /^[0-9a-f]{64}$/.test(file.sha256) && file.bytes > 0))
  && manifestCsv.includes('SHA256') && fs.existsSync(path.join(ROOT, '来源校验清单.csv'))
);
const schoolManifest = JSON.parse(read('school-source-manifest.json'));
const schoolCsv = read('学校范围校验清单.csv');
check('学校范围 SHA256 清单覆盖41条来源/41份文件',
  schoolManifest.sourceCount === 41 && schoolManifest.fileCount === 41
  && schoolManifest.entries.length === 41
  && schoolManifest.entries.every(entry => /^[0-9a-f]{64}$/.test(entry.sha256) && entry.bytes > 0 && entry.relativePath)
  && schoolCsv.includes('SHA256') && schoolCsv.trim().split(/\r?\n/).length === 42
  && html.includes('学校范围校验清单.csv') && html.includes('school-source-manifest.json')
);
const tibetJobs = jobs.filter(job => job.province === '西藏');
const xzMatch = read('app.js').match(/const XZ_2027_OFFICIAL_40 = \[([\s\S]*?)\];/);
const xzNames = xzMatch ? [...xzMatch[1].matchAll(/'([^']+)'/g)].map(match => match[1]) : [];
const xz985 = data.universities.filter(university => xzNames.includes(university.name));
const xzExcluded = data.universities.filter(university => !xzNames.includes(university.name));
check('西藏官方40所名单：50条岗位回填，29所985在名单内、10所985不在名单内',
  tibetJobs.length === 50 && tibetJobs.reduce((sum, job) => sum + Number(job.quotaNum), 0) === 50
  && tibetJobs.every(job => String(job.schoolScope).includes('官方附件1名单40所，含29所985'))
  && String(meta.fieldNotes?.tibetSchools || '').includes('共40所，含29所985')
  && xzNames.length === 40 && xz985.length === 29 && xzExcluded.length === 10
  && ['中山大学', '吉林大学', '东北大学', '华东师范大学', '华南理工大学'].every(name => xzExcluded.some(university => university.name === name))
  && tibetJobs.every(job => String(job.schoolScope).includes('中山大学等10所985不在名单内'))
  && schoolManifest.entries.some(entry => entry.fileLabel.includes('西藏_2027定向选调_附件1高校名单'))
  && read('app.js').includes("if (job.province === '西藏') return XZ_2027_OFFICIAL_40.includes(school) ? 'pass' : 'fail';")
);
const attachmentSha = file => crypto.createHash('sha256')
  .update(fs.readFileSync(path.join(ROOT, '..', '附件', '原始下载', file)))
  .digest('hex');
const yunnanBase = jobs.filter(job => job.province === '云南' && job.category !== 'E');
const shanxiJobs = jobs.filter(job => job.province === '山西');
const jilinSourceHashMatches = hasRawAttachments
  ? attachmentSha('云南_附件1.2027年面向选定高校招录优秀毕业生计划.xlsx') === attachmentSha('云南_2027_吉林大学版附件1.xlsx')
  : null;
check(hasRawAttachments
  ? '吉林大学云南824条（附件SHA与中山大学版一致）、山西288条数据行一致'
  : '吉林大学云南824条、山西288条、院校范围数据一致（原始附件未随仓库提供）',
  yunnanBase.length === 824 && yunnanBase.every(job => String(job.schoolScope).includes('清华大学、吉林大学官方版含相同824条'))
  && shanxiJobs.length === 288 && shanxiJobs.every(job => String(job.schoolScope).includes('吉林大学官方版数据行一致'))
  && read('app.js').includes("const SX_2027_VERIFIED_985 = ['中山大学', '清华大学', '吉林大学'];")
  && read('app.js').includes("const YN_2027_COMMON_985 = ['中山大学', '清华大学', '吉林大学'];")
  && (jilinSourceHashMatches === null || jilinSourceHashMatches)
  && schoolManifest.entries.some(entry => entry.fileLabel.includes('云南_2027_吉林大学版附件1.xlsx'))
  && schoolManifest.entries.some(entry => entry.fileLabel.includes('山西_2027_吉林大学版职位表.xls'))
  && String(meta.fieldNotes?.jilinYunnanShanxi || '').includes('SHA256完全一致')
);
if (!hasRawAttachments) skip('吉林大学云南附件 SHA256 对照', '未提供仓库外的 ../附件/原始下载');
check('四川院校范围：37所国家部委属985通过，中科大与国防科大待核',
  html.includes('四川按公告“国家部委属或省属高校”口径，37所国家部委属985通过，中国科学技术大学、国防科技大学保留待核')
);
check('浙江定向紧缺学校＋专业核对开关与7类专业映射',
  html.includes('id="catalogZJShortageProfile"') && read('app.js').includes('function zjShortageMajorEligibility')
  && read('app.js').includes('ZJ_SHORTAGE_MAJOR_SCHOOLS') && read('app.js').includes("'0702'")
  && html.includes('数学类、物理学类、化学类、海洋科学类、力学类、公共卫生与预防医学类、药学类')
);
check('年龄条件参考（2027届口径，仅参考不自动筛选）与规则说明已更新',
  html.includes('class="age-reference"') && html.includes('年龄条件参考（2027届公告口径')
  && html.includes('2028届公告的年龄上限／出生日期通常相应顺延一年')
  && html.includes('本工具不按出生日期自动筛选')
  && html.includes('年龄、荣誉／奖学金、参军入伍经历以及其他未逐岗结构化条件不会自动淘汰')
  && html.includes('四川') && html.includes('浙江') && html.includes('山东')
  && html.includes('山西') && html.includes('西藏') && html.includes('江苏') && html.includes('天津')
  && read('styles.css').includes('.age-reference')
);
check('AI辅助解读：可选API面板、隐私说明与本地代理接口已接入',
  html.includes('id="aiPanel"') && html.includes('id="aiGenerateBtn"') && html.includes('id="aiConsent"')
  && html.includes('id="aiOutput"') && html.includes('id="aiOutputText"') && html.includes('id="aiSettings"')
  && html.includes('AI 辅助解读为可选功能') && html.includes('规则本地判断')
  && !html.includes('资料不上传') && !html.includes('所有计算仅在当前浏览器完成，不上传')
  && read('app.js').includes('async function generateAiAdvice') && read('app.js').includes("fetch('api/advice'")
  && read('app.js').includes('静态部署：AI 需自备后端（规则推荐可用）')
  && html.includes('GitHub Pages 静态部署不提供 AI 代理')
  && read('app.js').includes('sessionStorage') && read('app.js').includes('slice(0, 10)')
  && read('server.py').includes('/api/advice') && read('server.py').includes('/api/config')
  && read('server.py').includes('XD_LLM_API_KEY') && read('server.py').includes('Authorization')
  && read('server.py').includes('MAX_JOBS') && read('server.py').includes('SYSTEM_PROMPT')
);
check('AI API 安全边界：服务端密钥不回传、配置密钥时忽略前端凭据、接口校验来源标记',
  read('server.py').includes('"baseUrl": "" if config["apiKey"] else config["baseUrl"]')
  && read('server.py').includes('服务端已配置时忽略浏览器提交的凭据')
  && read('server.py').includes('X-XD-Advice')
  && read('server.py').includes('仅允许本机页面调用')
  && read('app.js').includes('if (!config.serverConfigured)')
  && read('server.py').includes('MAX_BODY')
);

console.log(failed
  ? `\nFAILED ${failed} CHECK(S)`
  : `\nALL SITE DATA CHECKS PASSED${skipped ? ` (${skipped} skipped: source attachments not bundled)` : ''}`);
process.exit(failed ? 1 : 0);
