// 31个内地省级行政区覆盖与受阻台账；已入库数量从 catalog.js 实时读取。
window.SELECTION_COVERAGE = {
  generatedAt: "2026-12-29",
  items: [
    { province: "北京", status: "ingested", note: "定向选调·官方职位简章" },
    { province: "天津", status: "ingested", note: "定向选调·官方职位表" },
    {
      province: "河北", status: "pending", statusLabel: "待公告",
      note: "截至2026-12-29经真实浏览器渲染核实，河北省人事考试网通知列表仍只有2026年度公告（未见2027）；中山大学就业网2027届公告合集（2026-12-24更新）仍将河北列为暂未发布。第三方“2027”页面出现260x旧代码，不采用。",
      url: "https://www.hebpta.com.cn/notice?id=339", linkText: "河北人事考试网通知列表"
    },
    { province: "山西", status: "ingested", note: "定向选调·官方职位表；中山大学、清华大学、吉林大学官方版数据行一致" },
    {
      province: "内蒙古", status: "pending", statusLabel: "待核实",
      note: "截至2026-12-29未取得2027官方公告及完整逐岗表；定向公告按高校就业网“一校一公告”发布。中山大学2027届公告合集（2026-12-24更新）仍列内蒙古暂未发布；第三方汇总中的“234人”经查为2026年度旧公告（2025-11-07），不采用。",
      url: "http://www.impta.com.cn/", linkText: "内蒙古人事考试网"
    },
    {
      province: "辽宁", status: "pending", statusLabel: "仅名额",
      note: "2026-12-23官方公告正文为长图，公开的是高校名单、岗位类型及地区名额计划，未见单位／专业／学历等逐岗条件表；2026-12-29核实报名系统 ln.bmpta.com/cg2027 已开放但需登录（身份证号、密码、验证码），无公开职位查询。",
      url: "https://www.lnrsks.com/html/gwy_zhaokaogonggao/7945.html", linkText: "辽宁官方公告"
    },
    {
      province: "吉林", status: "pending", statusLabel: "报名系统",
      note: "官方高校公告（2026-10）规定：通过资格审核的考生于10月26–27日登录吉林公务员考试网查询招录职位计划表；公开渠道未见逐岗表。",
      url: "http://www.jlgwyks.cn/", linkText: "吉林公务员考试网"
    },
    { province: "黑龙江", status: "ingested", note: "定向选调（省直／市地直／县市区直）" },
    { province: "上海", status: "ingested", note: "定向选调·官方职位简章" },
    { province: "江苏", status: "ingested", note: "名校优生选调＋乡镇选调·官方PDF" },
    { province: "浙江", status: "ingested", note: "常规选调＋定向紧缺专业（5张计划表）" },
    { province: "安徽", status: "ingested", note: "定向选调·官方职位表（含T类汇总行）；A组已核清华、北大、中科大、武大、东南" },
    {
      province: "福建", status: "pending", statusLabel: "仅名额",
      note: "官方公告公开的是选拔范围高校名单和400名按地区／类别名额计划，未取得单位级逐岗条件表。",
      url: "https://mp.weixin.qq.com/s/gnU_N5DBCGkzHU_hLV1b5A", linkText: "福建官方公告"
    },
    {
      province: "江西", status: "pending", statusLabel: "报名系统",
      note: "2026-12-29核实报名入口渲染为“人才江西”统一身份认证登录页；官方公告要求登录系统查看选调职位，公开渠道仅见报考须知、专业目录与高校公告。",
      url: "https://rc.jxzzb.gov.cn", linkText: "江西选调生报名系统"
    },
    { province: "山东", status: "ingested", note: "第二批定向（常规仅名额汇总，未按岗位入库）" },
    { province: "河南", status: "ingested", note: "定向选调·官方网页内嵌表" },
    {
      province: "湖北", status: "pending", statusLabel: "报名系统",
      note: "2026-12-29真实浏览器渲染确认为“2027年湖北省定向选调（选聘）考务服务平台”登录页（支持支付宝扫码等）；未登录岗位查询接口返回401“登录状态已过期”，未取得可公开核验的逐岗表。",
      url: "https://hbdxxd.oumakspt.com:5700", linkText: "湖北选调考务平台"
    },
    { province: "湖南", status: "ingested", note: "定向选调A／B类·官方xlsx" },
    { province: "广东", status: "ingested", note: "定向选调·官方职位表" },
    {
      province: "广西", status: "pending", statusLabel: "考后分配",
      note: "官方公告按高校发布，未提供逐岗职位表；具体岗位在签约、体检考察后综合确定。",
      url: "https://career.sysu.edu.cn/campus/view/id/997629", linkText: "广西面向中山大学官方公告"
    },
    { province: "海南", status: "ingested", note: "定向选调·官方职位表" },
    {
      province: "重庆", status: "pending", statusLabel: "仅报考类别",
      note: "经真实浏览器渲染，2027简章计划610人；报名只填“重庆市岗位一（男）”或“岗位二（女）”及艰苦边远地区选项，未提供单位级逐岗表，具体单位后续确定。",
      url: "https://ggfw.rlsbj.cq.gov.cn/rc/rctp/gch/officialWebsite/news/311?source=dynamic",
      linkText: "重庆2027定向简章"
    },
    { province: "四川", status: "ingested", note: "基层选调·已应用官方调整后的有效职位" },
    {
      province: "贵州", status: "pending", statusLabel: "报名系统",
      note: "2026-12-29核实：官方报名系统首页及公告附件仅有高校名单、报名推荐表、报考指南；具体职位信息与报名情况需登录中共贵州省委组织部选调生报名系统查看。",
      url: "https://zpy.qgsydw.com/gzzzb_swxd27", linkText: "贵州选调生报名系统"
    },
    { province: "云南", status: "ingested", note: "面向选定高校计划·中山大学版824条＋清华大学官方版E类36条增量；吉林大学官方版与中山大学版824条一致" },
    { province: "西藏", status: "ingested", note: "定向选调·PDF表格网格还原；院校按官方40所名单，29所985可报、10所985不可报" },
    {
      province: "陕西", status: "pending", statusLabel: "报名系统",
      note: "陕西党建网官方公告只附高校名单；职位在2027年度选调生招录报名系统内，报名系统2027-01-04才开放。",
      url: "http://www.sxdyjy.cn/info/16245", linkText: "陕西报名系统页面"
    },
    {
      province: "甘肃", status: "pending", statusLabel: "无逐岗表",
      note: "官方不发布逐岗职位表，按考试成绩统筹分配（前期核实）。"
    },
    {
      province: "青海", status: "pending", statusLabel: "报名系统",
      note: "官方公告只附高校名单；选调计划与职位要求需登录青海省选调生报名系统查询。",
      url: "http://weixin.qhpta.com/ncms/article_63ad73173d98ce0d4bbd87003549d94d.shtml",
      linkText: "青海官方公告"
    },
    { province: "宁夏", status: "ingested", note: "定向选调·官方职位表" },
    { province: "新疆", status: "ingested", note: "自治区＋兵团定向·官方职位表" }
  ]
};
