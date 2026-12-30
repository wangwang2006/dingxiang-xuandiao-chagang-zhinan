# -*- coding: utf-8 -*-
import os, re, json
from openpyxl import load_workbook

SITE = os.environ.get("XD_SITE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("XD_DATA_ROOT") or os.path.dirname(SITE)
SRC_XLSX = os.environ.get("XD_SEED_WORKBOOK") or os.path.join(BASE, "2028届选调生四区域市直岗位扩围核实表.xlsx")
OUT_DIR = SITE
os.makedirs(OUT_DIR, exist_ok=True)

wb = load_workbook(SRC_XLSX, data_only=True)
wsr = wb["Top50推荐排序"]
wsn = wb["新增市直区级岗位85条"]
wso = wb["原主表18岗（保留）"]

REGION = {"上海":"华东","浙江":"华东","安徽":"华东","山东":"华东","北京":"华北","天津":"华北","山西":"华北","广东":"华南","海南":"华南"}

# 39所985高校（按地区分组，顺序稳定）
UNIVERSITIES = [
    ("北京","北京大学"),("北京","清华大学"),("北京","中国人民大学"),("北京","北京航空航天大学"),("北京","北京理工大学"),("北京","中国农业大学"),("北京","北京师范大学"),("北京","中央民族大学"),
    ("天津","南开大学"),("天津","天津大学"),
    ("辽宁","大连理工大学"),("辽宁","东北大学"),
    ("吉林","吉林大学"),("黑龙江","哈尔滨工业大学"),
    ("上海","复旦大学"),("上海","上海交通大学"),("上海","同济大学"),("上海","华东师范大学"),
    ("江苏","南京大学"),("江苏","东南大学"),("浙江","浙江大学"),("安徽","中国科学技术大学"),
    ("福建","厦门大学"),("山东","山东大学"),("山东","中国海洋大学"),
    ("湖北","武汉大学"),("湖北","华中科技大学"),("湖南","中南大学"),("湖南","湖南大学"),
    ("广东","中山大学"),("广东","华南理工大学"),("重庆","重庆大学"),
    ("四川","四川大学"),("四川","电子科技大学"),
    ("陕西","西安交通大学"),("陕西","西北工业大学"),("陕西","西北农林科技大学"),
    ("甘肃","兰州大学"),("军队院校","国防科技大学")
]
ALL985 = [name for _,name in UNIVERSITIES]
assert len(ALL985)==39 and len(set(ALL985))==39

# 本科专业类（2022/2023普通高等学校本科专业目录口径；用于按“专业类”做规则匹配）
PARENTS = [("01","哲学"),("02","经济学"),("03","法学"),("04","教育学"),("05","文学"),("06","历史学"),("07","理学"),("08","工学"),("09","农学"),("10","医学"),("12","管理学"),("13","艺术学")]
MAJORS = [
 ("0101","哲学类","01"),("0201","经济学类","02"),("0202","财政学类","02"),("0203","金融学类","02"),("0204","经济与贸易类","02"),
 ("0301","法学类","03"),("0302","政治学类","03"),("0303","社会学类","03"),("0304","民族学类","03"),("0305","马克思主义理论类","03"),("0306","公安学类","03"),
 ("0401","教育学类","04"),("0402","体育学类","04"),("0501","中国语言文学类","05"),("0502","外国语言文学类","05"),("0503","新闻传播学类","05"),("0601","历史学类","06"),
 ("0701","数学类","07"),("0702","物理学类","07"),("0703","化学类","07"),("0704","天文学类","07"),("0705","地理科学类","07"),("0706","大气科学类","07"),("0707","海洋科学类","07"),("0708","地球物理学类","07"),("0709","地质学类","07"),("0710","生物科学类","07"),("0711","心理学类","07"),("0712","统计学类","07"),
 ("0801","力学类","08"),("0802","机械类","08"),("0803","仪器类","08"),("0804","材料类","08"),("0805","能源动力类","08"),("0806","电气类","08"),("0807","电子信息类","08"),("0808","自动化类","08"),("0809","计算机类","08"),("0810","土木类","08"),("0811","水利类","08"),("0812","测绘类","08"),("0813","化工与制药类","08"),("0814","地质类","08"),("0815","矿业类","08"),("0816","纺织类","08"),("0817","轻工类","08"),("0818","交通运输类","08"),("0819","海洋工程类","08"),("0820","航空航天类","08"),("0821","兵器类","08"),("0822","核工程类","08"),("0823","农业工程类","08"),("0824","林业工程类","08"),("0825","环境科学与工程类","08"),("0826","生物医学工程类","08"),("0827","食品科学与工程类","08"),("0828","建筑类","08"),("0829","安全科学与工程类","08"),("0830","生物工程类","08"),("0831","公安技术类","08"),
 ("0901","植物生产类","09"),("0902","自然保护与环境生态类","09"),("0903","动物生产类","09"),("0904","动物医学类","09"),("0905","林学类","09"),("0906","水产类","09"),("0907","草学类","09"),
 ("1001","基础医学类","10"),("1002","临床医学类","10"),("1003","口腔医学类","10"),("1004","公共卫生与预防医学类","10"),("1005","中医学类","10"),("1006","中西医结合类","10"),("1007","药学类","10"),("1008","中药学类","10"),("1009","法医学类","10"),("1010","医学技术类","10"),("1011","护理学类","10"),
 ("1201","管理科学与工程类","12"),("1202","工商管理类","12"),("1203","农业经济管理类","12"),("1204","公共管理类","12"),("1205","图书情报与档案管理类","12"),("1206","物流管理与工程类","12"),("1207","工业工程类","12"),("1208","电子商务类","12"),("1209","旅游管理类","12"),
 ("1301","艺术学理论类","13"),("1302","音乐与舞蹈学类","13"),("1303","戏剧与影视学类","13"),("1304","美术学类","13"),("1305","设计学类","13")
]
assert len({x[1] for x in MAJORS})==len(MAJORS)==92
PARENT_NAME = dict(PARENTS)
MAJOR_BY_NAME = {name:code for code,name,parent in MAJORS}
MAJOR_PARENT = {code:parent for code,name,parent in MAJORS}
CATEGORY_NAMES = sorted(MAJOR_BY_NAME.keys(),key=len,reverse=True)

# 已从官方高校名单核实：上海、广东、海南的985均在可报范围；浙江常规选调只面向36所“双一流”，不含以下3所985
ZJ36 = [
 "清华大学","北京大学","中国人民大学","北京航空航天大学","北京理工大学","中国农业大学","北京师范大学","中央民族大学","南开大学","天津大学","大连理工大学","吉林大学","哈尔滨工业大学","复旦大学","同济大学","上海交通大学","华东师范大学","南京大学","东南大学","浙江大学","中国科学技术大学","厦门大学","山东大学","中国海洋大学","武汉大学","华中科技大学","中南大学","中山大学","华南理工大学","四川大学","电子科技大学","重庆大学","西安交通大学","西北工业大学","兰州大学","国防科技大学"
]
assert len(ZJ36)==36 and all(x in ALL985 for x in ZJ36)
SCHOOL_POLICIES = {"上海":"all985","广东":"all985","海南":"all985","浙江":"zhejiang36"}

def parse_major_rule(text):
    """把职位表本科专业文本转成可解释的专业类规则。
    当前UI到“专业类”粒度，不把某个具体专业名误当成整个专业类。"""
    raw = re.sub(r"\s+","",str(text or ""))
    raw = re.sub(r"^本科[：:]","",raw)
    if "不限" in raw:
        return {"type":"all","source":str(text or "")}
    cats=set(); parents=set()
    if "理工类" in raw:
        parents.update(["07","08"])
    # 形如 理学07、工学08
    for pcode,pname in PARENTS:
        if re.search(re.escape(pname)+pcode+r"(?=$|[、,，;；/])",raw):
            parents.add(pcode)
        # 只认独立门类名，避免“管理学门类”被误判为同时含“理学门类”
        if re.search(r"(?:^|[、,，;；/])"+re.escape(pname)+r"(?:门类)?(?=$|[、,，;；/])",raw):
            parents.add(pcode)
    # 专业类名称（最长优先；只认完整类名）
    for name in CATEGORY_NAMES:
        if name in raw:
            cats.add(MAJOR_BY_NAME[name])
    # 去掉已识别的类名/门类后，按分隔符识别单独出现的门类名
    for part in re.split(r"[、,，;；/]",raw):
        p=re.sub(r"[（(][^）)]*[）)]","",part).strip()
        if p in PARENT_NAME.values():
            parents.add([c for c,n in PARENTS if n==p][0])
    # 专项：明确写了“电子信息类”等已被识别；若只出现“工学”等已在上面处理
    return {"type":"some","categories":sorted(cats),"parents":sorted(parents),"source":str(text or "")}

# ---------- helpers ----------
def digits(s):
    return re.sub(r"\D", "", str(s or ""))

def new_party(text):
    t = str(text or "")
    if "政治面貌：不限" in t or "中共党员,共青团员,群众" in t:
        return "all"
    if "中共党员,共青团员" in t:
        return "party_or_league"
    return "party"

def new_gender(text):
    t = str(text or "")
    return "male" if ("限男" in t or "要求男性" in t) else "any"

def unrestricted(text):
    t = str(text or "").strip()
    return bool(t.startswith("不限") or t in ("专业不限", "本科：不限专业", "本科：不限", "本科不限"))

def expand_source(src, prov, code):
    s = str(src or "")
    s = s.replace("上海简章.xlsx｜", "《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→")
    s = s.replace("山西2027定向选调职位表.xls（可读副本）｜", "《山西_2027年定向选调职位表.xls》→")
    s = s.replace("广东2027公告附件1职位表.xlsx｜", "《广东_2027年度选调生公告附件.zip》→附件1广东省2027年度选调优秀大学毕业生职位表.xlsx ")
    s = s.replace("海南附件1职位表.xlsx｜", "《海南_2027选调_附件1职位表.xlsx》→")
    return s

# raw new official rows lookup
new_raw = {}
for r in range(5, 90):
    status = str(wsn.cell(r, 14).value or "")
    if "待确认" in status or "平台聚合" in status:
        continue
    code = str(wsn.cell(r, 7).value or "").strip()
    d = {
        "raw_code": code,
        "level": str(wsn.cell(r, 4).value or ""),
        "unit": str(wsn.cell(r, 5).value or ""),
        "pos": str(wsn.cell(r, 6).value or ""),
        "quota": str(wsn.cell(r, 8).value or ""),
        "major_text": str(wsn.cell(r, 10).value or ""),
        "party_text": str(wsn.cell(r, 11).value or ""),
        "other_text": str(wsn.cell(r, 12).value or ""),
        "reason_text": str(wsn.cell(r, 13).value or ""),
        "source": str(wsn.cell(r, 15).value or ""),
    }
    new_raw[code] = d
    new_raw["#"+digits(code)] = d

def find_new(code):
    code = str(code or "").strip()
    if code in new_raw: return new_raw[code]
    dg = digits(code)
    if dg and ("#"+dg) in new_raw: return new_raw["#"+dg]
    return None

# Normalized level groups for top 50
groups = {}
for rk in [2,6,8,11,13]: groups[rk]="省直机关"
for rk in [1,3,5,7,12,14,15,16,18,23,24,26,28,29,33,35,38,40]: groups[rk]="直辖市市级机关"
for rk in [4,17,19,21,22,27,30,31,32,34,36,37,39,41,42]: groups[rk]="直辖市区级机关"
for rk in [9,10,20,25,43,44,45,46,47,48,49,50]: groups[rk]="地级市直机关"
assert len(groups)==50

# Old verified positions in top 50: rules from official first-round workbook / raw Shanghai table
# tuple: party_rule, gender_rule, unrestricted_major, cadre_min_months
OLD_TOP = {
 1:("party","any",True,0),       # 上海市委组织部
 2:("party","any",False,0),      # 广东省纪委监委机关
 3:("party","any",True,0),       # 上海市委办公厅
 5:("party","any",False,0),      # 天津市委研究室
 6:("party","any",True,0),       # 安徽省委办公厅
 8:("party","male",True,0),      # 山西省委办公厅
 11:("party","any",False,0),     # 广东派驻
 12:("party","any",True,0),      # 上海市委组织部参公
 13:("party","any",False,0),     # 广东巡视
 16:("party","any",True,0),      # 上海网信办
 18:("party","male",True,0),     # 天津市委宣传部（男岗）
 23:("all","any",True,0),        # 上海人社
 24:("all","any",True,0),        # 上海民政救助管理站参公
 28:("party","any",True,0),      # 上海互联网新闻研究中心
 29:("party","any",True,0),      # 上海市委台办
 35:("party","male",True,24),    # 北京共青团市委（需2年团/学干）
 38:("all","any",True,0),        # 上海市民政局
}
# Manual rules for special new positions without numeric code lookup
MANUAL_TOP = {
 9:("party","any",True,0),       # 宁波市委组织部综合4
 25:("party","any",True,0),      # 温州市委组织部综合1
 43:("party","male",True,0),     # 丽水市委组织部综合6
 44:("party","male",False,0),    # 山东临沂市委组织部党员教育中心A（理学门类等，不是“不限”）
}

OLD_TOP_MAJOR = {
 1:"不限", 2:"数学类、物理学类、电子信息类、计算机类", 3:"不限", 5:"经济学门类、工学门类、理学门类", 6:"不限", 8:"不限",
 11:"数学类、物理学类、电子信息类、计算机类", 12:"不限", 13:"数学类、物理学类、电子信息类、计算机类", 16:"不限",
 18:"不限", 23:"不限", 24:"不限", 28:"不限", 29:"不限", 35:"不限", 38:"不限"
}
MANUAL_TOP_MAJOR = {
 9:"不限", 25:"不限", 43:"不限",
 44:"管理学门类、工学门类、理学门类、历史学门类、文学门类、法学门类、经济学门类、哲学门类"
}

# 仅作为“优先项/偏好”记录，不参与资格淘汰与基础位次。
# 来源：新增市直区级岗位85条表第12列原表关键条件中的“优先”表述。
PREFERRED_BY_CODE = {
    "27010023": ["studentCadre"],
    "27010057": ["legalA"],
    "27010072": ["party"],
    "27010111": ["informationMajor", "master"],
    "27010166": ["party"],
    "27010194": ["civilEnvironmentalMajor"],
}

positions=[]
for r in range(5,55):
    rank=int(wsr.cell(r,1).value)
    raw_tier=str(wsr.cell(r,2).value or "")
    prov=str(wsr.cell(r,3).value or "")
    title=str(wsr.cell(r,4).value or "")
    code=str(wsr.cell(r,5).value or "")
    quota_text=str(wsr.cell(r,6).value or "")
    reason=str(wsr.cell(r,7).value or "")
    source=str(wsr.cell(r,8).value or "")
    if rank in OLD_TOP:
        party,gender,unres,cadre=OLD_TOP[rank]
        major_text=OLD_TOP_MAJOR[rank]
    elif rank in MANUAL_TOP:
        party,gender,unres,cadre=MANUAL_TOP[rank]
        major_text=MANUAL_TOP_MAJOR[rank]
    else:
        raw=find_new(code)
        if raw is None:
            raise RuntimeError(f"top rank {rank} code {code} not found in new_raw")
        party=new_party(raw["party_text"]); gender=new_gender(raw["other_text"]); unres=unrestricted(raw["major_text"]); cadre=0
        major_text=raw["major_text"]
    if raw_tier.startswith("S"): tier_code,tier_short,tier_full="S","冲刺","S · 冲顶核心"; tier_family="reach"
    elif raw_tier.startswith("A"): tier_code,tier_short,tier_full="A","冲刺","A · 优质市直/强区"; tier_family="reach"
    elif raw_tier.startswith("B+"): tier_code,tier_short,tier_full="B+","稳妥","B+ · 高质量主攻"; tier_family="steady"
    else: tier_code,tier_short,tier_full="B","保底","B · 稳妥/专业匹配"; tier_family="safe"
    m=re.search(r"\d+",quota_text); qnum=int(m.group()) if m else 1
    positions.append({
        "id":f"P{rank:02d}","baseRank":rank,"tierCode":tier_code,"tierShort":tier_short,"tierFull":tier_full,"tierFamily":tier_family,
        "region":REGION[prov],"province":prov,"levelGroup":groups[rank],"title":title,"code":code,"quotaText":quota_text,"quotaNum":qnum,
        "reason":reason,"source":source,
        "rules":{"sampleSchool":"中山大学","schoolScope":SCHOOL_POLICIES.get(prov,"unknown"),"degree":"本科","majorUnrestricted":unres,"majorRule":parse_major_rule(major_text),"party":party,"gender":gender,"cadreMinMonths":cadre,"preferred":PREFERRED_BY_CODE.get(code,[])},
        "inTop50":True,
    })

# ---------- reserve positions 51–85 (all official-confirmation pool, ranked below top50) ----------
TAIL = {
51:dict(prov="上海",code="27010112",title="上海市欧美同学会内设部室（参公）",quota="1人",reason="原主表已核实的市级参公岗；本科不限、政治不限；只招1人。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→市级机关单位职位 第115行（27010112）"),
52:dict(prov="上海",code="27010087",title="上海市机关事务管理局内设处室",quota="1人",reason="市级机关事务管理岗；本科理学/工学/管理学等，物理可报；党员。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→市级机关单位职位 第90行（27010087）"),
53:dict(prov="上海",code="27010152",title="杨浦区共青团区委、延吉新村街道",quota="2人",reason="区级团委＋街道岗位池；本科不限、党员或团员可报，含基层分配。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第43行（27010152）"),
54:dict(prov="广东",code="12000032791001",title="中共揭阳市委组织部机关四级主任科员以下",quota="1人",reason="地级市委组织部、物理学类可报、党员；比汕头名额少。",src="《广东_2027年度选调生公告附件.zip》→附件1广东省2027年度选调优秀大学毕业生职位表.xlsx 第1094行（12000032791001）"),
55:dict(prov="海南",code="10091-01",title="台湾民主自治同盟儋州市支部委员会一级科员",quota="1人",reason="民主党派市级机关；本科不限、政治不限；平台和晋升路径较专门。",src="《海南_2027选调_附件1职位表.xlsx》→第146行（单位代码10091，台盟儋州市支部委员会）"),
56:dict(prov="上海",code="27010215",title="奉贤区委统战部",quota="1人",reason="区级统战部门；本科经济学/理学/工学/管理学，党员。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第108行（27010215）"),
57:dict(prov="上海",code="27010192",title="松江区财政局、规划资源局、方松街道",quota="3人",reason="区级财经＋街道岗位池，本科不限、党员；含基层。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第84行（27010192）"),
58:dict(prov="上海",code="27010191",title="松江区经委、新桥镇、洞泾镇",quota="3人",reason="区级经济部门＋镇岗位池；本科不限、政治不限；含镇。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第85行（27010191）"),
59:dict(prov="上海",code="27010194",title="松江区城管执法局执法大队（参公）",quota="1人",reason="行政执法参公；本科不限、党员；专业偏好土木环境等，物理非优先。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第86行（27010194）"),
60:dict(prov="上海",code="27010199",title="青浦区经济委员会",quota="1人",reason="区级经委；本科经济学/理学/工学，政治不限；1人。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第96行（27010199）"),
61:dict(prov="上海",code="27010201",title="青浦区建设和管理委员会",quota="1人",reason="区级建设部门；本科历史学/理学/工学/管理学，政治不限。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第97行（27010201）"),
62:dict(prov="上海",code="27010205",title="青浦区住房保障和房屋管理局",quota="1人",reason="区级房管部门；本科历史学/理学/工学，政治不限。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第99行（27010205）"),
63:dict(prov="上海",code="27010204",title="青浦区市场监督管理局",quota="2人",reason="区级市场监管行政执法；本科理学/工学，政治不限；2人。",src="《上海_2027年度选调应届优秀大学毕业生职位简章.xlsx》→地区机关单位职位 第103行（27010204）"),
64:dict(prov="山西",code="C050801",title="晋中市农村社会事务服务中心职位1",quota="2人",reason="晋中市直所属中心；本科不限、党员、限男、2人；名额相对多。"),
65:dict(prov="山西",code="C050501",title="晋中市市场监督管理局职位1",quota="1人",reason="晋中市直市场监管；本科不限、党员、限男。"),
66:dict(prov="山西",code="C050401",title="晋中市农业农村局职位1",quota="1人",reason="晋中市直农业农村部门；本科不限、党员、不限性别。"),
67:dict(prov="山西",code="C091401",title="临汾市委组织部举报中心职位1",quota="1人",reason="临汾市委组织部所属举报中心；本科不限、党员、限男。"),
68:dict(prov="山西",code="C010201",title="大同市委机构编制委员会办公室职位1",quota="1人",reason="大同市委编办；本科不限、党员、限男。"),
69:dict(prov="山西",code="C011001",title="大同市人民政府国有资产监督管理委员会职位1",quota="1人",reason="大同市国资委；本科不限、党员、限男。"),
70:dict(prov="山西",code="C011301",title="大同市委党校职位1",quota="1人",reason="大同市委党校；本科不限、党员、限男。"),
71:dict(prov="山西",code="C090601",title="临汾市人民政府办公室职位1",quota="1人",reason="临汾市政府办公室；本科不限、党员、限男。"),
72:dict(prov="山西",code="C031301",title="忻州市委组织部党员干部教育服务中心职位1",quota="1人",reason="忻州市委组织部所属中心；本科不限、党员、不限性别。"),
73:dict(prov="山西",code="C020301",title="朔州市委网络安全和信息化委员会办公室职位1",quota="1人",reason="朔州市委网信办；本科不限、党员、不限性别。"),
74:dict(prov="山西",code="C021001",title="朔州市退役军人事务局职位1",quota="1人",reason="朔州市退役军人事务局；本科不限、党员、不限性别。"),
75:dict(prov="山西",code="C030401",title="忻州市委机构编制委员会办公室职位1",quota="1人",reason="忻州市委编办；本科不限、党员、不限性别。"),
76:dict(prov="山西",code="C031501",title="忻州市直属机关事务服务中心职位1",quota="1人",reason="忻州市直属机关事务服务中心；本科不限、党员、不限性别。"),
77:dict(prov="山西",code="C040201",title="吕梁市委宣传部职位1",quota="1人",reason="吕梁市委宣传部；本科不限、党员、不限性别。"),
78:dict(prov="山西",code="C040301",title="吕梁市委政策研究室职位1",quota="1人",reason="吕梁市委政策研究室；本科不限、党员、不限性别。"),
79:dict(prov="山西",code="C040501",title="吕梁市发展和改革委员会职位1",quota="1人",reason="吕梁市发改委；本科不限、党员、不限性别。"),
80:dict(prov="山西",code="C041301",title="吕梁市公共信用信息中心职位1",quota="1人",reason="吕梁市公共信用信息中心；本科不限、党员、不限性别。"),
81:dict(prov="山西",code="C060901",title="阳泉市工业和信息化局离退休人员服务中心职位1",quota="1人",reason="阳泉市工信局所属中心；本科不限、党员、不限性别。"),
82:dict(prov="山西",code="C070401",title="长治市科学技术局职位1",quota="1人",reason="长治市科技局；本科不限、党员、不限性别。"),
83:dict(prov="山西",code="C091601",title="临汾市妇女儿童服务中心职位1",quota="1人",reason="临汾市妇女儿童服务中心；本科不限、党员、不限性别；单位名称带妇女儿童但职位不限性别。"),
84:dict(prov="山西",code="C100201",title="运城市委办公室职位1",quota="1人",reason="运城市委办公室；本科不限、党员、不限性别。"),
85:dict(prov="山西",code="C101201",title="运城市红十字会职位1",quota="1人",reason="运城市红十字会；本科不限、党员、不限性别。"),
}
assert len(TAIL)==35
for rank in range(51,86):
    meta=TAIL[rank]; prov=meta["prov"]; code=meta["code"]
    if rank==51:
        party,gender,unres,cadre="all","any",True,0; src=meta["src"]; level="直辖市市级机关"; qnum=1
        major_text="不限"
    else:
        raw=find_new(code)
        if raw is None: raise RuntimeError(f"tail {rank} code {code} missing")
        party=new_party(raw["party_text"]); gender=new_gender(raw["other_text"]); unres=unrestricted(raw["major_text"]); cadre=0
        major_text=raw["major_text"]
        src=meta.get("src") or expand_source(raw["source"],prov,code)
        level="地级市直机关"
        m=re.search(r"\d+",meta["quota"]); qnum=int(m.group()) if m else 1
    positions.append({
        "id":f"P{rank:02d}","baseRank":rank,"tierCode":"C","tierShort":"保底","tierFull":"C · 扩展备选","tierFamily":"safe",
        "region":REGION[prov],"province":prov,"levelGroup":level,"title":meta["title"],"code":code,"quotaText":meta["quota"],"quotaNum":qnum,
        "reason":meta["reason"],"source":src,
        "rules":{"sampleSchool":"中山大学","schoolScope":SCHOOL_POLICIES.get(prov,"unknown"),"degree":"本科","majorUnrestricted":unres,"majorRule":parse_major_rule(major_text),"party":party,"gender":gender,"cadreMinMonths":cadre,"preferred":PREFERRED_BY_CODE.get(code,[])},
        "inTop50":False,
    })

assert len(positions)==85
assert [p["baseRank"] for p in positions]==list(range(1,86))
assert len(set(p["id"] for p in positions))==85
# sanity checks for records
assert all(p["rules"]["sampleSchool"]=="中山大学" and p["rules"]["degree"]=="本科" for p in positions)
assert sum(1 for p in positions if p["rules"].get("preferred"))==6
# 物理类必须通过全部85条；否则是专业规则解析有漏
def _pass_phys(rule, code="0702"):
    return rule.get("type")=="all" or code in rule.get("categories",[]) or MAJOR_PARENT[code] in rule.get("parents",[])
assert all(_pass_phys(p["rules"]["majorRule"]) for p in positions), [(p["baseRank"],p["rules"]["majorRule"]["source"]) for p in positions if not _pass_phys(p["rules"]["majorRule"])]
meta={
 "title":"选调罗盘","subtitle":"2027届公开选调岗位参考 · 2028届备考选岗工作台",
 "datasetLabel":"公开附件核实版 · 种子库","dataYear":2027,"verifiedCount":85,"officialCount":85,
 "pendingCount":18,"excludedCount":0,
 "schoolCount":39,"majorCategoryCount":len(MAJORS),"universityCount":39,
 "coverage":"当前种子库：9个省级地区85条官方附件核实岗位；高校已开放39所985选择，专业已开放92个本科专业类；其他省份/批次与全部职位仍在接入。不含待核岗位、平台转录岗位、央选内部岗位。",
 "generatedAt":"2026-12-29","disclaimer":"2027届数据仅供2028届参考，最终以当年官方公告及职位表为准。"
}
payload={"meta":meta,"universities":[{"name":n,"province":p} for p,n in UNIVERSITIES],"majors":[{"code":code,"name":name,"parent":parent,"parentName":PARENT_NAME[parent]} for code,name,parent in MAJORS],"positions":positions}
out=os.path.join(OUT_DIR,"data.js")
with open(out,"w",encoding="utf-8") as f:
    f.write("// 由已核实工作簿自动生成；仅用于本地MVP演示。\nwindow.SELECTION_DATA = ")
    json.dump(payload,f,ensure_ascii=False,indent=1)
    f.write(";\n")
print("wrote",out,os.path.getsize(out),"positions",len(positions))
from collections import Counter
print("party",Counter(p["rules"]["party"] for p in positions),"gender male-only",sum(p["rules"]["gender"]=="male" for p in positions),"unrestricted major",sum(p["rules"]["majorUnrestricted"] for p in positions))
print("major rule types",Counter(p["rules"]["majorRule"].get("type","some") for p in positions),"category sets",sum(len(p["rules"]["majorRule"].get("categories",[]))>0 for p in positions))
print("tier",Counter((p["tierCode"],p["tierShort"]) for p in positions))
print("top sample",[(p["baseRank"],p["title"],p["rules"]) for p in positions[:5]])
