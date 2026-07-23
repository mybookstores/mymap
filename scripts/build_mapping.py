# -*- coding: utf-8 -*-
"""
从 data/yuque_toc.json 生成 data/mapping.json（文档slug <-> 地图区域 映射表），
并自检：所有 type=DOC 的 slug 必须恰好出现在
countries(primary/extra) / provinces(primary/extra) / topics / unmapped 之一，不重不漏。

用法: python3 scripts/build_mapping.py
"""
import json
import os
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOC_PATH = os.path.join(ROOT, "data", "yuque_toc.json")
OUT_PATH = os.path.join(ROOT, "data", "mapping.json")

# ---------------------------------------------------------------------------
# 国家：(ISO 3166-1 alpha-2, 中文简称, primary slug, [extra slugs])
# primary 来自 Plonk It 大洲分组（中国除外：primary 为「图寻中国入门笔记」）；
# extra 为其他分组（RMRG/社区汉化/国别/地理指南等）指向同一国家的文档，
# 以及并入母国的属地/州级文档（azores/madeira->PT, alaska/hawaii->US）。
# ---------------------------------------------------------------------------
COUNTRIES = [
    # --- Plonk It / 非洲 ---
    ("BW", "博茨瓦纳", "botswana", []),
    ("EG", "埃及", "egypt", []),
    ("SZ", "斯威士兰", "eswatini", []),
    ("GH", "加纳", "ghana", []),
    ("KE", "肯尼亚", "kenya", []),
    ("LS", "莱索托", "lesotho", []),
    ("MG", "马达加斯加", "madagascar", []),
    ("ML", "马里", "mali", []),
    ("NA", "纳米比亚", "namibia", []),
    ("NG", "尼日利亚", "nigeria", ["nigeria_teutonique"]),
    ("RE", "留尼汪", "reunion", []),
    ("RW", "卢旺达", "rwanda", []),
    ("SN", "塞内加尔", "senegal", []),
    ("ZA", "南非", "south-africa",
     ["south_africa_in_depth_landscape_guide", "metas_and_tips_for_south_africa"]),
    ("ST", "圣多美和普林西比", "sao-tome-and-principe", []),
    ("TZ", "坦桑尼亚", "tanzania", []),
    ("TN", "突尼斯", "tunisia", []),
    ("UG", "乌干达", "uganda", []),
    # --- Plonk It / 亚洲 ---
    ("CY", "塞浦路斯", "cyprus", []),
    ("BD", "孟加拉国", "bangladesh", []),
    ("BT", "不丹", "bhutan", []),
    ("IO", "英属印度洋领地", "british-indian-ocean-territory", []),
    ("KH", "柬埔寨", "cambodia", []),
    ("CN", "中国", "china_beginners_guide",
     ["china", "china_match_beginner", "chinese_area_code", "cn_taxi_all",
      "cn_taxi_major_city", "iyvd8997a1iu3fau", "chinese_vegetation"]),
    ("IN", "印度", "india", []),
    ("ID", "印度尼西亚", "indonesia",
     ["indonesia_mrpotota", "general_introduction_of_indonesia_atlanblade_mrpotota",
      "sumatra_atlanblade_mrpotota", "java_atlanblade_mrpotota",
      "nusa_tenggara_atlanblade_mrpotota", "kalimantan_atlanblade_mrpotota",
      "sulawesi_and_maluku_atlanblade_mrpotota", "roads_of_indonesia_atlanblade_mrpotota",
      "indonesia_vegetation"]),
    ("IQ", "伊拉克", "iraq", []),
    ("IL", "巴以地区", "israel-west-bank", []),
    ("JP", "日本", "japan", []),
    ("JO", "约旦", "jordan", []),
    ("KZ", "哈萨克斯坦", "kazakhstan", ["kazakhstan_leclerccc"]),
    ("KG", "吉尔吉斯斯坦", "krygyzstan", []),  # slug 原文拼写错误，保留原样
    ("LA", "老挝", "laos", []),
    ("LB", "黎巴嫩", "lebanon", []),
    ("MY", "马来西亚", "malaysia", []),
    ("MN", "蒙古", "mongolia", ["mongolia_new_car_meta"]),
    ("NP", "尼泊尔", "nepal", []),
    ("OM", "阿曼", "oman", []),
    ("PK", "巴基斯坦", "pakistan", []),
    ("PH", "菲律宾", "philippines",
     ["guide_to_regionguess_philippines", "the_philippines_guide_2025",
      "the_philippines_pole_stickers_detailed"]),
    ("QA", "卡塔尔", "qatar", []),
    ("SG", "新加坡", "singapore", []),
    ("KR", "韩国", "south-korea", []),
    ("LK", "斯里兰卡", "sri-lanka", []),
    ("TH", "泰国", "thailand", []),
    ("TR", "土耳其", "turkey", ["guide_to_regionguess_turkey"]),
    ("AE", "阿联酋", "united-arab-emirates", []),
    ("VN", "越南", "vietnam", []),
    # --- Plonk It / 欧洲 ---
    ("AL", "阿尔巴尼亚", "albania", []),
    ("AD", "安道尔", "andorra", []),
    ("AT", "奥地利", "austria", []),
    ("BY", "白俄罗斯", "belarus", []),
    ("BE", "比利时", "belgium", []),
    ("BG", "保加利亚", "bulgaria", []),
    ("HR", "克罗地亚", "croatia", []),
    ("CZ", "捷克", "czechia", []),
    ("DK", "丹麦", "denmark", []),
    ("EE", "爱沙尼亚", "estonia", []),
    ("FO", "法罗群岛", "faroe-islands", []),
    ("FI", "芬兰", "finland", ["finland_appendix"]),
    ("FR", "法国", "france", ["france_tips_for_geoguessr"]),
    ("DE", "德国", "germany", []),
    ("GI", "直布罗陀", "gibraltar", []),
    ("GR", "希腊", "greece", []),
    ("HU", "匈牙利", "hungary", []),
    ("IS", "冰岛", "iceland", []),
    ("IE", "爱尔兰", "ireland", []),
    ("IM", "马恩岛", "isle-of-man", []),
    ("IT", "意大利", "italy", ["guide_to_regionguess_italy"]),
    ("JE", "泽西", "jersey", []),
    ("LV", "拉脱维亚", "latvia", []),
    ("LI", "列支敦士登", "liechtenstein", []),
    ("LT", "立陶宛", "lithuania", []),
    ("LU", "卢森堡", "luxembourg", []),
    ("MT", "马耳他", "malta", []),
    ("MC", "摩纳哥", "monaco", []),
    ("ME", "黑山", "montenegro", []),
    ("NL", "荷兰", "netherlands", []),
    ("MK", "北马其顿", "north-macedonia", []),
    ("NO", "挪威", "norway", []),
    ("PL", "波兰", "poland", []),
    ("PT", "葡萄牙", "portugal", ["azores", "madeira"]),  # 葡属群岛并入 PT
    ("RO", "罗马尼亚", "romania", []),
    ("RU", "俄罗斯", "russia",
     ["a_learnable_russia_supplementary_guide", "zl50oaeksnyiqg5n",
      "russia_observer07", "ru_fareast", "sakha"]),
    ("SM", "圣马力诺", "san-marino", []),
    ("RS", "塞尔维亚", "serbia", []),
    ("SK", "斯洛伐克", "slovakia", []),
    ("SI", "斯洛文尼亚", "slovenia", []),
    ("ES", "西班牙", "spain", ["complementary_guide_of_spain"]),
    ("SJ", "斯瓦尔巴", "svalbard", []),
    ("SE", "瑞典", "sweden", []),
    ("CH", "瑞士", "switzerland", []),
    ("UA", "乌克兰", "ukraine", []),
    ("GB", "英国", "united-kingdom", []),
    # --- Plonk It / 北美洲 ---
    ("BM", "百慕大", "bermuda", []),
    ("CA", "加拿大", "canada",
     ["canada_nw", "canada_yt", "ca_prairie", "canada_quebec"]),
    ("CR", "哥斯达黎加", "costa_rica", []),
    ("DO", "多米尼加", "dominican", []),
    ("GL", "格陵兰", "greenland", []),
    ("GT", "危地马拉", "guatemala", []),
    ("MQ", "马提尼克", "martinique", []),
    ("MX", "墨西哥", "mexico", ["mexico_deconstructed"]),
    ("PA", "巴拿马", "panama", []),
    ("PR", "波多黎各", "puerto-rico", []),
    ("PM", "圣皮埃尔和密克隆", "saint-pierre-and-miquelon", []),
    ("UM", "美国本土外小岛屿", "us-minor-outlying-islands", []),
    ("VI", "美属维尔京群岛", "us-virgin-islands", []),
    ("US", "美国", "united-states",
     ["alaska", "hawaii", "hawaii_1molsio2", "usa_new_weltch",
      "usa_mistystar_observer", "us_highways"]),  # 阿拉斯加/夏威夷为美国州，并入 US
    # --- Plonk It / 大洋洲 ---
    ("AS", "美属萨摩亚", "american-samoa", []),
    ("AU", "澳大利亚", "australia", []),
    ("CX", "圣诞岛", "christmas-island", []),
    ("CC", "科科斯群岛", "cocos-islands", []),
    ("GU", "关岛", "guam", []),
    ("NZ", "新西兰", "new-zealand",
     ["the_ultimate_guide_to_new_zealand", "new_zealand_vegetation"]),
    ("MP", "北马里亚纳群岛", "northern-mariana-islands", []),
    ("PN", "皮特凯恩群岛", "pitcairn-islands", []),
    ("VU", "瓦努阿图", "vanuatu", []),
    # --- Plonk It / 南美洲 ---
    ("AR", "阿根廷", "argentina", ["a_learnable_argentina"]),
    ("BO", "玻利维亚", "bolivia", ["ultimative_bolivia_guide", "bolivian_sv_vibe"]),
    ("BR", "巴西", "brazil", []),
    ("CL", "智利", "chile", ["a_learnable_chile"]),
    ("CO", "哥伦比亚", "colombia", []),
    ("CW", "库拉索", "curacao", []),
    ("EC", "厄瓜多尔", "ecuador", []),
    ("FK", "福克兰群岛", "falkland-islands", []),
    ("PE", "秘鲁", "peru", ["peru_region_guessing_guide"]),
    ("GS", "南乔治亚和南桑威奇群岛", "south-georgia-sandwich-islands", []),
    ("UY", "乌拉圭", "uruguay", []),
    # --- Plonk It / 南极洲（直属 Plonk It）---
    ("AQ", "南极洲", "antarctica", []),
]

# ---------------------------------------------------------------------------
# 省份：(GB/T 2260 adcode, 中文名, primary slug 或 None, [extra slugs])
# extra 为地级市/区县级或专项文档。
# ---------------------------------------------------------------------------
PROVINCES = [
    ("120000", "天津市", "tianjin", []),
    ("130000", "河北省", "hebei", []),
    ("140000", "山西省", "shanxi", []),
    ("150000", "内蒙古自治区", "neimenggu", []),
    ("220000", "吉林省", "jilin", []),
    ("310000", "上海市", "shanghai", ["chongming"]),
    ("350000", "福建省", "fujian", []),
    ("420000", "湖北省", "hubei", []),
    ("430000", "湖南省", None, ["hunan_sidelines"]),  # 专项 meta，非全省综合攻略
    ("450000", "广西壮族自治区", "guangxi", []),
    ("460000", "海南省", "hainan_is_in_sv", []),
    ("500000", "重庆市", "chongqing", ["a_deconstructed_chongqing"]),
    ("510000", "四川省", None, ["ganzi"]),  # 甘孜州为地级
    ("530000", "云南省", "yunnan", []),
    ("540000", "西藏自治区", "xizang", []),
    ("650000", "新疆维吾尔自治区", "xinjiang", []),
    ("810000", "香港特别行政区", "hongkong_extension", []),  # 唯一香港文档
]

# ---------------------------------------------------------------------------
# 专题（非区域）：slug -> group；title 从 TOC 取
# ---------------------------------------------------------------------------
TOPICS = {
    "guide": "入门",
    "plonkit": "Plonk It",
    "spillover-countries": "Plonk It",   # 跨国越境街景（多国）
    "middle-earth": "Plonk It",          # 中土世界（虚构地图）
    "rmrg": "RMRG",
    "southern_african_languages": "社区汉化",  # 南部非洲多国语言
    "zaay532vghs6cu7r": "专题",
    "google_special_car": "专题",
    "pvxwbo2qd8otr4ts": "电线杆Meta",
    "ngcrbycbg90cdo1s": "电线杆Meta",
    "lfopldqs78yvhrbc": "电线杆Meta",
    "confused_1": "易混国家",
    "confused_2": "易混国家",
    "confused_3": "易混国家",
    "confused_4": "易混国家",
    "coverage_and_generations": "综合技巧",
    "phone_codes": "综合技巧",
    "water_tank": "综合技巧",
    "basic_metacars": "综合技巧",
    "diagram": "综合技巧",
    "chaofun_vegetation": "植被植物",
    "palm": "植被植物",
    "european_vegetation": "植被植物",         # 欧洲多国
    "central_europe_vegetation": "植被植物",   # 中欧多国
    "koppen": "气候气象",
    "biome": "生物群系",
    "language": "语言文字",
    "brahmic": "语言文字",
    "latin": "语言文字",
    "rules": "说明",
    "season": "说明",
    "volunteer": "说明",
    "copyright": "说明",
    "mxplg14udtwp6kyw": "服务",
    "tournament_organization_guide": "服务",
    "suggested_resources": "服务",
    "chatting_group": "服务",
    "added": "服务",
    "mapping": "服务",
    "comp_cn_ent_1": "比赛",
    "comp_cn_ent_2": "比赛",
    "comp_cn_ent_3": "比赛",
    "comp_cn_team_5": "比赛",
    "comp_cn_solo_6": "比赛",
    "comp_cn_team_6": "比赛",
    "comp_world_solo_9": "比赛",
    "comp_uni_4": "比赛",
    "distribution_ainw": "比赛",
    "changelog": "更新日志",
    "app_changelog": "更新日志",
}

# ---------------------------------------------------------------------------
# unmapped：slug -> reason
# ---------------------------------------------------------------------------
UNMAPPED = {
    "gwepd0g3wpqfbd4c": "未完成（RMRG 施工中：中国台湾，完成后应归入 provinces 710000）",
    "khr4r2oul2l4cd43": "未完成（RMRG 施工中：罗马尼亚）",
    "vfl8c0tkzezapemb": "未完成（RMRG 施工中：孟加拉国）",
    "guide_to_regionguess_greece": "未完成（RMRG 施工中：希腊）",
    "nepal_minecarbth_mrpotota": "未完成（位于 ×未完成× 分组：尼泊尔）",
    "bhutan_talloran": "未完成（位于 ×未完成× 分组：不丹）",
}


def main():
    with open(TOC_PATH, encoding="utf-8") as f:
        nodes = json.load(f)

    docs = [n for n in nodes if n["type"] == "DOC"]
    doc_slugs = [n["url"] for n in docs]
    title_of = {n["url"]: n["title"] for n in docs}

    # ---- 组装输出 ----
    countries = {}
    for code, name, primary, extra in COUNTRIES:
        countries[code] = {"name": name, "primary": primary, "extra": extra}
    provinces = {}
    for adcode, name, primary, extra in PROVINCES:
        provinces[adcode] = {"name": name, "primary": primary, "extra": extra}
    topics = [{"slug": s, "title": title_of.get(s, "?"), "group": g}
              for s, g in TOPICS.items()]
    unmapped = [{"slug": s, "title": title_of.get(s, "?"), "reason": r}
                for s, r in UNMAPPED.items()]

    result = {"countries": countries, "provinces": provinces,
              "topics": topics, "unmapped": unmapped}

    # ---- 自检 ----
    mapped = Counter()
    for v in countries.values():
        if v["primary"]:
            mapped[v["primary"]] += 1
        for s in v["extra"]:
            mapped[s] += 1
    for v in provinces.values():
        if v["primary"]:
            mapped[v["primary"]] += 1
        for s in v["extra"]:
            mapped[s] += 1
    for t in topics:
        mapped[t["slug"]] += 1
    for u in unmapped:
        mapped[u["slug"]] += 1

    doc_set = set(doc_slugs)
    errors = []
    dup_in_toc = [s for s, c in Counter(doc_slugs).items() if c > 1]
    if dup_in_toc:
        errors.append(f"TOC 中重复 slug: {dup_in_toc}")
    dup = [s for s, c in mapped.items() if c > 1]
    if dup:
        errors.append(f"映射中重复出现的 slug: {dup}")
    missing = sorted(doc_set - set(mapped))
    if missing:
        errors.append(f"未映射的 DOC slug: {missing}")
    ghost = sorted(set(mapped) - doc_set)
    if ghost:
        errors.append(f"映射中不存在于 TOC 的 slug: {ghost}")

    n_country_slugs = sum((1 if v["primary"] else 0) + len(v["extra"])
                          for v in countries.values())
    n_prov_slugs = sum((1 if v["primary"] else 0) + len(v["extra"])
                       for v in provinces.values())
    type_counts = Counter(n["type"] for n in nodes)

    print(f"TOC 节点总数: {len(nodes)}  ({dict(type_counts)})")
    print(f"DOC 总数: {len(docs)}")
    print(f"countries: {len(countries)} 国家, 覆盖 slug {n_country_slugs} 个")
    print(f"provinces: {len(provinces)} 省份, 覆盖 slug {n_prov_slugs} 个")
    print(f"topics: {len(topics)}")
    print(f"unmapped: {len(unmapped)}")
    total = n_country_slugs + n_prov_slugs + len(topics) + len(unmapped)
    print(f"映射覆盖 slug 合计: {total} (应等于 DOC 总数 {len(docs)})")

    if errors:
        print("\n自检失败:")
        for e in errors:
            print(" -", e)
        sys.exit(1)

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"\n自检通过，已写入 {OUT_PATH}")


if __name__ == "__main__":
    main()
