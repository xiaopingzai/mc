'use strict';
// ---------------------------------------------------------------------------
// Villager trading: the vanilla trade tables (VillagerTrades, Java Edition) restricted to items this
// game has, villager levels / experience, restocking, and the vanilla merchant screen layout.
// ---------------------------------------------------------------------------
// items the village needs
defItem('potato', '马铃薯', { food: [1, 0.6], places: 'potatoes' });
defItem('beetroot', '甜菜根', { food: [1, 1.2] });
defItem('beetroot_seeds', '甜菜种子', { places: 'beetroots' });
defItem('cod', '生鳕鱼', { food: [2, 0.4] });
defItem('cooked_cod', '熟鳕鱼', { food: [5, 6] });
defItem('salmon', '生鲑鱼', { food: [2, 0.4] });
defItem('cooked_salmon', '熟鲑鱼', { food: [6, 9.6] });
defItem('glass_bottle', '玻璃瓶');
smelt('potato', 'baked_potato', 0.35); smelt('cod', 'cooked_cod', 0.35); smelt('salmon', 'cooked_salmon', 0.35);
if (ITEMS[ITEM_KEY.carrot]) ITEMS[ITEM_KEY.carrot].places = 'carrots';
// crops: vanilla drops by age
(() => {
  const age = (id, m) => +((BLOCKS[id].states && BLOCKS[id].states[m] && BLOCKS[id].states[m].age) || 0);
  if (BID.carrots !== undefined) BLOCKS[BID.carrots].drops = (m, r) => age(BID.carrots, m) >= 7 ? [['carrot', 2 + (r() * 3 | 0)]] : [['carrot', 1]];
  if (BID.potatoes !== undefined) BLOCKS[BID.potatoes].drops = (m, r) => age(BID.potatoes, m) >= 7 ? [['potato', 2 + (r() * 3 | 0)]] : [['potato', 1]];
  if (BID.beetroots !== undefined) BLOCKS[BID.beetroots].drops = (m, r) => age(BID.beetroots, m) >= 3 ? [['beetroot', 1], ['beetroot_seeds', 1 + (r() * 3 | 0)]] : [['beetroot_seeds', 1]];
})();

// 26.4.1 原版 13 个职业 1~5 级基础交易表：直接由 26.4.1 jar 的 data/minecraft/villager_trade/** 与
// tags/villager_trade/** 导出（.tools/gen_villager_base.py 生成），交易里的附魔书 / 附魔装备 / 染色皮甲 / 炖菜 /
// 药箭按原版数据包的修饰符在生成报价时随机出来。
// 每条：[要的物, 数量, 给的物, 数量, 最大次数, 经验, 声望折扣, 第二件要的物, 数量, 附加]
// 附加：v=生物群系列表；er=随机附魔书（#minecraft:tradeable）；el=[最小等级,最大等级] 附魔台式随机附魔
// （#minecraft:on_traded_equipment）；dye=[基数,二项n,概率] 随机染色皮革；stew=炖菜效果；pot=随机药箭；
// dbl=宝藏附魔绿宝石价格翻倍；map=探索地图
const VTR_B = {"armorer":[[["coal",15,"emerald",1,16,2,0.05,null,0],["emerald",7,"iron_leggings",1,12,1,0.2,null,0],["emerald",4,"iron_boots",1,12,1,0.2,null,0],["emerald",5,"iron_helmet",1,12,1,0.2,null,0],["emerald",9,"iron_chestplate",1,12,1,0.2,null,0]],[["iron_ingot",4,"emerald",1,12,10,0.05,null,0],["emerald",36,"bell",1,12,5,0.2,null,0],["emerald",1,"chainmail_boots",1,12,5,0.2,null,0],["emerald",3,"chainmail_leggings",1,12,5,0.2,null,0]],[["lava_bucket",1,"emerald",1,12,20,0.05,null,0],["emerald",1,"chainmail_helmet",1,12,10,0.2,null,0],["emerald",4,"chainmail_chestplate",1,12,10,0.2,null,0],["emerald",5,"shield",1,12,10,0.2,null,0],["diamond",1,"emerald",1,12,20,0.05,null,0]],[["emerald",14,"diamond_leggings",1,3,15,0.2,null,0,{"el":[5,19]}],["emerald",8,"diamond_boots",1,3,15,0.2,null,0,{"el":[5,19]}]],[["emerald",8,"diamond_helmet",1,3,30,0.2,null,0,{"el":[5,19]}],["emerald",16,"diamond_chestplate",1,3,30,0.2,null,0,{"el":[5,19]}]]],"butcher":[[["chicken",14,"emerald",1,16,2,0.05,null,0],["porkchop",7,"emerald",1,16,2,0.05,null,0],["rabbit",4,"emerald",1,16,2,0.05,null,0],["emerald",1,"rabbit_stew",1,12,1,0.05,null,0]],[["coal",15,"emerald",1,16,2,0.05,null,0],["emerald",1,"cooked_porkchop",5,16,5,0.05,null,0],["emerald",1,"cooked_chicken",8,16,5,0.05,null,0]],[["mutton",7,"emerald",1,16,20,0.05,null,0],["beef",10,"emerald",1,16,20,0.05,null,0]],[["dried_kelp_block",10,"emerald",1,12,30,0.05,null,0]],[["sweet_berries",10,"emerald",1,12,30,0.05,null,0]]],"cartographer":[[["paper",24,"emerald",1,12,2,0.05,null,0],["emerald",7,"map",1,12,1,0.05,null,0]],[["glass_pane",11,"emerald",1,12,10,0.05,null,0],["emerald",8,"taiga_village_map",1,12,5,0.2,"compass",1,{"v":["swamp","snow","plains"],"map":1}],["emerald",8,"swamp_hut_map",1,12,5,0.2,"compass",1,{"v":["taiga","snow","jungle"],"map":1}],["emerald",8,"snowy_village_map",1,12,5,0.2,"compass",1,{"v":["taiga","swamp"],"map":1}],["emerald",8,"savanna_village_map",1,12,5,0.2,"compass",1,{"v":["plains","jungle","desert"],"map":1}],["emerald",8,"plains_village_map",1,12,5,0.2,"compass",1,{"v":["taiga","snow","savanna","desert"],"map":1}],["emerald",8,"jungle_pyramid_map",1,12,5,0.2,"compass",1,{"v":["swamp","savanna","desert"],"map":1}],["emerald",8,"desert_village_map",1,12,5,0.2,"compass",1,{"v":["savanna","jungle"],"map":1}]],[["compass",1,"emerald",1,12,20,0.05,null,0],["emerald",13,"ocean_monument_map",1,12,10,0.2,"compass",1,{"map":1}],["emerald",12,"buried_trial_chambers_map",1,12,10,0.2,"compass",1,{"map":1}]],[["emerald",7,"item_frame",1,12,15,0.05,null,0],["emerald",2,"white_banner",1,12,15,0.05,null,0,{"v":["snow","plains"]}],["emerald",2,"orange_banner",1,12,15,0.05,null,0,{"v":["savanna","desert"]}],["emerald",2,"magenta_banner",1,12,15,0.05,null,0,{"v":["savanna"]}],["emerald",2,"blue_banner",1,12,15,0.05,null,0,{"v":["snow","taiga"]}],["emerald",2,"light_blue_banner",1,12,15,0.05,null,0,{"v":["snow","swamp"]}],["emerald",2,"yellow_banner",1,12,15,0.05,null,0,{"v":["plains","jungle"]}],["emerald",2,"lime_banner",1,12,15,0.05,null,0,{"v":["desert","taiga"]}],["emerald",2,"pink_banner",1,12,15,0.05,null,0,{"v":["taiga","plains"]}],["emerald",2,"gray_banner",1,12,15,0.05,null,0,{"v":["desert"]}],["emerald",2,"cyan_banner",1,12,15,0.05,null,0,{"v":["desert","snow"]}],["emerald",2,"purple_banner",1,12,15,0.05,null,0,{"v":["taiga","swamp"]}],["emerald",2,"brown_banner",1,12,15,0.05,null,0,{"v":["plains","jungle"]}],["emerald",2,"green_banner",1,12,15,0.05,null,0,{"v":["desert","savanna","jungle"]}],["emerald",2,"red_banner",1,12,15,0.05,null,0,{"v":["snow","savanna"]}],["emerald",2,"black_banner",1,12,15,0.05,null,0,{"v":["swamp"]}]],[["emerald",8,"globe_banner_pattern",1,12,30,0.05,null,0],["emerald",14,"woodland_mansion_map",1,12,30,0.2,"compass",1,{"map":1}]]],"cleric":[[["rotten_flesh",32,"emerald",1,16,2,0.05,null,0],["emerald",1,"redstone",2,12,1,0.05,null,0]],[["gold_ingot",3,"emerald",1,12,10,0.05,null,0],["emerald",1,"lapis_lazuli",1,12,5,0.05,null,0]],[["rabbit_foot",2,"emerald",1,12,20,0.05,null,0],["emerald",4,"glowstone",1,12,10,0.05,null,0]],[["turtle_scute",4,"emerald",1,12,30,0.05,null,0],["glass_bottle",9,"emerald",1,12,30,0.05,null,0],["emerald",5,"ender_pearl",1,12,15,0.05,null,0]],[["nether_wart",22,"emerald",1,12,30,0.05,null,0],["emerald",3,"experience_bottle",1,12,30,0.05,null,0]]],"farmer":[[["wheat",20,"emerald",1,16,2,0.05,null,0],["potato",26,"emerald",1,16,2,0.05,null,0],["carrot",22,"emerald",1,16,2,0.05,null,0],["beetroot",15,"emerald",1,16,2,0.05,null,0],["emerald",1,"bread",6,16,1,0.05,null,0]],[["pumpkin",6,"emerald",1,12,10,0.05,null,0],["emerald",1,"pumpkin_pie",4,12,5,0.05,null,0],["emerald",1,"apple",4,16,5,0.05,null,0]],[["emerald",3,"cookie",18,12,10,0.05,null,0],["melon",4,"emerald",1,12,20,0.05,null,0]],[["emerald",1,"cake",1,12,15,0.05,null,0],["emerald",1,"suspicious_stew",1,12,15,0.05,null,0,{"stew":[["night_vision",100],["jump_boost",160],["weakness",140],["blindness",120],["poison",280],["saturation",140]]}]],[["emerald",3,"golden_carrot",3,12,30,0.05,null,0],["emerald",4,"glistering_melon_slice",3,12,30,0.05,null,0]]],"fisherman":[[["string",20,"emerald",1,16,2,0.05,null,0],["coal",10,"emerald",1,16,2,0.05,null,0],["cod",6,"cooked_cod",6,16,1,0.05,"emerald",1],["emerald",3,"cod_bucket",1,16,1,0.05,null,0]],[["cod",15,"emerald",1,16,10,0.05,null,0],["salmon",6,"cooked_salmon",6,16,5,0.05,"emerald",1],["emerald",2,"campfire",1,12,5,0.05,null,0]],[["salmon",13,"emerald",1,16,20,0.05,null,0],["emerald",3,"fishing_rod",1,3,10,0.2,null,0,{"el":[5,19]}]],[["tropical_fish",6,"emerald",1,12,30,0.05,null,0]],[["pufferfish",4,"emerald",1,12,30,0.05,null,0],["oak_boat",1,"emerald",1,12,30,0.05,null,0,{"v":["plains"]}],["spruce_boat",1,"emerald",1,12,30,0.05,null,0,{"v":["taiga","snow"]}],["jungle_boat",1,"emerald",1,12,30,0.05,null,0,{"v":["desert","jungle"]}],["acacia_boat",1,"emerald",1,12,30,0.05,null,0,{"v":["savanna"]}],["dark_oak_boat",1,"emerald",1,12,30,0.05,null,0,{"v":["swamp"]}]]],"fletcher":[[["stick",32,"emerald",1,16,2,0.05,null,0],["emerald",1,"arrow",16,12,1,0.05,null,0],["gravel",10,"flint",10,12,1,0.05,"emerald",1]],[["flint",26,"emerald",1,12,10,0.05,null,0],["emerald",2,"bow",1,12,5,0.05,null,0]],[["string",14,"emerald",1,16,20,0.05,null,0],["emerald",3,"crossbow",1,12,10,0.05,null,0]],[["feather",24,"emerald",1,16,30,0.05,null,0],["emerald",2,"bow",1,3,15,0.05,null,0,{"el":[5,19]}]],[["tripwire_hook",8,"emerald",1,12,30,0.05,null,0],["emerald",3,"crossbow",1,3,15,0.05,null,0,{"el":[5,19]}],["emerald",2,"tipped_arrow",5,12,30,0.05,"arrow",5,{"pot":1}]]],"leatherworker":[[["leather",6,"emerald",1,16,2,0.05,null,0],["emerald",3,"leather_leggings",1,12,1,0.2,null,0,{"dye":[1,2,0.75]}],["emerald",7,"leather_chestplate",1,12,1,0.2,null,0,{"dye":[1,2,0.75]}]],[["flint",26,"emerald",1,12,10,0.05,null,0],["emerald",5,"leather_helmet",1,12,5,0.2,null,0,{"dye":[1,2,0.75]}],["emerald",4,"leather_boots",1,12,5,0.2,null,0,{"dye":[1,2,0.75]}]],[["rabbit_hide",9,"emerald",1,12,20,0.05,null,0],["emerald",7,"leather_chestplate",1,12,1,0.2,null,0,{"dye":[1,2,0.75]}]],[["turtle_scute",4,"emerald",1,12,30,0.05,null,0],["emerald",6,"leather_horse_armor",1,12,15,0.2,null,0,{"dye":[1,2,0.75]}]],[["emerald",6,"saddle",1,12,30,0.2,null,0],["emerald",5,"leather_helmet",1,12,5,0.2,null,0,{"dye":[1,2,0.75]}]]],"librarian":[[["paper",24,"emerald",1,16,2,0.05,null,0],["emerald",0,"enchanted_book",1,12,1,0.2,"book",1,{"er":1,"dbl":1}],["emerald",9,"bookshelf",1,12,1,0.05,null,0]],[["book",4,"emerald",1,12,10,0.05,null,0],["emerald",0,"enchanted_book",1,12,5,0.2,"book",1,{"er":1,"dbl":1}],["emerald",1,"lantern",1,12,5,0.05,null,0]],[["ink_sac",5,"emerald",1,12,20,0.05,null,0],["emerald",0,"enchanted_book",1,12,10,0.2,"book",1,{"er":1,"dbl":1}],["emerald",1,"glass",4,12,10,0.05,null,0]],[["writable_book",2,"emerald",1,12,30,0.05,null,0],["emerald",0,"enchanted_book",1,12,15,0.2,"book",1,{"er":1,"dbl":1}],["emerald",5,"clock",1,12,15,0.05,null,0],["emerald",4,"compass",1,12,15,0.05,null,0]],[["emerald",3,"yellow_candle",1,12,30,0.05,null,0],["emerald",3,"red_candle",1,12,30,0.05,null,0]]],"mason":[[["clay_ball",10,"emerald",1,16,2,0.05,null,0],["emerald",1,"brick",10,16,1,0.05,null,0]],[["stone",20,"emerald",1,16,10,0.05,null,0],["emerald",1,"chiseled_stone_bricks",4,16,5,0.05,null,0]],[["granite",16,"emerald",1,16,20,0.05,null,0],["andesite",16,"emerald",1,16,20,0.05,null,0],["diorite",16,"emerald",1,16,20,0.05,null,0],["emerald",1,"dripstone_block",4,16,10,0.05,null,0],["emerald",1,"polished_andesite",4,16,10,0.05,null,0],["emerald",1,"polished_diorite",4,16,10,0.05,null,0],["emerald",1,"polished_granite",4,16,10,0.05,null,0]],[["quartz",12,"emerald",1,12,30,0.05,null,0],["emerald",1,"white_terracotta",1,12,15,0.05,null,0],["emerald",1,"orange_terracotta",1,12,15,0.05,null,0],["emerald",1,"magenta_terracotta",1,12,15,0.05,null,0],["emerald",1,"light_blue_terracotta",1,12,15,0.05,null,0],["emerald",1,"yellow_terracotta",1,12,15,0.05,null,0],["emerald",1,"lime_terracotta",1,12,15,0.05,null,0],["emerald",1,"pink_terracotta",1,12,15,0.05,null,0],["emerald",1,"gray_terracotta",1,12,15,0.05,null,0],["emerald",1,"light_gray_terracotta",1,12,15,0.05,null,0],["emerald",1,"cyan_terracotta",1,12,15,0.05,null,0],["emerald",1,"purple_terracotta",1,12,15,0.05,null,0],["emerald",1,"blue_terracotta",1,12,15,0.05,null,0],["emerald",1,"brown_terracotta",1,12,15,0.05,null,0],["emerald",1,"green_terracotta",1,12,15,0.05,null,0],["emerald",1,"red_terracotta",1,12,15,0.05,null,0],["emerald",1,"black_terracotta",1,12,15,0.05,null,0],["emerald",1,"white_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"orange_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"magenta_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"light_blue_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"yellow_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"lime_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"pink_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"gray_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"light_gray_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"cyan_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"purple_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"blue_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"brown_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"green_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"red_glazed_terracotta",1,12,15,0.05,null,0],["emerald",1,"black_glazed_terracotta",1,12,15,0.05,null,0]],[["emerald",1,"quartz_pillar",1,12,30,0.05,null,0],["emerald",1,"quartz_block",1,12,30,0.05,null,0]]],"shepherd":[[["white_wool",18,"emerald",1,16,2,0.05,null,0],["brown_wool",18,"emerald",1,16,2,0.05,null,0],["gray_wool",18,"emerald",1,16,2,0.05,null,0],["black_wool",18,"emerald",1,16,2,0.05,null,0],["emerald",2,"shears",1,12,1,0.05,null,0]],[["white_dye",12,"emerald",1,16,10,0.05,null,0],["gray_dye",12,"emerald",1,16,10,0.05,null,0],["black_dye",12,"emerald",1,16,10,0.05,null,0],["light_blue_dye",12,"emerald",1,16,10,0.05,null,0],["lime_dye",12,"emerald",1,16,10,0.05,null,0],["emerald",1,"white_wool",1,16,5,0.05,null,0],["emerald",1,"orange_wool",1,16,5,0.05,null,0],["emerald",1,"magenta_wool",1,16,5,0.05,null,0],["emerald",1,"light_blue_wool",1,16,5,0.05,null,0],["emerald",1,"yellow_wool",1,16,5,0.05,null,0],["emerald",1,"lime_wool",1,16,5,0.05,null,0],["emerald",1,"pink_wool",1,16,5,0.05,null,0],["emerald",1,"gray_wool",1,16,5,0.05,null,0],["emerald",1,"light_gray_wool",1,16,5,0.05,null,0],["emerald",1,"cyan_wool",1,16,5,0.05,null,0],["emerald",1,"purple_wool",1,16,5,0.05,null,0],["emerald",1,"blue_wool",1,16,5,0.05,null,0],["emerald",1,"brown_wool",1,16,5,0.05,null,0],["emerald",1,"green_wool",1,16,5,0.05,null,0],["emerald",1,"red_wool",1,16,5,0.05,null,0],["emerald",1,"black_wool",1,16,5,0.05,null,0],["emerald",1,"white_carpet",4,16,5,0.05,null,0],["emerald",1,"orange_carpet",4,16,5,0.05,null,0],["emerald",1,"magenta_carpet",4,16,5,0.05,null,0],["emerald",1,"light_blue_carpet",4,16,5,0.05,null,0],["emerald",1,"yellow_carpet",4,16,5,0.05,null,0],["emerald",1,"lime_carpet",4,16,5,0.05,null,0],["emerald",1,"pink_carpet",4,16,5,0.05,null,0],["emerald",1,"gray_carpet",4,16,5,0.05,null,0],["emerald",1,"light_gray_carpet",4,16,5,0.05,null,0],["emerald",1,"cyan_carpet",4,16,5,0.05,null,0],["emerald",1,"purple_carpet",4,16,5,0.05,null,0],["emerald",1,"blue_carpet",4,16,5,0.05,null,0],["emerald",1,"brown_carpet",4,16,5,0.05,null,0],["emerald",1,"green_carpet",4,16,5,0.05,null,0],["emerald",1,"red_carpet",4,16,5,0.05,null,0],["emerald",1,"black_carpet",4,16,5,0.05,null,0]],[["yellow_dye",12,"emerald",1,16,20,0.05,null,0],["light_gray_dye",12,"emerald",1,16,20,0.05,null,0],["orange_dye",12,"emerald",1,16,20,0.05,null,0],["red_dye",12,"emerald",1,16,20,0.05,null,0],["pink_dye",12,"emerald",1,16,20,0.05,null,0],["emerald",3,"white_bed",1,12,10,0.05,null,0],["emerald",3,"orange_bed",1,12,10,0.05,null,0],["emerald",3,"magenta_bed",1,12,10,0.05,null,0],["emerald",3,"light_blue_bed",1,12,10,0.05,null,0],["emerald",3,"yellow_bed",1,12,10,0.05,null,0],["emerald",3,"lime_bed",1,12,10,0.05,null,0],["emerald",3,"pink_bed",1,12,10,0.05,null,0],["emerald",3,"gray_bed",1,12,10,0.05,null,0],["emerald",3,"light_gray_bed",1,12,10,0.05,null,0],["emerald",3,"cyan_bed",1,12,10,0.05,null,0],["emerald",3,"purple_bed",1,12,10,0.05,null,0],["emerald",3,"blue_bed",1,12,10,0.05,null,0],["emerald",3,"brown_bed",1,12,10,0.05,null,0],["emerald",3,"green_bed",1,12,10,0.05,null,0],["emerald",3,"red_bed",1,12,10,0.05,null,0],["emerald",3,"black_bed",1,12,10,0.05,null,0]],[["brown_dye",12,"emerald",1,16,30,0.05,null,0],["purple_dye",12,"emerald",1,16,30,0.05,null,0],["blue_dye",12,"emerald",1,16,30,0.05,null,0],["green_dye",12,"emerald",1,16,30,0.05,null,0],["magenta_dye",12,"emerald",1,16,30,0.05,null,0],["cyan_dye",12,"emerald",1,16,30,0.05,null,0],["emerald",3,"white_banner",1,12,15,0.05,null,0],["emerald",3,"orange_banner",1,12,15,0.05,null,0],["emerald",3,"magenta_banner",1,12,15,0.05,null,0],["emerald",3,"light_blue_banner",1,12,15,0.05,null,0],["emerald",3,"yellow_banner",1,12,15,0.05,null,0],["emerald",3,"lime_banner",1,12,15,0.05,null,0],["emerald",3,"pink_banner",1,12,15,0.05,null,0],["emerald",3,"gray_banner",1,12,15,0.05,null,0],["emerald",3,"light_gray_banner",1,12,15,0.05,null,0],["emerald",3,"cyan_banner",1,12,15,0.05,null,0],["emerald",3,"purple_banner",1,12,15,0.05,null,0],["emerald",3,"blue_banner",1,12,15,0.05,null,0],["emerald",3,"brown_banner",1,12,15,0.05,null,0],["emerald",3,"green_banner",1,12,15,0.05,null,0],["emerald",3,"red_banner",1,12,15,0.05,null,0],["emerald",3,"black_banner",1,12,15,0.05,null,0]],[["emerald",2,"painting",3,12,30,0.05,null,0]]],"toolsmith":[[["coal",15,"emerald",1,16,2,0.05,null,0],["emerald",1,"stone_axe",1,12,1,0.2,null,0],["emerald",1,"stone_shovel",1,12,1,0.2,null,0],["emerald",1,"stone_pickaxe",1,12,1,0.2,null,0],["emerald",1,"stone_hoe",1,12,1,0.2,null,0]],[["iron_ingot",4,"emerald",1,12,10,0.05,null,0],["emerald",36,"bell",1,12,5,0.2,null,0]],[["flint",30,"emerald",1,12,20,0.05,null,0],["emerald",1,"iron_axe",1,3,10,0.2,null,0,{"el":[5,19]}],["emerald",2,"iron_shovel",1,3,10,0.2,null,0,{"el":[5,19]}],["emerald",3,"iron_pickaxe",1,3,10,0.2,null,0,{"el":[5,19]}],["emerald",4,"diamond_hoe",1,3,10,0.2,null,0]],[["emerald",12,"diamond_axe",1,3,15,0.2,null,0,{"el":[5,19]}],["emerald",5,"diamond_shovel",1,3,15,0.2,null,0,{"el":[5,19]}],["diamond",1,"emerald",1,12,30,0.05,null,0]],[["emerald",13,"diamond_pickaxe",1,3,30,0.2,null,0,{"el":[5,19]}]]],"weaponsmith":[[["coal",15,"emerald",1,16,2,0.05,null,0],["emerald",3,"iron_axe",1,12,1,0.2,null,0],["emerald",2,"iron_sword",1,3,1,0.2,null,0,{"el":[5,19]}]],[["iron_ingot",4,"emerald",1,12,10,0.05,null,0],["emerald",36,"bell",1,12,5,0.2,null,0]],[["flint",24,"emerald",1,12,20,0.05,null,0]],[["emerald",12,"diamond_axe",1,3,15,0.2,null,0,{"el":[5,19]}],["diamond",1,"emerald",1,12,30,0.05,null,0]],[["emerald",8,"diamond_sword",1,3,30,0.2,null,0,{"el":[5,19]}]]]};
const VTR_B_TAGS = {"tradeable":["protection","fire_protection","feather_falling","blast_protection","projectile_protection","respiration","aqua_affinity","thorns","depth_strider","sharpness","smite","bane_of_arthropods","knockback","fire_aspect","looting","sweeping_edge","efficiency","silk_touch","unbreaking","fortune","power","punch","flame","infinity","luck_of_the_sea","lure","loyalty","impaling","riptide","channeling","multishot","quick_charge","piercing","density","breach","lunge","binding_curse","vanishing_curse","frost_walker","mending"],"equip":["protection","fire_protection","feather_falling","blast_protection","projectile_protection","respiration","aqua_affinity","thorns","depth_strider","sharpness","smite","bane_of_arthropods","knockback","fire_aspect","looting","sweeping_edge","efficiency","silk_touch","unbreaking","fortune","power","punch","flame","infinity","luck_of_the_sea","lure","loyalty","impaling","riptide","channeling","multishot","quick_charge","piercing","density","breach","lunge"],"potions":["wind_charged","oozing","infested","weaving","night_vision","long_night_vision","invisibility","long_invisibility","fire_resistance","long_fire_resistance","leaping","long_leaping","strong_leaping","slowness","long_slowness","strong_slowness","turtle_master","long_turtle_master","strong_turtle_master","swiftness","long_swiftness","strong_swiftness","water_breathing","long_water_breathing","healing","strong_healing","harming","strong_harming","poison","long_poison","strong_poison","regeneration","long_regeneration","strong_regeneration","strength","long_strength","strong_strength","weakness","long_weakness","slow_falling","long_slow_falling","freezing","long_freezing"]};
// 按记录生成一条具体报价（随机附魔、染色、药箭、炖菜在这里定下来，之后存在村民身上）
function vtrBinom(n, p) { let k = 0; for (let i = 0; i < n; i++) if (Math.random() < p) k++; return k; }
function vtrMixDyes(names) {
  let r = 0, g = 0, b = 0, mx = 0;
  for (const c of names) {
    const v = (typeof DYE_RGB !== 'undefined' && DYE_RGB[c]) || 0xffffff;
    const cr = v >> 16 & 255, cg = v >> 8 & 255, cb = v & 255;
    mx += Math.max(cr, cg, cb); r += cr; g += cg; b += cb;
  }
  const n = names.length; r /= n; g /= n; b /= n;
  const cur = Math.max(r, g, b) || 1, avg = mx / n;
  return (Math.round(r * avg / cur) << 16) | (Math.round(g * avg / cur) << 8) | Math.round(b * avg / cur);
}
function vtrBaseOffer(d) {
  const w2 = d[7], ex = d[9];
  const o = { a: d[0], an: d[1], b: w2 || null, bn: w2 ? (d[8] || 1) : 0, r: d[2], rn: d[3] || 1, uses: d[4], xp: d[5], rep: d[6] };
  if (!ex) return o;
  if (ex.er) {
    // 随机附魔书：从 #minecraft:tradeable 里等概率挑一个附魔，等级 1~最大等级
    const list = VTR_B_TAGS.tradeable.filter((k) => ENCH[k]);
    if (!list.length) return null;
    const k = list[(Math.random() * list.length) | 0];
    o.re = [[k, 1 + Math.floor(Math.random() * Math.max(1, +ENCH[k].max || 1))]];
  }
  if (ex.el) {
    // 附魔台式随机附魔（enchant_with_levels）：等级在 [min,max] 里随机，按权重挑适合这件装备的非宝藏附魔
    const id = ITEM_KEY[d[2]], all = VTR_B_TAGS.equip.filter((k) => ENCH[k]);
    let cand = all.filter((k) => ENCH[k].sup && ENCH[k].sup.has(id));
    if (!cand.length) cand = all;
    const pickW = (arr) => {
      let tot = 0; for (const k of arr) tot += Math.max(1, +ENCH[k].weight || 1);
      let r = Math.random() * tot;
      for (const k of arr) { r -= Math.max(1, +ENCH[k].weight || 1); if (r <= 0) return k; }
      return arr[0];
    };
    const L = ex.el[0] + Math.floor(Math.random() * (ex.el[1] - ex.el[0] + 1));
    const k1 = pickW(cand), E1 = ENCH[k1];
    const re = [[k1, 1 + Math.floor(Math.random() * Math.max(1, Math.min(+E1.max || 1, Math.ceil(L / 6))))]];
    if (L >= 12 && Math.random() < 0.5) {
      const cand2 = cand.filter((k) => enchCompatible(k1, k));
      if (cand2.length) {
        const k2 = pickW(cand2);
        re.push([k2, 1 + Math.floor(Math.random() * Math.max(1, Math.min(+ENCH[k2].max || 1, Math.ceil(L / 10))))]);
      }
    }
    o.re = re;
  }
  if (ex.dye) {
    // 随机染色皮革：1 + 二项(2, 0.75) 种染料平均混色（和原版合成染色同一套混色公式）
    const names = (typeof DYE_RGB !== 'undefined' ? Object.keys(DYE_RGB) : ['white']);
    const n = ex.dye[0] + vtrBinom(ex.dye[1], ex.dye[2]);
    const cols = []; for (let i = 0; i < n; i++) cols.push(names[(Math.random() * names.length) | 0]);
    if (cols.length) o.color = vtrMixDyes(cols);
  }
  if (ex.stew) o.stew = ex.stew.map((e) => [e[0], e[1]]);
  if (ex.pot) {
    const pots = VTR_B_TAGS.potions.filter((k) => typeof POTIONS !== 'undefined' && POTIONS[k]);
    if (pots.length) o.pot = pots[(Math.random() * pots.length) | 0];
  }
  if (ex.dbl && o.re && o.re.some(([k]) => ENCH[k] && ENCH[k].treasure)) o.an = (o.an || 0) * 2;
  return o;
}
const TRADES = {};
for (const p in VTR_B) TRADES[p] = VTR_B[p].map((L) => L.map((r) => ({ vb: r })));
// 26.4.1 原版 trade_rebalance 数据包（26.4.1 jar: data/minecraft/datapacks/trade_rebalance）：世界开启「村民交易重平衡」
// 实验时，盔甲匠与图书管理员 1~5 级的整张交易表换成这里的数据（由 jar 里的 villager_trade/*.json 和
// tags/villager_trade/* 原样导出，再按生物群系 variant 和附魔标签生成）。
// 字段：w=[要的物, 数量 或 [基数,最小,最大]], b=[第二件要的物, 数量], g=[给的物, 数量], u=最大次数, x=经验, d=声望折扣,
// v=生物群系（不写=全部）, e=附魔（{名:级}=固定；["#标签"]=从附魔标签随机；["=附魔"]=指定附魔随机等级）,
// el=附魔等级筛选, dbl=带宝藏附魔时绿宝石价格翻倍（double_trade_price_enchantments）
const VTR_RB = {
  armorer: {
    1: [
      {"w":["coal",15],"g":["emerald",1],"u":16,"x":2,"d":0.05},
      {"v":["desert","plains","savanna","snow","taiga"],"w":["iron_ingot",5],"g":["emerald",1],"u":12,"x":5,"d":0.05},
    ],
    2: [
      {"v":["desert","plains","savanna","snow","taiga"],"w":["emerald",4],"g":["iron_boots",1],"u":12,"x":5,"d":0.05},
      {"v":["desert","plains","savanna","snow","taiga"],"w":["emerald",9],"g":["iron_chestplate",1],"u":12,"x":5,"d":0.05},
      {"v":["desert","plains","savanna","snow","taiga"],"w":["emerald",7],"g":["iron_leggings",1],"u":12,"x":5,"d":0.05},
      {"v":["desert","plains","savanna","snow","taiga"],"w":["emerald",5],"g":["iron_helmet",1],"u":12,"x":5,"d":0.05},
      {"v":["jungle","swamp"],"w":["emerald",5],"g":["chainmail_helmet",1],"u":12,"x":5,"d":0.05},
      {"v":["jungle","swamp"],"w":["emerald",4],"g":["chainmail_boots",1],"u":12,"x":5,"d":0.05},
      {"v":["jungle","swamp"],"w":["emerald",9],"g":["chainmail_chestplate",1],"u":12,"x":5,"d":0.05},
      {"v":["jungle","swamp"],"w":["emerald",7],"g":["chainmail_leggings",1],"u":12,"x":5,"d":0.05},
    ],
    3: [
      {"w":["lava_bucket",1],"g":["emerald",1],"u":12,"x":20,"d":0.05},
      {"w":["emerald",5],"g":["shield",1],"u":12,"x":10,"d":0.2},
      {"w":["emerald",36],"g":["bell",1],"u":12,"x":10,"d":0.2},
    ],
    4: [
      {"v":"desert","w":["emerald",8],"g":["iron_boots",1],"u":3,"x":15,"d":0.05,"e":{"thorns":1}},
      {"v":"desert","w":["emerald",9],"g":["iron_helmet",1],"u":3,"x":15,"d":0.05,"e":{"thorns":1}},
      {"v":"desert","w":["emerald",11],"g":["iron_leggings",1],"u":3,"x":15,"d":0.05,"e":{"thorns":1}},
      {"v":"desert","w":["emerald",13],"g":["iron_chestplate",1],"u":3,"x":15,"d":0.05,"e":{"thorns":1}},
      {"v":"plains","w":["emerald",8],"g":["iron_boots",1],"u":3,"x":15,"d":0.05,"e":{"protection":1}},
      {"v":"plains","w":["emerald",9],"g":["iron_helmet",1],"u":3,"x":15,"d":0.05,"e":{"protection":1}},
      {"v":"plains","w":["emerald",11],"g":["iron_leggings",1],"u":3,"x":15,"d":0.05,"e":{"protection":1}},
      {"v":"plains","w":["emerald",13],"g":["iron_chestplate",1],"u":3,"x":15,"d":0.05,"e":{"protection":1}},
      {"v":"savanna","w":["emerald",2],"g":["iron_boots",1],"u":3,"x":15,"d":0.05,"e":{"binding_curse":1}},
      {"v":"savanna","w":["emerald",3],"g":["iron_helmet",1],"u":3,"x":15,"d":0.05,"e":{"binding_curse":1}},
      {"v":"savanna","w":["emerald",5],"g":["iron_leggings",1],"u":3,"x":15,"d":0.05,"e":{"binding_curse":1}},
      {"v":"savanna","w":["emerald",7],"g":["iron_chestplate",1],"u":3,"x":15,"d":0.05,"e":{"binding_curse":1}},
      {"v":"snow","w":["emerald",8],"g":["iron_boots",1],"u":3,"x":15,"d":0.05,"e":{"frost_walker":1}},
      {"v":"snow","w":["emerald",9],"g":["iron_helmet",1],"u":3,"x":15,"d":0.05,"e":{"aqua_affinity":1}},
      {"v":"jungle","w":["emerald",8],"g":["chainmail_boots",1],"u":3,"x":15,"d":0.05,"e":{"unbreaking":1}},
      {"v":"jungle","w":["emerald",9],"g":["chainmail_helmet",1],"u":3,"x":15,"d":0.05,"e":{"unbreaking":1}},
      {"v":"jungle","w":["emerald",11],"g":["chainmail_leggings",1],"u":3,"x":15,"d":0.05,"e":{"unbreaking":1}},
      {"v":"jungle","w":["emerald",13],"g":["chainmail_chestplate",1],"u":3,"x":15,"d":0.05,"e":{"unbreaking":1}},
      {"v":"swamp","w":["emerald",8],"g":["chainmail_boots",1],"u":3,"x":15,"d":0.05,"e":{"mending":1}},
      {"v":"swamp","w":["emerald",9],"g":["chainmail_helmet",1],"u":3,"x":15,"d":0.05,"e":{"mending":1}},
      {"v":"swamp","w":["emerald",11],"g":["chainmail_leggings",1],"u":3,"x":15,"d":0.05,"e":{"mending":1}},
      {"v":"swamp","w":["emerald",13],"g":["chainmail_chestplate",1],"u":3,"x":15,"d":0.05,"e":{"mending":1}},
      {"v":"taiga","w":["emerald",4],"b":["diamond_boots",1],"g":["diamond_leggings",1],"u":3,"x":15,"d":0.05},
      {"v":"taiga","w":["emerald",4],"b":["diamond_leggings",1],"g":["diamond_chestplate",1],"u":3,"x":15,"d":0.05},
      {"v":"taiga","w":["emerald",4],"b":["diamond_helmet",1],"g":["diamond_boots",1],"u":3,"x":15,"d":0.05},
      {"v":"taiga","w":["emerald",2],"b":["diamond_chestplate",1],"g":["diamond_helmet",1],"u":3,"x":15,"d":0.05},
    ],
    5: [
      {"v":"desert","w":["emerald",16],"b":["diamond",4],"g":["diamond_chestplate",1],"u":3,"x":30,"d":0.05,"e":{"thorns":1}},
      {"v":"desert","w":["emerald",16],"b":["diamond",3],"g":["diamond_leggings",1],"u":3,"x":30,"d":0.05,"e":{"thorns":1}},
      {"v":"plains","w":["emerald",16],"b":["diamond",3],"g":["diamond_leggings",1],"u":3,"x":30,"d":0.05,"e":{"protection":1}},
      {"v":"plains","w":["emerald",12],"b":["diamond",2],"g":["diamond_boots",1],"u":3,"x":30,"d":0.05,"e":{"protection":1}},
      {"v":"savanna","w":["emerald",6],"b":["diamond",2],"g":["diamond_helmet",1],"u":3,"x":30,"d":0.05,"e":{"binding_curse":1}},
      {"v":"savanna","w":["emerald",8],"b":["diamond",3],"g":["diamond_chestplate",1],"u":3,"x":30,"d":0.05,"e":{"binding_curse":1}},
      {"v":"snow","w":["emerald",12],"b":["diamond",2],"g":["diamond_boots",1],"u":3,"x":30,"d":0.05,"e":{"frost_walker":1}},
      {"v":"snow","w":["emerald",12],"b":["diamond",3],"g":["diamond_helmet",1],"u":3,"x":30,"d":0.05,"e":{"aqua_affinity":1}},
      {"v":"jungle","w":["emerald",9],"g":["chainmail_helmet",1],"u":3,"x":30,"d":0.05,"e":{"projectile_protection":1}},
      {"v":"jungle","w":["emerald",8],"g":["chainmail_boots",1],"u":3,"x":30,"d":0.05,"e":{"feather_falling":1}},
      {"v":"swamp","w":["emerald",9],"g":["chainmail_helmet",1],"u":3,"x":30,"d":0.05,"e":{"respiration":1}},
      {"v":"swamp","w":["emerald",8],"g":["chainmail_boots",1],"u":3,"x":30,"d":0.05,"e":{"depth_strider":1}},
      {"v":"taiga","w":["emerald",18],"b":["diamond",4],"g":["diamond_chestplate",1],"u":3,"x":30,"d":0.05,"e":{"blast_protection":1}},
      {"v":"taiga","w":["emerald",18],"b":["diamond",3],"g":["diamond_leggings",1],"u":3,"x":30,"d":0.05,"e":{"blast_protection":1}},
      {"v":"taiga","w":["diamond_block",1],"g":["emerald",42],"u":12,"x":30,"d":0.05},
      {"v":["desert","jungle","plains","savanna","snow","swamp"],"w":["iron_block",1],"g":["emerald",4],"u":12,"x":30,"d":0.05},
    ],
  },
  librarian: {
    1: [
      {"w":["paper",24],"g":["emerald",1],"u":16,"x":2,"d":0.05},
      {"w":["emerald",9],"g":["bookshelf",1],"u":12,"x":1,"d":0.05},
      {"v":"desert","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":1,"d":0.2,"e":["#trades/desert_common"],"dbl":1},
      {"v":"jungle","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":1,"d":0.2,"e":["#trades/jungle_common"],"dbl":1},
      {"v":"plains","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":1,"d":0.2,"e":["#trades/plains_common"],"dbl":1},
      {"v":"savanna","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":1,"d":0.2,"e":["#trades/savanna_common"],"dbl":1},
      {"v":"snow","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":1,"d":0.2,"e":["#trades/snow_common"],"dbl":1},
      {"v":"swamp","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":1,"d":0.2,"e":["#trades/swamp_common"],"dbl":1},
      {"v":"taiga","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":1,"d":0.2,"e":["#trades/taiga_common"],"dbl":1},
    ],
    2: [
      {"w":["book",4],"g":["emerald",1],"u":12,"x":10,"d":0.05},
      {"w":["emerald",1],"g":["lantern",1],"u":12,"x":5,"d":0.05},
      {"v":"desert","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":5,"d":0.2,"e":["#trades/desert_common"],"dbl":1},
      {"v":"jungle","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":5,"d":0.2,"e":["#trades/jungle_common"],"dbl":1},
      {"v":"plains","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":5,"d":0.2,"e":["#trades/plains_common"],"dbl":1},
      {"v":"savanna","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":5,"d":0.2,"e":["#trades/savanna_common"],"dbl":1},
      {"v":"snow","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":5,"d":0.2,"e":["#trades/snow_common"],"dbl":1},
      {"v":"swamp","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":5,"d":0.2,"e":["#trades/swamp_common"],"dbl":1},
      {"v":"taiga","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":5,"d":0.2,"e":["#trades/taiga_common"],"dbl":1},
    ],
    3: [
      {"w":["ink_sac",5],"g":["emerald",1],"u":12,"x":20,"d":0.05},
      {"w":["emerald",1],"g":["glass",4],"u":12,"x":10,"d":0.05},
      {"v":"desert","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":10,"d":0.2,"e":["#trades/desert_common"],"dbl":1},
      {"v":"jungle","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":10,"d":0.2,"e":["#trades/jungle_common"],"dbl":1},
      {"v":"plains","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":10,"d":0.2,"e":["#trades/plains_common"],"dbl":1},
      {"v":"savanna","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":10,"d":0.2,"e":["#trades/savanna_common"],"dbl":1},
      {"v":"snow","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":10,"d":0.2,"e":["#trades/snow_common"],"dbl":1},
      {"v":"swamp","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":10,"d":0.2,"e":["#trades/swamp_common"],"dbl":1},
      {"v":"taiga","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":10,"d":0.2,"e":["#trades/taiga_common"],"dbl":1},
    ],
    4: [
      {"w":["writable_book",2],"g":["emerald",1],"u":12,"x":30,"d":0.05},
      {"w":["emerald",5],"g":["clock",1],"u":12,"x":15,"d":0.05},
      {"w":["emerald",4],"g":["compass",1],"u":12,"x":15,"d":0.05},
    ],
    5: [
      {"w":["emerald",3],"g":["yellow_candle",1],"u":12,"x":30,"d":0.05},
      {"w":["emerald",3],"g":["red_candle",1],"u":12,"x":30,"d":0.05},
      {"v":"desert","w":["emerald",[11,0,35]],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":30,"d":0.2,"e":{"efficiency":3},"el":3,"dbl":1},
      {"v":"jungle","w":["emerald",[8,0,25]],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":30,"d":0.2,"e":{"unbreaking":2},"el":2,"dbl":1},
      {"v":"plains","w":["emerald",[11,0,35]],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":30,"d":0.2,"e":{"protection":3},"el":3,"dbl":1},
      {"v":"savanna","w":["emerald",[11,0,35]],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":30,"d":0.2,"e":{"sharpness":3},"el":3,"dbl":1},
      {"v":"snow","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":30,"d":0.2,"e":["=silk_touch"],"dbl":1},
      {"v":"swamp","w":["emerald",0],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":30,"d":0.2,"e":["=mending"],"dbl":1},
      {"v":"taiga","w":["emerald",[8,0,25]],"b":["book",1],"g":["enchanted_book",1],"u":12,"x":30,"d":0.2,"e":{"fortune":2},"el":2,"dbl":1},
    ],
  },
};
const VTR_RB_TAGS = {"desert_common":["fire_protection","thorns","infinity"],"jungle_common":["feather_falling","projectile_protection","power"],"plains_common":["punch","smite","bane_of_arthropods"],"savanna_common":["knockback","binding_curse","sweeping_edge"],"snow_common":["aqua_affinity","looting","frost_walker"],"swamp_common":["depth_strider","respiration","vanishing_curse"],"taiga_common":["blast_protection","fire_aspect","flame"]};
const VTR_RB_TREASURE = ["binding_curse","vanishing_curse","swift_sneak","soul_speed","frost_walker","mending","wind_burst"];

const vtrRbOn = (g) => !!(g && g.worldMeta && g.worldMeta.experiments && g.worldMeta.experiments.trade_rebalance);
const vtrRoll = (c) => Array.isArray(c) ? c[0] + Math.floor(Math.random() * (c[2] - c[1] + 1)) : c;
Villager.prototype.rbOffer = function (d) {
  let an = vtrRoll(d.w[1]), re;
  if (d.e) {
    if (Array.isArray(d.e)) {
      const opt = d.e[0]; let key = null;
      if (opt[0] === '=') key = opt.slice(1);
      else { const raw = opt.slice(1); const list = (VTR_RB_TAGS[raw] || VTR_RB_TAGS[raw.replace(/^trades\//, '')] || []).filter((k) => ENCH[k]); if (!list.length) return null; key = list[(Math.random() * list.length) | 0]; }
      if (!key || !ENCH[key]) return null;
      const max = Math.max(1, +ENCH[key].max || 1);
      re = [[key, d.el ? Math.min(max, d.el) : 1 + Math.floor(Math.random() * max)]];
    } else {
      re = Object.entries(d.e).filter(([k]) => ENCH[k]);
      if (!re.length) return null;
    }
    if (d.dbl && VTR_RB_TREASURE.some((k) => re.some(([e]) => e === k))) an *= 2;
  }
  return { a: d.w[0], an, b: d.b ? d.b[0] : null, bn: d.b ? vtrRoll(d.b[1]) : 0, r: d.g[0], rn: d.g[1] || 1, re, uses: d.u, xp: d.x, rep: d.d };
};
Villager.prototype.addRbTrades = function (lvl) {
  const vt = this.vtype || 'plains';
  const pool = ((VTR_RB[this.profession] && VTR_RB[this.profession][lvl]) || []).filter((d) => {
    const v = d.v; if (v && !(Array.isArray(v) ? v.includes(vt) : v === vt)) return false;
    return hasItem(d.w[0]) && hasItem(d.g[0]) && (!d.b || hasItem(d.b[0]));
  });
  for (let n = 0; n < 2 && pool.length; n++) {
    const d = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    const o = this.rbOffer(d);
    if (o) this.trades.push({ ...o, used: 0 });
  }
};
const LEVEL_XP = [0, 10, 70, 150, 250];
const LEVEL_CN = ['新手', '学徒', '老手', '专家', '大师'];
const hasItem = (k) => ITEM_KEY[k] !== undefined;

// a villager's offers: two random trades per level reached (the order is kept once chosen)
Villager.prototype.offers = function () {
  if (!this.trades) { this.trades = []; this.vlevel = 1; this.vxp = 0; this.addLevelTrades(1); }
  return this.trades;
};
Villager.prototype.addLevelTrades = function (lvl) {
  // 开了“村民交易重平衡”实验：盔甲匠 / 图书管理员用数据包里按群系的整张交易表（addRbTrades）
  if (vtrRbOn(this.game) && VTR_RB[this.profession]) return this.addRbTrades(lvl);
  const vt = this.vtype || 'plains';
  const L = ((TRADES[this.profession] || [])[lvl - 1] || []).filter((t) => {
    if (!t.vb) return hasItem(t.a) && hasItem(t.r) && (!t.b || hasItem(t.b));
    const r = t.vb, ex = r[9];
    if (ex && ex.v && !ex.v.includes(vt)) return false;
    return hasItem(r[0]) && hasItem(r[2]) && (!r[7] || hasItem(r[7]));
  });
  const pool = L.slice();
  for (let n = 0; n < 2 && pool.length;) {
    const t = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    if (t.vb) {
      const o = vtrBaseOffer(t.vb);
      if (!o) continue;
      this.trades.push({ ...o, used: 0 });
    } else this.trades.push({ ...t, used: 0 });
    n++;
  }
};
Villager.prototype.gainXp = function (xp) {
  this.vxp += xp;
  while (this.vlevel < 5 && this.vxp >= LEVEL_XP[this.vlevel]) {
    this.vlevel++; this.addLevelTrades(this.vlevel);
    for (let i = 0; i < 8; i++) this.game.particles.spawn('happy_villager', this.pos[0] + (Math.random() - 0.5), this.pos[1] + 1 + Math.random(), this.pos[2] + (Math.random() - 0.5), 0, 0.05, 0);
  }
};
// restock at most twice a day (vanilla: at the workstation)
Villager.prototype.restock = function () {
  const day = Math.floor((this.game.time || 0) / 12000);
  if (this.restockDay === day) return;
  this.restockDay = day;
  for (const t of this.trades || []) t.used = 0;
};

class MerchantScreen extends ContainerScreen {
  constructor(game, v) {
    super(game, 'villager_gui', 276, 166, null);
    this.v = v; v.restock && v.restock(); v.offers();
    this.sel = 0; this.scroll = 0;
    this.pay = [null, null]; this.out = null;
    this.slots.push({ x: 136, y: 37, get: () => this.pay[0], set: (s) => { this.pay[0] = s; this.update(); }, group: 'container' });
    this.slots.push({ x: 162, y: 37, get: () => this.pay[1], set: (s) => { this.pay[1] = s; this.update(); }, group: 'container' });
    this.slots.push({ x: 220, y: 37, output: true, get: () => this.out, set: (s) => { this.out = s; }, onTake: (st) => this.trade() });
    const inv = game.player.inv;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) { const i = 9 + r * 9 + c; this.slots.push({ x: 108 + c * 18, y: 84 + r * 18, get: () => inv.slots[i], set: (s) => { inv.slots[i] = s; }, group: 'main', idx: i }); }
    for (let c = 0; c < 9; c++) this.slots.push({ x: 108 + c * 18, y: 142, get: () => inv.slots[c], set: (s) => { inv.slots[c] = s; }, group: 'hotbar', idx: c });
    this.pick(0);
  }
  get title2() { return PROFESSION_CN[this.v.profession] + ' - ' + LEVEL_CN[(this.v.vlevel || 1) - 1]; }
  offer() { return this.v.offers()[this.sel]; }
  matches(st, k, n) { return !(n > 0) || (st && st.id === ITEM_KEY[k] && st.count >= n); }
  // the stack a trade hands over: enchanted books / equipment, dyed leather, tipped arrows, suspicious stew carry data
  offerStack(o) {
    const st = makeStack(o.r, o.rn);
    if (o.re) st.e = o.re.map(([k, l]) => [k, l]);
    if (o.pot) st.pot = o.pot;
    if (o.color != null) st.color = o.color;
    if (o.stew) st.stew = o.stew.map((e) => [e[0], e[1]]);
    return st;
  }
  update() {
    const o = this.offer();
    this.out = o && o.used < o.uses && this.matches(this.pay[0], o.a, o.an) && (!o.b || this.matches(this.pay[1], o.b, o.bn)) ? this.offerStack(o) : null;
  }
  // choosing an offer moves its costs from the inventory into the payment slots (like vanilla)
  pick(i) {
    this.sel = i;
    const inv = this.game.player.inv, o = this.offer();
    for (let k = 0; k < 2; k++) if (this.pay[k]) { this.giveBack(this.pay[k]); this.pay[k] = null; }
    if (o) [[o.a, o.an, 0], [o.b, o.bn, 1]].forEach(([key, n, k]) => {
      if (!key || !(n > 0)) return;
      const id = ITEM_KEY[key];
      let want = maxStack(id);
      for (let s = 0; s < 36 && want > 0; s++) {
        const st = inv.slots[s];
        if (!st || st.id !== id) continue;
        const take = Math.min(st.count, want); want -= take; st.count -= take;
        if (!st.count) inv.slots[s] = null;
        if (this.pay[k]) this.pay[k].count += take; else this.pay[k] = { id, count: take, dmg: 0 };
      }
    });
    this.update();
  }
  // (add gives back what did not fit: 0 is all of it - read the other way round the payment was both put back and
  // dropped, emeralds doubling at every change of offer: players' feedback 2026-10-31)
  giveBack(st) { const left = this.game.player.inv.add(st); if (left > 0) this.game.dropFromPlayer({ ...st, count: left }); }
  trade() {
    const o = this.offer();
    if (!o) return;
    if (o.an > 0 && this.pay[0]) { this.pay[0].count -= o.an; if (!this.pay[0].count) this.pay[0] = null; }
    if (o.b && o.bn > 0 && this.pay[1]) { this.pay[1].count -= o.bn; if (!this.pay[1].count) this.pay[1] = null; }
    o.used++;
    this.v.gainXp(o.xp);
    advFlag(this.game, 'trade');
    if (this.game.player && this.game.player.pos[1] >= 300) advFlag(this.game, 'tradeHigh');
    this.game.checkAdvancements && this.game.checkAdvancements();
    this.game.addXp && this.game.addXp(3 + Math.floor(Math.random() * 4));
    Sound.ev('entity.villager.yes', this.v.pos, 1, 1);
    // refill the payment from the inventory to keep trading
    const keep = this.sel; this.pick(keep);
  }
  close() { for (let k = 0; k < 2; k++) if (this.pay[k]) { this.giveBack(this.pay[k]); this.pay[k] = null; } this.out = null; }
  offerAt(mx, my) {
    const rx = mx - this.x - 5, ry = my - this.y - 18;
    if (rx < 0 || rx >= 88 || ry < 0) return -1;
    const i = Math.floor(ry / 20) + this.scroll;
    return ry < 140 && i < this.v.offers().length ? i : -1;
  }
  mouseDown(ui, mx, my, button, shift) {
    const i = this.offerAt(mx, my);
    if (i >= 0) { this.pick(i); Sound.click && Sound.click(); return; }
    super.mouseDown(ui, mx, my, button, shift);
  }
  wheel(ui, d) { const n = this.v.offers().length; this.scroll = clamp(this.scroll + Math.sign(d), 0, Math.max(0, n - 7)); }
  drawExtra(ui) {
    const c = ui.ctx, I = ui.img, v = this.v, offers = v.offers();
    const t = this.title2;
    Font.draw(c, t, this.x + 49 + 138 - Font.width(t) / 2, this.y + 6, '#404040', false);
    Font.draw(c, '交易', this.x + 5 - Font.width('交易') / 2 + 48, this.y + 6, '#404040', false);
    Font.draw(c, '物品栏', this.x + 107, this.y + 72, '#404040', false);
    // experience bar
    if (I.vxp_bg) {
      c.drawImage(I.vxp_bg, this.x + 136, this.y + 16);
      const lv = v.vlevel || 1;
      if (lv < 5 && I.vxp_cur) {
        const a = LEVEL_XP[lv - 1], b = LEVEL_XP[lv], w = Math.min(102, Math.floor(102 * (v.vxp - a) / (b - a)));
        if (w > 0) c.drawImage(I.vxp_cur, 0, 0, w, 5, this.x + 136, this.y + 16, w, 5);
      }
    }
    // offer buttons
    const hov = this.offerAt(ui.mouse.x, ui.mouse.y);
    for (let r = 0; r < 7; r++) {
      const i = r + this.scroll, o = offers[i];
      if (!o) break;
      const bx = this.x + 5, by = this.y + 18 + r * 20;
      ui.nine(i === hov || i === this.sel ? 'button_hl' : 'button', bx, by, 88, 20, 3);
      const iy = by + 1;
      if (o.an > 0) ui.drawItem(makeStack(o.a, o.an), this.x + 10, iy);
      if (o.b) ui.drawItem(makeStack(o.b, o.bn), this.x + 40, iy);
      const arrow = o.used >= o.uses ? I.trade_arrow_out : I.trade_arrow;
      if (arrow) c.drawImage(arrow, this.x + 60, by + 5);
      ui.drawItem(this.offerStack(o), this.x + 73, iy);
    }
    if (offers.length > 7 && I.v_scroller) c.drawImage(I.v_scroller, this.x + 94, this.y + 18 + Math.floor(this.scroll / Math.max(1, offers.length - 7) * 112));
    const o = this.offer();
    if (o && o.used >= o.uses && I.out_of_stock) c.drawImage(I.out_of_stock, this.x + 186, this.y + 35);
    if (hov >= 0 && !ui.cursor) {
      const q = offers[hov], mx = ui.mouse.x;
      const which = mx < this.x + 36 ? (q.an > 0 ? makeStack(q.a, q.an) : null) : mx < this.x + 60 && q.b ? makeStack(q.b, q.bn) : mx >= this.x + 70 ? this.offerStack(q) : null;
      if (which) this.tipLater = which;
    }
  }
  draw(ui) {
    this.tipLater = null;
    super.draw(ui);
    if (this.tipLater) ui.tooltip(ui.itemLines(this.tipLater), ui.mouse.x, ui.mouse.y);
  }
}
