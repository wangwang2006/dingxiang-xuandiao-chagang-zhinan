/* =========================================================
   选调罗盘 · 本地 MVP 逻辑
   规则引擎在浏览器本地运行；AI 辅助解读为可选外部 API，不参与资格判断与排序。
   ========================================================= */
(function () {
  'use strict';

  const DATA = window.SELECTION_DATA;
  const CATALOG = window.SELECTION_CATALOG || null;
  if (!DATA || !Array.isArray(DATA.positions)) {
    console.error('未找到 data.js 或岗位库为空');
    return;
  }
  const POSITIONS = DATA.positions;

  const DEFAULT_PROFILE = {
    school: '中山大学',
    degree: 'bachelor',
    major: '0702',
    targetYear: '2028',
    gender: 'male',
    politics: 'party',
    cadre: 'unknown',
    rank: 'bottom50',
    honors: ['league_excellent', 'scholarship_financial', 'scholarship_third'],
    military: false,
    legalA: false,
    legalC: false
  };

  const HONOR_LABELS = {
    league_excellent: '校级优秀共青团员',
    league_cadre: '校级优秀共青团干部',
    party_excellent: '校级优秀共产党员',
    leader_excellent: '校级优秀学生干部',
    sanhao: '校级三好学生',
    excellent_student: '校级优秀学生',
    graduate_excellent: '校级优秀毕业生',
    volunteer_excellent: '校级优秀志愿者',
    scholarship_financial: '校级励志奖学金',
    scholarship_first: '校级一等奖学金',
    scholarship_second: '校级二等奖学金',
    scholarship_third: '校级三等奖学金',
    scholarship_single: '校级单项奖学金',
    national_scholarship: '国家奖学金',
    national_inspirational: '国家励志奖学金',
    provincial_honor: '省级三好学生／优秀学生干部／优秀毕业生',
    provincial_league: '省级优秀共青团员／团干部',
    national_honor: '全国性综合荣誉',
    college_honor: '院系级优秀学生干部／三好学生／优秀团员',
    other: '其他校级及以上荣誉'
  };
  const DEGREE_LABELS = { bachelor: '本科', master: '硕士', doctor: '博士' };
  const GENDER_LABELS = { male: '男', female: '女' };
  const POLITICS_LABELS = { party: '中共党员', prep: '中共预备党员', league: '共青团员', masses: '群众' };
  const CADRE_LABELS = { unknown: '有经历，时长待核', gte2: '满2学年及以上', '1to2': '满1学年不足2学年', lt1: '不足1学年', none: '暂无经历' };
  const CADRE_MONTHS = { unknown: null, none: 0, lt1: 6, '1to2': 18, gte2: 24 };
  const RANK_LABELS = { top10: '前10%', top30: '前10%–30%', top50: '前30%–50%', bottom50: '后50%', unknown: '不确定' };
  const PREFERENCE_LABELS = {
    studentCadre: '学生干部工作经历优先',
    legalA: '法律职业资格A证优先',
    party: '中共党员优先',
    master: '硕士研究生优先',
    informationMajor: '人工智能／信息化相关专业优先',
    civilEnvironmentalMajor: '土木、水利、环境、城市管理、城乡规划、风景园林等专业优先'
  };
  const TIER_CLASS = { '冲刺': 'reach', '稳妥': 'steady', '保底': 'safe' };
  const UNIVERSITIES = DATA.universities || [];
  const MAJORS = DATA.majors || [];
  const MAJOR_BY_CODE = Object.fromEntries(MAJORS.map(m => [m.code, m]));
  const UNIVERSITY_BY_NAME = Object.fromEntries(UNIVERSITIES.map(u => [u.name, u]));
  const ALL985 = UNIVERSITIES.map(u => u.name);
const ZJ36 = ['清华大学','北京大学','中国人民大学','北京航空航天大学','北京理工大学','中国农业大学','北京师范大学','中央民族大学','南开大学','天津大学','大连理工大学','吉林大学','哈尔滨工业大学','复旦大学','同济大学','上海交通大学','华东师范大学','南京大学','东南大学','浙江大学','中国科学技术大学','厦门大学','山东大学','中国海洋大学','武汉大学','华中科技大学','中南大学','中山大学','华南理工大学','四川大学','电子科技大学','重庆大学','西安交通大学','西北工业大学','兰州大学','国防科技大学'];

// 江苏2027名校优生选调官方高校名单（附件1）中985院校所属类别；不在表中的985不属于名校优生范围。
const JS_ELITE_985 = {
  '北京大学': 1, '中国人民大学': 1, '清华大学': 1, '北京航空航天大学': 1,
  '南开大学': 1, '天津大学': 1, '哈尔滨工业大学': 1, '复旦大学': 1,
  '同济大学': 1, '上海交通大学': 1, '南京大学': 1, '东南大学': 1,
  '浙江大学': 1, '中国科学技术大学': 1, '厦门大学': 1, '山东大学': 1,
  '武汉大学': 1, '华中科技大学': 1, '中山大学': 1, '四川大学': 1,
  '西安交通大学': 1, '华南理工大学': 2, '重庆大学': 2, '吉林大学': 3,
  '华东师范大学': 5, '电子科技大学': 5
};

// 浙江附件6“定向紧缺专业及其对应的选调院校”中，与网站本科专业类代码、名称均一致的7类。
// 仅用于浙江定向紧缺38条无具体专业代码岗位的学校+专业核对；其他专业类保留待核。
const ZJ_SHORTAGE_MAJOR_SCHOOLS = {
  '0701': ['北京大学','清华大学','复旦大学','山东大学','北京师范大学','南开大学','上海交通大学','中国科学技术大学','西安交通大学','吉林大学','哈尔滨工业大学','同济大学','华东师范大学','南京大学','浙江大学','武汉大学','中山大学','四川大学'],
  '0702': ['北京大学','清华大学','中国科学技术大学','复旦大学','南京大学','上海交通大学','吉林大学','北京理工大学'],
  '0703': ['北京大学','清华大学','中国科学技术大学','南开大学','上海交通大学','复旦大学','吉林大学','厦门大学','南京大学','浙江大学','武汉大学','中山大学','四川大学'],
  '0707': ['中国海洋大学','厦门大学'],
  '0801': ['北京大学','清华大学','哈尔滨工业大学','西安交通大学','北京航空航天大学','天津大学','大连理工大学'],
  '1004': ['北京大学','复旦大学','华中科技大学','南京医科大学'],
  '1007': ['北京大学','浙江大学','复旦大学','中山大学']
};

// 2027院校范围逐校核验：只纳入官方公告/官方职位表能直接确认的学校，其余保留待核。
const AH_2027_ABC_985 = ['中山大学', '北京大学', '清华大学', '中国科学技术大学', '武汉大学', '东南大学', '北京理工大学', '华中科技大学', '吉林大学'];
const AH_2027_T_985 = ['清华大学', '北京大学', '中国科学技术大学', '武汉大学', '东南大学'];
const SX_2027_VERIFIED_985 = ['中山大学', '清华大学', '吉林大学'];
const YN_2027_COMMON_985 = ['中山大学', '清华大学', '吉林大学'];
const YN_2027_E_985 = ['清华大学'];
const YN_2027_E_EXCLUDED_985 = ['中山大学', '吉林大学'];

// 西藏2027官方附件1高校名单（40所）：29所985在名单内，10所985不在名单内。
const XZ_2027_OFFICIAL_40 = [
  '清华大学', '北京大学', '北京航空航天大学', '北京理工大学', '中国人民大学',
  '中国农业大学', '北京科技大学', '中央财经大学', '中国政法大学', '对外经济贸易大学',
  '天津大学', '南开大学', '哈尔滨工业大学', '上海交通大学', '复旦大学',
  '同济大学', '南京大学', '东南大学', '南京理工大学', '浙江大学',
  '中国科学技术大学', '厦门大学', '山东大学', '郑州大学', '武汉大学',
  '华中科技大学', '华中农业大学', '武汉理工大学', '中南大学', '湖南大学',
  '重庆大学', '西南大学', '四川大学', '电子科技大学', '西南交通大学',
  '西南财经大学', '西安交通大学', '西北工业大学', '西北农林科技大学', '兰州大学'
];

// 总库学历字段到可报学历层次的精确映射；未列出的新表述走保守回退。
const CATALOG_EDUCATION_LEVELS = {
  '本科及以上': ['bachelor', 'master', 'doctor'],
  '硕士研究生及以上': ['master', 'doctor'],
  '研究生': ['master', 'doctor'],
  '本科以上': ['bachelor', 'master', 'doctor'],
  '大学本科及以上': ['bachelor', 'master', 'doctor'],
  '本科可报（按本科专业栏）': ['bachelor'],
  '本科': ['bachelor'],
  '本科及以上（公告总条件；职位表未单列）': ['bachelor', 'master', 'doctor'],
  '硕士研究生': ['master'],
  '大学本科': ['bachelor'],
  '大学本科以上': ['bachelor', 'master', 'doctor'],
  '硕士博士': ['master', 'doctor'],
  '研究生（专业栏未列本科）': ['master', 'doctor'],
  '博士研究生': ['doctor'],
  '仅限硕士研究生': ['master'],
  '硕士': ['master'],
  '博士': ['doctor'],
  '本科或硕士研究生': ['bachelor', 'master'],
  '仅限博士研究生': ['doctor'],
  '大学本科、硕士研究生': ['bachelor', 'master']
};
const MAJOR_PARENT_NAMES = [...new Set(MAJORS.map(m => m.parentName))].filter(Boolean);
const MAJOR_REFERENCE = window.SELECTION_MAJOR_REFERENCE || null;
const MAJOR_NAME_TO_CODE = Object.fromEntries(MAJORS.map(m => [m.name, m.code]));
const MAJOR_SPECIFIC_BY_NAME = MAJOR_REFERENCE && MAJOR_REFERENCE.specificUndergrad
  ? MAJOR_REFERENCE.specificUndergrad
  : {};
const MAJOR_CATEGORY_BY_PROVINCE = MAJOR_REFERENCE && MAJOR_REFERENCE.provinces
  ? MAJOR_REFERENCE.provinces
  : {};
// 云南临沧市县级机关大职位12（男）官方表第544行专业栏误写为“专业要求”；
// 同职位第545行（女）为“专业不限”，且第544行备注明确“相邻行为性别要求不同但其他要求相同”。
const CATALOG_MAJOR_TEXT_CORRECTIONS = {
  'YN-0541': {
    raw: '专业要求',
    undergrad: '专业不限',
    graduate: '专业不限',
    reason: '云南官方职位表第544行备注写明相邻男女职位其他要求相同，第545行女性职位专业为“专业不限”'
  }
};

  // ---------- Pure rules ----------
  function partyAllowed(rule, politics) {
    if (rule === 'all') return true;
    if (rule === 'party') return politics === 'party' || politics === 'prep';
    if (rule === 'party_or_league') return politics === 'party' || politics === 'prep' || politics === 'league';
    return false;
  }

  function schoolEligibility(p, profile) {
    // 中山大学是种子库的完整核验样例；其他39所985按已取得的官方高校范围判断。
    if (profile.school === '中山大学') return { status: 'pass', text: '中山大学 · 当前岗位已纳入中大的官方附件核实清单。' };
    const scope = p.rules.schoolScope;
    if (scope === 'all985') return { status: 'pass', text: `官方高校范围将全部39所985列入可报范围；${profile.school}符合院校范围。` };
    if (scope === 'zhejiang36') {
      if (ZJ36.includes(profile.school)) return { status: 'pass', text: '浙江常规选调院校范围（36所“双一流”高校）包含该校。' };
      return { status: 'fail', text: '该校不在浙江2027常规选调的36所院校范围；其他批次是否可报尚未入库。' };
    }
    return { status: 'warn', text: `${p.province}2027高校范围尚未结构化，${profile.school}的院校资格待核。` };
  }

  function majorEligibility(p, profile) {
    const mr = p.rules.majorRule;
    const selected = MAJOR_BY_CODE[profile.major];
    if (!selected) return { status: 'fail', text: '当前选择不在已支持的专业类目录内。' };
    if (!mr || mr.type === 'all') return { status: 'pass', text: `${selected.name} · 该岗位职位表本科专业要求明确为“不限”。` };
    const cats = mr.categories || [], parents = mr.parents || [];
    if (cats.includes(profile.major) || parents.includes(selected.parent)) {
      const why = parents.includes(selected.parent) ? `${selected.parentName}门类` : selected.name;
      return { status: 'pass', text: `${selected.name}（${selected.code}）属于岗位认可的 ${why}，按专业类口径匹配。` };
    }
    return { status: 'fail', text: `该岗位本科专业要求为：${mr.source}；${selected.name}未在已识别范围内。` };
  }

  function evaluatePosition(p, profile) {
    const r = p.rules;
    const fail = (reason) => ({ position: p, status: 'ineligible', reason, notes: [] });

    // 当前种子库的职位表均为本科可报口径；硕博专职池尚未入库。
    if (profile.degree !== 'bachelor') return fail('硕博岗位池尚未入库');
    let status = 'eligible';
    const notes = [];
    const school = schoolEligibility(p, profile);
    if (school.status === 'fail') return fail(school.text);
    if (school.status === 'warn') { status = 'conditional'; notes.push(`院校范围待核：${p.province}官方高校名单尚未结构化`); }
    const major = majorEligibility(p, profile);
    if (major.status === 'fail') return fail(major.text);
    if (!partyAllowed(r.party, profile.politics)) return fail('政治面貌不符合该岗位要求');
    if (r.gender === 'male' && profile.gender !== 'male') return fail('该岗位限男性');

    if (r.cadreMinMonths > 0) {
      const months = CADRE_MONTHS[profile.cadre];
      if (months === null) {
        status = 'conditional';
        notes.push(`该岗位要求约 ${r.cadreMinMonths} 个月学生干部／共青团工作经历；你所填时长为待核`);
      } else if (months < r.cadreMinMonths) {
        return fail(`该岗位要求至少 ${r.cadreMinMonths} 个月相关经历`);
      }
    }
    return { position: p, status, notes };
  }

  function evaluateProfile(profile, positions) {
    // 硕博岗位池尚未入库；其他985按已结构化高校范围进行pass / conditional / fail。
    if (profile.degree !== 'bachelor') return [];
    const out = [];
    for (const p of (positions || POSITIONS)) {
      const ev = evaluatePosition(p, profile);
      if (ev.status !== 'ineligible') out.push(ev);
    }
    out.sort((a, b) => a.position.baseRank - b.position.baseRank);
    return out;
  }

  // ---------- DOM helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const ICON_DOC = '<svg class="source-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 3h7l5 5v13H7V3z"/><path d="M14 3v5h5M10 13h6M10 17h5"/></svg>';
  const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M5 12l4 4L19 6"/></svg>';
  const ICON_WARN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 7v6M12 17v.2"/><circle cx="12" cy="12" r="9"/></svg>';
  const ICON_INFO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 11v6M12 7.2v.2"/><circle cx="12" cy="12" r="9"/></svg>';

  const state = {
    recommendMode: 'catalog',
    profile: null,
    totalMatched: 0,
    top50: [],
    seedMatches: [],
    catalogMatches: [],
    showAllSeed: false,
    displayed: [],
    query: '',
    province: 'all',
    supported: true,
    noticeTimer: null,
    catalogQuery: '',
    catalogProvince: 'all',
    catalogEducation: 'all',
    catalogUseProfileGender: false,
    catalogUseProfilePolitics: false,
    catalogUseProfileRank: false,
    catalogUseProfileLegalA: false,
    catalogUseProfileAlternative: false,
    catalogUseProfileCadreDuration: false,
    catalogUseProfileSchool: false,
    catalogUseProfileZJShortage: false,
    profileGender: 'male',
    profilePolitics: 'party',
    profileRank: 'bottom50',
    profileDegree: 'bachelor',
    profileLegalA: false,
    profileLegalC: false,
    profileCadre: 'unknown',
    profileHonors: [],
    profileSchool: '中山大学',
    profileMajor: '0702',
    catalogPage: 0,
    catalogFiltered: [],
    catalogPageSize: 25,
    aiBusy: false,
    aiStaticDeployment: false,
    aiRequestSeq: 0,
    aiServerConfig: null
  };

  // ---------- Profile I/O ----------
  function fillProfile(p) {
    $('school').value = p.school;
    $('degree').value = p.degree;
    $('major').value = p.major;
    $('targetYear').value = p.targetYear;
    $('politics').value = p.politics;
    $('cadre').value = p.cadre;
    $('rank').value = p.rank;
    document.querySelectorAll('input[name="gender"]').forEach(el => { el.checked = el.value === p.gender; });
    document.querySelectorAll('input[name="honor"]').forEach(el => { el.checked = p.honors.includes(el.value); });
    $('military').checked = !!p.military;
    $('legalA').checked = !!p.legalA;
    $('legalC').checked = !!p.legalC;
  }

  function readProfile() {
    return {
      school: $('school').value,
      degree: $('degree').value,
      major: $('major').value,
      targetYear: $('targetYear').value,
      gender: (document.querySelector('input[name="gender"]:checked') || {}).value || 'male',
      politics: $('politics').value,
      cadre: $('cadre').value,
      rank: $('rank').value,
      honors: Array.from(document.querySelectorAll('input[name="honor"]:checked')).map(el => el.value),
      military: $('military').checked,
      legalA: $('legalA').checked,
      legalC: $('legalC').checked
    };
  }

  function updateSnapshot() {
    const p = readProfile();
    state.profileGender = p.gender;
    state.profilePolitics = p.politics;
    state.profileRank = p.rank;
    state.profileDegree = p.degree;
    state.profileLegalA = Boolean(p.legalA);
    state.profileLegalC = Boolean(p.legalC);
    state.profileCadre = p.cadre;
    state.profileHonors = [...p.honors];
    state.profileSchool = p.school;
    state.profileMajor = p.major;
    const school = p.school === '中山大学' ? '中大' : p.school.replace(/大学$/, '') + '大学';
    const majorInfo = MAJOR_BY_CODE[p.major];
    const major = majorInfo ? majorInfo.name.replace(/类$/, '') : '专业';
    const politics = p.gender === 'male' ? '男' + POLITICS_LABELS[p.politics] : '女' + POLITICS_LABELS[p.politics];
    $('snapshotTitle').textContent = `${school} · ${major}${DEGREE_LABELS[p.degree]} · ${politics}`;
    const parts = [];
    parts.push(p.cadre === 'none' ? '暂无学生干部经历' : '学生干部经历：' + CADRE_LABELS[p.cadre]);
    if (p.honors.length) parts.push(...p.honors.slice(0, 2).map(v => HONOR_LABELS[v].replace('／三好学生', '').replace('（校级）', '')));
    if (p.honors.length > 2) parts.push(`等${p.honors.length}项`);
    parts.push('排名' + RANK_LABELS[p.rank]);
    $('snapshotSub').textContent = parts.join(' · ');
  }

  // ---------- Notices & Stats ----------
  function renderNotices(p, supported) {
    const scope = $('scopeNotice');
    const coverage = $('coverageNotice');
    scope.hidden = true; scope.innerHTML = '';
    coverage.hidden = true; coverage.innerHTML = '';
    if (state.recommendMode === 'catalog') {
      scope.innerHTML = '<span class="notice-icon">i</span><div><strong>主榜来源：全国岗位总库。</strong>从6,522条职位表记录中按当前画像与意向地区筛选；只有已结构化条件可自动判断，其他条件会在详情中列明并标为待核。</div>';
      scope.hidden = false;
      const catalogMsgs = [];
      if (p.degree !== 'bachelor') catalogMsgs.push('<strong>学历层次：</strong>总库推荐支持本科、硕士、博士；硕博专业按职位表研究生专业栏匹配，专业名称与目录仍需核对。');
      if (p.major !== '0702') catalogMsgs.push('<strong>专业口径：</strong>总库专业要求按专业类、门类、专业代码和原文关键词做保守匹配；专业名称相近、辅修／双学位、旧目录仍需核对。');
      if (p.school !== '中山大学') catalogMsgs.push('<strong>院校范围：</strong>已核实高校范围按官方名单判定；未结构化省份的岗位会标为“院校待核”，不会当作确定可报。');
      if (p.gender === 'female') catalogMsgs.push('<strong>女性考生提示：</strong>只剔除明确限男性的岗位；“适合男性”“优先”等表述保留待核。');
      if (p.targetYear !== '2028' && p.targetYear !== '2027') catalogMsgs.push('<strong>届别提示：</strong>总库固定为2027届公开数据，仅可用于观察专业与层级规律。');
      if (!catalogMsgs.length) catalogMsgs.push('<strong>规则边界：</strong>年龄、荣誉／奖学金、参军入伍经历等尚未逐岗结构化，不会自动淘汰；请以官方公告、职位表和资格审查为准。');
      coverage.innerHTML = `<span class="notice-icon">i</span><div>${catalogMsgs.join('<br>')}</div>`;
      coverage.hidden = false;
      return;
    }
    if (!supported) {
      scope.innerHTML = '<span class="notice-icon">!</span><div><strong>该学历层次尚未接入，本轮不排序。</strong>当前种子库只内置了<strong>本科学历可报</strong>的已核实岗位；硕士、博士可以报的专属岗位尚未入库，因此不生成不完整榜单。</div>';
      scope.hidden = false;
      return;
    }
    const msgs = [];
    if (p.school !== '中山大学') msgs.push(`<strong>985多校已开放：</strong>上海、广东、海南官方名单覆盖全部39所985；浙江常规选调覆盖其中36所。其余省份的高校范围尚未全部结构化，相关岗位会标为“院校待核”，不会当作确定可报。`);
    if (p.major !== '0702') msgs.push('<strong>专业类口径：</strong>当前已开放92个本科专业类。系统按“专业类／门类”匹配；如果职位表细化到某个具体专业名称，仅凭专业类可能无法判断，需以毕业证专业和当年目录复核。');
    if (p.gender === 'female') msgs.push('<strong>女性考生提示：</strong>种子库主要按男性样例整理，女性专设岗位未入库；当前只剔除了明确“限男性”的岗位，结果可能不完整。');
    if (p.targetYear !== '2028' && p.targetYear !== '2027') msgs.push('<strong>届别提示：</strong>岗位库固定为 2027 届公开数据，仅可用于观察专业与层级规律。');
    if (msgs.length) {
      coverage.innerHTML = `<span class="notice-icon">i</span><div>${msgs.join('<br>')}</div>`;
      coverage.hidden = false;
    }
  }

  function updateRecommendModeUI() {
    const isCatalog = state.recommendMode === 'catalog';
    const catalogBtn = $('poolCatalogBtn');
    const seedBtn = $('poolSeedBtn');
    if (catalogBtn) {
      catalogBtn.classList.toggle('active', isCatalog);
      catalogBtn.setAttribute('aria-pressed', String(isCatalog));
    }
    if (seedBtn) {
      seedBtn.classList.toggle('active', !isCatalog);
      seedBtn.setAttribute('aria-pressed', String(!isCatalog));
    }
    const hint = $('poolHint');
    if (hint) {
      hint.textContent = isCatalog
        ? '默认：从6,522条总库按画像筛选并排序，取前50条；含待核项会单独标记。'
        : '人工核验种子85条，保留完整逐项规则；默认展示前50条，可展开全部85条。';
    }
    const seedToggle = $('seedExpandToggle');
    if (seedToggle) seedToggle.hidden = isCatalog;
  }

  function renderStats(top) {
    const reach = top.filter(ev => ev.position.tierShort === '冲刺').length;
    const steady = top.filter(ev => ev.position.tierShort === '稳妥').length;
    const safe = top.filter(ev => ev.position.tierShort === '保底').length;
    $('statShown').textContent = top.length;
    $('statReach').textContent = reach;
    $('statSteady').textContent = steady;
    $('statSafe').textContent = safe;
    $('statShownNote').textContent = state.totalMatched > top.length ? `共匹配 ${state.totalMatched} 个岗位` : (top.length ? '已全部展示' : '暂无匹配岗位');
    const cards = document.querySelectorAll('.stat-card');
    cards.forEach(c => { c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); });
  }

  // ---------- Table rendering ----------
  function renderTable() {
    const tbody = $('jobsBody');
    const table = $('jobsTable');
    const empty = $('emptyState');
    const q = state.query.trim().toLowerCase();
    const base = state.recommendMode === 'seed'
      ? (state.showAllSeed ? state.seedMatches : state.top50)
      : state.top50;
    let rows = base.map((ev, i) => ({ ev, displayRank: i + 1 }));
    if (q) {
      rows = rows.filter(({ ev }) => {
        const p = ev.position;
        return [p.title, p.code, p.province, p.levelGroup, p.tierFull].join(' ').toLowerCase().includes(q);
      });
    }
    state.displayed = rows;
    $('filterCount').textContent = q ? `搜索到 ${rows.length} / ${base.length} 条` : (base.length ? `当前展示 ${base.length} 条` : '');

    if (!rows.length) {
      tbody.innerHTML = '';
      table.style.display = 'none';
      empty.hidden = false;
      if (!state.supported) $('emptyText').textContent = '该院校或学历层次尚未接入结构化规则，当前不生成确定推荐。请查看上方数据边界说明。';
      else if (q) $('emptyText').textContent = `榜单中没有找到包含“${state.query.trim()}”的岗位，试试搜索“上海”“组织部”或职位代码。`;
      else if (state.recommendMode === 'catalog') $('emptyText').textContent = '当前画像与意向地区下没有通过已结构化硬条件的总库岗位。可以尝试放宽地区筛选，或核对学历、专业、政治面貌、性别等硬条件。';
      else $('emptyText').textContent = '当前画像与意向地区下没有可展示的岗位。可以尝试放宽地区筛选，或核对政治面貌、专业、性别等硬条件。';
      return;
    }
    table.style.display = '';
    empty.hidden = true;
    tbody.innerHTML = rows.map(({ ev, displayRank }, idx) => {
      const p = ev.position;
      const tc = TIER_CLASS[p.tierShort] || 'safe';
      const rankCls = displayRank <= 3 ? ' top' + displayRank : '';
      const isConditional = ev.status === 'conditional';
      const noCode = /无|未列|序号/.test(p.code);
      return `<tr data-id="${esc(p.id)}" class="${isConditional ? 'row-conditional ' : ''}row-enter" style="animation-delay:${Math.min(idx, 18) * 14}ms" tabindex="0" aria-label="第${displayRank}名 ${esc(p.title)}，点击查看匹配依据">
        <td><span class="rank-badge${rankCls}">${displayRank}</span></td>
        <td><span class="tier-badge ${tc}">${esc(p.tierShort)}</span>${isConditional ? '<span class="status-tag">待核</span>' : ''}<div class="tier-sub">${esc(p.tierFull)}</div></td>
        <td><span class="region-tag">${esc(p.province)}</span></td>
        <td><div class="job-title">${esc(p.title)}</div><div class="job-level">${esc(p.levelGroup)}</div></td>
        <td><span class="code-text${noCode ? ' nocode' : ''}">${esc(p.code)}</span></td>
        <td><span class="quota-text">${esc(p.quotaText)}</span></td>
        <td><span class="reason-text">${esc(p.reason)}</span></td>
        <td><div class="source-cell">${ICON_DOC}<span class="source-text">${esc(p.source)}</span></div></td>
      </tr>`;
    }).join('');
  }

  // ---------- Calculate ----------
  function calculateAndRender(options) {
    options = options || {};
    markAiOutputStale();
    const profile = readProfile();
    state.profile = profile;
    state.supported = state.recommendMode === 'catalog'
      ? ['bachelor', 'master', 'doctor'].includes(profile.degree)
      : profile.degree === 'bachelor';
    state.province = $('provinceFilter').value;
    updateRecommendModeUI();
    renderNotices(profile, state.supported);

    if (!state.supported) {
      state.totalMatched = 0; state.top50 = []; state.seedMatches = [];
      $('seedExtraCount').textContent = '0';
      $('resultSubtitle').textContent = '当前画像超出种子库覆盖范围，暂不生成确定榜单。';
      renderStats([]); renderTable();
      return;
    }

    if (state.recommendMode === 'catalog') {
      const scopedJobs = (CATALOG ? CATALOG.jobs : []).filter(job => state.province === 'all' || job.province === state.province);
      const result = evaluateCatalogProfile(profile, scopedJobs);
      state.catalogMatches = result.candidates;
      state.seedMatches = [];
      state.totalMatched = result.candidates.length;
      state.top50 = result.top;
      $('seedExtraCount').textContent = '0';
      const visibleCatalog = state.top50;
      const conditionalCount = visibleCatalog.filter(ev => ev.status === 'conditional').length;
      const allEligible = result.candidates.filter(ev => ev.status === 'eligible').length;
      const allConditional = result.candidates.length - allEligible;
      const reach = visibleCatalog.filter(ev => ev.position.tierShort === '冲刺').length;
      const steady = visibleCatalog.filter(ev => ev.position.tierShort === '稳妥').length;
      const safe = visibleCatalog.filter(ev => ev.position.tierShort === '保底').length;
      const scopeText = state.province === 'all' ? '全国岗位总库' : `全国岗位总库·${state.province}`;
      const scopeTotal = scopedJobs.length;
      let sub = '';
      if (!result.candidates.length) {
        sub = `${scopeText}中没有通过当前已结构化硬条件的岗位。可以尝试放宽意向地区，或核对学历、专业、政治面貌、性别等条件。`;
      } else if (result.candidates.length > 50) {
        sub = `从${scopeText}（${scopeTotal.toLocaleString('en-US')}条）中筛出 ${result.candidates.length.toLocaleString('en-US')} 个候选岗位（结构化校验通过 ${allEligible} · 含待核项 ${allConditional}），按综合分取前 50 条；冲刺 ${reach} · 稳妥 ${steady} · 保底 ${safe}${conditionalCount ? `；前50条中 ${conditionalCount} 个含待核项。` : '；前50条均通过当前结构化校验。'}`;
      } else {
        sub = `从${scopeText}中筛出 ${result.candidates.length.toLocaleString('en-US')} 个候选岗位（结构化校验通过 ${allEligible} · 含待核项 ${allConditional}），已全部展示；冲刺 ${reach} · 稳妥 ${steady} · 保底 ${safe}${conditionalCount ? `；其中 ${conditionalCount} 个含待核项。` : '；均通过当前结构化校验。'}`;
      }
      $('resultSubtitle').textContent = sub;
      renderStats(visibleCatalog);
      renderTable();
      if (options.scroll) {
        const target = document.querySelector('.results-heading');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    state.catalogMatches = [];
    const all = evaluateProfile(profile, POSITIONS);
    const outsideCount = POSITIONS.filter(p => evaluatePosition(p, profile).status === 'ineligible').length;
    const scoped = state.province === 'all' ? all : all.filter(ev => ev.position.province === state.province);
    state.totalMatched = scoped.length;
    state.seedMatches = scoped;
    state.top50 = scoped.slice(0, 50);
    const visibleSeed = state.showAllSeed ? scoped : state.top50;
    $('seedExtraCount').textContent = Math.max(0, scoped.length - 50);
    const conditionalCount = visibleSeed.filter(ev => ev.status === 'conditional').length;
    const reach = visibleSeed.filter(ev => ev.position.tierShort === '冲刺').length;
    const steady = visibleSeed.filter(ev => ev.position.tierShort === '稳妥').length;
    const safe = visibleSeed.filter(ev => ev.position.tierShort === '保底').length;
    const scopeText = state.province === 'all' ? '当前已核实种子库' : state.province;
    let sub = '';
    if (!all.length) {
      sub = `${scopeText}中没有同时满足当前硬条件的岗位。${outsideCount ? `另有 ${outsideCount} 个岗位因政治面貌、性别、专业或干部年限被剔除。` : ''}`;
    } else if (!scoped.length) {
      sub = `其他地区有 ${all.length} 个可匹配岗位，但当前意向地区「${state.province}」内没有符合项。`;
    } else if (state.showAllSeed && state.totalMatched > 50) {
      sub = `在${scopeText}共匹配 ${state.totalMatched} 个岗位，已展开全部 ${visibleSeed.length} 条（含第51–${state.totalMatched}条扩展备选）。`;
    } else if (state.totalMatched > visibleSeed.length) {
      sub = `在${scopeText}共匹配 ${state.totalMatched} 个岗位，按综合位次取前 ${visibleSeed.length} 个展示。`;
    } else {
      sub = `在${scopeText}共匹配 ${state.totalMatched} 个岗位，已全部展示。`;
    }
    if (scoped.length) sub += ` 冲刺 ${reach} · 稳妥 ${steady} · 保底 ${safe}${conditionalCount ? `；其中 ${conditionalCount} 个含待核项。` : '。'}`;
    $('resultSubtitle').textContent = sub;
    renderStats(visibleSeed);
    renderTable();
    if (options.scroll) {
      const target = document.querySelector('.results-heading');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // ---------- Modal ----------
  function preferenceAssessment(preferred, profile) {
    const labels = [...new Set(preferred || [])];
    return labels.map(flag => {
      let result = '需按当年公告专业目录人工核对';
      if (flag === 'party') result = (profile.politics === 'party' || profile.politics === 'prep') ? '已满足' : '未满足（不影响资格）';
      if (flag === 'legalA') result = profile.legalA ? '已满足' : '未满足（不影响资格）';
      if (flag === 'studentCadre') {
        if (profile.cadre === 'none') result = '未满足（不影响资格）';
        else if (profile.cadre === 'unknown') result = '有经历，时长待核';
        else result = '已满足';
      }
      if (flag === 'master') result = ['master', 'doctor'].includes(profile.degree) ? '已满足' : '未满足（不影响资格）';
      return `${PREFERENCE_LABELS[flag] || flag}：${result}`;
    }).join('；');
  }

  function buildCriteria(ev, profile) {
    const p = ev.position, r = p.rules;
    const list = [];
    const school = schoolEligibility(p, profile);
    list.push({ state: school.status, title: '院校范围', text: school.text });
    list.push({ state: 'pass', title: '学历层次', text: '本科 · 符合该岗位本科可报要求（2027届口径）。' });
    const major = majorEligibility(p, profile);
    list.push({ state: major.status === 'pass' ? 'pass' : 'fail', title: '专业口径', text: major.text });
    const partyTxt = r.party === 'all' ? '不限政治面貌' : (r.party === 'party_or_league' ? '中共党员（含预备）或共青团员' : '中共党员（含预备党员）');
    list.push({ state: 'pass', title: '政治面貌', text: `${partyTxt} · 你填写的是${POLITICS_LABELS[profile.politics]}，符合。` });
    list.push({ state: 'pass', title: '性别条件', text: r.gender === 'male' ? '该岗位限男性；你填写为男，符合。' : `该岗位不限性别；你填写为${GENDER_LABELS[profile.gender]}，符合。` });
    if (r.cadreMinMonths > 0) {
      if (profile.cadre === 'unknown') list.push({ state: 'warn', title: '学生干部／共青团工作经历', text: `该岗位硬性要求约 ${r.cadreMinMonths} 个月（2 年）相关经历。你填写为“有经历，时长待核”，所以列为条件待核，报名前须用任职文件或证明材料确认。` });
      else if (CADRE_MONTHS[profile.cadre] >= r.cadreMinMonths) list.push({ state: 'pass', title: '学生干部／共青团工作经历', text: `该岗位要求约 ${r.cadreMinMonths} 个月；你填写为${CADRE_LABELS[profile.cadre]}，满足。` });
    } else {
      list.push({ state: 'info', title: '学生干部经历', text: '该岗位没有额外的学生干部年限硬门槛；该字段已计入画像，但不改变本岗位资格。' });
    }
    const honorsTxt = profile.honors.length ? profile.honors.map(h => HONOR_LABELS[h]).join('、') : '未勾选';
    list.push({ state: 'info', title: '校级荣誉与奖学金', text: `你勾选：${honorsTxt}。当前岗位不把荣誉或奖学金作为硬性门槛；如果你的政治面貌不是党员，仍需逐岗核验“党员／干部／表彰”替代条款。` });
    if (r.preferred && r.preferred.length) {
      list.push({ state: 'info', title: '优先条件（不影响资格与排序）', text: `${preferenceAssessment(r.preferred, profile)}。以上为原表“优先”表述，只作同等条件下的竞争参考，不作为淘汰条件，也不改变本工具的基础位次。` });
    }
    list.push({ state: 'info', title: '绩点／综合排名', text: `你填写：${RANK_LABELS[profile.rank]}。当前种子库内该岗位未设置硬性排名分数线；未入库的江苏、辽宁部分岗位另有前50%等要求，不在此结论内。` });
    list.push({ state: 'info', title: '其他附加条件', text: '当前已结构化规则未发现该岗位还需要法考A证或参军经历；面试中的文字表达、组织协调等描述性要求，以官方资格审查和考察为准。' });
    return list;
  }

  function openModal(id) {
    const row = state.displayed.find(x => x.ev.position.id === id);
    const ev = row ? row.ev : state.top50.find(x => x.position.id === id);
    if (!ev || !state.profile) return;
    if (row) ev.displayRank = row.displayRank;
    if (ev.position.__catalogJob) {
      openCatalogModal(ev);
      return;
    }
    const p = ev.position;
    const tc = TIER_CLASS[p.tierShort] || 'safe';
    const conditional = ev.status === 'conditional';
    const criteria = buildCriteria(ev, state.profile).map(c => {
      const icon = c.state === 'pass' ? ICON_CHECK : (c.state === 'warn' ? ICON_WARN : ICON_INFO);
      return `<div class="criterion ${c.state}"><span class="check">${icon}</span><div class="criterion-body"><strong>${esc(c.title)}</strong><span>${esc(c.text)}</span></div></div>`;
    }).join('');
    $('modalContent').innerHTML = `
      <div class="modal-kicker">岗位详情 · 当前筛选榜单位次 第 ${ev.displayRank || '—'} 位</div>
      <h2 class="modal-title" id="modalTitle">${esc(p.title)}</h2>
      <div class="modal-meta">
        <span class="tier-badge ${tc}">${esc(p.tierShort)} · ${esc(p.tierFull)}</span>
        ${conditional ? '<span class="status-tag">含待核条件</span>' : '<span class="status-tag" style="background:#e3f6ef;color:#147665;border-color:#c6ebdf">资格明确</span>'}
        <span class="meta-chip">${esc(p.region)} · ${esc(p.province)}</span>
        <span class="meta-chip">${esc(p.levelGroup)}</span>
        <span class="meta-chip">招录 ${esc(p.quotaText)}</span>
        <span class="meta-chip code">${esc(p.code)}</span>
      </div>
      <div class="modal-section"><h4>资格逐项核验</h4><div class="criteria-list">${criteria}</div></div>
      <div class="modal-section"><h4>推荐理由与风险提示</h4><div class="modal-reason">${esc(p.reason)}</div></div>
      <div class="modal-section"><h4>信息来源（可回到原始附件）</h4><div class="modal-source">${esc(p.source)}</div></div>
      <p class="modal-footnote">综合位次与冲／稳／保是规则化相对排序，不是官方评价或录取概率。岗位数据为 2027 届公开附件核实结果，仅供 2028 届备考参考；最终以当年官方公告、职位表与资格审查为准。</p>`;
    const modal = $('detailModal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    $('modalClose').focus();
  }

  function openCatalogModal(ev) {
    const job = ev.position.__catalogJob;
    if (!job) return;
    const tc = TIER_CLASS[ev.position.tierShort] || 'safe';
    const conditional = ev.status === 'conditional';
    const criteria = (ev.checks || []).map(c => {
      const icon = c.state === 'pass' ? ICON_CHECK : (c.state === 'warn' ? ICON_WARN : ICON_INFO);
      return `<div class="criterion ${c.state}"><span class="check">${icon}</span><div class="criterion-body"><strong>${esc(c.title)}</strong><span>${esc(c.text)}</span></div></div>`;
    }).join('');
    const rawRows = [
      ['选调单位', job.unit],
      ['职位', job.title],
      ['地区／层级', `${job.region || ''} · ${job.province || ''} · ${job.levelGroup || ''}`],
      ['学历要求', job.education],
      ['学位要求', job.degree],
      ['本科专业要求', job.majorUndergrad],
      ['研究生专业要求', job.majorGrad],
      ['政治面貌', job.political],
      ['其他要求', job.other],
      ['备注', job.remark],
      ['高校范围', job.schoolScope],
      ['批次／类别', job.category]
    ].filter(([, value]) => String(value || '').trim());
    const rawHtml = rawRows.map(([label, value]) => `<div><strong>${esc(label)}：</strong>${esc(value)}</div>`).join('');
    const notes = ev.notes && ev.notes.length
      ? `<div class="modal-section"><h4>待核与风险提示</h4><div class="modal-reason">${esc(ev.notes.join('；'))}</div></div>`
      : '';
    $('modalContent').innerHTML = `
      <div class="modal-kicker">岗位详情 · 总库推荐榜第 ${ev.displayRank || '—'} 位</div>
      <h2 class="modal-title" id="modalTitle">${esc(ev.position.title)}</h2>
      <div class="modal-meta">
        <span class="tier-badge ${tc}">${esc(ev.position.tierShort)} · ${esc(ev.position.tierFull)}</span>
        ${conditional ? '<span class="status-tag">含待核项</span>' : '<span class="status-tag" style="background:#e3f6ef;color:#147665;border-color:#c6ebdf">结构化校验通过</span>'}
        <span class="meta-chip">${esc(job.region || '')} · ${esc(job.province || '')}</span>
        <span class="meta-chip">${esc(job.levelGroup || '')}</span>
        <span class="meta-chip">招录 ${esc(job.quotaText || '以公告为准')}</span>
        <span class="meta-chip code">${esc(job.code || '')}</span>
      </div>
      <div class="modal-section"><h4>规则初筛逐项结果</h4><div class="criteria-list">${criteria}</div></div>
      ${notes}
      <div class="modal-section"><h4>职位表原文（摘要）</h4><div class="modal-raw">${rawHtml}</div></div>
      <div class="modal-section"><h4>推荐理由与风险提示</h4><div class="modal-reason">${esc(ev.position.reason || '')}</div></div>
      <div class="modal-section"><h4>信息来源（可回到原始附件）</h4><div class="modal-source">${esc(job.source || '')}</div></div>
      <p class="modal-footnote">总库推荐基于职位表字段做规则初筛；未逐岗结构化或未识别的条件必须在当年官方公告、职位表和资格审查中核对。冲／稳／保为相对分档，不是官方评价或录取概率。</p>`;
    const modal = $('detailModal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    $('modalClose').focus();
  }

  function closeModal() {
    $('detailModal').hidden = true;
    document.body.style.overflow = '';
  }

  // ---------- Export ----------
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // avoid CSV formula injection
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportCSV() {
    const rows = state.displayed.length ? state.displayed : [];
    if (!rows.length) { showToast('当前没有可导出的岗位'); return; }
    const headers = ['综合位次', '冲稳保', '资格状态', '梯队', '地区', '层级', '岗位', '职位代码', '名额', '推荐理由／注意', '信息来源'];
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach(({ ev, displayRank }) => {
      const p = ev.position;
      const catalog = Boolean(p.__catalogJob);
      const statusLabel = ev.status === 'conditional'
        ? (catalog ? '含待核项' : '条件待核')
        : (catalog ? '结构化校验通过' : '资格明确');
      lines.push([displayRank, p.tierShort, statusLabel, p.tierFull, p.province, p.levelGroup, p.title, p.code, p.quotaText, p.reason, p.source].map(csvCell).join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `选调罗盘_选岗榜单_${stamp}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast(`已导出 ${rows.length} 条岗位，可用 Excel 打开`);
  }

  function buildCatalogCSV(rows) {
    const headers = [
      '省份', '地区', '批次', '层级', '选调单位', '职位', '职位代码', '名额',
      '学历', '学位', '本科专业要求', '研究生专业要求', '政治面貌', '其他要求',
      '高校范围', '备注', '来源', '来源类型', '数据完整度'
    ];
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach(job => {
      lines.push([
        job.province, job.region, job.category, job.levelGroup, job.unit, job.title,
        job.code, job.quotaText, job.education, job.degree, job.majorUndergrad,
        job.majorGrad, job.political, job.other, job.schoolScope, job.remark,
        job.source, job.sourceType, job.dataCompleteness
      ].map(csvCell).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  function exportCatalogCSV() {
    const rows = state.catalogFiltered || [];
    if (!rows.length) { showToast('当前没有可导出的总库岗位'); return; }
    const blob = new Blob([buildCatalogCSV(rows)], { type: 'text/csv;charset=utf-8;' });
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `选调罗盘_岗位总库_${stamp}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast(`已导出 ${rows.length.toLocaleString('en-US')} 条总库岗位，含当前筛选的全部页`);
  }

  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(state.noticeTimer);
    state.noticeTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  // ---------- National catalog (full imported raw jobs) ----------
  function genderRestriction(job) {
    const text = [job.political, job.other, job.remark, job.title].filter(Boolean).join('；').replace(/\s+/g, '');
    const male = /(仅限|只限|限)男(性|生)?(报考)?/.test(text)
      || /(性别(?:要求|条件)?|要求)[：:]?男(?:性)?(?![女])/.test(text)
      || /(^|[；;])男(?:性)?(?=[；;]|$)/.test(text);
    const female = /(仅限|只限|限)女(性|生)?(报考)?/.test(text)
      || /(性别(?:要求|条件)?|要求)[：:]?女(?:性)?(?![男])/.test(text)
      || /(^|[；;])女(?:性)?(?=[；;]|$)/.test(text);
    if (male && female) return 'both';
    if (male) return 'male';
    if (female) return 'female';
    return 'neutral';
  }

  function partyRequirement(job) {
    const text = String(job.political || '').replace(/\s+/g, '');
    if (!text || text.includes('非中共党员') || text.includes('民主党派')) return 'none';
    if (!/中共党员|中共正式党员|预备党员/.test(text)) return 'none';
    if (/中共正式党员/.test(text) && !/不限|或|优先|之一|三选一|同等条件|共青团员|群众|学生干部/.test(text)) return 'formal_only';
    if (/不限|或|优先|之一|三选一|同等条件|共青团员|群众|学生干部/.test(text)) return 'none';
    return 'required';
  }

  function rankRequirement(job) {
    const text = [job.other, job.remark].filter(Boolean).join(' ');
    if (job.province === '江苏' && ['名校优生选调', '乡镇（街道）选调'].includes(job.category)) return 'bachelor_top50';
    return /本科生班级排名前50%/.test(text) ? 'bachelor_top50' : 'none';
  }

  // 保守识别“对所有报考者硬性要求法律职业资格A类/A证”的条款。
  // 只在同一分句内判断；明确“优先”、仅对法学相关专业附加、或未限定A类的法考要求均不视为硬性A证门槛。
  function legalARequirement(job) {
    const clauses = [];
    ['other', 'political', 'remark', 'majorGrad', 'majorUnderGrad'].forEach(field => {
      String(job[field] || '').split(/[；;。]/).forEach(clause => {
        const text = clause.trim();
        if (text) clauses.push(text);
      });
    });
    const relevant = clauses.filter(text => /A类|A证|（A）|\(A\)/.test(text) && /法律职业资格|司法考试|法考/.test(text));
    if (!relevant.length) return 'none';
    const classify = text => {
      if (text.includes('优先')) return 'preferred';
      const lawMajor = /法学|法律专业|法学类|相关专业/.test(text);
      const conditional = lawMajor && /以法学专业报考|专业报考人员|专业报考者|相关专业需|相关专业须|专业需取得|专业须取得|专业取得|专业需通过|专业须通过|专业考生/.test(text);
      if (conditional) return 'conditional';
      if (/资格证书[:：]\s*法律职业资格A类证书/.test(text) || /须|应|需|必须|取得|具有|通过|录用前/.test(text)) return 'required';
      return 'other';
    };
    const types = relevant.map(classify);
    if (types.includes('required')) return 'required_A';
    if (types.includes('conditional')) return 'conditional_A';
    if (types.includes('preferred')) return 'preferred_A';
    return 'other_A';
  }

  function catalogLegalCRequirement(job) {
    const text = [job.other, job.remark, job.political, job.majorGrad, job.majorUndergrad].filter(Boolean).join('；');
    return /(?:国家)?法律职业资格证书?[（(]?\s*C\s*证及以上|C\s*证及以上/i.test(text);
  }

  // 仅识别安徽职位表中明确写出的替代条件；其他省份的“三选一／优先”等未结构化表述继续保留待核。
  function anhuiAlternativeRequirement(job) {
    if (job.province !== '安徽') return 'none';
    const text = [job.other, job.political, job.remark].filter(Boolean).join('；');
    const three = /满足下列条件之一[:：]\s*①中共党员[，,]\s*②具有学生干部经历[，,]\s*③获得校级及以上表彰奖励/.test(text);
    const two = /满足下列条件之一[:：]\s*①具有学生干部经历[，,]\s*②获得校级及以上表彰奖励/.test(text);
    if (three && two) return 'degree_mixed';
    if (three) return 'party_or_cadre_or_honor';
    if (two) {
      const partyClause = /(?:^|[；;。])\s*\d*[\.、]?\s*中共党员\s*(?:[。；;]|$)/.test(text);
      return partyClause ? 'party_and_cadre_or_honor' : 'cadre_or_honor';
    }
    return 'none';
  }

  function alternativeEligibility(job, profile) {
    const rule = anhuiAlternativeRequirement(job);
    if (rule === 'none') return 'not_applicable';
    const isParty = profile.politics === 'party' || profile.politics === 'prep';
    const hasCadre = profile.cadre !== 'none';
    const hasHonor = (profile.honors || []).some(h => h !== 'college_honor');
    const hasHonorOrCadre = hasCadre || hasHonor;
    if (rule === 'party_or_cadre_or_honor') return isParty || hasHonorOrCadre ? 'pass' : 'fail';
    if (rule === 'party_and_cadre_or_honor') return isParty && hasHonorOrCadre ? 'pass' : 'fail';
    if (rule === 'cadre_or_honor') return hasHonorOrCadre ? 'pass' : 'fail';
    if (rule === 'degree_mixed') {
      if (profile.degree === 'bachelor') return isParty || hasHonorOrCadre ? 'pass' : 'fail';
      return isParty && hasHonorOrCadre ? 'pass' : 'fail';
    }
    return 'pass';
  }

  // 江苏名校优生职位表摘要中的统一硬条件：担任学生干部满1学年。
  // 表彰层级按高校类别和系统可放宽，暂不在此处统一判断，保留待核。
  function cadreDurationRequirement(job) {
    if (job.province === '北京' && /2年以上共青团工作或学生干部经历/.test(String(job.other || ''))) return 'cadre_2year';
    if (job.province !== '江苏') return 'none';
    if (job.category === '乡镇（街道）选调') return 'cadre_1year';
    if (job.category !== '名校优生选调') return 'none';
    return /(?:须|应|需)?担任学生干部满1学年/.test(String(job.other || '')) ? 'cadre_1year' : 'none';
  }

  function cadreDurationEligibility(job, cadre) {
    const requirement = cadreDurationRequirement(job);
    if (requirement === 'none') return 'not_applicable';
    if (cadre === 'none' || cadre === 'lt1') return 'fail';
    if (cadre === 'unknown') return 'unknown';
    if (requirement === 'cadre_2year' && cadre === '1to2') return 'fail';
    return 'pass';
  }

  // 仅对已核实的高校范围返回 pass/fail；其余一律 unknown，页面只剔除明确不可报岗位。
  function catalogSchoolEligibility(job, school) {
    if (!ALL985.includes(school)) return 'unknown';
    const scope = String(job.schoolScope || '');
    if (scope.includes('覆盖全部39所985')) return 'pass';
    if (['广东', '湖南', '黑龙江', '河南', '新疆', '山东', '北京'].includes(job.province)) return 'pass';
    if (job.province === '四川' && !['中国科学技术大学', '国防科技大学'].includes(school)) return 'pass';
    if (job.province === '云南') {
      if (job.category === 'E') {
        if (YN_2027_E_985.includes(school)) return 'pass';
        if (YN_2027_E_EXCLUDED_985.includes(school)) return 'fail';
        return 'unknown';
      }
      return YN_2027_COMMON_985.includes(school) ? 'pass' : 'unknown';
    }
    if (job.province === '山西') return SX_2027_VERIFIED_985.includes(school) ? 'pass' : 'unknown';
    if (job.province === '安徽') {
      const category = String(job.category || '');
      if (category === 'T类') {
        if (AH_2027_T_985.includes(school)) return 'pass';
        if (AH_2027_ABC_985.includes(school)) return 'fail';
        return 'unknown';
      }
      if (['A类', 'B类', 'C类'].includes(category)) {
        return AH_2027_ABC_985.includes(school) ? 'pass' : 'unknown';
      }
      return 'unknown';
    }
    if (job.province === '西藏') return XZ_2027_OFFICIAL_40.includes(school) ? 'pass' : 'fail';
    if (job.province === '宁夏') {
      const categories = scope.split(/[，,、]/).map(item => item.trim()).filter(Boolean);
      return categories.includes('1') ? 'pass' : 'fail';
    }
    if (job.province === '天津') {
      if (scope.includes('全国部分“双一流”建设高校')) return 'pass';
      if (scope.includes('天津市一流学科')) return 'fail';
      return 'unknown';
    }
    if (job.province === '浙江' && scope.includes('浙江省2027常规选调高校范围')) {
      return ZJ36.includes(school) ? 'pass' : 'fail';
    }
    if (job.province === '浙江' && ['同时面向5所政法大学', '市直机关同时面向15所省内高校'].includes(job.category)) {
      return ZJ36.includes(school) ? 'pass' : 'fail';
    }
    if (job.province === '浙江' && job.category === '2027年度浙江省定向紧缺专业选调职位计划表' && !scope.startsWith('浙江2027定向紧缺专业选调')) {
      const listed = scope.split(/[、；;]/).some(token => token.replace(/[（(].*$/, '').replace(/[。\s]/g, '').trim() === school);
      return listed ? 'pass' : 'fail';
    }
    if (job.province === '江苏') {
      if (scope.includes('乡镇（街道）')) {
        if (scope.includes('类别II')) return 'fail';
        if (scope.includes('类别I')) return 'pass';
        return 'unknown';
      }
      if (scope.includes('名校优生')) {
        const match = scope.match(/名单类别([0-9、]+)/);
        if (!match) return 'unknown';
        const category = JS_ELITE_985[school];
        if (!category) return 'fail';
        return match[1].split('、').includes(String(category)) ? 'pass' : 'fail';
      }
      return 'unknown';
    }
    if (school === '中山大学') {
      if (scope.includes('中山大学') && !scope.includes('以官方名单为准')) return 'pass';
    }
    return 'unknown';
  }

  // 只判断浙江定向紧缺中38条无具体专业代码的岗位；需同时核对附件6的学校+专业对应。
  function zjShortageMajorEligibility(job, major, school) {
    if (job.province !== '浙江' || job.category !== '2027年度浙江省定向紧缺专业选调职位计划表') return 'not_applicable';
    const scope = String(job.schoolScope || '');
    if (!scope.startsWith('浙江2027定向紧缺专业选调')) return 'not_applicable';
    const schools = ZJ_SHORTAGE_MAJOR_SCHOOLS[major];
    if (!schools) return 'unknown';
    return schools.includes(school) ? 'pass' : 'fail';
  }

  function catalogSearchText(job) {
    const combined = ((job.unit || '') + (job.title || '')).replace(/市市/g, '市');
    return [
      job.unit, job.title, combined, job.code, job.quotaText, job.degree, job.education,
      job.majorUndergrad, job.majorGrad, job.political, job.other, job.remark,
      job.schoolScope, job.source, job.province, job.levelGroup, job.category,
      job.sourceType, job.dataCompleteness, job.contact
    ].filter(Boolean).join(' ').toLowerCase();
  }

  function catalogMatches(job) {
    if (state.catalogProvince !== 'all' && job.province !== state.catalogProvince) return false;
    const edu = String(job.education || '');
    const bachelorOk = edu.includes('本科') && !edu.includes('研究生（专业栏未列本科）');
    if (state.catalogEducation === 'bachelor' && !bachelorOk) return false;
    const masterOk = /硕士|博士|研究生/.test(edu) || /本科(?:及以上|以上)/.test(edu);
    if (state.catalogEducation === 'master' && !masterOk) return false;
    if (state.catalogUseProfileGender) {
      const restriction = genderRestriction(job);
      const profileGender = state.profileGender;
      if ((profileGender === 'male' && restriction === 'female') || (profileGender === 'female' && restriction === 'male')) return false;
    }
    if (state.catalogUseProfilePolitics) {
      const requirement = partyRequirement(job);
      if (state.profilePolitics === 'prep' && requirement === 'formal_only') return false;
      if ((state.profilePolitics === 'league' || state.profilePolitics === 'masses') && (requirement === 'required' || requirement === 'formal_only')) return false;
    }
    if (state.catalogUseProfileRank && state.profileDegree === 'bachelor' && state.profileRank === 'bottom50' && rankRequirement(job) === 'bachelor_top50') return false;
    if (state.catalogUseProfileLegalA && !state.profileLegalA && legalARequirement(job) === 'required_A') return false;
    if (state.catalogUseProfileAlternative) {
      const alt = alternativeEligibility(job, {
        politics: state.profilePolitics,
        cadre: state.profileCadre,
        honors: state.profileHonors,
        degree: state.profileDegree
      });
      if (alt === 'fail') return false;
    }
    if (state.catalogUseProfileCadreDuration && cadreDurationEligibility(job, state.profileCadre) === 'fail') return false;
    if (state.catalogUseProfileSchool && catalogSchoolEligibility(job, state.profileSchool) === 'fail') return false;
    if (state.catalogUseProfileZJShortage && zjShortageMajorEligibility(job, state.profileMajor, state.profileSchool) === 'fail') return false;
    const q = state.catalogQuery.trim().toLowerCase();
    if (!q) return true;
    return catalogSearchText(job).includes(q);
  }

  // ---------- Total-catalog recommendation (default main pool) ----------
  function catalogEducationLevels(text) {
    const value = String(text || '').replace(/\s+/g, '');
    if (!value) return null;
    if (CATALOG_EDUCATION_LEVELS[value]) return CATALOG_EDUCATION_LEVELS[value];
    if (/仅限博士|^博士$|^博士研究生$/.test(value)) return ['doctor'];
    if (/仅限硕士|^硕士$|^硕士研究生$/.test(value)) return ['master'];
    if (/本科.*(?:及以上|以上)|大学本科.*(?:及以上|以上)/.test(value)) return ['bachelor', 'master', 'doctor'];
    if (/硕士研究生.*(?:及以上|以上)/.test(value)) return ['master', 'doctor'];
    if (/硕士博士/.test(value)) return ['master', 'doctor'];
    if (/研究生/.test(value)) return ['master', 'doctor'];
    if (/本科.*硕士|本科.*研究生/.test(value)) return ['bachelor', 'master'];
    if (/硕士/.test(value)) return ['master'];
    if (/博士/.test(value)) return ['doctor'];
    if (/本科/.test(value)) return ['bachelor'];
    return null;
  }

  function catalogEducationEligibility(job, profile) {
    const levels = catalogEducationLevels(job.education);
    const label = DEGREE_LABELS[profile.degree] || profile.degree;
    if (!levels) {
      return { status: 'unknown', text: `岗位学历要求“${job.education || '未列'}”；你的学历：${label}，需核对公告。` };
    }
    const ok = levels.includes(profile.degree);
    return { status: ok ? 'pass' : 'fail', text: `岗位学历要求：${job.education}；你的学历：${label}，${ok ? '符合' : '不符合'}。` };
  }

  function majorParentPositive(text, parent) {
    if (!parent) return false;
    const terms = [parent];
    if (parent === '理学' || parent === '工学') terms.push('理工');
    if (parent === '文学' || parent === '历史学') terms.push('文史');
    if (parent === '经济学' || parent === '管理学') terms.push('经管');
    if (parent === '农学') terms.push('农林');
    if (parent === '医学') terms.push('医药');
    if (parent === '法学') terms.push('政法');
    for (const term of terms) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp('(^|[、,，;；/（）()\\s。：:])' + escaped + '(?:门类|类)?(?:相关专业|相关|等)?(?=$|[、,，;；/（）()\\s。：:])');
      if (pattern.test(text)) return true;
    }
    return false;
  }

  function majorTokens(text) {
    return String(text || '')
      .replace(/\r/g, '\n')
      .split(/[、,，;；/|｜\-－—\n\t ()（）\[\]【】:：]+/)
      .map(token => token.replace(/^[0-9]+[.、．]?/, '').replace(/\s+/g, ''))
      .filter(Boolean);
  }

  function normalizeMajorToken(token) {
    let value = String(token || '').replace(/\s+/g, '').replace(/^[0-9]+[.、．]?/, '');
    value = value.replace(/\d{2,4}[A-Z]?$/, '');
    value = value.replace(/^(?:本科|研究生|硕士研究生|博士研究生)(?:专业)?/, '');
    value = value.replace(/^(?:一级学科|学科门类|专业)(?:为|是)?/, '');
    value = value.replace(/(?:相关)?专业$/, '').replace(/等$/, '');
    return value;
  }

  // 同一格同时写“本科：…”和“研究生：…”时，只拿与当前学历对应的分句匹配。
  function majorRequirementText(text, level) {
    const original = String(text || '').trim();
    if (!original || !(/本科/.test(original) && /研究生|硕士|博士/.test(original))) return original;
    const marker = level === 'undergrad'
      ? original.match(/本科(?:专业)?\s*[:：]?/)
      : original.match(/(?:研究生|硕士|博士)(?:专业)?\s*[:：]?/);
    if (!marker) return original;
    const rest = original.slice(marker.index + marker[0].length);
    const next = rest.search(level === 'undergrad' ? /研究生|硕士|博士/ : /本科/);
    let selected = next >= 0 ? rest.slice(0, next) : rest;
    selected = selected.replace(/^[-－—\s]+/, '').replace(/[；;。\s]+$/g, '');
    if (selected && /[\u4e00-\u9fffA-Za-z]/.test(selected) && !/^[或和及、]+$/.test(selected)) return selected;
    return original;
  }

  function majorTokenClassCode(token) {
    if (!token) return null;
    if (token === '外国语文学类') return MAJOR_NAME_TO_CODE['外国语言文学类'] || '0502';
    if (['人工智能工程技术', '大数据工程技术'].includes(token)) return 'OTHER_KNOWN_MAJOR';
    if (MAJOR_NAME_TO_CODE[token]) return MAJOR_NAME_TO_CODE[token];
    if (MAJOR_NAME_TO_CODE[`${token}类`]) return MAJOR_NAME_TO_CODE[`${token}类`];
    if (MAJOR_SPECIFIC_BY_NAME[token]) return MAJOR_SPECIFIC_BY_NAME[token];
    if (token.endsWith('类')) {
      const stripped = token.slice(0, -1);
      if (MAJOR_SPECIFIC_BY_NAME[stripped]) return MAJOR_SPECIFIC_BY_NAME[stripped];
    }
    for (const [name, code] of Object.entries(MAJOR_NAME_TO_CODE)) {
      if (name.length >= 3 && token.startsWith(name)) return code;
    }
    return null;
  }

  function majorOfficialCategoryVerdict(value, selected, context) {
    const province = context && context.province;
    const entry = MAJOR_CATEGORY_BY_PROVINCE[province];
    if (!entry) return null;
    // 站点把硕博专业也映射到 92 个本科专业类，因此这里统一使用本科专业类目录。
    const table = entry.undergrad || null;
    if (!table) return null;
    const compact = String(value || '').replace(/[\s、,，;；/|｜（）()：:。]/g, '');
    const matched = [];
    let included = false;
    for (const [label, codes] of Object.entries(table)) {
      const compactLabel = label.replace(/[\s、,，;；/|｜（）()：:。]/g, '');
      if (compactLabel && compact.includes(compactLabel)) {
        matched.push(label);
        if (codes.includes(selected.code)) included = true;
      }
    }
    if (!matched.length) return null;
    return { matched, included, source: entry.source || '' };
  }

  function catalogMajorTextStatus(text, selected, context) {
    const rawValue = String(text || '').trim();
    const value = rawValue.replace(/\s+/g, '');
    if (!value) return { status: 'unknown', matchType: 'unknown', text: '专业要求为空，需核对公告。' };
    if (/原表未列|以公告为准|原表仅列研究生专业|原表未分本硕列示|以定向选调院校对应专业目录为准|^——$|^—$/.test(value)) {
      return { status: 'unknown', matchType: 'unknown', text: '专业要求为原表说明/待核，需核对公告。' };
    }
    if (value.includes('不限')) return { status: 'pass', matchType: 'all', text: '专业不限。' };
    const userParent = selected.parentName;
    const category = majorOfficialCategoryVerdict(value, selected, context);
    if (category && category.included) {
      return {
        status: 'pass',
        matchType: 'official-category',
        text: `符合官方专业目录大类“${category.matched.join('、')}”。`
      };
    }
    if (value.includes(selected.code)) return { status: 'pass', matchType: 'explicit', text: `包含你的专业代码 ${selected.code}。` };
    const tokens = [...new Set(majorTokens(rawValue).map(normalizeMajorToken).filter(Boolean))];
    let otherKnown = false;
    for (const token of tokens) {
      const code = majorTokenClassCode(token);
      if (!code) continue;
      if (code === selected.code) {
        return { status: 'pass', matchType: 'explicit', text: `职位表专业名称或专业类对应你的专业类“${selected.name}”。` };
      }
      otherKnown = true;
    }
    if (majorParentPositive(rawValue, userParent)) {
      return { status: 'pass', matchType: 'parent', text: `包含“${userParent}”门类/大类口径。` };
    }
    if (!otherKnown) {
      for (const parent of MAJOR_PARENT_NAMES) {
        if (parent === userParent) continue;
        if (majorParentPositive(rawValue, parent)) { otherKnown = true; break; }
      }
    }
    if (otherKnown || (category && !category.included)) {
      return {
        status: 'fail',
        matchType: category && !category.included ? 'official-category-other' : 'other',
        text: `职位表专业要求为“${text}”，未匹配 ${selected.name}${category ? `；官方专业大类“${category.matched.join('、')}”不包含 ${selected.name}` : ''}。`
      };
    }
    return { status: 'unknown', matchType: 'unknown', text: `职位表专业要求为“${text}”，未识别到明确匹配，需核对专业目录。` };
  }

  function catalogMajorField(job, field, selected, level) {
    const originalRaw = String(job[field] || '');
    const correction = CATALOG_MAJOR_TEXT_CORRECTIONS[job.id];
    let effective = originalRaw;
    let correctionNote = '';
    if (correction && originalRaw === correction.raw) {
      effective = level === 'undergrad' ? correction.undergrad : correction.graduate;
      correctionNote = `（官方原表值“${originalRaw}”；按${correction.reason}核实为“${effective}”）`;
    }
    const requirementText = majorRequirementText(effective, level);
    return {
      label: level === 'undergrad' ? '本科专业' : '研究生专业',
      raw: `${effective}${correctionNote}`,
      result: catalogMajorTextStatus(requirementText, selected, {
        province: job.province,
        level,
        jobId: job.id
      })
    };
  }

  function catalogMajorEligibility(job, profile) {
    const selected = MAJOR_BY_CODE[profile.major];
    if (!selected) return { status: 'fail', matchType: 'unknown', text: '当前选择不在已支持的专业类目录内。', note: '专业类不支持', fields: [] };
    const fields = [];
    if (profile.degree === 'bachelor') {
      fields.push(catalogMajorField(job, 'majorUndergrad', selected, 'undergrad'));
    } else {
      const remark = String(job.remark || '');
      const gradRaw = String(job.majorGrad || '');
      fields.push(catalogMajorField(job, 'majorGrad', selected, 'graduate'));
      const saysEither = /本科.*研究生.*符合其一即可|本科专业[、和及]?研究生专业/.test(remark);
      const gradPlaceholder = /原表未分本硕列示|原表未列|以公告为准/.test(gradRaw);
      if (saysEither || (gradPlaceholder && String(job.majorUndergrad || '').trim())) {
        fields.push(catalogMajorField(job, 'majorUndergrad', selected, 'undergrad'));
      }
    }
    let chosen = null;
    for (const field of fields) {
      if (field.result.status === 'pass') { chosen = field.result; break; }
      if (field.result.status === 'unknown' && !chosen) chosen = field.result;
    }
    if (!chosen) {
      const failed = fields.find(field => field.result.status === 'fail');
      chosen = failed ? failed.result : { status: 'unknown', matchType: 'unknown', text: '专业要求未能识别，需核对公告。' };
    }
    return {
      status: chosen.status,
      matchType: chosen.matchType,
      text: fields.map(field => `${field.label}：${field.raw || '未列'}`).join('；'),
      note: chosen.text,
      fields
    };
  }

  function isCatalogPoliticalTemplate(job) {
    const text = String(job.political || '');
    return /^见职位要求（通常为党员/.test(text)
      || /^不限（须符合公告规定的10项资格条件之一/.test(text)
      || /^中共党员（含预备党员，截止公告发布日）；或符合公告规定的学生干部经历/.test(text);
  }

  function hunanPoliticalAlternative(job) {
    const text = String(job.political || '');
    return job.province === '湖南' && /中共党员/.test(text) && /学生干部经历/.test(text);
  }

  function sichuanTenItemAlternative(job) {
    return job.province === '四川' && /10项资格条件之一/.test(String(job.political || ''));
  }

  function catalogPartyStatus(job, profile) {
    const requirement = partyRequirement(job);
    const raw = String(job.political || '');
    const isParty = profile.politics === 'party' || profile.politics === 'prep';
    const label = POLITICS_LABELS[profile.politics] || profile.politics;
    if (hunanPoliticalAlternative(job)) {
      const cadreOk = profile.cadre === '1to2' || profile.cadre === 'gte2';
      if (isParty) return { status: 'pass', text: `岗位政治面貌：中共党员（含预备党员）；或任职满1学年的学生干部经历。你填写：${label}，符合党员条件。` };
      if (cadreOk) return { status: 'pass', text: `岗位政治面貌：中共党员（含预备党员）；或任职满1学年的学生干部经历。你的学生干部时长已满足替代条件。` };
      if (profile.cadre === 'unknown') return { status: 'unknown', text: '岗位要求党员，或任职满1学年的学生干部经历；你未填写党员身份，学生干部时长待核。' };
      return { status: 'fail', text: '岗位要求党员，或任职满1学年的学生干部经历；当前画像两项均未确认满足。' };
    }
    if (sichuanTenItemAlternative(job)) {
      const reasons = [];
      if (isParty) reasons.push('党员身份');
      if (profile.military) reasons.push('参军入伍经历');
      if ((profile.honors || []).length) reasons.push('校级荣誉／奖学金');
      if (profile.cadre === '1to2' || profile.cadre === 'gte2') reasons.push('已核学生干部经历');
      if (reasons.length) return { status: 'pass', text: `四川基层选调须符合公告10项资格条件之一；已识别满足：${reasons.join('、')}。` };
      if (profile.cadre === 'unknown') return { status: 'unknown', text: '四川基层选调须符合公告10项资格条件之一；学生干部时长待核，其他未结构化条件仍需核对。' };
      return { status: 'unknown', text: '四川基层选调须符合公告10项资格条件之一；当前画像未识别到已满足项，公告还含其他未结构化条件，需核对。' };
    }
    if (job.province === '安徽' && anhuiAlternativeRequirement(job) === 'none') {
      const actual = [job.other, job.remark].filter(Boolean).join('；');
      if (/(?:^|[；;。\d.、\s])中共党员(?:[。；;]|$)/.test(actual) && !/满足下列条件之一/.test(actual)) {
        return { status: isParty ? 'pass' : 'fail', text: `岗位“其他要求”明确为中共党员；你填写：${label}。` };
      }
    }
    if (requirement === 'required') {
      return { status: isParty ? 'pass' : 'fail', text: `岗位政治面貌要求：${raw || '中共党员（含预备党员）'}；你填写：${label}。` };
    }
    if (requirement === 'formal_only') {
      return { status: profile.politics === 'party' ? 'pass' : 'fail', text: `岗位明确要求中共正式党员；你填写：${label}。` };
    }
    if (isParty) return { status: 'pass', text: `岗位未列出硬性非党员限制；你填写：${label}。` };
    if (/中共党员/.test(raw) && /(或|之一|三选一|二选一)/.test(raw) && !/优先/.test(raw)) {
      return { status: 'unknown', text: `岗位政治面貌为多选条件：${raw}；需核对你的身份是否属于可选项。` };
    }
    return { status: 'pass', text: `岗位未列出硬性党员要求；你填写：${label}。` };
  }

  function catalogAlternativeStatus(job, profile) {
    const rule = anhuiAlternativeRequirement(job);
    if (rule === 'none') return { status: 'not_applicable', text: '该岗位未识别到安徽“党员／干部／表彰”替代条款。' };
    const isParty = profile.politics === 'party' || profile.politics === 'prep';
    const hasHonor = (profile.honors || []).some(h => h !== 'college_honor');
    const cadre = profile.cadre;
    const hasCadre = cadre === '1to2' || cadre === 'gte2';
    const cadreUnknown = cadre === 'unknown';
    const pass = { status: 'pass', text: '已按安徽职位表“满足下列条件之一”规则核对。' };
    const fail = { status: 'fail', text: '未满足该岗位安徽“党员／干部／表彰”替代条件。' };
    const unknown = { status: 'unknown', text: '该岗位依赖“党员／干部／表彰”替代条件，你的干部经历时长待核，需核对。' };
    if (rule === 'party_or_cadre_or_honor') {
      if (isParty || hasHonor || hasCadre) return pass;
      return cadreUnknown ? unknown : fail;
    }
    if (rule === 'party_and_cadre_or_honor') {
      if (!isParty) return fail;
      if (hasHonor || hasCadre) return pass;
      return cadreUnknown ? unknown : fail;
    }
    if (rule === 'cadre_or_honor') {
      if (hasHonor || hasCadre) return pass;
      return cadreUnknown ? unknown : fail;
    }
    if (rule === 'degree_mixed') {
      if (profile.degree === 'bachelor') {
        if (isParty || hasHonor || hasCadre) return pass;
        return cadreUnknown ? unknown : fail;
      }
      if (!isParty) return fail;
      if (hasHonor || hasCadre) return pass;
      return cadreUnknown ? unknown : fail;
    }
    return unknown;
  }

  function stripPreferredClauses(text) {
    return String(text || '')
      .split(/[；;。]/)
      .map(clause => clause.trim())
      .filter(clause => clause && !/优先|同等条件|择优/.test(clause))
      .join('；');
  }

  function catalogServiceObligation(job) {
    const raw = [job.other, job.remark, isCatalogPoliticalTemplate(job) ? '' : job.political].filter(Boolean).join('；');
    const match = raw.match(/在[^；。]*?最低服务年限(?:为)?\s*(\d+)\s*年(?:（含试用期）)?/);
    if (!match) return null;
    return { years: Number(match[1]), text: match[0] };
  }

  function catalogUnresolvedNotes(job, profile) {
    const political = isCatalogPoliticalTemplate(job) ? '' : job.political;
    const raw = stripPreferredClauses([job.other, job.remark, political].filter(Boolean).join('；'));
    const notes = [];
    const add = label => { if (!notes.includes(label)) notes.push(label); };
    const alternative = anhuiAlternativeRequirement(job);
    const cadreRule = cadreDurationRequirement(job);
    const hasAlternative = (alternative && alternative !== 'none') || hunanPoliticalAlternative(job) || sichuanTenItemAlternative(job);
    const hasCadreRule = cadreRule && cadreRule !== 'none';
    if (!hasAlternative && !hasCadreRule && /学生干部|干部经历|共青团工作|团干部/.test(raw)) {
      add('学生干部／共青团工作经历要求未结构化，需核对');
    }
    if (!hasAlternative && /表彰|荣誉|奖学金|三好学生|优秀学生干部|优秀共青团员|优秀共青团干部/.test(raw)) {
      add('表彰奖励要求未结构化，需核对');
    }
    if (/CET[-－]?(?:4|6)|大学英语(?:四|六)级|英语(?:专业)?(?:四|六|八)级|外语(?:水平|等级)(?:要求|考试|证书)|(?:须|应|需|必须)(?:通过|取得)[^；;。]*(?:英语|外语)|雅思|托福|IELTS|TOEFL|TEM[- ]?[48]/i.test(raw)) {
      add('外语等级要求未结构化，需核对');
    }
    if (/户籍|生源/.test(raw)) add('户籍／生源要求未结构化，需核对');
    if (/基层工作经历|工作经历(?:满|不少于|须满|需满)\s*\d|(?:须|需|应|必须)具有[^；;。]*工作经历|(?:须|需|应|必须)有[^；;。]*工作经历|工作经历要求[:：]/.test(raw)) {
      add('工作经历要求未结构化，需核对');
    }
    if (/年龄|周岁/.test(raw)) add('年龄条件未自动判断，需核对');
    if (/法律职业资格|司法考试|法考/.test(raw) && legalARequirement(job) === 'none' && !catalogLegalCRequirement(job)) {
      add('法律职业资格要求未结构化，需核对');
    }
    const certificates = raw.replace(/学历学位证书|毕业证|学位证|学历、学位证书/g, '');
    if (/(?:需|须|应|必须)取得[^；;。]*(?:证书|资格)|(?:需|须|应|必须)通过[^；;。]*(?:考试|资格)/.test(certificates)
      && legalARequirement(job) === 'none') {
      add('其他证书／资格考试要求未结构化，需核对');
    }
    if (!catalogServiceObligation(job) && /最低服务年限|服务年限|服务期/.test(raw)) add('最低服务年限要求需核对');
    return notes;
  }

  function catalogPlatformScore(job) {
    const level = String(job.levelGroup || '');
    const unit = `${job.unit || ''} ${job.title || ''}`;
    const category = String(job.category || '');
    if (/基层选调|乡镇（街道）选调/.test(category) || /基层选调/.test(level)) return 0;
    if (/县（市、区）级单位|县市区直机关|县乡机关|乡镇（街道）|团场及以下|师市派驻团场/.test(level)) return 0;
    if (/县委|县政府|县纪委|乡（镇）|乡镇|街道|村（社区）|团场/.test(unit)) return 0;
    if (/^(省级单位|省直机关|直辖市市级机关|自治区级|兵团本级|师市本级)$/.test(level)) return 2;
    if (/^(地级市直机关|州（市）级单位|直辖市区级机关|市直机关|市直|市地直机关)$/.test(level)) return 1;
    if (/^(县（市、区）级单位|县市区直机关)$/.test(level)) return 0;
    if (/区委|区政府|区纪委/.test(unit)) return 1;
    if (/(北京市|上海市|天津市|重庆市).{0,12}区/.test(unit)) return 1;
    if (/北京市|上海市|天津市|重庆市/.test(unit)) return 2;
    if (/省委|省政府|省纪委|省纪律检查委员会|省人大|省政协|省高级人民法院|省人民检察院|自治区党委|自治区人民政府|自治区纪委|兵团党委|兵团本级/.test(unit)) return 2;
    if (/市委|市政府|市纪委|市人大常委会|市政协|州委|州政府|地区行署|盟委/.test(unit)) return 1;
    if (/市/.test(unit)) return 1;
    if (/省|自治区/.test(unit)) return 2;
    if (/省直|省级|直辖市市级|自治区级|兵团本级/.test(level)) return 2;
    if (/市直|市级|地市|州（市）|区级|直辖市区级/.test(level)) return 1;
    if (/县|乡镇|街道|基层|团场/.test(level)) return 0;
    return 1;
  }

  function catalogTierForIndex(index) {
    if (index < 20) return { short: '冲刺', full: 'S · 相对冲刺（综合序前20）' };
    if (index < 35) return { short: '稳妥', full: 'A · 相对稳妥（综合序21–35）' };
    return { short: '保底', full: 'B · 相对保底（综合序36–50）' };
  }

  function evaluateCatalogJob(job, profile) {
    const fail = reason => null;
    const education = catalogEducationEligibility(job, profile);
    if (education.status === 'fail') return fail('学历不符');
    const major = catalogMajorEligibility(job, profile);
    if (major.status === 'fail') return fail('专业不符');
    const school = catalogSchoolEligibility(job, profile.school);
    if (school === 'fail') return fail('院校不符');
    const party = catalogPartyStatus(job, profile);
    if (party.status === 'fail') return fail('政治面貌不符');
    const gender = genderRestriction(job);
    if ((profile.gender === 'female' && gender === 'male') || (profile.gender === 'male' && gender === 'female')) return fail('性别不符');
    const rankRule = rankRequirement(job);
    if (profile.degree === 'bachelor' && rankRule === 'bachelor_top50' && profile.rank === 'bottom50') return fail('本科排名不符');
    const legalA = legalARequirement(job);
    if (!profile.legalA && legalA === 'required_A') return fail('法律A证要求');
    const legalC = catalogLegalCRequirement(job);
    if (legalC && !(profile.legalA || profile.legalC)) return fail('法律职业资格C证及以上要求');
    const alternative = catalogAlternativeStatus(job, profile);
    if (alternative.status === 'fail') return fail('安徽替代条件不符');
    const cadreDuration = cadreDurationEligibility(job, profile.cadre);
    if (cadreDuration === 'fail') return fail('学生干部任职时长不足');
    const zjShortage = zjShortageMajorEligibility(job, profile.major, profile.school);
    if (zjShortage === 'fail') return fail('浙江定向紧缺学校+专业不符');

    let status = 'eligible';
    const notes = [];
    const checks = [];
    const addNote = note => { if (note && !notes.includes(note)) notes.push(note); };
    const check = (state, title, text) => checks.push({ state, title, text });
    check(education.status === 'pass' ? 'pass' : 'warn', '学历层次', education.text);
    if (education.status === 'unknown') { status = 'conditional'; addNote('学历要求待核'); }
    check(major.status === 'pass' ? 'pass' : 'warn', '专业口径', `${major.text || '专业要求未列'}；${major.note || ''}`);
    if (major.status === 'unknown') { status = 'conditional'; addNote('专业要求待核'); }
    if (school === 'unknown') { status = 'conditional'; addNote('院校范围待核'); check('warn', '院校范围', `该校在${job.province}的院校范围尚未完全结构化，需核对官方名单。`); }
    else check('pass', '院校范围', `官方/已核实范围判定：${job.schoolScope || '以官方名单为准'}。`);
    check(party.status === 'pass' ? 'pass' : 'warn', '政治面貌', party.text);
    if (party.status === 'unknown') { status = 'conditional'; addNote('政治面貌多选条件待核'); }
    check('pass', '性别条件', gender === 'male' ? `岗位限男性；你填写：${GENDER_LABELS[profile.gender]}。` : (gender === 'female' ? `岗位限女性；你填写：${GENDER_LABELS[profile.gender]}。` : '岗位未显示明确性别限制。'));
    if (rankRule === 'bachelor_top50') {
      if (profile.degree !== 'bachelor') { status = 'conditional'; addNote('本科排名条件需核对'); check('warn', '排名条件', '岗位提到本科班级排名前50%，你的学历层次为硕博，需核对是否适用。'); }
      else if (profile.rank === 'unknown') { status = 'conditional'; addNote('排名条件待核'); check('warn', '排名成绩', '岗位要求本科生班级排名前50%，你填写为不确定，需核对。'); }
      else check('pass', '排名成绩', `岗位要求本科生班级排名前50%；你填写：${RANK_LABELS[profile.rank]}。`);
    }
    if (legalA !== 'none') {
      if (profile.legalA) check('pass', '法律职业资格', '你填写已取得法律职业资格A证，符合该岗位的A证要求（如有）。');
      else if (legalA === 'required_A') { /* already excluded */ }
      else if (legalA === 'conditional_A' || legalA === 'other_A') { status = 'conditional'; addNote('法律A证附加条件待核'); check('warn', '法律职业资格', `岗位涉及法律职业资格A证（${legalA}），需核对是否仅适用于法学相关专业或是否必须在报名前取得。`); }
      else if (legalA === 'preferred_A') check('info', '法律职业资格', 'A证仅作为优先条件，不影响资格。');
    }
    if (legalC) {
      check('pass', '法律职业资格', `岗位要求取得国家法律职业资格C证及以上；你填写：${profile.legalA ? 'A证' : 'C证'}。`);
    }
    if (alternative.status !== 'not_applicable') {
      check(alternative.status === 'pass' ? 'pass' : 'warn', '安徽党员／干部／表彰替代条件', alternative.text);
      if (alternative.status === 'unknown') { status = 'conditional'; addNote('安徽替代条件待核'); }
    }
    const cadreRule = cadreDurationRequirement(job);
    if (cadreDuration === 'unknown') {
      const twoYear = cadreRule === 'cadre_2year';
      status = 'conditional';
      addNote(twoYear ? '学生干部／共青团工作经历时长待核' : '江苏学生干部任职时长待核');
      check('warn', '学生干部任职时长', twoYear
        ? '岗位要求在校期间有2年以上共青团工作或学生干部经历；你填写为有经历、时长待核。'
        : '岗位要求担任学生干部满1学年，你填写为时长待核。');
    } else if (cadreDuration === 'pass') {
      check('pass', '学生干部任职时长', cadreRule === 'cadre_2year' ? '已满足岗位的2年以上共青团工作或学生干部经历要求。' : '已满足岗位的1学年学生干部任职要求。');
    }
    if (zjShortage === 'unknown') { status = 'conditional'; addNote('浙江定向紧缺学校+专业待核'); check('warn', '浙江定向紧缺', '该岗位需要按学校+专业核对附件6名单，当前专业类未完全接入。'); }
    else if (zjShortage === 'pass') check('pass', '浙江定向紧缺', '学校+专业匹配浙江定向紧缺附件6名单。');
    const unresolved = catalogUnresolvedNotes(job, profile);
    unresolved.forEach(addNote);
    if (unresolved.length) {
      status = 'conditional';
      check('warn', '其他待核条件', unresolved.join('；'));
    } else {
      check('info', '其他条件', '未识别到额外未结构化硬条件；年龄、荣誉／奖学金、参军经历等仍需核对公告。');
    }
    const serviceObligation = catalogServiceObligation(job);
    if (serviceObligation) {
      check('info', '最低服务年限', `${serviceObligation.text}；这是职位表载明的录用后服务义务，不改变当前报名资格判断。`);
    }

    const score = catalogPlatformScore(job) * 6
      + Math.min(Number(job.quotaNum) || 1, 10) * 0.4
      + (major.matchType === 'explicit' ? 4 : major.matchType === 'official-category' ? 3 : major.matchType === 'parent' ? 3 : major.matchType === 'all' ? 2 : 0)
      + (status === 'eligible' ? 2 : 0)
      + (school === 'pass' ? 1 : 0)
      + 1;
    const reasonParts = [
      `总库规则初筛：${job.levelGroup || '单位层级见职位表'}，名额${job.quotaText || '以公告为准'}`,
      major.status === 'pass' ? `专业匹配：${major.matchType === 'all' ? '不限' : major.matchType === 'explicit' ? '明确匹配' : major.matchType === 'official-category' ? '官方专业大类匹配' : '门类匹配'}` : '专业要求待核',
    ];
    if (notes.length) reasonParts.push(`待核：${notes.slice(0, 3).join('；')}${notes.length > 3 ? '等' : ''}`);
    else reasonParts.push('已通过当前已结构化硬条件；其他未结构化条件仍需核对');
    const tier = { short: '', full: '' };
    const view = {
      ...job,
      title: job.unit ? `${job.unit}｜${job.title}` : job.title,
      tierShort: tier.short,
      tierFull: tier.full,
      reason: reasonParts.join('；') + '。',
      __catalogJob: job
    };
    return { position: view, status, notes, checks, score, major, education, school, party, alternative, cadreDuration, zjShortage, rankRule, legalA };
  }

  function evaluateCatalogProfile(profile, jobs) {
    const candidates = [];
    for (const job of (jobs || [])) {
      const evaluation = evaluateCatalogJob(job, profile);
      if (evaluation) candidates.push(evaluation);
    }
    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if ((b.position.quotaNum || 0) !== (a.position.quotaNum || 0)) return (b.position.quotaNum || 0) - (a.position.quotaNum || 0);
      return String(a.position.code || '').localeCompare(String(b.position.code || ''), 'zh-Hans-CN');
    });
    const top = candidates.slice(0, 50);
    top.forEach((evaluation, index) => {
      const tier = catalogTierForIndex(index);
      evaluation.position.tierShort = tier.short;
      evaluation.position.tierFull = tier.full;
    });
    return { candidates, top };
  }

  function renderCatalog() {
    if (!CATALOG) return;
    state.catalogFiltered = CATALOG.jobs.filter(catalogMatches);
    const total = state.catalogFiltered.length;
    const pages = Math.max(1, Math.ceil(total / state.catalogPageSize));
    if (state.catalogPage >= pages) state.catalogPage = pages - 1;
    if (state.catalogPage < 0) state.catalogPage = 0;
    const start = state.catalogPage * state.catalogPageSize;
    const rows = state.catalogFiltered.slice(start, start + state.catalogPageSize);
    $('catalogBody').innerHTML = rows.map(j => {
      const under = String(j.majorUndergrad || '').trim();
      const grad = String(j.majorGrad || '').trim();
      const majorText = /原表仅列研究生专业/.test(under) && grad ? grad : (under || grad || '—');
      const sameName = j.unit && j.title && j.unit === j.title;
      const reqParts = [String(j.political || '').trim(), String(j.other || '').trim()].filter(Boolean);
      const reqText = reqParts.filter((v, i) => i === 0 || !reqParts.slice(0, i).some(x => x.includes(v))).join('；') || '—';
      return `<tr>
      <td><span class="catalog-prov prov-${esc(j.province)}">${esc(j.province)}</span></td>
      <td><div class="catalog-unit">${esc(j.unit)}</div></td>
      <td><div class="catalog-job"${sameName ? ' title="原表只列合并的“职位名称”，与单位栏为同一原文"' : ''}>${esc(sameName ? '—' : j.title)}</div></td>
      <td><span class="catalog-code">${esc(j.code)}</span></td>
      <td><span class="catalog-quota">${esc(j.quotaText)}</span></td>
      <td>${esc(j.education)}</td>
      <td><div class="catalog-clamp" title="${esc(majorText)}">${esc(majorText)}</div></td>
      <td><div class="catalog-clamp" title="${esc(reqText)}">${esc(reqText)}</div></td>
      <td><div class="catalog-clamp" title="${esc(j.schoolScope)}">${esc(j.schoolScope || '—')}</div></td>
      <td><div class="catalog-source">${esc(j.source)}</div></td>
    </tr>`;
    }).join('');
    $('catalogCount').textContent = `筛出 ${total.toLocaleString('en-US')} 条`;
    const schoolSummary = $('catalogSchoolSummary');
    if (state.catalogUseProfileSchool && state.profileSchool) {
      const counts = { pass: 0, fail: 0, unknown: 0 };
      CATALOG.jobs.forEach(job => {
        const status = catalogSchoolEligibility(job, state.profileSchool);
        counts[status] = (counts[status] || 0) + 1;
      });
      schoolSummary.hidden = false;
      schoolSummary.textContent = `院校范围（全库，${state.profileSchool}）：已核可报 ${counts.pass.toLocaleString('en-US')} 条 · 明确不可报 ${counts.fail.toLocaleString('en-US')} 条 · 待核 ${counts.unknown.toLocaleString('en-US')} 条`;
    } else {
      schoolSummary.hidden = true;
      schoolSummary.textContent = '';
    }
    const zjSummary = $('catalogZJShortageSummary');
    if (state.catalogUseProfileZJShortage) {
      const counts = { pass: 0, fail: 0, unknown: 0 };
      CATALOG.jobs.forEach(job => {
        const status = zjShortageMajorEligibility(job, state.profileMajor, state.profileSchool);
        if (status !== 'not_applicable') counts[status] = (counts[status] || 0) + 1;
      });
      const majorName = (MAJOR_BY_CODE[state.profileMajor] || {}).name || state.profileMajor;
      zjSummary.hidden = false;
      zjSummary.textContent = ZJ_SHORTAGE_MAJOR_SCHOOLS[state.profileMajor]
        ? `浙江定向紧缺（学校＋专业，${state.profileSchool}·${majorName}）：38条中符合 ${counts.pass} 条 · 不符合 ${counts.fail} 条 · 待核 ${counts.unknown} 条`
        : `浙江定向紧缺（学校＋专业）：当前专业类尚未接入附件6对应关系，38条保留待核。`;
    } else {
      zjSummary.hidden = true;
      zjSummary.textContent = '';
    }
    $('catalogRange').textContent = total ? `第 ${start + 1}–${Math.min(start + state.catalogPageSize, total)} 条，共 ${total.toLocaleString('en-US')} 条` : '没有符合条件的岗位';
    $('catalogPageInfo').textContent = `${state.catalogPage + 1} / ${pages}`;
    $('catalogPrev').disabled = state.catalogPage <= 0;
    $('catalogNext').disabled = state.catalogPage >= pages - 1;
  }

  function initCatalog() {
    if (!CATALOG) return;
    $('catalogTotal').textContent = CATALOG.meta.totalRows.toLocaleString('en-US');
    $('catalogProvinceCount').textContent = CATALOG.meta.ingestedProvinces.length;
    $('catalogQuotaTotal').textContent = CATALOG.jobs.reduce((sum, job) => sum + (Number(job.quotaNum) || 0), 0).toLocaleString('en-US');
    const sel = $('catalogProvince');
    CATALOG.meta.ingestedProvinces.forEach(pr => {
      const o = document.createElement('option');
      o.value = pr;
      o.textContent = `${pr}（${CATALOG.meta.counts[pr].toLocaleString('en-US')}条）`;
      sel.appendChild(o);
    });
    $('catalogSearch').addEventListener('input', e => { state.catalogQuery = e.target.value || ''; state.catalogPage = 0; renderCatalog(); });
    $('catalogProvince').addEventListener('change', e => { state.catalogProvince = e.target.value; state.catalogPage = 0; renderCatalog(); });
    $('catalogEducation').addEventListener('change', e => { state.catalogEducation = e.target.value; state.catalogPage = 0; renderCatalog(); });
    $('catalogGenderProfile').addEventListener('change', e => { state.catalogUseProfileGender = e.target.checked; state.catalogPage = 0; renderCatalog(); });
    $('catalogPoliticsProfile').addEventListener('change', e => { state.catalogUseProfilePolitics = e.target.checked; state.catalogPage = 0; renderCatalog(); });
    $('catalogRankProfile').addEventListener('change', e => { state.catalogUseProfileRank = e.target.checked; state.catalogPage = 0; renderCatalog(); });
    $('catalogLegalAProfile').addEventListener('change', e => { state.catalogUseProfileLegalA = e.target.checked; state.catalogPage = 0; renderCatalog(); });
    $('catalogAlternativeProfile').addEventListener('change', e => { state.catalogUseProfileAlternative = e.target.checked; state.catalogPage = 0; renderCatalog(); });
    $('catalogCadreDurationProfile').addEventListener('change', e => { state.catalogUseProfileCadreDuration = e.target.checked; state.catalogPage = 0; renderCatalog(); });
    $('catalogSchoolProfile').addEventListener('change', e => { state.catalogUseProfileSchool = e.target.checked; state.catalogPage = 0; renderCatalog(); });
    $('catalogZJShortageProfile').addEventListener('change', e => { state.catalogUseProfileZJShortage = e.target.checked; state.catalogPage = 0; renderCatalog(); });
    $('catalogExportBtn').addEventListener('click', exportCatalogCSV);
    const quick = $('catalogQuickFilters');
    const keywords = ['学生干部', '法律职业资格', '参军入伍', '专业不限', '三支一扶', '最低服务年限'];
    quick.innerHTML = '<span>常用条件</span>' + keywords.map(keyword => {
      const count = CATALOG.jobs.filter(job => catalogSearchText(job).includes(keyword.toLowerCase())).length;
      return `<button type="button" data-q="${esc(keyword)}" title="全库命中条数">${esc(keyword)}<small>${count.toLocaleString('en-US')}</small></button>`;
    }).join('');
    quick.addEventListener('click', e => {
      const button = e.target.closest('button[data-q]');
      if (!button) return;
      const keyword = button.dataset.q;
      const next = state.catalogQuery === keyword ? '' : keyword;
      $('catalogSearch').value = next;
      state.catalogQuery = next;
      state.catalogPage = 0;
      renderCatalog();
    });
    $('catalogPrev').addEventListener('click', () => { if (state.catalogPage > 0) { state.catalogPage--; renderCatalog(); } });
    $('catalogNext').addEventListener('click', () => { const pages = Math.ceil(state.catalogFiltered.length / state.catalogPageSize); if (state.catalogPage < pages - 1) { state.catalogPage++; renderCatalog(); } });
    renderCatalog();
  }

  // ---------- Provincial coverage ledger ----------
  function initCoverage() {
    const coverage = window.SELECTION_COVERAGE;
    const grid = $('coverageGrid');
    if (!coverage || !grid || !CATALOG) return;
    const items = coverage.items || [];
    const ingested = items.filter(item => item.status === 'ingested').length;
    $('coverageSummary').textContent = `${ingested} / ${items.length}`;
    grid.innerHTML = items.map(item => {
      const isIngested = item.status === 'ingested';
      const count = isIngested ? Number(CATALOG.meta.counts[item.province] || 0) : null;
      const status = isIngested ? '已入库' : (item.statusLabel || '待补');
      const countText = count === null ? '—' : `${count.toLocaleString('en-US')}条`;
      const link = item.url
        ? `<a class="coverage-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.linkText || '官方依据')} ↗</a>`
        : '';
      return `<article class="coverage-item ${isIngested ? 'ok' : 'pending'}">
        <div class="coverage-head"><strong>${esc(item.province)}</strong><span class="coverage-badge">${esc(status)}</span><span class="coverage-count">${esc(countText)}</span></div>
        <p>${esc(item.note || '')}</p>${link}
      </article>`;
    }).join('');
  }

  // ---------- Optional AI advice (OpenAI-compatible API) ----------
  const AI_SETTINGS_KEY = 'xd_ai_settings_v1';

  function readSavedAiSettings() {
    try {
      const raw = sessionStorage.getItem(AI_SETTINGS_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : null;
    } catch (error) {
      return null;
    }
  }

  function saveAiSettings(settings) {
    try {
      sessionStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
      return true;
    } catch (error) {
      return false;
    }
  }

  function clearSavedAiSettings() {
    try { sessionStorage.removeItem(AI_SETTINGS_KEY); } catch (error) { /* ignore */ }
  }

  function fillAiSettings(settings) {
    const values = settings || {};
    if ($('aiBaseUrl')) $('aiBaseUrl').value = values.baseUrl || '';
    if ($('aiModel')) $('aiModel').value = values.model || '';
    if ($('aiKey')) $('aiKey').value = values.apiKey || '';
  }

  function readAiForm() {
    return {
      baseUrl: ($('aiBaseUrl').value || '').trim(),
      model: ($('aiModel').value || '').trim(),
      apiKey: ($('aiKey').value || '').trim()
    };
  }

  function setAiStatus(text, kind) {
    const element = $('aiStatus');
    if (!element) return;
    element.textContent = text || '';
    element.className = 'ai-status' + (kind ? ' ' + kind : '');
  }

  function showAiFeedback(text, isError) {
    const element = $('aiFeedback');
    if (!element) return;
    element.textContent = text || '';
    element.hidden = !text;
    element.classList.toggle('error', Boolean(isError));
  }

  function markAiOutputStale() {
    state.aiRequestSeq += 1;
    const output = $('aiOutput');
    const hadOutput = Boolean(output && !output.hidden);
    const wasBusy = Boolean(state.aiBusy);
    if (hadOutput) {
      output.hidden = true;
      if ($('aiOutputText')) $('aiOutputText').textContent = '';
      if ($('aiOutputMeta')) $('aiOutputMeta').textContent = '';
    }
    if (hadOutput || wasBusy) showAiFeedback('画像或筛选已变化，已忽略上一次 AI 结果，请重新生成。', false);
  }

  async function loadAiConfig() {
    const settingsPanel = $('aiSettings');
    if (location.protocol === 'file:') {
      state.aiServerConfig = null;
      setAiStatus('需通过 server.py 启动才能调用 API', 'warn');
      if (settingsPanel) { settingsPanel.hidden = false; settingsPanel.open = true; }
      const saved = readSavedAiSettings();
      if (saved) fillAiSettings(saved);
      showAiFeedback('当前通过 file:// 打开，规则推荐可用，但 AI 接口需要本地服务。请运行“启动网站.bat”或 server.py。', true);
      return null;
    }
    try {
      const response = await fetch('api/config', { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!response.ok) {
        const error = new Error('HTTP ' + response.status);
        error.httpStatus = response.status;
        throw error;
      }
      const config = await response.json();
      if (!config || !config.ok) throw new Error('配置接口返回异常');
      state.aiServerConfig = config;
      state.aiStaticDeployment = false;
      if (config.serverConfigured) {
        setAiStatus('服务端已配置：' + (config.model || '模型'), 'ok');
        if (settingsPanel) settingsPanel.hidden = true;
        clearSavedAiSettings();
        fillAiSettings({ baseUrl: '', model: '', apiKey: '' });
      } else {
        setAiStatus('尚未配置 API，可在下方填写临时密钥', 'warn');
        if (settingsPanel) { settingsPanel.hidden = false; settingsPanel.open = true; }
        const saved = readSavedAiSettings();
        fillAiSettings(saved || {
          baseUrl: config.baseUrl || config.defaultBaseUrl || 'https://api.deepseek.com',
          model: config.model || config.defaultModel || 'deepseek-chat',
          apiKey: ''
        });
      }
      return config;
    } catch (error) {
      state.aiServerConfig = null;
      const localRuntime = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.hostname.endsWith('.localhost');
      const missingApi = error && error.httpStatus === 404;
      if (!localRuntime || missingApi) {
        state.aiStaticDeployment = true;
        setAiStatus('静态部署：AI 需自备后端（规则推荐可用）', 'warn');
        if (settingsPanel) settingsPanel.hidden = true;
        showAiFeedback('当前页面是静态部署，未提供 /api/config。AI 辅助解读需要自备 server.py 或兼容后端；规则推荐、筛选和导出不受影响。', true);
        return null;
      }
      state.aiStaticDeployment = false;
      setAiStatus('API 服务未连接，请重启 server.py', 'warn');
      if (settingsPanel) { settingsPanel.hidden = false; settingsPanel.open = true; }
      const saved = readSavedAiSettings();
      if (saved) fillAiSettings(saved);
      return null;
    }
  }

  function buildAiPayload() {
    const profile = state.profile || readProfile();
    const major = MAJOR_BY_CODE[profile.major];
    const jobs = (state.top50 || []).slice(0, 10).map((evaluation, index) => {
      const position = evaluation.position;
      const raw = position.__catalogJob;
      return {
        rank: index + 1,
        tier: position.tierShort,
        status: evaluation.status,
        statusLabel: evaluation.status === 'eligible'
          ? (raw ? '规则引擎：已通过当前已结构化硬条件' : '规则引擎：已满足当前已结构化硬条件')
          : '规则引擎：含待核项',
        province: position.province,
        levelGroup: position.levelGroup,
        title: position.title,
        code: position.code,
        quota: position.quotaText,
        reason: position.reason,
        notes: evaluation.notes || [],
        source: position.source,
        ...(raw ? {
          education: raw.education,
          degreeRequirement: raw.degree,
          majorUndergrad: raw.majorUndergrad,
          majorGrad: raw.majorGrad,
          political: raw.political,
          other: raw.other,
          remark: raw.remark,
          schoolScope: raw.schoolScope,
          category: raw.category
        } : {})
      };
    });
    return {
      profile: {
        school: profile.school,
        degree: DEGREE_LABELS[profile.degree] || profile.degree,
        major: major ? `${major.name}（${major.code}）` : profile.major,
        targetYear: profile.targetYear,
        gender: GENDER_LABELS[profile.gender] || profile.gender,
        politics: POLITICS_LABELS[profile.politics] || profile.politics,
        cadre: CADRE_LABELS[profile.cadre] || profile.cadre,
        rank: RANK_LABELS[profile.rank] || profile.rank,
        honors: (profile.honors || []).map(value => HONOR_LABELS[value] || value),
        military: Boolean(profile.military),
        legalA: Boolean(profile.legalA),
        legalC: Boolean(profile.legalC),
        provinceFilter: state.province === 'all' ? '全部意向地区' : state.province
      },
      jobs,
      pool: state.recommendMode,
      matchedCount: state.totalMatched,
      shownCount: (state.top50 || []).length,
      provinceFilter: state.province === 'all' ? '全部意向地区' : state.province
    };
  }

  async function generateAiAdvice() {
    if (state.aiBusy) return;
    if (location.protocol === 'file:') {
      showAiFeedback('请通过本地服务启动网站后再使用 AI 辅助解读。', true);
      return;
    }
    if (!$('aiConsent').checked) {
      showAiFeedback('请先勾选知情同意，再生成 AI 辅助解读。', true);
      $('aiConsent').focus();
      return;
    }
    if (!state.top50 || !state.top50.length) {
      showAiFeedback('当前没有可分析的推荐岗位，请先调整画像或意向地区。', true);
      return;
    }
    let config = state.aiServerConfig;
    if (!config) config = await loadAiConfig();
    if (!config) {
      const localRuntime = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.hostname.endsWith('.localhost');
      showAiFeedback(state.aiStaticDeployment
        ? '当前页面未提供 AI 代理（GitHub Pages 静态部署不提供 /api/config）；规则推荐、筛选和导出正常。如需 AI，请在自托管 server.py 上运行或另行部署后端。'
        : localRuntime
        ? '本地 API 服务未连接，请重启 server.py 后重试。'
        : '当前是静态部署，未提供 AI 代理；规则推荐正常。如需 AI，请在自托管 server.py 上运行或另行部署后端。', true);
      return;
    }
    const payload = buildAiPayload();
    if (!config.serverConfigured) {
      const form = readAiForm();
      if (!form.baseUrl || !form.model) {
        showAiFeedback('请先填写 Base URL 和模型。', true);
        $('aiSettings').open = true;
        return;
      }
      if (!form.apiKey) {
        showAiFeedback('请先填写 API Key，或设置服务端环境变量 XD_LLM_API_KEY。', true);
        $('aiSettings').open = true;
        $('aiKey').focus();
        return;
      }
      if (!/^https?:\/\//i.test(form.baseUrl)) {
        showAiFeedback('Base URL 必须以 http:// 或 https:// 开头。', true);
        return;
      }
      payload.baseUrl = form.baseUrl;
      payload.model = form.model;
      payload.apiKey = form.apiKey;
    }
    const requestSeq = ++state.aiRequestSeq;
    state.aiBusy = true;
    const button = $('aiGenerateBtn');
    const originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = '生成中…';
    $('aiOutput').hidden = true;
    showAiFeedback('正在调用 API 生成辅助解读…', false);
    try {
      const response = await fetch('api/advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-XD-Advice': '1' },
        body: JSON.stringify(payload)
      });
      let data = null;
      try { data = await response.json(); } catch (error) { data = null; }
      if (requestSeq !== state.aiRequestSeq) return;
      if (!response.ok || !data || !data.ok) {
        throw new Error((data && data.message) || ('API 请求失败（HTTP ' + response.status + '）'));
      }
      const content = String(data.content || '').trim();
      if (!content) throw new Error('API 返回内容为空');
      $('aiOutputText').textContent = content;
      const meta = [];
      if (data.model) meta.push('模型：' + data.model);
      if (data.usage && Number.isFinite(Number(data.usage.total_tokens))) meta.push('tokens：' + data.usage.total_tokens);
      $('aiOutputMeta').textContent = meta.join(' · ');
      $('aiOutput').hidden = false;
      showAiFeedback('已生成 AI 辅助解读。' + (meta.length ? '（' + meta.join('，') + '）' : ''), false);
    } catch (error) {
      if (requestSeq !== state.aiRequestSeq) return;
      showAiFeedback('生成失败：' + (error && error.message ? error.message : '未知错误'), true);
    } finally {
      state.aiBusy = false;
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }

  function initAiAssistant() {
    if (!$('aiGenerateBtn')) return;
    const settingsPanel = $('aiSettings');
    if (settingsPanel) settingsPanel.open = false;
    const saved = readSavedAiSettings();
    if (saved) fillAiSettings(saved);
    $('aiGenerateBtn').addEventListener('click', generateAiAdvice);
    $('aiClearOutputBtn').addEventListener('click', () => {
      state.aiRequestSeq += 1;
      $('aiOutput').hidden = true;
      $('aiOutputText').textContent = '';
      $('aiOutputMeta').textContent = '';
      showAiFeedback('', false);
    });
    $('aiSaveSettings').addEventListener('click', () => {
      const settings = readAiForm();
      if (!settings.baseUrl || !settings.model || !settings.apiKey) {
        showAiFeedback('请先填写 Base URL、模型和 API Key。', true);
        return;
      }
      if (!/^https?:\/\//i.test(settings.baseUrl)) {
        showAiFeedback('Base URL 必须以 http:// 或 https:// 开头。', true);
        return;
      }
      if (saveAiSettings(settings)) {
        showAiFeedback('已保存到当前浏览器会话；关闭标签页后会自动清除。', false);
      } else {
        showAiFeedback('浏览器禁止了会话存储，请直接填写后点击生成，或使用服务端环境变量配置。', true);
      }
    });
    $('aiClearSettings').addEventListener('click', () => {
      clearSavedAiSettings();
      $('aiKey').value = '';
      showAiFeedback('已清除当前会话中的临时 API 密钥。', false);
    });
    loadAiConfig();
  }

  // ---------- Init ----------
  function populateChoiceSelects() {
    const schoolSel = $('school');
    schoolSel.innerHTML = '';
    const groups = new Map();
    UNIVERSITIES.forEach(u => {
      if (!groups.has(u.province)) {
        const og = document.createElement('optgroup');
        og.label = u.province;
        groups.set(u.province, og);
        schoolSel.appendChild(og);
      }
      const o = document.createElement('option');
      o.value = u.name;
      o.textContent = u.name === '中山大学' ? '中山大学（院校范围已核实）' : u.name;
      groups.get(u.province).appendChild(o);
    });
    const majorSel = $('major');
    majorSel.innerHTML = '';
    const mg = new Map();
    MAJORS.forEach(m => {
      if (!mg.has(m.parent)) {
        const og = document.createElement('optgroup');
        og.label = `${m.parent} ${m.parentName}`;
        mg.set(m.parent, og);
        majorSel.appendChild(og);
      }
      const o = document.createElement('option');
      o.value = m.code;
      o.textContent = `${m.name}（${m.code}）`;
      mg.get(m.parent).appendChild(o);
    });
  }

  function init() {
    // 意向地区：总库模式覆盖所有已入库省份；种子模式仅在有种子岗位的省份出结果。
    const provinces = [];
    const catalogProvinces = CATALOG && Array.isArray(CATALOG.meta.ingestedProvinces) ? CATALOG.meta.ingestedProvinces : [];
    if (catalogProvinces.length) provinces.push(...catalogProvinces);
    else POSITIONS.forEach(p => { if (!provinces.includes(p.province)) provinces.push(p.province); });
    $('heroCount').textContent = CATALOG ? CATALOG.meta.totalRows.toLocaleString('en-US') : DATA.meta.verifiedCount;
    $('heroSchoolCount').textContent = UNIVERSITIES.length;
    $('heroMajorCount').textContent = MAJORS.length;
    const sel = $('provinceFilter');
    provinces.forEach(pr => { const o = document.createElement('option'); o.value = pr; o.textContent = pr + '意向'; sel.appendChild(o); });

    populateChoiceSelects();
    fillProfile(DEFAULT_PROFILE);
    updateSnapshot();

    const form = $('profileForm');
    form.addEventListener('change', () => {
      updateSnapshot(); calculateAndRender();
      if (state.catalogUseProfileGender || state.catalogUseProfilePolitics || state.catalogUseProfileRank || state.catalogUseProfileLegalA || state.catalogUseProfileAlternative || state.catalogUseProfileCadreDuration || state.catalogUseProfileSchool || state.catalogUseProfileZJShortage) renderCatalog();
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); updateSnapshot(); calculateAndRender({ scroll: true }); });
    $('resetBtn').addEventListener('click', () => {
      fillProfile(DEFAULT_PROFILE);
      $('provinceFilter').value = 'all';
      $('showAllSeed').checked = false;
      state.showAllSeed = false;
      $('searchInput').value = '';
      state.query = '';
      updateSnapshot();
      calculateAndRender();
      if (state.catalogUseProfileGender || state.catalogUseProfilePolitics || state.catalogUseProfileRank || state.catalogUseProfileLegalA || state.catalogUseProfileAlternative || state.catalogUseProfileCadreDuration || state.catalogUseProfileSchool || state.catalogUseProfileZJShortage) renderCatalog();
      showToast('已恢复示例画像：中大 · 物理学本科 · 男党员');
    });
    $('searchInput').addEventListener('input', (e) => { state.query = e.target.value || ''; renderTable(); });
    $('provinceFilter').addEventListener('change', () => calculateAndRender());
    $('showAllSeed').addEventListener('change', e => { state.showAllSeed = e.target.checked; calculateAndRender(); });
    $('poolCatalogBtn').addEventListener('click', () => {
      if (state.recommendMode === 'catalog') return;
      state.recommendMode = 'catalog';
      calculateAndRender();
    });
    $('poolSeedBtn').addEventListener('click', () => {
      if (state.recommendMode === 'seed') return;
      state.recommendMode = 'seed';
      calculateAndRender();
    });
    $('exportBtn').addEventListener('click', exportCSV);
    $('jobsBody').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) openModal(tr.dataset.id); });
    $('jobsBody').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { const tr = e.target.closest('tr[data-id]'); if (tr) { e.preventDefault(); openModal(tr.dataset.id); } } });
    $('modalClose').addEventListener('click', closeModal);
    $('detailModal').addEventListener('click', (e) => { if (e.target.id === 'detailModal') closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('detailModal').hidden) closeModal(); });

    calculateAndRender();
    initCatalog();
    initCoverage();
    initAiAssistant();
  }

  // Expose pure functions for automated unit tests; DOM is only touched in browser.
window.__COMPASS_TEST__ = { DEFAULT_PROFILE, evaluatePosition, evaluateProfile, partyAllowed, POSITIONS, buildCatalogCSV, genderRestriction, partyRequirement, rankRequirement, legalARequirement, anhuiAlternativeRequirement, alternativeEligibility, cadreDurationRequirement, cadreDurationEligibility, catalogSchoolEligibility, zjShortageMajorEligibility, ZJ_SHORTAGE_MAJOR_SCHOOLS, XZ_2027_OFFICIAL_40, catalogSearchText, preferenceAssessment, buildAiPayload, evaluateCatalogJob, evaluateCatalogProfile, catalogMajorEligibility, catalogEducationEligibility, catalogPlatformScore };
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})();
